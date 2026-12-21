'worklet';

/**
 * Chalkboard. Everything is drawn twice with a wobble, then dusty holes are
 * knocked out of it. Three drawings of the fixed parts take turns, so the lines
 * "boil" like hand-drawn animation without being redrawn every frame.
 */
import { BlendMode, ClipOp, FilterMode, MipmapMode, Skia, TileMode } from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { fill, noise, record, Stage, stroke } from '../draw';
import { PHASE_DONE, Sim, WAVE_N } from '../simulation';
import {
  beerOutline, enterCap, enterVessel, foamOutline, hasFoam, ink, levelLine, openOutline, ribbons, shapePath, tapLine, TAU,
} from './kit';

const BOARD = '#27332F';
const WHITE = '#F4F1E6';
const GOLD = '#FFC94D';
const PINK = '#FF9C8A';
const BOILS = 3;
const BOIL_RATE = 7;
const MOST_TALLIES = 25;

interface Drawing { back: SkPicture; hatch: SkPath; front: SkPicture; cap: SkPicture; tally: SkPicture; oneMore: SkPicture }

export interface ChalkArt {
  backdrop: SkPicture;
  drawings: Drawing[];
  cavity: SkPath; scratch: SkPath;
  grain: SkPaint; erase: SkPaint; dust: SkPaint; haze: SkPaint; foam: SkPaint;
  hatching: SkPaint; white: SkPaint; whiteFine: SkPaint; gold: SkPaint; goldFill: SkPaint;
}

/** Add a line to `path` the way a hand would: two passes, neither quite right. */
function scrawl(path: SkPath, pts: number[], close: boolean, seed: number, amp: number): void {
  const n = pts.length / 2;
  for (let pass = 0; pass < 2; pass++) {
    const a = amp * (1 + pass);
    let step = seed * 7 + pass * 50;
    for (let i = 0; i < (close ? n : n - 1); i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1];
      const j = (i + 1) % n;
      const dx = pts[j * 2] - x, dy = pts[j * 2 + 1] - y;
      const cuts = Math.max(1, Math.round(Math.sqrt(dx * dx + dy * dy) / 18));
      const last = !close && i === n - 2;
      for (let k = 0; k < cuts + (last ? 1 : 0); k++) {
        step += 1.37;
        const px = x + (dx * k) / cuts + (noise(step) - 0.5) * a;
        const py = y + (dy * k) / cuts + (noise(step + 400) - 0.5) * a;
        if (i === 0 && k === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      }
    }
    if (close) path.close();
  }
}

function sketch(canvas: SkCanvas, pts: number[], close: boolean, seed: number, color: string, width: number, amp: number): void {
  const path = Skia.Path.Make();
  scrawl(path, pts, close, seed, amp);
  canvas.drawPath(path, stroke(color, width));
}

function drawFixed(canvas: SkCanvas, shape: ContainerShape, seed: number, erase: SkPaint): void {
  const c = shape.cavity;
  sketch(canvas, openOutline(shape), shape.sealed, seed, WHITE, 4.6, 1.5);
  if (!shape.sealed) sketch(canvas, c.slice(2).concat(c[0], c[1]), false, seed + 3, WHITE, 1.8, 1.5);
  if (shape.type === 'bottle') {
    canvas.drawRect(Skia.XYWHRect(-44, 214, 88, 92), erase);
    sketch(canvas, [-44, 214, 44, 214, 44, 306, -44, 306], true, seed + 5, WHITE, 3, 1.5);
    for (let i = 0; i < 3; i++) sketch(canvas, [-26, 244 + i * 16, 26, 244 + i * 16], false, seed + i, PINK, 3.4, 1.5);
    sketch(canvas, [-17, 16, 17, 16], false, seed, WHITE, 2.6, 1);
  }
  if (shape.type === 'can') {
    sketch(canvas, [-64, 38, 64, 38], false, seed, WHITE, 2.6, 1.5);
    sketch(canvas, [-64, 258, 64, 258], false, seed + 1, WHITE, 2.6, 1.5);
    canvas.drawCircle(0, 148, 42, erase);
    const ring: number[] = [];
    for (let i = 0; i < 20; i++) ring.push(42 * Math.cos((i / 20) * TAU), 148 + 42 * Math.sin((i / 20) * TAU));
    sketch(canvas, ring, true, seed + 2, PINK, 3.8, 1.5);
    sketch(canvas, [-20, 142, 20, 142], false, seed + 3, PINK, 3.4, 1.5);
    sketch(canvas, [-12, 158, 12, 158], false, seed + 4, PINK, 2.8, 1.5);
  }
}

