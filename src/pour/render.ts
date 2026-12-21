'worklet';

/**
 * Draws the pour scene with Skia. Runs on the UI thread, once per frame.
 *
 * Everything that never changes (backdrop, glass, label) is recorded once into
 * pictures; only the liquid is rebuilt each frame, reusing the same paths and
 * paints so a frame allocates next to nothing.
 *
 * NOTE: like simulation.ts, helpers must be declared above their callers.
 */
import {
  BlurStyle, ClipOp, FillType, PaintStyle, Skia, StrokeCap, StrokeJoin, TileMode,
} from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import type { ContainerShape } from './containers';
import { PHASE_FILLING, Sim, Slug, toScreen, WAVE_N } from './simulation';

export interface Stage {
  width: number;
  height: number;
  /** Where the middle of the vessel sits, and how many px one unit is. */
  cx: number;
  cy: number;
  scale: number;
}

interface Art {
  backdrop: SkPicture;
  back: SkPicture;
  front: SkPicture;
  cap: SkPicture;
  cavity: SkPath;
  lacing: SkPath;
  baseGlow: SkPath;
  path: SkPath;
  foamDots: number[];
  paints: Record<
    | 'film' | 'beer' | 'beerDepth' | 'underFoam' | 'surface' | 'surfaceEdge' | 'foam' | 'foamShade' | 'foamTop'
    | 'foamDot' | 'foamGlint' | 'fizz' | 'glug' | 'glugEdge' | 'glint' | 'lacing' | 'baseGlow'
    | 'stream' | 'streamCore' | 'streamGlint' | 'dropGlint' | 'streamFoam' | 'mist',
    SkPaint
  >;
}

function fill(color: string): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
}

function stroke(color: string, width: number): SkPaint {
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  p.setStrokeJoin(StrokeJoin.Round);
  return p;
}

function soften(p: SkPaint, sigma: number): SkPaint {
  p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, true));
  return p;
}

function linear(x0: number, y0: number, x1: number, y1: number, colors: string[], stops: number[]): SkPaint {
  const p = fill('white');
  p.setDither(true); // no banding across the big soft gradients
  p.setShader(Skia.Shader.MakeLinearGradient(
    Skia.Point(x0, y0), Skia.Point(x1, y1), colors.map((c) => Skia.Color(c)), stops, TileMode.Clamp,
  ));
  return p;
}

function radial(x: number, y: number, r: number, colors: string[], stops: number[]): SkPaint {
  const p = fill('white');
  p.setDither(true); // no banding across the big soft gradients
  p.setShader(Skia.Shader.MakeRadialGradient(
    Skia.Point(x, y), r, colors.map((c) => Skia.Color(c)), stops, TileMode.Clamp,
  ));
  return p;
}

function outline(points: number[]): SkPath {
  const path = Skia.Path.Make();
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
  path.close();
  return path;
}

function oval(x: number, y: number, rx: number, ry: number): SkPath {
  const path = Skia.Path.Make();
  path.addOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2));
  return path;
}

/** Repeatable noise in 0…1. */
function noise(i: number): number {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}

function wallAt(shape: ContainerShape, y: number): number {
  const o = shape.outer;
  // Points 1…n/2 of the outline are the right-hand wall, top to bottom.
  for (let i = 2; i < o.length / 2; i += 2) {
    if (y >= o[i + 1] && y <= o[i + 3] && o[i + 3] > o[i + 1]) {
      return o[i] + ((o[i + 2] - o[i]) * (y - o[i + 1])) / (o[i + 3] - o[i + 1]);
    }
  }
  return shape.halfWidth;
}

/** Simple stroked lettering, so the label turns and tilts with the vessel. */
function lettering(
  canvas: SkCanvas, text: string, y: number, size: number, gap: number, color: string, weight: number,
): void {
  const glyphs: Record<string, string> = {
    O: 'M3 0C1 0 0 1.6 0 4C0 6.4 1 8 3 8C5 8 6 6.4 6 4C6 1.6 5 0 3 0Z',
    C: 'M5.7 1.6C5.1 0.6 4.2 0 3.1 0C1 0 0 1.7 0 4C0 6.3 1 8 3.1 8C4.2 8 5.1 7.4 5.7 6.4',
    G: 'M5.7 1.6C5.1 0.6 4.2 0 3.1 0C1 0 0 1.7 0 4C0 6.3 1 8 3.1 8C4.4 8 5.3 7.4 5.8 6.4L5.8 4.4L3.5 4.4',
    L: 'M0.6 0L0.6 8L5.4 8',
    K: 'M0.6 0L0.6 8M5.4 0L0.6 4.9M2.4 3.3L5.7 8',
    D: 'M0.6 0L0.6 8L2.7 8C4.9 8 5.9 6.4 5.9 4C5.9 1.6 4.9 0 2.7 0Z',
    N: 'M0.6 8L0.6 0L5.5 8L5.5 0',
    E: 'M5.3 0L0.6 0L0.6 8L5.3 8M0.6 4L4.5 4',
    A: 'M0 8L3 0L6 8M1.1 5.4L4.9 5.4',
    R: 'M0.6 8L0.6 0L3.3 0C4.8 0 5.6 0.9 5.6 2.2C5.6 3.5 4.8 4.4 3.3 4.4L0.6 4.4M3.2 4.4L5.7 8',
  };
  const unit = size / 8;
  let width = 0;
  for (let i = 0; i < text.length; i++) width += (text[i] === "'" || text[i] === ' ' ? 2.4 : 6) + gap;
  width -= gap;
  const paint = stroke(color, weight / unit);
  canvas.save();
  canvas.translate(0, y);
  canvas.scale(unit, unit);
  canvas.translate(-width / 2, 0);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'") canvas.drawLine(1.5, 0, 1.1, 2, paint);
    const glyph = glyphs[ch] ? Skia.Path.MakeFromSVGString(glyphs[ch]) : null;
    if (glyph) canvas.drawPath(glyph, paint);
    canvas.translate((ch === "'" || ch === ' ' ? 2.4 : 6) + gap, 0);
  }
  canvas.restore();
}

