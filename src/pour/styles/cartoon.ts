'worklet';

/** Saturday-morning beer: thick outlines, flat colour and a face with opinions. */
import { ClipOp, Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { fill, record, Stage, stroke } from '../draw';
import { PHASE_DONE, PHASE_FILLING, Sim, WAVE_N } from '../simulation';
import {
  beerOutline, enterCap, enterVessel, foamOutline, hasFoam, ink, levelLine, mugHandle, openOutline, ribbons,
  roomyCavity, shapePath, tapLine, TAU,
} from './kit';

const INK = '#2B1330';
const GOLD = '#FFC02E';
const PALE_GOLD = '#FFE9A3';

export interface CartoonArt {
  backdrop: SkPicture;
  outer: SkPath; open: SkPath; cavity: SkPath; roomy: SkPath; handle: SkPath;
  scratch: SkPath;
  line: SkPaint; solid: SkPaint;
}

export function createCartoon(shape: ContainerShape, stage: Stage): CartoonArt {
  const { width, height, cx, cy, scale } = stage;
  return {
    backdrop: record(width, height, (canvas) => {
      canvas.drawRect(Skia.XYWHRect(0, 0, width, height), fill('#19A7A8'));
      const rays = Skia.Path.Make();
      const far = width + height;
      for (let i = 0; i < 14; i++) {
        const a = (i * TAU) / 14, b = ((i + 0.5) * TAU) / 14;
        rays.moveTo(cx, cy);
        rays.lineTo(cx + far * Math.cos(a), cy + far * Math.sin(a));
        rays.lineTo(cx + far * Math.cos(b), cy + far * Math.sin(b));
        rays.close();
      }
      canvas.drawPath(rays, fill('#2FBDB9'));
      canvas.drawCircle(cx, cy, shape.height * scale * 0.62, fill('#8FE3D6'));
    }),
    outer: shapePath(shape.outer, true),
    open: shapePath(openOutline(shape), false),
    cavity: shapePath(shape.cavity, true),
    roomy: shapePath(roomyCavity(shape), true),
    handle: mugHandle(),
    scratch: Skia.Path.Make(),
    line: stroke(INK, 6),
    solid: fill(INK),
  };
}

function flat(art: CartoonArt, color: string): SkPaint {
  art.solid.setColor(Skia.Color(color));
  return art.solid;
}

function pen(art: CartoonArt, color: string, width: number): SkPaint {
  art.line.setColor(Skia.Color(color));
  art.line.setStrokeWidth(width);
  return art.line;
}

function drawFace(canvas: SkCanvas, sim: Sim, art: CartoonArt): void {
  const { type } = sim.shape;
  const { scratch } = art;
  const done = sim.phase === PHASE_DONE;
  const tip = Math.min(1, Math.abs(sim.theta) / 1.1);
  const blink = sim.time % 3.7 < 0.12;
  const size = type === 'bottle' ? 0.6 : type === 'can' ? 0.86 : 1;
  canvas.save();
  canvas.translate(type === 'mug' ? -2 : 0, type === 'bottle' ? 258 : type === 'pint' ? 150 : type === 'mug' ? 130 : 148);
  canvas.scale(size, size);

  for (let e = -1; e <= 1; e += 2) {
    const x = e * 24;
    canvas.drawOval(Skia.XYWHRect(e * 46 - 9, 16, 18, 12), flat(art, 'rgba(255,92,92,0.6)'));
    if (done || blink) {
      scratch.rewind();
      if (done) scratch.addArc(Skia.XYWHRect(x - 10, -8, 20, 20), 198, 144);
      else { scratch.moveTo(x - 10, 0); scratch.lineTo(x + 10, 0); }
      canvas.drawPath(scratch, pen(art, INK, 5));
      continue;
    }
    // Eyes widen with the tilt and watch where the beer is going.
    const ry = 15 + 6 * tip;
    const eye = Skia.XYWHRect(x - 13, -ry, 26, ry * 2);
    canvas.drawOval(eye, flat(art, '#FFFFFF'));
    canvas.drawOval(eye, pen(art, INK, 5));
    const filling = sim.phase === PHASE_FILLING;
    canvas.drawCircle(x + (filling ? 0 : sim.gx * 6), filling ? -6 : 3 + sim.gy * 2, 7.5 - 2.5 * tip, flat(art, INK));
    if (tip > 0.35) canvas.drawLine(e * 14, -ry - 10 - 4 * tip, e * 34, -ry - 4, pen(art, INK, 5));
  }

  if (done) {
    scratch.rewind();
    scratch.addArc(Skia.XYWHRect(-14, 6, 28, 28), 27, 126);
    canvas.drawPath(scratch, pen(art, INK, 5));
  } else if (tip > 0.35) {
    const rx = 9 + (sim.flowRate > 0 ? 3 * Math.sin(sim.time * 22) : 0), ry = 9 + 9 * tip;
    const mouth = Skia.XYWHRect(-rx, 36 - ry, rx * 2, ry * 2);
    canvas.drawOval(mouth, flat(art, '#7A1F3D'));
    canvas.drawOval(mouth, pen(art, INK, 5));
  } else {
    scratch.rewind();
    scratch.addArc(Skia.XYWHRect(-17, 3, 34, 34), 14, 152);
    scratch.close();
    canvas.drawPath(scratch, flat(art, '#7A1F3D'));
    canvas.drawPath(scratch, pen(art, INK, 5));
  }
  canvas.restore();
}

function drawFoam(canvas: SkCanvas, sim: Sim, art: CartoonArt): void {
  const { scratch } = art;
  const thick = sim.beerT - sim.foamT;
  const top = levelLine(sim, sim.foamT, sim.fL, sim.fR, 1, false);
  const body = foamOutline(sim);
  const n = Math.max(4, Math.round((sim.fR - sim.fL) / 26));
  const puffs: number[] = [];
  for (let i = 0; i <= n; i++) {
    const k = Math.round((i / n) * (WAVE_N - 1)) * 2;
    puffs.push(top[k], top[k + 1], Math.min(thick * 0.62 + 3, 23) * (i % 2 ? 1 : 0.8));
  }
  const blobs = (grow: number, shift: number, paint: SkPaint): void => {
    scratch.rewind();
    for (let i = 0; i < puffs.length; i += 3) {
      const r = puffs[i + 2];
      scratch.addCircle(puffs[i] - r * shift, puffs[i + 1] - r * shift, r * (1 - shift * 1.3) + grow);
    }
    canvas.drawPath(scratch, paint);
  };
  ink(canvas, scratch, body, true, pen(art, INK, 9));
  blobs(4.5, 0, flat(art, INK));
  ink(canvas, scratch, body, true, flat(art, '#F4DDB0'));
  blobs(0, 0, flat(art, '#F4DDB0'));
  blobs(0, 0.14, flat(art, '#FFFDF3'));
}

function drawInside(canvas: SkCanvas, sim: Sim, art: CartoonArt): void {
  const { scratch } = art;
  const amber = sim.shape.type === 'bottle';
  canvas.save();
  canvas.drawPath(art.cavity, flat(art, amber ? '#A9561C' : '#B3E6E0'));
  canvas.clipPath(art.roomy, ClipOp.Intersect, true);
  if (sim.beer > 20) {
    canvas.save();
    scratch.rewind();
    canvas.clipPath(shapePath(beerOutline(sim), true), ClipOp.Intersect, true);
    canvas.drawPath(art.cavity, flat(art, amber ? '#E08A12' : '#F28C0F'));
    canvas.translate(-20, -6);
    canvas.drawPath(art.cavity, flat(art, amber ? '#F5AE2B' : GOLD));
    canvas.restore();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      scratch.addCircle(b.x, b.y, Math.max(2.6, b.r * 1.7));
    }
    canvas.drawPath(scratch, flat(art, PALE_GOLD));
  }
  if (hasFoam(sim)) drawFoam(canvas, sim, art);
  else if (sim.beer > 20) ink(canvas, scratch, levelLine(sim, sim.beerT, sim.uL, sim.uR, 1, false), false, pen(art, INK, 5));
  const tap = tapLine(sim);
  if (tap.length) {
    ink(canvas, scratch, tap, false, pen(art, INK, 27));
    canvas.drawPath(scratch, pen(art, GOLD, 17));
    canvas.translate(-3, 0);
    canvas.drawPath(scratch, pen(art, PALE_GOLD, 4));
  }
  canvas.restore();
}

