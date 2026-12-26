'worklet';

/**
 * Space Age: tomorrow as a 1960s poster imagined it. Flat shapes, no outlines,
 * glass houses on stalks, and every vessel is secretly a rocket.
 */
import { ClipOp, Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { fill, linear, noise, record, Stage, stroke } from '../draw';
import { Sim } from '../simulation';
import {
  beerOutline, enterCap, enterVessel, foamOutline, hasFoam, ink, levelLine, mugHandle, openOutline, ribbons, shapePath,
  tapLine, TAU,
} from './kit';

const CREAM = '#FFF3DC';
const CORAL = '#FF6F59';
const CORAL_DARK = '#C9443F';
const MUSTARD = '#F2B134';
const NAVY = '#0B3954';
const CHROME = '#D5E3E6';
const CHROME_DARK = '#8FA9B3';
const GOLD = '#FFB627';
const PALE_GOLD = '#FFE08A';

const ORBIT_X = 134;
const ORBIT_Y = 34;
const ORBIT_TILT = -16; // degrees
const RINGS_PER_SECOND = 7;

export interface SpaceArt {
  backdrop: SkPicture;
  cars: SkPicture[];
  body: SkPicture; trim: SkPicture; saucer: SkPicture;
  open: SkPath; cavity: SkPath; scratch: SkPath;
  solid: SkPaint; line: SkPaint;
}

function flat(art: SpaceArt, color: string): SkPaint {
  art.solid.setColor(Skia.Color(color));
  return art.solid;
}

function pen(art: SpaceArt, color: string, width: number): SkPaint {
  art.line.setColor(Skia.Color(color));
  art.line.setStrokeWidth(width);
  return art.line;
}

function ellipse(canvas: SkCanvas, x: number, y: number, rx: number, ry: number, paint: SkPaint): void {
  canvas.drawOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2), paint);
}

/** The top half of an ellipse, sitting on y. */
function dome(canvas: SkCanvas, x: number, y: number, rx: number, ry: number, paint: SkPaint): void {
  const path = Skia.Path.Make();
  path.addArc(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2), 180, 180);
  path.close();
  canvas.drawPath(path, paint);
}

/** An atomic-age star: long and short spokes with beads on the long ones. */
function starburst(canvas: SkCanvas, x: number, y: number, r: number, color: string): void {
  const spokes = Skia.Path.Make();
  const beads = Skia.Path.Make();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const reach = i % 2 ? r * 0.5 : r;
    spokes.moveTo(x, y);
    spokes.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
    if (i % 2 === 0) beads.addCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.11);
  }
  canvas.drawPath(spokes, stroke(color, Math.max(1, r * 0.07)));
  canvas.drawPath(beads, fill(color));
}

/** A glass-domed house on a very tall stalk. `far` ones fade into the sky. */
function house(canvas: SkCanvas, x: number, y: number, r: number, foot: number, color: string, shade: string, far: boolean): void {
  const wall = far ? '#A9D8D0' : CREAM;
  const under = far ? '#8CC5C4' : CHROME_DARK;
  canvas.drawPath(shapePath([x - r * 0.07, y, x + r * 0.07, y, x + r * 0.24, foot, x - r * 0.24, foot], true), fill(wall));
  canvas.drawPath(shapePath([x + r * 0.01, y, x + r * 0.07, y, x + r * 0.24, foot, x + r * 0.05, foot], true), fill(under));
  canvas.drawPath(shapePath([x - r * 0.62, y, x + r * 0.62, y, x + r * 0.1, y + r * 0.62, x - r * 0.1, y + r * 0.62], true), fill(under));
  canvas.drawLine(x, y - r * 0.6, x, y - r * 1.12, stroke(wall, r * 0.05));
  canvas.drawCircle(x, y - r * 1.12, r * 0.08, fill(color));
  dome(canvas, x, y - r * 0.08, r * 0.62, r * 0.66, fill(far ? 'rgba(220,245,238,0.75)' : 'rgba(226,250,247,0.88)'));
  dome(canvas, x + r * 0.12, y - r * 0.08, r * 0.2, r * 0.3, fill(far ? 'rgba(110,175,180,0.5)' : 'rgba(11,57,84,0.35)'));
  ellipse(canvas, x, y + r * 0.03, r, r * 0.2, fill(shade));
  ellipse(canvas, x, y - r * 0.04, r, r * 0.17, fill(color));
  for (let i = -2; i <= 2; i++) canvas.drawCircle(x + i * r * 0.34, y + r * 0.02, r * 0.045, fill(far ? wall : PALE_GOLD));
}