function drawBackdrop(canvas: SkCanvas, stage: Stage): void {
  const { width, height, cx, cy } = stage;
  const rect = Skia.XYWHRect(0, 0, width, height);
  canvas.drawRect(rect, linear(0, 0, 0, height, ['#2D1200', '#451A03', '#1A0A00'], [0, 0.5, 1]));
  // Out-of-focus lights along the back of a warm bar.
  for (let i = 0; i < 11; i++) {
    const r = 14 + noise(i) * 30;
    const x = noise(i + 40) * width;
    const y = height * (0.12 + noise(i + 80) * 0.72);
    const a = 0.05 + noise(i + 120) * 0.08;
    canvas.drawCircle(x, y, r, soften(fill(`rgba(252,190,90,${a.toFixed(3)})`), 5));
  }
  const glow = Math.max(width, height * 0.5) * 0.62;
  canvas.drawRect(rect, radial(cx, cy, glow,
    ['rgba(245,158,11,0.34)', 'rgba(217,119,6,0.13)', 'rgba(217,119,6,0)'], [0, 0.5, 1]));
  canvas.drawRect(rect, radial(cx, cy, Math.max(width, height) * 0.72,
    ['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(10,3,0,0.6)'], [0, 0.55, 1]));
}

/** Droplets of condensation, thicker towards the base. */
function condensation(canvas: SkCanvas, shape: ContainerShape, count: number, from: number, to: number): void {
  const shade = fill('rgba(50,18,0,0.28)');
  const body = fill('rgba(255,250,235,0.16)');
  const spark = fill('rgba(255,255,255,0.75)');
  for (let i = 0; i < count; i++) {
    const y = from + (to - from) * Math.sqrt(noise(i + 300));
    const x = (noise(i + 500) * 2 - 1) * (wallAt(shape, y) - 6);
    const r = 0.7 + noise(i + 700) * noise(i + 900) * 2.6;
    canvas.drawCircle(x, y + r * 0.35, r, shade);
    canvas.drawCircle(x, y, r, body);
    canvas.drawCircle(x - r * 0.3, y - r * 0.35, r * 0.32, spark);
  }
}

function drawTumblerBack(canvas: SkCanvas, shape: ContainerShape): void {
  const hw = shape.halfWidth;
  canvas.drawPath(outline(shape.outer), linear(-hw, 0, hw, 0,
    ['rgba(255,244,220,0.13)', 'rgba(255,244,220,0.04)', 'rgba(255,244,220,0.10)'], [0, 0.45, 1]));
  canvas.drawPath(oval(0, 0, shape.outer[2] - 1, 8), stroke('rgba(255,248,230,0.32)', 1.6));
}

