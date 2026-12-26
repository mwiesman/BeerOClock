import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import { runOnJS, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { ContainerType, SHAPES } from './containers';
import type { Vector } from './gravity';
import type { PourStyle } from '../data/pourStyles';
import type { Stage } from './draw';
import { createSim, knock, PHASE_DONE, PHASE_FILLING, PHASE_POURING, PHASE_READY, Sim, stepSim } from './simulation';
import { createScenery, recordScene, Scenery } from './styles';
import { useGravity } from './useGravity';

export type PourPhase = 'filling' | 'ready' | 'pouring' | 'done';

export interface PourStatus {
  phase: PourPhase;
  /** Tipped, but not far enough for any more beer to reach the lip. */
  stalled: boolean;
  /** No motion sensor here: drag sideways to tip the glass instead. */
  dragToTip: boolean;
}

interface PourSceneProps {
  container: ContainerType;
  /** Can change mid-pour: the same beer carries on in the new style. */
  style: PourStyle;
  /** Beers poured out before this one. */
  poured: number;
  onStatus: (status: PourStatus) => void;
  /** The glass was tapped. */
  onKnock: () => void;
  /** The glass was held upside down (reported once). */
  onFlip: () => void;
}

interface World { sim: Sim; scenery: Scenery; phase: number; stalled: boolean; knocks: number; flipped: number }

const UPRIGHT: Vector = { x: 0, y: 1 };
const STALL_SECONDS = 1.1;
const UPSIDE_DOWN = 2.3; // rad, about 130 degrees: well past what emptying a glass takes
const FLIP_SECONDS = 0.3;
const TAP_SLOP = 10; // px a finger may wander and still count as a tap

function emptyPicture(): SkPicture {
  const recorder = Skia.PictureRecorder();
  recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
  return recorder.finishRecordingAsPicture();
}

function layoutStage(container: ContainerType, width: number, height: number): Stage {
  const shape = SHAPES[container];
  const scale = Math.min((width * 0.62) / (shape.halfWidth * 2), (height * 0.5) / shape.height);
  return { width, height, cx: width / 2, cy: height * 0.54, scale };
}

function Scene({ container, style, poured, onStatus, onKnock, onFlip, width, height }: PourSceneProps & { width: number; height: number }) {
  const shape = SHAPES[container];
  const stage = useMemo(() => layoutStage(container, width, height), [container, width, height]);
  const seed = useMemo(() => 1 + Math.floor(Math.random() * 1e6), []);

  const gravity = useSharedValue<Vector>(UPRIGHT);
  const drag = useSharedValue(0);
  const knocks = useSharedValue(0);
  const hasSensor = useGravity(gravity);

  // The world lives entirely on the UI thread: it is created there on the
  // first frame and mutated in place, so React never re-renders while pouring.
  const world = useSharedValue<World | null>(null);
  const picture = useSharedValue<SkPicture>(useMemo(emptyPicture, []));

  const status = useRef<PourStatus>({ phase: 'filling', stalled: false, dragToTip: false });
  const report = (phase: number, stalled: boolean) => {
    const name = phase === PHASE_DONE ? 'done' : phase === PHASE_POURING ? 'pouring' : phase === PHASE_READY ? 'ready' : 'filling';
    status.current = { phase: name, stalled, dragToTip: !hasSensor };
    onStatus(status.current);
  };

  // A browser may only start sharing motion partway through, once it is allowed to.
  useEffect(() => {
    if (status.current.dragToTip === !hasSensor) return;
    status.current = { ...status.current, dragToTip: !hasSensor };
    onStatus(status.current);
  }, [hasSensor, onStatus]);

  useFrameCallback((frame) => {
    'worklet';
    if (world.value === null) {
      const halfW = stage.width / 2 / stage.scale;
      const halfH = Math.max(stage.cy, stage.height - stage.cy) / stage.scale;
      world.value = {
        sim: createSim(shape, halfW, halfH, seed),
        scenery: createScenery(style, shape, stage, poured),
        phase: 0, stalled: false, knocks: 0, flipped: 0,
      };
    }
    const w = world.value;
    if (w.scenery.style !== style) w.scenery = createScenery(style, shape, stage, poured);
    if (w.knocks !== knocks.value) {
      w.knocks = knocks.value;
      knock(w.sim);
    }
    const dt = (frame.timeSincePreviousFrame ?? 16) / 1000;
    if (hasSensor) stepSim(w.sim, dt, gravity.value.x, gravity.value.y, 0);
    else stepSim(w.sim, dt, 0, 1, drag.value);
    picture.value = recordScene(w.sim, w.scenery, stage);

    if (w.flipped < FLIP_SECONDS) {
      const over = w.sim.phase !== PHASE_FILLING && Math.abs(w.sim.theta) > UPSIDE_DOWN;
      w.flipped = over ? w.flipped + dt : 0;
      if (w.flipped >= FLIP_SECONDS) runOnJS(onFlip)();
    }

    const stalled = w.sim.stalled > STALL_SECONDS;
    if (w.sim.phase !== w.phase || stalled !== w.stalled) {
      w.phase = w.sim.phase;
      w.stalled = stalled;
      runOnJS(report)(w.phase, stalled);
    }
  });

  const dragFrom = useRef(0);
  const touch = useRef({ x: 0, y: 0 });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: ({ nativeEvent }) => {
      dragFrom.current = drag.value;
      touch.current = { x: nativeEvent.locationX, y: nativeEvent.locationY };
    },
    onPanResponderMove: (_, g) => {
      if (hasSensor) return;
      drag.value = Math.max(-2.4, Math.min(2.4, dragFrom.current + g.dx / 85));
    },
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > TAP_SLOP || Math.abs(g.dy) > TAP_SLOP) return;
      const reach = 24;
      const onGlass = Math.abs(touch.current.x - stage.cx) < shape.halfWidth * stage.scale + reach
        && Math.abs(touch.current.y - stage.cy) < (shape.height / 2) * stage.scale + reach;
      if (!onGlass) return;
      knocks.value += 1;
      onKnock();
    },
  }), [drag, knocks, hasSensor, stage, shape, onKnock]);

  return (
    <View style={StyleSheet.absoluteFill} {...pan.panHandlers}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}

/** The animated glass, beer and stream behind the "Pour One Out" screen. */
export default function PourScene(props: PourSceneProps) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) => {
        setSize((prev) => prev ?? { width: layout.width, height: layout.height });
      }}
    >
      {size && size.width > 0 && <Scene key={props.container} {...props} {...size} />}
    </View>
  );
}
