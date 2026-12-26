'worklet';

/**
 * 8-bit: the scene is painted without anti-aliasing onto a canvas about 110
 * pixels wide, a chunky 20 times a second, then blown up with hard edges.
 */
import { ClipOp, FilterMode, MipmapMode, PaintStyle, Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkImage, SkPaint, SkPath, SkSurface } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { noise, Stage } from '../draw';
import type { Sim } from '../simulation';
import {
  beerOutline, enterCap, enterVessel, foamOutline, hasFoam, ink, levelLine, mugHandle, ribbons, shapePath, tapLine,
} from './kit';

const FRAME = 1 / 20;
const NIGHT = '#0F0A1E';
const GOLD = '#F7A81B';
const LIGHT = '#FFD95A';
const CREAM = '#FFF6D8';
const DEEP = '#C4650A';
const RED = '#E23B4E';
const ICE = '#DDF4FF';

export interface PixelArt {
  width: number; height: number;
  /** Low-res pixels per screen pixel. */
  zoom: number;
  low: SkSurface | null;
  bar: SkImage | null;
  frame: SkImage | null;
  drawnAt: number;
  outer: SkPath; cavity: SkPath; handle: SkPath; scratch: SkPath;
  solid: SkPaint; line: SkPaint;
}

function box(canvas: SkCanvas, paint: SkPaint, color: string, x: number, y: number, w: number, h: number): void {
  paint.setColor(Skia.Color(color));
  canvas.drawRect(Skia.XYWHRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)), paint);
}

/** Shelves of bottles behind a wooden counter. */
function drawBar(canvas: SkCanvas, paint: SkPaint, w: number, h: number): void {
  const tones = ['#2F2A5C', '#3A2456', '#26365E', '#432850'];
  box(canvas, paint, '#1D1638', 0, 0, w, h);
  for (let row = 0; row < Math.ceil(h / 34); row++) {
    const y = h - 24 - row * 34;
    let x = 2;
    for (let i = 0; x < w - 4; i++) {
      const n = noise(row * 31 + i);
      const bw = 5 + Math.floor(n * 4), bh = 11 + Math.floor(noise(row * 17 + i * 3) * 9);
      box(canvas, paint, tones[Math.floor(n * 4)], x, y - bh, bw, bh);
      box(canvas, paint, tones[Math.floor(n * 4)], x + Math.floor(bw / 2) - 1, y - bh - 4, 2, 4);
      box(canvas, paint, '#4B4480', x + 1, y - bh + 2, 1, 3);
      x += bw + 2 + Math.floor(noise(i + row * 7) * 3);
    }
    box(canvas, paint, '#120D26', 0, y, w, 3);
  }
  box(canvas, paint, '#6B3A1C', 0, h - 21, w, 21);
  box(canvas, paint, '#A3602B', 0, h - 21, w, 2);
  for (let x = 0; x < w; x += 14) box(canvas, paint, '#52290F', x + (x % 28 ? 4 : 0), h - 13, 9, 1);
}

export function createPixel(shape: ContainerShape, stage: Stage): PixelArt {
  const width = Math.round(Math.min(120, Math.max(84, stage.width / 3.4)));
  const zoom = width / stage.width;
  const height = Math.round(stage.height * zoom);
  const solid = Skia.Paint();
  solid.setAntiAlias(false);
  const line = Skia.Paint();
  line.setAntiAlias(false);
  line.setStyle(PaintStyle.Stroke);
  const low = Skia.Surface.Make(width, height);
  let bar: SkImage | null = null;
  if (low) {
    drawBar(low.getCanvas(), solid, width, height);
    low.flush();
    bar = low.makeImageSnapshot();
  }
  return {
    width, height, zoom, low, bar, frame: null, drawnAt: -1,
    outer: shapePath(shape.outer, true),
    cavity: shapePath(shape.cavity, true),
    handle: mugHandle(),
    scratch: Skia.Path.Make(),
    solid, line,
  };
}

function flat(art: PixelArt, color: string): SkPaint {
  art.solid.setColor(Skia.Color(color));
  return art.solid;
}

function pen(art: PixelArt, color: string, width: number): SkPaint {
  art.line.setColor(Skia.Color(color));
  art.line.setStrokeWidth(width);
  return art.line;
}