function drawTumblerFront(canvas: SkCanvas, shape: ContainerShape): void {
  const { height } = shape;
  const isMug = shape.type === 'mug';
  const topW = shape.outer[2];
  const o = shape.outer;
  const baseW = wallAt(shape, height - 20);

  if (isMug) {
    const handle = Skia.Path.Make();
    handle.moveTo(topW - 3, 44);
    handle.cubicTo(topW + 62, 34, topW + 62, 210, topW - 3, 200);
    canvas.drawPath(handle, stroke('rgba(255,240,214,0.13)', 21));
    canvas.drawPath(handle, stroke('rgba(255,250,238,0.12)', 13));
    canvas.save();
    canvas.translate(-3, -4);
    canvas.drawPath(handle, soften(stroke('rgba(255,255,255,0.45)', 3), 1.2));
    canvas.restore();
    const rim = Skia.Path.Make();
    rim.moveTo(topW + 1, 34);
    rim.cubicTo(topW + 76, 20, topW + 76, 224, topW + 1, 210);
    canvas.drawPath(rim, stroke('rgba(255,250,235,0.34)', 1.3));
  }

  // Thickness of the glass: everything between the outside and the cavity.
  const wall = outline(o);
  wall.addPath(outline(shape.cavity));
  wall.setFillType(FillType.EvenOdd);
  canvas.drawPath(wall, linear(-topW, 0, topW, 0,
    ['rgba(255,250,235,0.36)', 'rgba(255,244,220,0.10)', 'rgba(255,244,220,0.07)', 'rgba(255,250,235,0.28)'],
    [0, 0.2, 0.75, 1]));
  // The heavy base bends light into bright bands.
  let floor = 0;
  for (let i = 1; i < shape.cavity.length; i += 2) floor = Math.max(floor, shape.cavity[i]);
  canvas.save();
  canvas.clipPath(outline(o), ClipOp.Intersect, true);
  canvas.drawPath(oval(0, floor + 4, baseW * 0.86, 4.5), soften(fill('rgba(255,250,232,0.38)'), 2));
  canvas.drawPath(oval(-baseW * 0.35, height - 8, baseW * 0.34, 2.6), soften(fill('rgba(255,255,255,0.5)'), 1.6));
  canvas.drawPath(oval(baseW * 0.45, height - 7, baseW * 0.24, 2), soften(fill('rgba(255,236,190,0.4)'), 1.4));

  if (isMug) {
    // Moulded panels.
    for (let i = -1; i <= 1; i++) {
      const w = i === 0 ? 42 : 34;
      const r = Skia.RRectXY(Skia.XYWHRect(i * 52 - w / 2, 46, w, 172), 15, 15);
      canvas.drawRRect(r, stroke('rgba(120,60,10,0.20)', 2.4));
      canvas.save();
      canvas.translate(-1.3, -1.3);
      canvas.drawRRect(r, stroke('rgba(255,252,240,0.26)', 1.2));
      canvas.restore();
    }
    // Straight from the freezer.
    canvas.drawPath(outline(o), linear(0, 0, 0, height,
      ['rgba(240,248,255,0.24)', 'rgba(240,248,255,0.05)', 'rgba(240,248,255,0.03)', 'rgba(240,248,255,0.17)'],
      [0, 0.3, 0.7, 1]));
    const speck = fill('rgba(255,255,255,0.42)');
    for (let i = 0; i < 170; i++) {
      const edge = noise(i + 60);
      const y = (noise(i + 10) < 0.6 ? edge * edge * 90 : height - edge * edge * 60);
      canvas.drawCircle((noise(i + 210) * 2 - 1) * (topW - 3), y, 0.4 + noise(i + 410) * 0.9, speck);
    }
  }

  // Window reflections: one bright, one faint, following the wall.
  const streak = Skia.Path.Make();
  streak.moveTo(-topW + 13, 20);
  streak.lineTo(-topW + 24, 20);
  streak.lineTo(-baseW + 19, height * 0.76);
  streak.lineTo(-baseW + 13, height * 0.76);
  streak.close();
  canvas.drawPath(streak, soften(linear(0, 0, 0, height,
    ['rgba(255,255,255,0.62)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0.02)'], [0, 0.45, 0.8]), 1.6));
  const faint = Skia.Path.Make();
  faint.moveTo(topW - 14, 30);
  faint.lineTo(baseW - 11, height * 0.82);
  canvas.drawPath(faint, soften(stroke('rgba(255,255,255,0.30)', 3), 1.5));
  canvas.restore();

  condensation(canvas, shape, isMug ? 26 : 46, height * 0.3, height - 34);
  canvas.drawPath(outline(o), stroke('rgba(255,250,235,0.30)', 1.4));
  // Rolled rim, nearest edge brightest.
  const rim = Skia.Path.Make();
  rim.addArc(Skia.XYWHRect(-topW + 1, -8, topW * 2 - 2, 16), 0, 180);
  canvas.drawPath(rim, stroke('rgba(255,252,242,0.62)', 2.6));
}

function drawBottleBack(canvas: SkCanvas, shape: ContainerShape): void {
  canvas.drawPath(outline(shape.outer), linear(-54, 0, 54, 0,
    ['rgba(74,30,4,0.95)', 'rgba(146,74,14,0.62)', 'rgba(120,56,8,0.66)', 'rgba(58,22,2,0.95)'],
    [0, 0.35, 0.7, 1]));
}

function drawBottleFront(canvas: SkCanvas, shape: ContainerShape): void {
  const body = outline(shape.outer);
  canvas.drawPath(body, linear(-54, 0, 54, 0,
    ['rgba(48,17,1,0.62)', 'rgba(100,44,4,0.10)', 'rgba(80,34,3,0.14)', 'rgba(40,14,0,0.66)'],
    [0, 0.3, 0.68, 1]));
  canvas.save();
  canvas.clipPath(body, ClipOp.Intersect, true);

  // Paper label.
  const label = Skia.RRectXY(Skia.XYWHRect(-42, 216, 84, 104), 7, 7);
  canvas.drawRRect(label, soften(fill('rgba(20,6,0,0.55)'), 3));
  canvas.drawRRect(label, linear(-42, 0, 42, 0, ['#D8BD84', '#FBF0CF', '#F3E2B4', '#BE9D62'], [0, 0.35, 0.65, 1]));
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-38, 220, 76, 96), 4, 4), stroke('rgba(120,53,15,0.75)', 1.1));
  canvas.drawRect(Skia.XYWHRect(-38, 252, 76, 27), linear(-38, 0, 38, 0, ['#5A2206', '#8A3C0B', '#5A2206'], [0, 0.45, 1]));
  lettering(canvas, "O'CLOCK", 260.5, 10, 1.5, '#FCD34D', 1.6);
  lettering(canvas, 'LAGER', 293, 9, 3, '#5A2206', 1.2);
  // A little hop cone above the name.
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k <= 2 - row; k++) {
      canvas.drawPath(oval((k - (2 - row) / 2) * 5.6, 230 + row * 4.6, 3.6, 3.4), fill(row % 2 ? '#8A5A12' : '#A66D17'));
    }
  }

  const gleam = Skia.Path.Make();
  gleam.moveTo(-9, 20);
  gleam.lineTo(-11, 88);
  gleam.cubicTo(-14, 122, -43, 134, -45, 178);
  gleam.lineTo(-45, 338);
  canvas.drawPath(gleam, soften(stroke('rgba(255,240,205,0.55)', 4.2), 1.5));
  const edge = Skia.Path.Make();
  edge.moveTo(11, 24);
  edge.lineTo(13.5, 88);
  edge.cubicTo(18, 122, 45, 136, 47.5, 178);
  edge.lineTo(47.5, 346);
  canvas.drawPath(edge, soften(stroke('rgba(255,190,90,0.30)', 2.4), 1.2));
  canvas.restore();

  condensation(canvas, shape, 40, 100, 360);
  canvas.drawPath(body, stroke('rgba(255,214,140,0.28)', 1.2));
  // Lip and collar.
  const lip = linear(-18, 0, 18, 0,
    ['rgba(60,22,2,0.95)', 'rgba(190,110,36,0.9)', 'rgba(110,50,8,0.9)', 'rgba(50,18,1,0.95)'], [0, 0.3, 0.7, 1]);
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-16.5, -1, 33, 9), 4, 4), lip);
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-17.5, 11, 35, 6), 3, 3), lip);
  canvas.drawLine(-11, 2, -3, 2, stroke('rgba(255,236,200,0.7)', 1.6));
}