function drawPour(canvas: SkCanvas, sim: Sim, art: CartoonArt): void {
  const { scratch } = art;
  const runs = ribbons(sim, 9);
  for (let i = 0; i < runs.length; i++) {
    const { a, b, mid, body } = runs[i];
    ink(canvas, scratch, a, false, pen(art, INK, 10));
    ink(canvas, scratch, b, false, pen(art, INK, 10));
    ink(canvas, scratch, body, true, flat(art, '#FFB21E'));
    ink(canvas, scratch, mid.slice(4, -4), false, pen(art, '#FFE08A', 3.5));
  }
  for (let pass = 0; pass < 2; pass++) {
    scratch.rewind();
    for (let i = 0; i < sim.drops.length; i++) {
      const d = sim.drops[i];
      scratch.addCircle(d.x, d.y, d.r * 1.6 + (pass ? 0.5 : 4));
    }
    canvas.drawPath(scratch, flat(art, pass ? GOLD : INK));
  }
}

function drawCanBody(canvas: SkCanvas, art: CartoonArt): void {
  canvas.save();
  canvas.clipPath(art.outer, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(-80, 34, 160, 226), flat(art, '#FF5A4F'));
  canvas.drawRect(Skia.XYWHRect(34, 34, 60, 226), flat(art, '#D83A3F'));
  canvas.drawRect(Skia.XYWHRect(38, -2, 60, 36), flat(art, '#B9C6CF'));
  canvas.drawRect(Skia.XYWHRect(38, 260, 60, 40), flat(art, '#B9C6CF'));
  canvas.drawLine(-90, 34, 90, 34, pen(art, INK, 5));
  canvas.drawLine(-90, 260, 90, 260, pen(art, INK, 5));
  canvas.restore();
  const badge = Skia.XYWHRect(-54, 95, 100, 120);
  canvas.drawOval(badge, flat(art, '#FFE08A'));
  canvas.drawOval(badge, pen(art, INK, 5));
}