/** Tally marks `from` up to `to`, crossed off in fives. */
function drawTally(canvas: SkCanvas, from: number, to: number, seed: number, color: string): void {
  for (let i = from; i < Math.min(to, MOST_TALLIES); i++) {
    const x = Math.floor(i / 5) * 60;
    const mark = i % 5;
    if (mark < 4) sketch(canvas, [x + mark * 11, 0, x + mark * 11 + 1, 32], false, seed + i, color, 3, 1);
    else sketch(canvas, [x - 8, 26, x + 42, 6], false, seed + i, color, 3, 1);
  }
}

/** Speckle to knock out of the chalk, baked into a small repeating tile. */
function chalkGrain(): SkPaint {
  const paint = fill(WHITE);
  paint.setBlendMode(BlendMode.DstOut);
  const size = 256;
  const tile = Skia.Surface.Make(size, size);
  if (!tile) { paint.setAlphaf(0.1); return paint; }
  const speckle = Skia.Paint();
  speckle.setShader(Skia.Shader.MakeFractalNoise(0.72, 0.72, 2, 4, size, size));
  // Opaque where the noise runs high, nothing elsewhere.
  speckle.setColorFilter(Skia.ColorFilter.MakeMatrix([
    0, 0, 0, 0, 0,
    0, 0, 0, 0, 0,
    0, 0, 0, 0, 0,
    9, 0, 0, 0, -4.7,
  ]));
  tile.getCanvas().drawRect(Skia.XYWHRect(0, 0, size, size), speckle);
  tile.flush();
  paint.setShader(tile.makeImageSnapshot().makeShaderOptions(
    TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, MipmapMode.None,
  ));
  return paint;
}

export function createChalk(shape: ContainerShape, stage: Stage, poured: number): ChalkArt {
  const { width, height } = stage;
  const erase = fill(WHITE);
  erase.setBlendMode(BlendMode.Clear);
  const drawings: Drawing[] = [];
  for (let b = 0; b < BOILS; b++) {
    const seed = 11 + b * 131;
    const hatch = Skia.Path.Make();
    for (let i = -24; i < 26; i++) {
      const y = i * 19 + (noise(i + 90) - 0.5) * 5;
      scrawl(hatch, [-150, y + 130, 150, y - 90], false, seed + i * 3, 2);
    }
    drawings.push({
      hatch,
      back: record(300, 500, (canvas) => {
        if (shape.type !== 'mug') return;
        sketch(canvas, [88, 54, 118, 58, 134, 90, 136, 130, 132, 170, 116, 198, 88, 202], false, seed, WHITE, 4, 1.5);
        sketch(canvas, [88, 76, 108, 80, 116, 104, 117, 130, 114, 156, 106, 176, 88, 180], false, seed + 1, WHITE, 2.6, 1.5);
      }),
      front: record(300, 500, (canvas) => drawFixed(canvas, shape, seed, erase)),
      cap: record(60, 60, (canvas) => sketch(canvas, [-18, -8, 18, -8, 18, 8, -18, 8], true, seed, PINK, 4.4, 1.5)),
      tally: record(400, 60, (canvas) => drawTally(canvas, 0, poured, seed, WHITE)),
      oneMore: record(400, 60, (canvas) => drawTally(canvas, poured, poured + 1, seed, GOLD)),
    });
  }
  return {
    drawings, erase,
    backdrop: record(width, height, (canvas) => {
      canvas.drawRect(Skia.XYWHRect(0, 0, width, height), fill(BOARD));
      for (let i = 0; i < 26; i++) {
        // Where the last thing was wiped off.
        const x = width * noise(i * 5 + 2), y = height * noise(i * 3 + 1);
        const smear = Skia.Path.Make();
        smear.moveTo(x - width * 0.4, y + 40);
        smear.quadTo(x, y - 50, x + width * 0.4, y + 10);
        canvas.drawPath(smear, stroke(`rgba(235,240,230,${(0.012 + 0.018 * noise(i)).toFixed(3)})`, 30 + 60 * noise(i + 9)));
      }
    }),
    cavity: shapePath(shape.cavity, true),
    scratch: Skia.Path.Make(),
    grain: chalkGrain(),
    dust: fill(BOARD),
    haze: fill('rgba(255,190,60,0.2)'),
    foam: fill('rgba(244,241,230,0.3)'),
    hatching: stroke(GOLD, 5),
    white: stroke(WHITE, 3.4),
    whiteFine: stroke(WHITE, 2.2),
    gold: stroke(GOLD, 3.2),
    goldFill: fill(GOLD),
  };
}