function drawCap(canvas: SkCanvas): void {
  const cap = Skia.Path.Make();
  cap.moveTo(-15, -6);
  cap.quadTo(-14, -12, -8, -12.5);
  cap.lineTo(8, -12.5);
  cap.quadTo(14, -12, 15, -6);
  cap.lineTo(18, 3);
  for (let i = 0; i < 9; i++) cap.lineTo(18 - (i + 0.5) * 4, i % 2 ? 3 : 5.5);
  cap.lineTo(-18, 3);
  cap.close();
  canvas.drawPath(cap, linear(-18, 0, 18, 0, ['#7A3A08', '#FCD34D', '#D97706', '#7A3A08'], [0, 0.32, 0.65, 1]));
  for (let i = -3; i <= 3; i++) {
    canvas.drawLine(i * 4.1, -5, i * 4.9, 3, stroke('rgba(69,26,3,0.35)', 1));
  }
  canvas.drawLine(-9, -9.5, 0, -9.5, stroke('rgba(255,255,255,0.6)', 1.6));
}

function drawCan(canvas: SkCanvas, shape: ContainerShape): void {
  const metal = ['#6F6A64', '#EDEAE4', '#B9B4AC', '#F4F2EE', '#8A857D', '#4F4A45'];
  const stops = [0, 0.16, 0.34, 0.5, 0.82, 1];
  const body = outline(shape.outer);
  canvas.drawPath(body, linear(-66, 0, 66, 0, metal, stops));
  canvas.save();
  canvas.clipPath(body, ClipOp.Intersect, true);
  const wrap = Skia.XYWHRect(-66, 44, 132, 206);
  canvas.drawRect(wrap, linear(-66, 0, 66, 0,
    ['#2C0F01', '#7A330A', '#5E2406', '#8A3F10', '#451A03', '#210A00'], stops));
  for (let i = 0; i < 2; i++) {
    const y = i === 0 ? 44 : 241;
    canvas.drawRect(Skia.XYWHRect(-66, y, 132, 9), linear(-66, 0, 66, 0,
      ['#8A4B06', '#FDE08A', '#E39412', '#FCD34D', '#B45309', '#6B3503'], stops));
  }
  const badge = oval(0, 146, 47, 56);
  canvas.drawPath(badge, radial(-10, 126, 78, ['#FCD34D', '#F59E0B', '#B45309'], [0, 0.5, 1]));
  canvas.drawPath(badge, stroke('#FDE9B0', 1.8));
  canvas.drawPath(oval(0, 146, 42, 51), stroke('rgba(69,26,3,0.6)', 1));
  lettering(canvas, "O'CLOCK", 131, 12.5, 1.4, '#451A03', 2.3);
  lettering(canvas, 'COLD ONE', 156, 7, 1.7, '#5A2206', 1.2);
  canvas.drawLine(-20, 176, 20, 176, stroke('rgba(69,26,3,0.6)', 1));
  // Cylinder shading and reflections over the print.
  canvas.drawRect(Skia.XYWHRect(-46, 10, 9, 262), soften(fill('rgba(255,255,255,0.34)'), 3));
  canvas.drawRect(Skia.XYWHRect(30, 10, 5, 262), soften(fill('rgba(255,255,255,0.12)'), 3));
  canvas.drawRect(Skia.XYWHRect(-66, 0, 132, 292), linear(-66, 0, 66, 0,
    ['rgba(15,4,0,0.5)', 'rgba(15,4,0,0)', 'rgba(15,4,0,0)', 'rgba(15,4,0,0.55)'], [0, 0.2, 0.72, 1]));
  canvas.drawLine(-60, 29, 60, 29, stroke('rgba(60,40,20,0.35)', 1.4));
  canvas.restore();
  condensation(canvas, shape, 60, 40, 262);
  const lid = Skia.RRectXY(Skia.XYWHRect(-56, -4, 112, 8), 3.5, 3.5);
  canvas.drawRRect(lid, linear(-56, 0, 56, 0, metal, stops));
  canvas.drawLine(-48, -2, 40, -2, stroke('rgba(255,255,255,0.6)', 1.2));
}