/** Highlights, label, face and the outline that ties it all together. */
function drawFront(canvas: SkCanvas, sim: Sim, art: CartoonArt): void {
  const { type } = sim.shape;
  if (type === 'can') drawCanBody(canvas, art);
  if (type === 'bottle') {
    const label = Skia.RRectXY(Skia.XYWHRect(-44, 214, 88, 96), 8, 8);
    canvas.drawRRect(label, flat(art, '#FFF1CF'));
    canvas.drawRRect(label, pen(art, INK, 5));
    const shine = pen(art, 'rgba(255,255,255,0.85)', 7);
    canvas.drawLine(-6, 24, -8, 84, shine);
    canvas.drawLine(-40, 190, -40, 200, shine);
  } else if (type !== 'can') {
    const x = type === 'mug' ? -66 : -64;
    const shine = pen(art, 'rgba(255,255,255,0.85)', 9);
    canvas.drawLine(x - 5, 40, x + 1, 120, shine);
    canvas.drawLine(x + 3, 146, x + 4, 160, shine);
  }
  drawFace(canvas, sim, art);
  canvas.drawPath(type === 'can' ? art.outer : art.open, pen(art, INK, 8));
  if (type === 'bottle') canvas.drawLine(-17, 16, 17, 16, pen(art, INK, 8));
}

export function drawCartoon(canvas: SkCanvas, sim: Sim, art: CartoonArt, stage: Stage): void {
  const { type } = sim.shape;
  canvas.drawPicture(art.backdrop);
  canvas.save();
  canvas.translate(stage.cx, stage.cy);
  canvas.scale(stage.scale, stage.scale);

  // Metal hides the beer, so a can's stream comes out from behind the rim.
  if (type === 'can') drawPour(canvas, sim, art);
  enterVessel(canvas, sim);
  if (type === 'mug') {
    canvas.drawPath(art.handle, pen(art, INK, 32));
    canvas.drawPath(art.handle, pen(art, '#D9F6F0', 19));
  }
  canvas.drawPath(art.outer, flat(art, type === 'can' ? '#E9EEF2' : type === 'bottle' ? '#8B3F12' : '#D9F6F0'));
  if (type !== 'can') drawInside(canvas, sim, art);
  canvas.restore();

  // The pour goes under the outline, so the rim stays crisp.
  if (type !== 'can') drawPour(canvas, sim, art);

  enterVessel(canvas, sim);
  drawFront(canvas, sim, art);
  canvas.restore();

  if (enterCap(canvas, sim)) {
    const cap = Skia.RRectXY(Skia.XYWHRect(-19, -9, 38, 17), 4, 4);
    canvas.drawRRect(cap, pen(art, INK, 6));
    canvas.drawRRect(cap, flat(art, '#FF5A4F'));
    canvas.restore();
  }
  canvas.restore();
}
