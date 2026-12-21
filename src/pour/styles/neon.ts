'worklet';

/** A neon beer sign on a brick wall. Glow is stacked wide strokes, not blur: cheaper every frame. */
import { BlendMode, ClipOp, Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { fill, noise, radial, record, Stage, stroke } from '../draw';
import { PHASE_DONE, Sim, WAVE_N } from '../simulation';
import {
  enterCap, enterVessel, hasFoam, levelLine, mugHandle, openOutline, ribbons, shapePath, tapLine, trace,
} from './kit';

interface Tube { paints: SkPaint[]; alphas: number[] }

export interface NeonArt {
  backdrop: SkPicture;
  /** The bent glass itself, and its label. */
  sign: SkPath; label: SkPath;
  cavity: SkPath; scratch: SkPath;
  pink: Tube; pale: Tube; gold: Tube; slim: Tube; stream: Tube;
  fizz: SkPaint; halo: SkPaint; spark: SkPaint;
}

function tube(rgb: string, thickness: number): Tube {
  const widths = [56, 44, 34, 25, 17, 10, 5, 2];
  const paints: SkPaint[] = [];
  for (let i = 0; i < widths.length; i++) {
    const p = stroke(i === widths.length - 1 ? 'rgb(255,250,240)' : `rgb(${rgb})`, widths[i] * thickness);
    p.setBlendMode(BlendMode.Plus);
    paints.push(p);
  }
  return { paints, alphas: [0.022, 0.03, 0.042, 0.06, 0.1, 0.26, 1, 0.85] };
}

function light(canvas: SkCanvas, path: SkPath, t: Tube, power: number): void {
  for (let i = 0; i < t.paints.length; i++) {
    t.paints[i].setAlphaf(t.alphas[i] * power);
    canvas.drawPath(path, t.paints[i]);
  }
}

export function createNeon(shape: ContainerShape, stage: Stage): NeonArt {
  const { width, height, cx, cy, scale } = stage;
  const sign = shapePath(openOutline(shape), shape.sealed);
  if (shape.type === 'mug') sign.addPath(mugHandle());
  const label = Skia.Path.Make();
  if (shape.type === 'bottle') label.addRRect(Skia.RRectXY(Skia.XYWHRect(-36, 222, 72, 76), 8, 8));
  if (shape.type === 'can') label.addCircle(0, 148, 38);
  return {
    sign, label,
    backdrop: record(width, height, (canvas) => {
      const wall = Skia.XYWHRect(0, 0, width, height);
      canvas.drawRect(wall, fill('#2A1420'));
      const bh = Math.max(13, scale * 26), bw = bh * 2.5;
      for (let row = 0; row * bh < height; row++) {
        for (let i = -1; i * bw < width; i++) {
          const n = noise(row * 13 + i * 7);
          canvas.drawRect(
            Skia.XYWHRect(i * bw + (row % 2 ? bw / 2 : 0) + 1.2, row * bh + 1.2, bw - 2.4, bh - 2.4),
            fill(`rgb(${Math.round(84 + n * 22)},${Math.round(36 + n * 12)},${Math.round(46 + n * 12)})`),
          );
        }
      }
      canvas.drawRect(wall, radial(cx, cy, Math.max(width, height) * 0.62,
        ['rgba(30,8,24,0.25)', 'rgba(22,6,20,0.62)', 'rgba(12,3,12,0.95)'], [0, 0.45, 1]));
    }),
    cavity: shapePath(shape.cavity, true),
    scratch: Skia.Path.Make(),
    pink: tube('255,64,140', 1),
    pale: tube('190,235,255', 0.88),
    gold: tube('255,170,40', 1),
    slim: tube('255,170,40', 0.72),
    stream: tube('255,170,40', 0.8),
    fizz: fill('rgba(255,220,150,0.8)'),
    halo: fill('rgba(255,170,40,0.22)'),
    spark: fill('rgb(255,225,150)'),
  };
}

/**
 * Stutters on at the start, and gives out when the beer is gone. Two dips each
 * time and no more: faster flashing isn't safe for everyone.
 */
function power(sim: Sim): number {
  const t = sim.phaseTime;
  if (sim.phase === PHASE_DONE) return t < 0.3 ? 0.45 : t < 0.65 ? 1 : t < 0.95 ? 0.4 : t < 1.3 ? 0.85 : 0.42;
  return sim.time < 0.15 ? 0.15 : sim.time < 0.4 ? 1 : sim.time < 0.6 ? 0.3 : 1;
}

function drawBeer(canvas: SkCanvas, sim: Sim, art: NeonArt): void {
  const { scratch } = art;
  canvas.save();
  canvas.clipPath(art.cavity, ClipOp.Intersect, true);
  if (sim.beer > 20) {
    // Rungs of light, dimmer and calmer the deeper they sit.
    for (let group = 0; group < 3; group++) {
      scratch.rewind();
      for (let i = group * 3; i < (group === 2 ? 18 : group * 3 + 3); i++) {
        trace(scratch, levelLine(sim, sim.beerT + 22 + i * 25, sim.uL - 300, sim.uR + 300, Math.max(0, 1 - i * 0.3), false), false);
      }
      light(canvas, scratch, art.slim, 0.8 - group * 0.22);
    }
    scratch.rewind();
    trace(scratch, levelLine(sim, sim.beerT, sim.uL - 3, sim.uR + 3, 1, false), false);
    light(canvas, scratch, art.gold, 1);
    scratch.rewind();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      if (b.r > 1.4) scratch.addCircle(b.x, b.y, b.r * 1.2);
    }
    canvas.drawPath(scratch, art.fizz);
  }
  if (hasFoam(sim)) {
    const top = levelLine(sim, sim.foamT + 3, sim.fL, sim.fR, 1, false);
    const scallops = 5;
    scratch.rewind();
    scratch.moveTo(top[0], top[1]);
    for (let i = 1; i <= scallops; i++) {
      const a = Math.round(((i - 1) / scallops) * (WAVE_N - 1)) * 2, b = Math.round((i / scallops) * (WAVE_N - 1)) * 2;
      const lift = Math.min(18, (sim.fR - sim.fL) * 0.16);
      scratch.cubicTo(
        top[a] - sim.nx * lift, top[a + 1] - sim.ny * lift, top[b] - sim.nx * lift, top[b + 1] - sim.ny * lift,
        top[b], top[b + 1],
      );
    }
    light(canvas, scratch, art.pale, 1);
  }
  const tap = tapLine(sim);
  if (tap.length) {
    scratch.rewind();
    trace(scratch, tap, false);
    light(canvas, scratch, art.gold, 1);
  }
  canvas.restore();
}