function record(width: number, height: number, draw: (canvas: SkCanvas) => void): SkPicture {
  const recorder = Skia.PictureRecorder();
  draw(recorder.beginRecording(Skia.XYWHRect(-width, -height, width * 2, height * 2)));
  return recorder.finishRecordingAsPicture();
}

export function createArt(shape: ContainerShape, stage: Stage): Art {
  const isGlass = shape.type === 'pint' || shape.type === 'mug';
  const w = shape.cavity[2] + 4;
  const hw = isGlass ? w : 54;


  // Lacing: the ragged rings that foam leaves behind on the glass.
  const lacing = Skia.Path.Make();
  if (isGlass) {
    for (let i = 0; i < 90; i++) {
      const ring = Math.floor(noise(i + 7) * 7);
      const y = 24 + ring * 27 + (noise(i + 77) - 0.5) * 11;
      const x = (noise(i + 177) * 2 - 1) * (wallAt(shape, y) - 9);
      const r = 1.2 + noise(i + 277) * 4.5;
      lacing.addOval(Skia.XYWHRect(x - r * 1.7, y - r * 0.5, r * 3.4, r));
    }
  }

  const foamDots: number[] = [];
  for (let i = 0; i < 64; i++) foamDots.push(noise(i + 31), noise(i + 131), 0.7 + noise(i + 231) * noise(i + 331) * 3.4);

  const beer = linear(-hw, 0, hw, 0,
    ['#7E3405', '#BE620A', '#F09A16', '#FBB731', '#EE9615', '#B75C08', '#742E04'],
    [0, 0.1, 0.3, 0.46, 0.66, 0.9, 1]);
  const noop = (): void => {};
  return {
    lacing, foamDots,
    cavity: outline(shape.cavity),
    path: Skia.Path.Make(),
    baseGlow: isGlass ? oval(0, shape.height - 14, wallAt(shape, shape.height - 20) * 0.92, 11) : Skia.Path.Make(),
    backdrop: record(stage.width, stage.height, (canvas) => drawBackdrop(canvas, stage)),
    back: record(200, 500, isGlass
      ? (canvas) => drawTumblerBack(canvas, shape)
      : shape.type === 'bottle' ? (canvas) => drawBottleBack(canvas, shape) : noop),
    front: record(200, 500, isGlass
      ? (canvas) => drawTumblerFront(canvas, shape)
      : shape.type === 'bottle' ? (canvas) => drawBottleFront(canvas, shape) : (canvas) => drawCan(canvas, shape)),
    cap: record(60, 60, drawCap),
    paints: {
      film: stroke('rgba(236,150,24,0.9)', 7),
      beer,
      beerDepth: linear(0, 0, 0, shape.height,
        ['rgba(255,214,110,0.30)', 'rgba(255,190,70,0)', 'rgba(120,48,2,0.42)'], [0, 0.4, 1]),
      underFoam: soften(stroke('rgba(255,222,130,0.62)', 9), 5),
      surface: fill('rgba(255,205,96,0.92)'),
      surfaceEdge: stroke('rgba(255,244,208,0.75)', 1.4),
      foam: fill('#F4E2B8'),
      foamShade: soften(stroke('rgba(206,142,58,0.55)', 9), 4),
      foamTop: fill('#FFF8E6'),
      foamDot: stroke('rgba(176,122,54,0.34)', 0.9),
      foamGlint: fill('rgba(255,255,255,0.60)'),
      fizz: fill('rgba(255,240,196,0.62)'),
      glug: fill('rgba(255,226,150,0.36)'),
      glugEdge: stroke('rgba(255,246,214,0.78)', 1.3),
      glint: fill('rgba(255,255,255,0.8)'),
      lacing: fill('rgba(255,248,226,1)'),
      baseGlow: soften(fill('rgba(245,158,11,1)'), 6),
      stream: fill('rgba(226,133,16,0.95)'),
      streamCore: soften(fill('rgba(255,196,72,0.90)'), 2.6),
      streamGlint: soften(fill('rgba(255,250,230,0.72)'), 0.9),
      dropGlint: fill('rgba(255,250,230,0.7)'),
      streamFoam: fill('rgba(255,246,222,0.88)'),
      mist: soften(fill('rgba(255,246,222,0.35)'), 5),
    },
  };
}

/**
 * Trace the liquid surface at depth `t` as one edge of a disc seen from
 * slightly above. `bend` > 0 follows the near edge, < 0 the far edge.
 */
