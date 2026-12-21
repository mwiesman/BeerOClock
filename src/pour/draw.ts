'worklet';

/**
 * Small Skia helpers shared by every pour style. They run on the UI thread, so
 * helpers must be declared above their callers and may only call worklets.
 */
import {
  BlurStyle, PaintStyle, Skia, StrokeCap, StrokeJoin, TileMode,
} from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath, SkPicture } from '@shopify/react-native-skia';
import { Sim, Slug, toScreen, WAVE_N } from './simulation';

/** Where the vessel sits on screen. */
export interface Stage {
  width: number;
  height: number;
  /** The middle of the vessel, and how many px one unit is. */
  cx: number;
  cy: number;
  scale: number;
}

export function fill(color: string): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
}

export function stroke(color: string, width: number): SkPaint {
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  p.setStrokeJoin(StrokeJoin.Round);
  return p;
}

export function soften(p: SkPaint, sigma: number): SkPaint {
  p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, true));
  return p;
}

export function linear(x0: number, y0: number, x1: number, y1: number, colors: string[], stops: number[]): SkPaint {
  const p = fill('white');
  p.setDither(true); // no banding across the big soft gradients
  p.setShader(Skia.Shader.MakeLinearGradient(
    Skia.Point(x0, y0), Skia.Point(x1, y1), colors.map((c) => Skia.Color(c)), stops, TileMode.Clamp,
  ));
  return p;
}

export function radial(x: number, y: number, r: number, colors: string[], stops: number[]): SkPaint {
  const p = fill('white');
  p.setDither(true); // no banding across the big soft gradients
  p.setShader(Skia.Shader.MakeRadialGradient(
    Skia.Point(x, y), r, colors.map((c) => Skia.Color(c)), stops, TileMode.Clamp,
  ));
  return p;
}

export function outline(points: number[]): SkPath {
  const path = Skia.Path.Make();
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
  path.close();
  return path;
}

export function oval(x: number, y: number, rx: number, ry: number): SkPath {
  const path = Skia.Path.Make();
  path.addOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2));
  return path;
}

/** Repeatable noise in 0…1. */
export function noise(i: number): number {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}

export function record(width: number, height: number, draw: (canvas: SkCanvas) => void): SkPicture {
  const recorder = Skia.PictureRecorder();
  draw(recorder.beginRecording(Skia.XYWHRect(-width, -height, width * 2, height * 2)));
  return recorder.finishRecordingAsPicture();
}

/** How wide the stream is at slug `i`, in a run of them; `min` keeps chunky styles legible. */
export function slugWidth(sim: Sim, slugs: Slug[], i: number, from: number, to: number, min: number): number {
  const s = slugs[i];
  const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
  let w = s.w0 * Math.sqrt(s.v0 / Math.max(v, s.v0));
  // Surface tension: ripples grow along the jet as it thins.
  const grow = Math.min(1, s.age * 2.4);
  const born = sim.time - s.age;
  w *= 1 + grow * (0.10 * Math.sin(born * 23 + s.age * 9) + 0.07 * Math.sin(born * 57 - s.age * 14));
  w = Math.max(w, min);
  // Free ends pinch to a point; the end at the lip stays full width.
  const tail = to === slugs.length && s.age < 0.05 ? 99 : to - 1 - i;
  const nose = i - from;
  return w * Math.min(1, (nose + 0.35) / 3.5, (tail + 0.35) / 3.5);
}

/** Screen positions of the lip, the surface at the mouth, and "inwards". */
export function streamRoot(sim: Sim): number[] {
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