function drawCity(canvas: SkCanvas, stage: Stage): void {
  const { width: w, height: h } = stage;
  const u = Math.min(w / 390, h / 700);
  canvas.drawRect(Skia.XYWHRect(0, 0, w, h),
    linear(0, 0, 0, h, ['#0D3B66', '#1F7A94', '#5DBDB6', '#D9EFCB'], [0, 0.32, 0.66, 1]));

  // A ringed neighbour, close enough to visit for lunch.
  const px = w * 0.83, py = h * 0.23, pr = 46 * u;
  canvas.save();
  canvas.rotate(-18, px, py);
  const ring = Skia.XYWHRect(px - pr * 1.8, py - pr * 0.42, pr * 3.6, pr * 0.84);
  canvas.drawOval(ring, stroke('rgba(255,243,220,0.55)', 5 * u));
  canvas.drawCircle(px, py, pr, fill('#F08A6B'));
  canvas.save();
  const disc = Skia.Path.Make();
  disc.addCircle(px, py, pr);
  canvas.clipPath(disc, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(px - pr, py - pr * 0.45, pr * 2, pr * 0.26), fill('#F7AE7E'));
  canvas.drawRect(Skia.XYWHRect(px - pr, py + pr * 0.3, pr * 2, pr * 0.2), fill('#D96C5A'));
  canvas.restore();
  const front = Skia.Path.Make();
  front.addArc(ring, 0, 180);
  canvas.drawPath(front, stroke('#FFF3DC', 5 * u));
  canvas.restore();

  starburst(canvas, w * 0.14, h * 0.24, 20 * u, CREAM);
  starburst(canvas, w * 0.3, h * 0.055, 12 * u, PALE_GOLD);
  starburst(canvas, w * 0.9, h * 0.07, 14 * u, CREAM);
  starburst(canvas, w * 0.07, h * 0.42, 9 * u, PALE_GOLD);
  for (let i = 0; i < 26; i++) {
    canvas.drawCircle(w * noise(i + 3), h * 0.4 * noise(i + 60), (0.8 + 1.2 * noise(i + 90)) * u, fill('rgba(255,243,220,0.6)'));
  }

  house(canvas, w * 0.33, h * 0.8, 24 * u, h, '#EBA38F', '#C98D86', true);
  house(canvas, w * 0.66, h * 0.84, 30 * u, h, '#EDCB86', '#CDB37E', true);
  // The commute.
  const road = Skia.Path.Make();
  road.moveTo(-20, h * 0.9);
  road.cubicTo(w * 0.3, h * 0.8, w * 0.6, h * 0.98, w + 20, h * 0.85);
  canvas.drawPath(road, stroke('rgba(11,57,84,0.25)', 13 * u));
  canvas.save();
  canvas.translate(0, -4 * u);
  canvas.drawPath(road, stroke(CHROME, 10 * u));
  canvas.drawPath(road, stroke(MUSTARD, 1.6 * u));
  canvas.restore();
  house(canvas, w * 0.1, h * 0.7, 46 * u, h, CORAL, CORAL_DARK, false);
  house(canvas, w * 0.91, h * 0.64, 40 * u, h, MUSTARD, '#C98A1E', false);
  // Up here the ground is a rumour.
  for (let i = 0; i < 9; i++) {
    ellipse(canvas, (w * (i + 0.2)) / 8, h * (0.985 + 0.02 * noise(i)), (46 + 30 * noise(i + 9)) * u, (20 + 16 * noise(i + 20)) * u, fill('#F4FBEF'));
  }
}

/** A bubble-topped family runabout, heading right. */
function drawCar(canvas: SkCanvas, color: string, shade: string): void {
  for (let i = 0; i < 4; i++) canvas.drawCircle(-34 - i * 11, 3 + (i % 2), 4.5 - i * 0.8, fill(`rgba(255,243,220,${(0.75 - i * 0.16).toFixed(2)})`));
  dome(canvas, 1, -2, 12, 14, fill('rgba(226,250,247,0.85)'));
  canvas.drawCircle(3, -7, 3.2, fill(NAVY));
  canvas.drawPath(shapePath([-26, 1, -34, -13, -14, -3], true), fill(shade));
  ellipse(canvas, 0, 3, 28, 7.5, fill(shade));
  ellipse(canvas, 1, 1, 27, 6, fill(color));
  canvas.drawCircle(25, 1, 2.4, fill(PALE_GOLD));
}

