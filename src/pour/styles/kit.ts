'worklet';

/**
 * Shared by the illustrated pour styles: reads the simulation as plain flat
 * outlines ([x0, y0, x1, y1, …]) that each style can ink however it likes.
 * Worklets: declare helpers above their callers.
 */
import { Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkPaint, SkPath } from '@shopify/react-native-skia';
import type { ContainerShape } from '../containers';
import { slugWidth, streamRoot } from '../draw';
import { PHASE_FILLING, Sim, toScreen, WAVE_N } from '../simulation';

export const TAU = Math.PI * 2;

/** Add a flat outline to a path. */
export function trace(path: SkPath, pts: number[], close: boolean): void {
  if (pts.length < 4) return;
  path.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
  if (close) path.close();
}

export function shapePath(pts: number[], close: boolean): SkPath {
  const path = Skia.Path.Make();
  trace(path, pts, close);
  return path;
}

/** Draw one outline, reusing a scratch path. */
export function ink(canvas: SkCanvas, scratch: SkPath, pts: number[], close: boolean, paint: SkPaint): void {
  scratch.rewind();
  trace(scratch, pts, close);
  canvas.drawPath(scratch, paint);
}

/** The outside of the vessel from right lip, round the base, to left lip. */
export function openOutline(shape: ContainerShape): number[] {
  return shape.outer.slice(2).concat(shape.outer[0], shape.outer[1]);
}

/** The inside, plus the air above the mouth so a head can stand proud of it. */
export function roomyCavity(shape: ContainerShape): number[] {
  const m = shape.mouth;
  return [-m, 0, -m - 30, -90, m + 30, -90].concat(shape.cavity.slice(2));
}

export function mugHandle(): SkPath {
  const path = Skia.Path.Make();
  path.moveTo(84, 58);
  path.cubicTo(146, 44, 146, 214, 84, 196);
  return path;
}

/** Move into the vessel's own frame. Pair with canvas.restore(). */
export function enterVessel(canvas: SkCanvas, sim: Sim): void {
  canvas.save();
  canvas.rotate((sim.alpha * 180) / Math.PI, 0, 0);
  canvas.translate(0, -sim.shape.height / 2);
}

/** A level line through the beer at depth t. `calm` scales the ripples on it. */
export function levelLine(sim: Sim, t: number, uL: number, uR: number, calm: number, reverse: boolean): number[] {
  const { nx, ny, wave } = sim;
  const out: number[] = [];
  for (let k = 0; k < WAVE_N; k++) {
    const i = reverse ? WAVE_N - 1 - k : k;
    const u = uL + ((uR - uL) * i) / (WAVE_N - 1);
    const d = t - wave[i] * calm;
    out.push(u * ny + d * nx, -u * nx + d * ny);
  }
  return out;
}

/** Everything below the surface; clip it to the cavity. */
export function beerOutline(sim: Sim): number[] {
  const { nx, ny, beerT } = sim;
  const out = levelLine(sim, beerT, sim.uL, sim.uR, 1, false);
  const a = sim.uR + 600, b = sim.uL - 600, deep = beerT + 900;
  out.push(a * ny + beerT * nx, -a * nx + beerT * ny, a * ny + deep * nx, -a * nx + deep * ny);
  out.push(b * ny + deep * nx, -b * nx + deep * ny, b * ny + beerT * nx, -b * nx + beerT * ny);
  return out;
}

export function hasFoam(sim: Sim): boolean {
  return sim.foam > 60 && sim.beerT - sim.foamT > 1.2;
}

export function foamOutline(sim: Sim): number[] {
  return levelLine(sim, sim.foamT, sim.fL - 1, sim.fR + 1, 1, false)
    .concat(levelLine(sim, sim.beerT, sim.uL - 1, sim.uR + 1, 1, true));
}

/** Centre line of the beer falling from the tap; empty when it is off. */
export function tapLine(sim: Sim): number[] {
  if (sim.phase !== PHASE_FILLING || sim.shape.sealed || sim.tapHead <= 0) return [];
  const { nx, ny } = sim;
  const reach = sim.halfH + sim.shape.height;
  const u = (sim.fL + sim.fR) / 2;
  const land = sim.foamT + 2;
  const from = land - reach * (1 - sim.tapTail);
  const to = land - reach * (1 - sim.tapHead);
  const out: number[] = [];
  if (to - from < 2) return out;
  for (let i = 0; i < 14; i++) {
    const uu = u + Math.sin(i * 0.5 - sim.time * 9) * 0.9;
    const d = from + ((to - from) * i) / 13;
    out.push(uu * ny + d * nx, -uu * nx + d * ny);
  }
  return out;
}

export interface Ribbon { a: number[]; b: number[]; mid: number[]; body: number[] }

/** Each unbroken piece of stream, tip to lip, rooted in the beer at the mouth. */
export function ribbons(sim: Sim, min: number): Ribbon[] {
  const { slugs } = sim;
  const out: Ribbon[] = [];
  const root = streamRoot(sim);
  let from = 0;
  for (let i = 1; i <= slugs.length; i++) {
    if (i < slugs.length && !slugs[i].gap) continue;
    if (i - from > 2) {
      const a: number[] = [], b: number[] = [], mid: number[] = [];
      for (let k = from; k < i; k++) {
        const s = slugs[k];
        const v = Math.max(1, Math.sqrt(s.vx * s.vx + s.vy * s.vy));
        const w = slugWidth(sim, slugs, k, from, i, min) / 2;
        const px = (-s.vy / v) * w, py = (s.vx / v) * w;
        a.push(s.x + px, s.y + py);
        b.push(s.x - px, s.y - py);
        mid.push(s.x, s.y);
      }
      if (root.length && i === slugs.length && slugs[i - 1].age < 0.05) {
        const [lx, ly, sx, sy] = root;
        const lip = sim.lipSide > 0 ? a : b, top = sim.lipSide > 0 ? b : a;
        lip.push(lx, ly);
        top.push(sx, sy);
        mid.push((lx + sx) / 2, (ly + sy) / 2);
      }
      const body = a.slice();
      for (let k = b.length - 2; k >= 0; k -= 2) body.push(b[k], b[k + 1]);
      out.push({ a, b, mid, body });
    }
    from = i;
  }
  return out;
}

/** The cap or tab, wherever it is right now. Returns false if there is none to draw. */
export function enterCap(canvas: SkCanvas, sim: Sim): boolean {
  const { cap, shape } = sim;
  if (cap) {
    canvas.save();
    canvas.translate(cap.x, cap.y);
    canvas.rotate((cap.rot * 180) / Math.PI, 0, 0);
    return true;
  }
  if (shape.type !== 'bottle' || sim.phase !== PHASE_FILLING) return false;
  const [x, y] = toScreen(sim, 0, 0);
  canvas.save();
  canvas.translate(x, y);
  canvas.rotate((sim.alpha * 180) / Math.PI, 0, 0);
  return true;
}