function drawVessel(canvas: SkCanvas, sim: Sim, art: PixelArt, px: number): void {
  const { shape } = sim;
  const { scratch } = art;
  const everything = Skia.XYWHRect(-200, -20, 400, 500);
  if (shape.type === 'mug') {
    canvas.drawPath(art.handle, pen(art, NIGHT, 5.4 * px));
    canvas.drawPath(art.handle, pen(art, ICE, 2.6 * px));
  }
  canvas.drawPath(art.outer, pen(art, NIGHT, 2.6 * px));
  canvas.drawPath(art.outer, flat(art, shape.type === 'can' ? '#AEB9C9' : shape.type === 'bottle' ? '#5B2A12' : '#7FC7E8'));
  if (shape.type === 'can') {
    canvas.save();
    canvas.clipPath(art.outer, ClipOp.Intersect, false);
    canvas.drawRect(Skia.XYWHRect(-90, 38, 180, 218), flat(art, RED));
    canvas.drawRect(Skia.XYWHRect(36, 38, 60, 218), flat(art, '#8E1F3C'));
    canvas.drawRect(Skia.XYWHRect(40, -9, 60, 47), flat(art, '#5E6B85'));
    canvas.drawRect(Skia.XYWHRect(40, 256, 60, 60), flat(art, '#5E6B85'));
    canvas.drawRect(Skia.XYWHRect(-36, 100, 66, 84), flat(art, LIGHT));
    canvas.drawRect(Skia.XYWHRect(-36, 100, 66, 22), flat(art, CREAM));
    canvas.drawRect(Skia.XYWHRect(16, 122, 14, 62), flat(art, DEEP));
    canvas.restore();
    return;
  }

  canvas.save();
  canvas.clipPath(art.cavity, ClipOp.Intersect, false);
  canvas.drawRect(everything, flat(art, NIGHT));
  if (sim.beer > 20) {
    canvas.save();
    canvas.clipPath(shapePath(beerOutline(sim), true), ClipOp.Intersect, false);
    canvas.drawRect(everything, flat(art, GOLD));
    canvas.translate(shape.halfWidth * 0.62, 0);
    canvas.drawPath(art.cavity, flat(art, DEEP));
    canvas.restore();
    ink(canvas, scratch, levelLine(sim, sim.beerT + 1.5 * px, sim.uL - 9, sim.uR + 9, 1, false), false, pen(art, LIGHT, 1.6 * px));
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      const size = px * (b.r > 4 ? 3 : 1.2);
      if (b.r > 1) canvas.drawRect(Skia.XYWHRect(b.x, b.y, size, size), flat(art, LIGHT));
    }
  }
  if (hasFoam(sim)) {
    ink(canvas, scratch, foamOutline(sim), true, flat(art, CREAM));
    ink(canvas, scratch, levelLine(sim, sim.beerT - px, sim.uL - 9, sim.uR + 9, 1, false), false, pen(art, '#D9C08A', 1.5 * px));
  }
  const tap = tapLine(sim);
  if (tap.length) {
    ink(canvas, scratch, tap, false, pen(art, GOLD, 5 * px));
    canvas.drawPath(scratch, pen(art, LIGHT, 1.4 * px));
  }
  canvas.restore();

  if (shape.type === 'bottle') {
    canvas.drawRect(Skia.XYWHRect(-46, 212, 92, 96), flat(art, CREAM));
    canvas.drawRect(Skia.XYWHRect(-46, 238, 92, 40), flat(art, RED));
  } else {
    const x = -shape.mouth + 18;
    canvas.drawRect(Skia.XYWHRect(x, 34, 2 * px, 84), flat(art, ICE));
    canvas.drawRect(Skia.XYWHRect(x + 4, 132, 2 * px, 18), flat(art, ICE));
  }
}

function drawPour(canvas: SkCanvas, sim: Sim, art: PixelArt, px: number): void {
  const { scratch } = art;
  const runs = ribbons(sim, 3.4 * px);
  for (let i = 0; i < runs.length; i++) {
    ink(canvas, scratch, runs[i].body, true, pen(art, NIGHT, 2 * px));
    canvas.drawPath(scratch, flat(art, GOLD));
    ink(canvas, scratch, runs[i].mid.slice(2, -2), false, pen(art, LIGHT, 1.4 * px));
  }
  for (let i = 0; i < sim.drops.length; i++) {
    const d = sim.drops[i];
    const size = px * (d.r > 2.6 ? 2.6 : 1.6);
    canvas.drawRect(Skia.XYWHRect(d.x - size / 2, d.y - size / 2, size, size), flat(art, LIGHT));
  }
}

function drawLowRes(canvas: SkCanvas, sim: Sim, art: PixelArt, stage: Stage): void {
  const { zoom } = art;
  const scale = stage.scale * zoom;
  const px = 1 / scale; // one fat pixel, in vessel units
  if (art.bar) canvas.drawImage(art.bar, 0, 0);
  canvas.save();
  canvas.translate(stage.cx * zoom, stage.cy * zoom);
  canvas.scale(scale, scale);
  // Metal hides the beer, so a can's stream comes out from behind the rim.
  const solid = sim.shape.type === 'can';
  if (solid) drawPour(canvas, sim, art, px);
  enterVessel(canvas, sim);
  drawVessel(canvas, sim, art, px);
  canvas.restore();

  if (!solid) drawPour(canvas, sim, art, px);
  if (enterCap(canvas, sim)) {
    canvas.drawRect(Skia.XYWHRect(-19, -9, 38, 17), flat(art, RED));
    canvas.restore();
  }
  canvas.restore();

  // How much is left, arcade style.
  const left = Math.ceil(((sim.beer + sim.foam) / sim.capacity) * 10 - 0.05);
  const x0 = Math.round(art.width / 2) - 31, y0 = Math.round(art.height * 0.2);
  box(canvas, art.solid, NIGHT, x0, y0, 62, 9);
  for (let i = 0; i < 10; i++) {
    box(canvas, art.solid, i < left ? GOLD : '#3A2456', x0 + 2 + i * 6, y0 + 2, 4, 5);
    if (i < left) box(canvas, art.solid, CREAM, x0 + 2 + i * 6, y0 + 2, 4, 1);
  }
}

export function drawPixel(canvas: SkCanvas, sim: Sim, art: PixelArt, stage: Stage): void {
  const { low } = art;
  if (!low) return;
  if (!art.frame || sim.time - art.drawnAt >= FRAME) {
    drawLowRes(low.getCanvas(), sim, art, stage);
    low.flush();
    if (art.frame) art.frame.dispose();
    art.frame = low.makeImageSnapshot();
    art.drawnAt = sim.time;
  }
  canvas.drawImageRectOptions(
    art.frame, Skia.XYWHRect(0, 0, art.width, art.height), Skia.XYWHRect(0, 0, stage.width, stage.height),
    FilterMode.Nearest, MipmapMode.None,
  );
}