/** Tail fins, so it lands the way rockets should. */
function drawFins(canvas: SkCanvas, x: number, top: number, base: number): void {
  for (let s = -1; s <= 1; s += 2) {
    const fin = Skia.Path.Make();
    fin.moveTo(s * (x - 4), top);
    fin.quadTo(s * (x + 32), top + (base - top) * 0.35, s * (x + 30), base + 16);
    fin.quadTo(s * (x + 14), base - 12, s * (x - 8), base - 6);
    fin.close();
    canvas.drawPath(fin, fill(s < 0 ? CORAL : CORAL_DARK));
  }
}

/** A window with a view of somewhere nicer. */
function drawPorthole(canvas: SkCanvas, y: number, r: number): void {
  canvas.drawCircle(0, y, r, fill(CHROME_DARK));
  canvas.drawCircle(-1, y - 1.5, r - 1, fill(CHROME));
  canvas.drawCircle(0, y, r * 0.76, fill(NAVY));
  canvas.save();
  canvas.rotate(-20, 0, y);
  canvas.drawCircle(0, y, r * 0.3, fill(CORAL));
  ellipse(canvas, 0, y, r * 0.55, r * 0.13, stroke(PALE_GOLD, r * 0.07));
  canvas.restore();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    canvas.drawCircle(Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88, r * 0.055, fill(CHROME_DARK));
  }
}

function drawBody(canvas: SkCanvas, shape: ContainerShape): void {
  const outer = shapePath(shape.outer, true);
  if (shape.type === 'pint') drawFins(canvas, 70, 205, 300);
  if (shape.type === 'mug') {
    drawFins(canvas, 87, 205, 272);
    const handle = mugHandle();
    canvas.drawPath(handle, stroke(CHROME_DARK, 19));
    canvas.save();
    canvas.translate(-1.5, -2);
    canvas.drawPath(handle, stroke(CHROME, 13));
    canvas.restore();
  }
  if (shape.type === 'bottle') drawFins(canvas, 54, 280, 370);
  if (shape.type === 'can') drawFins(canvas, 65, 205, 292);
  if (shape.type !== 'can') {
    canvas.drawPath(outer, fill(shape.type === 'bottle' ? 'rgba(11,76,92,0.72)' : 'rgba(232,252,248,0.42)'));
    return;
  }
  canvas.drawPath(outer, fill(CHROME));
  canvas.save();
  canvas.clipPath(outer, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(-80, 36, 160, 222), fill(CREAM));
  canvas.drawRect(Skia.XYWHRect(-80, 50, 160, 14), fill(CORAL));
  canvas.drawRect(Skia.XYWHRect(-80, 70, 160, 6), fill(MUSTARD));
  canvas.drawRect(Skia.XYWHRect(-80, 230, 160, 14), fill(CORAL));
  canvas.drawRect(Skia.XYWHRect(-80, 218, 160, 6), fill(MUSTARD));
  canvas.drawRect(Skia.XYWHRect(34, -10, 60, 320), fill('rgba(11,57,84,0.2)'));
  canvas.drawRect(Skia.XYWHRect(-52, -10, 9, 320), fill('rgba(255,255,255,0.7)'));
  canvas.restore();
}

function drawTrim(canvas: SkCanvas, shape: ContainerShape): void {
  if (shape.type === 'can') { drawPorthole(canvas, 147, 42); return; }
  const base = shape.height;
  if (shape.type === 'bottle') {
    drawPorthole(canvas, 262, 33);
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-18, 6, 36, 13), 4, 4), fill(CORAL));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-55, base - 24, 110, 13), 3, 3), fill(MUSTARD));
    canvas.drawLine(-6, 30, -8, 84, stroke('rgba(255,255,255,0.7)', 5));
  } else {
    const w = shape.type === 'mug' ? 87 : 67;
    const h = shape.type === 'mug' ? 24 : 22;
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-w, base - h, w * 2, h), 6, 6), fill(CHROME));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-w, base - h * 0.4, w * 2, h * 0.4), 5, 5), fill(CHROME_DARK));
    for (let i = -2; i <= 2; i++) canvas.drawCircle(i * w * 0.36, base - h * 0.68, 3, fill(CORAL));
    const x = -shape.mouth + 18;
    canvas.drawLine(x, 38, x + 6, 118, stroke('rgba(255,255,255,0.75)', 8));
    canvas.drawLine(x + 8, 144, x + 9, 156, stroke('rgba(255,255,255,0.75)', 8));
  }
  // The centre fin, seen edge on.
  ellipse(canvas, 0, base + 2, 5.5, 27, fill(CORAL));
}