function traceSurface(
  path: SkPath, sim: Sim, t: number, uL: number, uR: number, bend: number, rough: number,
  reverse: boolean, start: boolean,
): void {
  const { nx, ny, wave } = sim;
  for (let k = 0; k < WAVE_N; k++) {
    const i = reverse ? WAVE_N - 1 - k : k;
    const f = i / (WAVE_N - 1);
    const u = uL + (uR - uL) * f;
    const c = 2 * f - 1;
    const lump = rough * (Math.sin(f * 17 + 1.3) * 0.6 + Math.sin(f * 41 + 0.4) * 0.4);
    const d = t - wave[i] + bend * Math.sqrt(Math.max(0, 1 - c * c)) + lump;
    const x = u * ny + d * nx;
    const y = -u * nx + d * ny;
    if (start && k === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
}

function drawLiquid(canvas: SkCanvas, sim: Sim, art: Art): void {
  const { paints, path } = art;
  const { nx, ny, uL, uR, beerT } = sim;
  const total = sim.beer + sim.foam;
  const left = total / sim.capacity;
  const span = uR - uL;
  const bend = Math.min(8, span * 0.05);
  const foamy = sim.foam > 60 && sim.beerT - sim.foamT > 1.2;

  canvas.save();
  canvas.clipPath(art.cavity, ClipOp.Intersect, true);

  if (sim.phase !== PHASE_FILLING && left < 0.86) {
    paints.lacing.setAlphaf(Math.min(0.12, (0.86 - left) * 0.4));
    canvas.drawPath(art.lacing, paints.lacing);
  }

  if (sim.flowEase > 0.02) {
    // Beer still running along the lower wall to the lip (half the stroke is
    // outside the cavity, so it reads as a thin wet film).
    const wall = sim.shape.cavity;
    const n = wall.length;
    path.rewind();
    for (let i = 0; i < n / 2; i += 2) {
      const k = sim.lipSide > 0 ? 2 + i : (n - i) % n;
      if (wall[k + 1] > sim.shape.height * 0.85) break; // the wall, not the rounded base
      if (i === 0) path.moveTo(wall[k], wall[k + 1]);
      else path.lineTo(wall[k], wall[k + 1]);
    }
    paints.film.setAlphaf(0.9 * sim.flowEase);
    canvas.drawPath(path, paints.film);
  }

  if (sim.beer > 20) {
    const deep = beerT + 900;
    path.rewind();
    // Reaches slightly up under the foam so no seam can show between them.
    traceSurface(path, sim, foamy ? beerT - 2.5 : beerT, uL, uR, bend, 0, false, true);
    path.lineTo((uR + 600) * ny + beerT * nx, -(uR + 600) * nx + beerT * ny);
    path.lineTo((uR + 600) * ny + deep * nx, -(uR + 600) * nx + deep * ny);
    path.lineTo((uL - 600) * ny + deep * nx, -(uL - 600) * nx + deep * ny);
    path.lineTo((uL - 600) * ny + beerT * nx, -(uL - 600) * nx + beerT * ny);
    path.close();
    canvas.drawPath(path, paints.beer);
    canvas.drawPath(path, paints.beerDepth);

    // Carbonation.
    path.rewind();
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      if (b.r <= 4) path.addCircle(b.x, b.y, b.r);
    }
    canvas.drawPath(path, paints.fizz);
    for (let i = 0; i < sim.bubbles.length; i++) {
      const b = sim.bubbles[i];
      if (b.r <= 4) continue;
      // Air gulped in through the neck: big, flattened and wobbling.
      const q = 1 + 0.16 * Math.sin(b.phase * 1.6);
      path.rewind();
      path.addOval(Skia.XYWHRect(b.x - b.r * q, b.y - b.r / q, b.r * 2 * q, (b.r * 2) / q));
      canvas.drawPath(path, paints.glug);
      canvas.drawPath(path, paints.glugEdge);
      canvas.drawCircle(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.18, paints.glint);
    }

    // Light gathers just under the surface.
    path.rewind();
    traceSurface(path, sim, beerT + 5, uL - 4, uR + 4, bend, 0, false, true);
    canvas.drawPath(path, paints.underFoam);
  }

  if (foamy) {
    const { foamT, fL, fR } = sim;
    path.rewind();
    traceSurface(path, sim, foamT, fL - 1, fR + 1, -bend, 0.7, false, true);
    traceSurface(path, sim, beerT, uL - 1, uR + 1, bend, 0.9, true, false);
    path.close();
    canvas.drawPath(path, paints.foam);
    canvas.save();
    canvas.clipPath(path, ClipOp.Intersect, true);
    path.rewind();
    traceSurface(path, sim, beerT + 2, uL - 2, uR + 2, bend, 0.9, false, true);
    canvas.drawPath(path, paints.foamShade);
    canvas.restore();

    // Individual bubbles in the head, coarser towards the top.
    const thick = beerT - foamT;
    const dots = art.foamDots;
    path.rewind();
    for (let i = 0; i < dots.length; i += 3) {
      const f = dots[i], v = dots[i + 1];
      const r = Math.min(dots[i + 2], thick * 0.24);
      const lo = uL + (uR - uL) * f, hi = fL + (fR - fL) * f;
      const u = hi + (lo - hi) * v;
      const c = 2 * f - 1;
      const d = foamT + thick * v - sim.wave[Math.round(f * (WAVE_N - 1))] + bend * Math.sqrt(Math.max(0, 1 - c * c)) * 0.9;
      path.addCircle(u * ny + d * nx, -u * nx + d * ny, r);
    }
    canvas.drawPath(path, paints.foamDot);

    path.rewind();
    traceSurface(path, sim, foamT, fL, fR, -bend, 0.7, false, true);
    traceSurface(path, sim, foamT, fL, fR, bend * 0.8, 0.7, true, false);
    path.close();
    canvas.drawPath(path, paints.foamTop);
  } else if (sim.beer > 20) {
    path.rewind();
    traceSurface(path, sim, beerT, uL, uR, -bend, 0, false, true);
    traceSurface(path, sim, beerT, uL, uR, bend, 0, true, false);
    path.close();
    canvas.drawPath(path, paints.surface);
    canvas.drawPath(path, paints.surfaceEdge);
  }
  canvas.restore();
}

function drawTap(canvas: SkCanvas, sim: Sim, art: Art): void {
  if (sim.phase !== PHASE_FILLING || sim.shape.sealed || sim.tapHead <= 0) return;
  const { paints, path } = art;
  const { nx, ny } = sim;
  const reach = sim.halfH + sim.shape.height;
  const u = (sim.fL + sim.fR) / 2;
  const land = sim.foamT + 2;
  const from = land - reach * (1 - sim.tapTail);
  const to = land - reach * (1 - sim.tapHead);
  if (to - from < 2) return;
  const widths = [8, 3.6, 1.3];
  const offsets = [0, -0.6, -3.6];
  const layers = [paints.stream, paints.streamCore, paints.streamGlint];
  for (let layer = 0; layer < 3; layer++) {
    path.rewind();
    const steps = 22;
    for (let k = 0; k < steps * 2; k++) {
      const down = k < steps;
      const f = (down ? k : steps * 2 - 1 - k) / (steps - 1);
      const d = from + (to - from) * f;
      // Thins as it falls, with a shiver running down it.
      const w = widths[layer] * (1.18 - 0.3 * f + 0.05 * Math.sin(d * 0.045 - sim.time * 26));
      const sway = Math.sin(d * 0.012 - sim.time * 7) * 1.3 * f;
      const uu = u + sway + offsets[layer] + (down ? -w : w);
      const x = uu * ny + d * nx, y = -uu * nx + d * ny;
      if (k === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.close();
    canvas.drawPath(path, layers[layer]);
  }
  if (sim.tapHead >= 1 && sim.tapTail < 0.9) {
    // The dimple it punches in the foam.
    const x = u * ny + land * nx, y = -u * nx + land * ny;
    path.rewind();
    path.addOval(Skia.XYWHRect(x - 17, y - 4, 34, 8));
    canvas.drawPath(path, paints.streamFoam);
  }
}

function slugWidth(sim: Sim, slugs: Slug[], i: number, from: number, to: number): number {
  const s = slugs[i];
  const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
  let w = s.w0 * Math.sqrt(s.v0 / Math.max(v, s.v0));
  // Surface tension: ripples grow along the jet as it thins.
  const grow = Math.min(1, s.age * 2.4);
  const born = sim.time - s.age;
  w *= 1 + grow * (0.10 * Math.sin(born * 23 + s.age * 9) + 0.07 * Math.sin(born * 57 - s.age * 14));
  // Free ends pinch to a point; the end at the lip stays full width.
  const tail = to === slugs.length && s.age < 0.05 ? 99 : to - 1 - i;
  const nose = i - from;
  return w * Math.min(1, (nose + 0.35) / 3.5, (tail + 0.35) / 3.5);
}

/** Continue `path` smoothly through points, using them as curve controls. */
function curveThrough(path: SkPath, pts: number[]): void {
  const n = pts.length;
  for (let i = 2; i < n - 2; i += 2) {
    path.quadTo(pts[i], pts[i + 1], (pts[i] + pts[i + 2]) / 2, (pts[i + 1] + pts[i + 3]) / 2);
  }
  path.lineTo(pts[n - 2], pts[n - 1]);
}

/**
 * Outline one unbroken run of stream, `share` of its full width. While beer is
 * flowing the run is rooted in the glass: it starts as the slab of liquid
 * standing between the lip and the point where the surface meets the mouth.
 */
function traceRibbon(
  path: SkPath, sim: Sim, from: number, to: number, share: number, shift: number, foam: boolean, root: number[],
): void {
  const { slugs } = sim;
  const n = to - from;
  // p·up < 0 when flowing right, > 0 when flowing left.
  const up = -sim.lipSide;
  const near: number[] = [];
  const far: number[] = [];
  for (let i = from; i < to; i++) {
    const s = slugs[i];
    const v = Math.max(1, Math.sqrt(s.vx * s.vx + s.vy * s.vy));
    const px = -s.vy / v, py = s.vx / v;
    const w = slugWidth(sim, slugs, i, from, to);
    const part = foam ? Math.min(0.75, s.foam) : share;
    const half = (w / 2) * part;
    // Foam floats, so it rides the upper edge of the stream.
    const off = foam ? up * (w / 2 - half) : w * shift;
    near.push(s.x + px * (off - up * half), s.y + py * (off - up * half));
    far.push(s.x + px * (off + up * half), s.y + py * (off + up * half));
  }
  path.moveTo(near[0], near[1]);
  curveThrough(path, near);
  if (root.length && to === slugs.length && slugs[to - 1].age < 0.05) {
    const [ax, ay, bx, by, ix, iy] = root;
    const part = foam ? Math.min(0.75, slugs[to - 1].foam) : share;
    const mid = foam ? 1 - part / 2 : 0.5 + shift * up;
    const lo = mid - part / 2, hi = mid + part / 2;
    path.lineTo(ax + (bx - ax) * lo, ay + (by - ay) * lo);
    // Feather back into the beer behind the rim.
    path.quadTo(ax + (bx - ax) * mid + ix, ay + (by - ay) * mid + iy, ax + (bx - ax) * hi, ay + (by - ay) * hi);
  }
  const back: number[] = [];
  for (let k = n - 1; k >= 0; k--) back.push(far[k * 2], far[k * 2 + 1]);
  path.lineTo(back[0], back[1]);
  curveThrough(path, back);
  path.close();
}

/** Screen positions of the lip, the surface at the mouth, and "inwards". */
function streamRoot(sim: Sim): number[] {
  const { shape, nx, lipSide } = sim;
  if (sim.flowRate <= 0 || Math.abs(nx) < 0.05) return [];
  const lip = shape.mouth * lipSide;
  const deepest = lip - lipSide * Math.min(shape.opening, 2 * shape.mouth);
  const ripple = sim.wave[lipSide > 0 ? WAVE_N - 1 : 0];
  let x = (Math.min(sim.foamT, sim.beerT) - ripple) / nx;
  x = lipSide > 0 ? Math.max(deepest, Math.min(lip - 2, x)) : Math.min(deepest, Math.max(lip + 2, x));
  const a = toScreen(sim, lip, 0);
  const b = toScreen(sim, x, 0);
  const c = Math.cos(sim.alpha), s = Math.sin(sim.alpha);
  const back = Math.min(16, Math.abs(lip - x) * 0.6);
  return [a[0], a[1], b[0], b[1], -s * back, c * back];
}

function drawStream(canvas: SkCanvas, sim: Sim, art: Art): void {
  const { paints, path } = art;
  const { slugs, drops } = sim;
  const layers = [paints.stream, paints.streamCore, paints.streamGlint, paints.streamFoam];
  const share = [1, 0.56, 0.13, 1];
  const shift = [0, -0.04 * sim.lipSide, -0.24 * sim.lipSide, 0];
  const root = streamRoot(sim);
  if (drops.length) {
    for (let pass = 0; pass < 2; pass++) {
      path.rewind();
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        if ((d.foam > 0.5 ? 1 : 0) !== pass) continue;
        path.addCircle(d.x, d.y, d.r);
        // A short tail behind it, so it reads as falling.
        path.addCircle(d.x - d.vx * 0.0045, d.y - d.vy * 0.0045, d.r * 0.62);
      }
      canvas.drawPath(path, pass ? paints.streamFoam : paints.stream);
    }
    path.rewind();
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (d.r > 1.3) path.addCircle(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.3);
    }
    canvas.drawPath(path, paints.dropGlint);
  }
  if (slugs.length > 2) {
    for (let layer = 0; layer < 4; layer++) {
      path.rewind();
      let from = 0;
      for (let i = 1; i <= slugs.length; i++) {
        if (i === slugs.length || slugs[i].gap) {
          if (i - from > 2) traceRibbon(path, sim, from, i, share[layer], shift[layer], layer === 3, root);
          from = i;
        }
      }
      canvas.drawPath(path, layers[layer]);
    }
  }
}

export function drawFrame(canvas: SkCanvas, sim: Sim, art: Art, stage: Stage): void {
  const { shape } = sim;
  canvas.drawPicture(art.backdrop);
  canvas.save();
  canvas.translate(stage.cx, stage.cy);
  canvas.scale(stage.scale, stage.scale);

  canvas.save();
  canvas.rotate((sim.alpha * 180) / Math.PI, 0, 0);
  canvas.translate(0, -shape.height / 2);
  canvas.drawPicture(art.back);
  if (shape.type !== 'can') {
    drawLiquid(canvas, sim, art);
    if (!shape.sealed) {
      art.paints.baseGlow.setAlphaf(0.5 * Math.min(1, (sim.beer / sim.capacity) * 2.5));
      canvas.drawPath(art.baseGlow, art.paints.baseGlow);
    }
    drawTap(canvas, sim, art);
  }
  canvas.drawPicture(art.front);
  if (shape.sealed && sim.phase !== PHASE_FILLING && sim.time < 1.4) {
    // Psst.
    const t = Math.max(0, sim.time - 0.55) / 0.85;
    art.paints.mist.setAlphaf(0.34 * (1 - t));
    for (let i = 0; i < 6; i++) {
      canvas.drawCircle((i - 2.5) * (5 + t * 13), -10 - t * (40 + (i % 3) * 22), 5 + t * 15, art.paints.mist);
    }
  }
  if (shape.type === 'bottle' && sim.phase === PHASE_FILLING) canvas.drawPicture(art.cap);
  canvas.restore();

  drawStream(canvas, sim, art);
  if (sim.cap) {
    canvas.save();
    canvas.translate(sim.cap.x, sim.cap.y);
    canvas.rotate((sim.cap.rot * 180) / Math.PI, 0, 0);
    canvas.drawPicture(art.cap);
    canvas.restore();
  }
  canvas.restore();
}

export function recordFrame(sim: Sim, art: Art, stage: Stage): SkPicture {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, stage.width, stage.height));
  drawFrame(canvas, sim, art, stage);
  return recorder.finishRecordingAsPicture();
}

export type { Art };