export function drawNeon(canvas: SkCanvas, sim: Sim, art: NeonArt, stage: Stage): void {
  const { scratch } = art;
  const on = power(sim);
  canvas.drawPicture(art.backdrop);
  canvas.save();
  canvas.translate(stage.cx, stage.cy);
  canvas.scale(stage.scale, stage.scale);
  enterVessel(canvas, sim);
  drawBeer(canvas, sim, art);
  light(canvas, art.sign, art.pink, on);
  if (sim.shape.sealed) light(canvas, art.label, art.pale, on);
  canvas.restore();

  const runs = ribbons(sim, 10);
  scratch.rewind();
  for (let i = 0; i < runs.length; i++) {
    trace(scratch, runs[i].a, false);
    trace(scratch, runs[i].b, false);
  }
  if (runs.length) light(canvas, scratch, art.stream, 1);
  for (let pass = 0; pass < 2; pass++) {
    scratch.rewind();
    for (let i = 0; i < sim.drops.length; i++) scratch.addCircle(sim.drops[i].x, sim.drops[i].y, sim.drops[i].r * (pass ? 1.1 : 3));
    canvas.drawPath(scratch, pass ? art.spark : art.halo);
  }
  if (enterCap(canvas, sim)) {
    scratch.rewind();
    trace(scratch, [-16, -4, 16, -4], false);
    light(canvas, scratch, art.pale, on);
    canvas.restore();
  }
  canvas.restore();
}