/** What a bottle cap becomes in the future. */
function drawSaucer(canvas: SkCanvas): void {
  dome(canvas, 0, -3, 11, 13, fill('rgba(226,250,247,0.95)'));
  ellipse(canvas, 0, 1, 25, 7, fill(CORAL_DARK));
  ellipse(canvas, 0, -1, 25, 5.5, fill(CORAL));
  for (let i = -1; i <= 1; i++) canvas.drawCircle(i * 12, 0, 1.8, fill(PALE_GOLD));
}

export function createSpace(shape: ContainerShape, stage: Stage): SpaceArt {
  return {
    backdrop: record(stage.width, stage.height, (canvas) => drawCity(canvas, stage)),
    cars: [
      record(100, 40, (canvas) => drawCar(canvas, CORAL, CORAL_DARK)),
      record(100, 40, (canvas) => drawCar(canvas, MUSTARD, '#C98A1E')),
    ],
    body: record(300, 500, (canvas) => drawBody(canvas, shape)),
    trim: record(300, 500, (canvas) => drawTrim(canvas, shape)),
    saucer: record(60, 60, drawSaucer),
    open: shapePath(openOutline(shape), shape.sealed),
    cavity: shapePath(shape.cavity, true),
    scratch: Skia.Path.Make(),
    solid: fill(CREAM),
    line: stroke(CREAM, 3),
  };
}

function drawTraffic(canvas: SkCanvas, sim: Sim, art: SpaceArt, stage: Stage): void {
  const { width, height } = stage;
  const u = Math.min(width / 390, height / 700);
  for (let i = 0; i < 2; i++) {
    const right = i === 0;
    const trip = (sim.time * (right ? 0.075 : 0.05) + (right ? 0.1 : 0.35)) % 1;
    const x = -80 * u + (width + 160 * u) * (right ? trip : 1 - trip);
    const y = height * (right ? 0.325 : 0.775) + Math.sin(sim.time * 1.6 + i * 2) * 4 * u;
    canvas.save();
    canvas.translate(x, y);
    canvas.scale((right ? 0.95 : -0.8) * u, (right ? 0.95 : 0.8) * u);
    canvas.drawPicture(art.cars[i]);
    canvas.restore();
  }
}

/** Electrons circling the glass. It stays level however you tip, like a gyroscope. */
function drawOrbit(canvas: SkCanvas, sim: Sim, art: SpaceArt, front: boolean): void {
  const { scratch } = art;
  canvas.save();
  canvas.rotate(ORBIT_TILT, 0, 0);
  scratch.rewind();
  scratch.addArc(Skia.XYWHRect(-ORBIT_X, -ORBIT_Y, ORBIT_X * 2, ORBIT_Y * 2), front ? 0 : 180, 180);
  canvas.drawPath(scratch, pen(art, front ? 'rgba(255,243,220,0.9)' : 'rgba(255,243,220,0.45)', 2.2));
  for (let i = 0; i < 2; i++) {
    const a = sim.time * 1.5 + i * Math.PI;
    if ((Math.sin(a) > 0) !== front) continue;
    const near = 1 + Math.sin(a) * 0.25;
    canvas.drawCircle(Math.cos(a) * ORBIT_X, Math.sin(a) * ORBIT_Y, 7 * near, flat(art, i ? MUSTARD : CORAL));
    canvas.drawCircle(Math.cos(a) * ORBIT_X - 2, Math.sin(a) * ORBIT_Y - 2, 2.2 * near, flat(art, CREAM));
  }
  canvas.restore();
}