function scribble(canvas: SkCanvas, art: ChalkArt, pts: number[], seed: number, paint: SkPaint): void {
  art.scratch.rewind();
  scrawl(art.scratch, pts, false, seed, 1.5);
  canvas.drawPath(art.scratch, paint);
}

function drawBeer(canvas: SkCanvas, sim: Sim, art: ChalkArt, drawing: Drawing, seed: number): void {
  const { scratch } = art;
  canvas.save();
  canvas.clipPath(art.cavity, ClipOp.Intersect, true);
  if (sim.beer > 20) {
    const beer = shapePath(beerOutline(sim), true);
    canvas.drawPath(beer, art.haze);
    canvas.save();
    canvas.clipPath(beer, ClipOp.Intersect, true);
    canvas.drawPath(drawing.hatch, art.hatching);
    scratch.rewind();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      scratch.addCircle(b.x, b.y, Math.max(2.2, b.r * 1.4));
    }
    canvas.drawPath(scratch, art.whiteFine);
    canvas.restore();
    scribble(canvas, art, levelLine(sim, sim.beerT, sim.uL, sim.uR, 1, false), seed, art.gold);
  }
  if (hasFoam(sim)) {
    ink(canvas, scratch, foamOutline(sim), true, art.dust);
    canvas.drawPath(scratch, art.foam);
    const top = levelLine(sim, sim.foamT, sim.fL, sim.fR, 1, false);
    const low = levelLine(sim, sim.beerT, sim.uL, sim.uR, 1, false);
    const thick = sim.beerT - sim.foamT;
    scratch.rewind();
    for (let i = 0; i < 30; i++) {
      const k = Math.round(noise(i * 7.3) * (WAVE_N - 1)) * 2;
      const v = 0.15 + 0.7 * noise(i * 3.9);
      scratch.addCircle(top[k] + (low[k] - top[k]) * v, top[k + 1] + (low[k + 1] - top[k + 1]) * v, Math.min(3 + 5 * noise(i), thick * 0.3));
    }
    canvas.drawPath(scratch, art.whiteFine);
    scribble(canvas, art, top, seed + 9, art.white);
  }
  const tap = tapLine(sim);
  if (tap.length) {
    for (let o = -6; o <= 6; o += 6) scribble(canvas, art, tap.map((v, i) => (i % 2 ? v : v + o)), seed + o, art.gold);
  }
  canvas.restore();
}

export function drawChalk(canvas: SkCanvas, sim: Sim, art: ChalkArt, stage: Stage): void {
  const boil = Math.floor(sim.time * BOIL_RATE) % BOILS;
  const seed = 5 + boil * 77;
  const drawing = art.drawings[boil];
  const { scratch } = art;
  canvas.drawPicture(art.backdrop);
  canvas.saveLayer();
  canvas.save();
  canvas.translate(stage.cx, stage.cy);
  canvas.scale(stage.scale, stage.scale);
  enterVessel(canvas, sim);
  canvas.drawPicture(drawing.back);
  drawBeer(canvas, sim, art, drawing, seed);
  canvas.drawPicture(drawing.front);
  canvas.restore();

  const runs = ribbons(sim, 8);
  for (let i = 0; i < runs.length; i++) {
    ink(canvas, scratch, runs[i].body, true, art.haze);
    scribble(canvas, art, runs[i].a, seed + 1, art.gold);
    scribble(canvas, art, runs[i].b, seed + 2, art.gold);
    scribble(canvas, art, runs[i].mid.slice(2, -2), seed + 3, art.gold);
  }
  scratch.rewind();
  for (let i = 0; i < sim.drops.length; i++) scratch.addCircle(sim.drops[i].x, sim.drops[i].y, sim.drops[i].r * 1.25);
  canvas.drawPath(scratch, art.goldFill);
  if (enterCap(canvas, sim)) {
    canvas.drawPicture(drawing.cap);
    canvas.restore();
  }
  canvas.restore();

  // Every beer ever poured out, kept score of in the corner.
  canvas.save();
  canvas.translate(stage.width * 0.08, stage.height * 0.215);
  canvas.drawPicture(drawing.tally);
  if (sim.phase === PHASE_DONE) canvas.drawPicture(drawing.oneMore);
  canvas.restore();

  canvas.drawRect(Skia.XYWHRect(0, 0, stage.width, stage.height), art.grain);
  canvas.restore();
}