function drawBeer(canvas: SkCanvas, sim: Sim, art: SpaceArt): void {
  const { scratch } = art;
  canvas.save();
  canvas.clipPath(art.cavity, ClipOp.Intersect, true);
  if (sim.beer > 20) {
    canvas.save();
    canvas.clipPath(shapePath(beerOutline(sim), true), ClipOp.Intersect, true);
    canvas.drawPath(art.cavity, flat(art, '#E98A15'));
    canvas.translate(-sim.shape.halfWidth * 0.28, 0);
    canvas.drawPath(art.cavity, flat(art, GOLD));
    canvas.restore();
    // Bubbles are tiny planets, a few of them with rings.
    scratch.rewind();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      scratch.addCircle(b.x, b.y, Math.max(2, b.r * 1.4));
    }
    canvas.drawPath(scratch, flat(art, PALE_GOLD));
    scratch.rewind();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      const r = Math.max(2, b.r * 1.4);
      if (r > 2.6) scratch.addOval(Skia.XYWHRect(b.x - r * 2, b.y - r * 0.6, r * 4, r * 1.2));
    }
    canvas.drawPath(scratch, pen(art, 'rgba(255,243,220,0.8)', 1));
  }
  if (hasFoam(sim)) {
    ink(canvas, scratch, foamOutline(sim), true, flat(art, CREAM));
    ink(canvas, scratch, levelLine(sim, sim.beerT - 2, sim.uL - 9, sim.uR + 9, 1, false), false, pen(art, '#F2D3A0', 5));
  } else if (sim.beer > 20) {
    ink(canvas, scratch, levelLine(sim, sim.beerT + 1.5, sim.uL - 9, sim.uR + 9, 1, false), false, pen(art, PALE_GOLD, 4));
  }
  const tap = tapLine(sim);
  if (tap.length) {
    ink(canvas, scratch, tap, false, pen(art, GOLD, 15));
    canvas.drawPath(scratch, pen(art, PALE_GOLD, 4));
  }
  canvas.restore();
}

function drawPour(canvas: SkCanvas, sim: Sim, art: SpaceArt): void {
  const { scratch } = art;
  const { slugs, drops } = sim;
  const runs = ribbons(sim, 7);
  for (let i = 0; i < runs.length; i++) {
    ink(canvas, scratch, runs[i].body, true, flat(art, GOLD));
    ink(canvas, scratch, runs[i].mid.slice(2, -2), false, pen(art, PALE_GOLD, 3));
  }
  // Ray-gun rings, riding down the stream and widening as they go.
  for (let i = 1; i < slugs.length; i++) {
    const s = slugs[i], before = slugs[i - 1];
    if (s.gap || s.age < 0.04) continue;
    if (Math.floor((sim.time - s.age) * RINGS_PER_SECOND) === Math.floor((sim.time - before.age) * RINGS_PER_SECOND)) continue;
    const r = 9 + s.w0 * 0.4 + s.age * 26;
    canvas.save();
    canvas.translate(s.x, s.y);
    canvas.rotate((Math.atan2(s.vy, s.vx) * 180) / Math.PI, 0, 0);
    canvas.drawOval(Skia.XYWHRect(-r * 0.3, -r, r * 0.6, r * 2), pen(art, CREAM, 2.4));
    canvas.restore();
  }
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    canvas.drawCircle(d.x, d.y, d.r * 1.5, flat(art, GOLD));
    if (d.r > 1.6) canvas.drawOval(Skia.XYWHRect(d.x - d.r * 2.8, d.y - d.r * 0.8, d.r * 5.6, d.r * 1.6), pen(art, CREAM, 1.2));
  }
}

export function drawSpace(canvas: SkCanvas, sim: Sim, art: SpaceArt, stage: Stage): void {
  canvas.drawPicture(art.backdrop);
  drawTraffic(canvas, sim, art, stage);
  canvas.save();
  canvas.translate(stage.cx, stage.cy);
  canvas.scale(stage.scale, stage.scale);
  drawOrbit(canvas, sim, art, false);

  // Metal hides the beer, so a can's stream comes out from behind the rim.
  const solid = sim.shape.type === 'can';
  if (solid) drawPour(canvas, sim, art);
  enterVessel(canvas, sim);
  canvas.drawPicture(art.body);
  if (sim.shape.type !== 'can') drawBeer(canvas, sim, art);
  canvas.drawPicture(art.trim);
  if (sim.shape.type !== 'can') canvas.drawPath(art.open, pen(art, sim.shape.type === 'bottle' ? 'rgba(213,240,240,0.75)' : '#F4FFFC', 3.4));
  canvas.restore();

  if (!solid) drawPour(canvas, sim, art);
  if (enterCap(canvas, sim)) {
    canvas.drawPicture(art.saucer);
    canvas.restore();
  }
  drawOrbit(canvas, sim, art, true);
  canvas.restore();
}
