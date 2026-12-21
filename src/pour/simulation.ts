'worklet';

/**
 * Beer physics for the "Pour One Out" screen.
 *
 * A small 2D fluid model, stepped once per frame on the UI thread. Nothing in
 * here is scripted: the beer is a fixed area of liquid inside the vessel's
 * real cross-section, its surface is level with the actual horizon, and it
 * only leaves when that surface stands above the lip.
 *
 * Frames of reference
 *   vessel – x right, y towards the base, origin at the centre of the mouth
 *   screen – same units, origin at the centre of the vessel, y down the screen
 *
 * NOTE: every function here runs as a worklet and captures its helpers when it
 * is defined, so helpers must be declared above the functions that use them.
 */
import type { ContainerShape } from './containers';

export const PHASE_FILLING = 0;
export const PHASE_READY = 1;
export const PHASE_POURING = 2;
export const PHASE_DONE = 3;

/** Number of samples across the liquid surface. */
export const WAVE_N = 25;

const G = 2300; // gravity on free-falling beer, units/s²
const SUBSTEP = 1 / 120;
const SLOSH_FREQ = 14; // rad/s
const SLOSH_DAMPING = 0.15;
const SLOSH_COUPLING = 0.32; // how much the walls drag the beer as you turn
const FILL_DELAY = 0.35;
const FILL_TIME = 2.7;
const MAX_FILL_TILT = 0.2; // the tap keeps running, so don't let it spill early
const DREGS = 0.22; // below this share of the cavity the rest runs out along the wall
const DREGS_TILT = 1.3; // rad; how far over (~75°) before it does
const CLING = 1.7; // liquid this shallow is held back at the lip by surface tension
// Flow, as a share of the cavity per second, that keeps a stream together. It
// takes more to start one than to sustain it, so it doesn't sputter.
const STREAM_START = 0.03;
const STREAM_HOLD = 0.016;
const DRIP_STOP = 0.008; // any slower and it doesn't leave the lip at all
const EMPTY = 0.022;

export interface Slug {
  x: number; y: number; vx: number; vy: number;
  /** Launch width and speed; the jet thins as it accelerates. */
  w0: number; v0: number;
  age: number; seed: number; foam: number;
  /** True when this slug starts a new, unconnected piece of stream. */
  gap: boolean;
}
export interface Drop { x: number; y: number; vx: number; vy: number; r: number; foam: number }
export interface Bubble {
  x: number; y: number; vx: number; vy: number; r: number; phase: number; life: number;
}

export interface Sim {
  shape: ContainerShape;
  capacity: number;
  halfW: number;
  halfH: number;
  time: number;
  phase: number;
  phaseTime: number;
  acc: number;

  beer: number;
  foam: number;

  gx: number; gy: number;     // smoothed gravity, vessel frame
  sgx: number; sgy: number;   // smoothed gravity, screen frame
  alpha: number;              // rotation of the vessel on screen
  theta: number;              // angle between gravity and the vessel's axis
  rate: number;
  slosh: number; sloshV: number;

  phi: number;                // surface angle actually drawn (theta + slosh)
  nx: number; ny: number;     // unit vector pointing "down" through the beer
  beerT: number;              // depth (along n) of the beer surface
  foamT: number;              // depth of the top of the foam
  uL: number; uR: number;     // extent of the beer surface along the horizon
  fL: number; fR: number;     // extent of the foam's top surface
  wave: number[]; waveV: number[];

  lipSide: number;            // -1 left lip, 1 right lip
  head: number;               // height of liquid standing over the lip
  flowRate: number;           // units²/s leaving right now
  flowEase: number;
  glugPhase: number;
  drip: number;
  stalled: number;            // seconds spent tipped with nothing coming out

  tapHead: number; tapTail: number; // 0 (out of sight) … 1 (at the beer)

  slugs: Slug[];
  drops: Drop[];
  bubbles: Bubble[];
  fizz: number;
  agitation: number;
  seed: number;
  cap: { x: number; y: number; vx: number; vy: number; rot: number; vr: number } | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Area of the part of `poly` lying at depth >= t along (nx, ny). */
export function areaBelow(poly: number[], nx: number, ny: number, t: number): number {
  let area = 0;
  let firstX = 0, firstY = 0, prevX = 0, prevY = 0;
  let started = false;
  const n = poly.length;
  let ax = poly[n - 2], ay = poly[n - 1];
  let da = ax * nx + ay * ny - t;
  for (let i = 0; i < n; i += 2) {
    const bx = poly[i], by = poly[i + 1];
    const db = bx * nx + by * ny - t;
    if ((da < 0) !== (db < 0)) {
      const s = da / (da - db);
      const x = ax + (bx - ax) * s, y = ay + (by - ay) * s;
      if (started) area += prevX * y - x * prevY;
      else { firstX = x; firstY = y; started = true; }
      prevX = x; prevY = y;
    }
    if (db >= 0) {
      if (started) area += prevX * by - bx * prevY;
      else { firstX = bx; firstY = by; started = true; }
      prevX = bx; prevY = by;
    }
    ax = bx; ay = by; da = db;
  }
  if (started) area += prevX * firstY - firstX * prevY;
  return Math.abs(area) / 2;
}

/** Depth of a level surface that leaves exactly `area` of liquid below it. */
export function solveLevel(poly: number[], nx: number, ny: number, area: number): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const d = poly[i] * nx + poly[i + 1] * ny;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  for (let k = 0; k < 17; k++) {
    const mid = (lo + hi) / 2;
    if (areaBelow(poly, nx, ny, mid) > area) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Where the horizon at depth t meets the walls, measured along the horizon. */
export function surfaceSpan(poly: number[], nx: number, ny: number, t: number): [number, number] {
  let min = Infinity, max = -Infinity;
  const n = poly.length;
  let ax = poly[n - 2], ay = poly[n - 1];
  let da = ax * nx + ay * ny - t;
  for (let i = 0; i < n; i += 2) {
    const bx = poly[i], by = poly[i + 1];
    const db = bx * nx + by * ny - t;
    if ((da < 0) !== (db < 0)) {
      const s = da / (da - db);
      const u = (ax + (bx - ax) * s) * ny - (ay + (by - ay) * s) * nx;
      if (u < min) min = u;
      if (u > max) max = u;
    }
    ax = bx; ay = by; da = db;
  }
  return min > max ? [0, 0] : [min, max];
}

function insidePoly(poly: number[], x: number, y: number): boolean {
  let inside = false;
  const n = poly.length;
  let jx = poly[n - 2], jy = poly[n - 1];
  for (let i = 0; i < n; i += 2) {
    const ix = poly[i], iy = poly[i + 1];
    if ((iy > y) !== (jy > y) && x < ((jx - ix) * (y - iy)) / (jy - iy) + ix) inside = !inside;
    jx = ix; jy = iy;
  }
  return inside;
}

/** Small deterministic random source, so runs are repeatable in tests. */
function rand(sim: Sim): number {
  sim.seed = (sim.seed * 16807) % 2147483647;
  return sim.seed / 2147483647;
}

export function createSim(shape: ContainerShape, halfW: number, halfH: number, seed: number): Sim {
  const capacity = areaBelow(shape.cavity, 0, 1, -1);
  const zeros: number[] = [];
  const zerosV: number[] = [];
  for (let i = 0; i < WAVE_N; i++) { zeros.push(0); zerosV.push(0); }
  return {
    shape, capacity, halfW, halfH,
    time: 0, phase: PHASE_FILLING, phaseTime: 0, acc: 0,
    beer: shape.sealed ? shape.beerFill * capacity : 0,
    foam: shape.sealed ? shape.foamFill * capacity : 0,
    gx: 0, gy: 1, sgx: 0, sgy: 1, alpha: 0,
    theta: 0, rate: 0, slosh: 0, sloshV: 0,
    phi: 0, nx: 0, ny: 1, beerT: shape.height, foamT: shape.height,
    uL: 0, uR: 0, fL: 0, fR: 0,
    wave: zeros, waveV: zerosV,
    lipSide: 1, head: 0, flowRate: 0, flowEase: 0, glugPhase: 0, drip: 0, stalled: 0,
    tapHead: 0, tapTail: 0,
    slugs: [], drops: [], bubbles: [],
    fizz: 2.5, agitation: 0, seed: Math.max(1, Math.floor(seed) % 2147483646),
    cap: null,
  };
}

function setPhase(sim: Sim, phase: number): void {
  if (sim.phase === phase) return;
  sim.phase = phase;
  sim.phaseTime = 0;
}

/** Push the surface down (or up) around a point, s = 0…1 across the glass. */
function disturb(sim: Sim, s: number, width: number, velocity: number): void {
  for (let i = 0; i < WAVE_N; i++) {
    const d = (i / (WAVE_N - 1) - s) / width;
    sim.waveV[i] += velocity * Math.exp(-d * d);
  }
}

/** Somebody tapped the glass: shiver the surface and shake some bubbles loose. */
export function knock(sim: Sim): void {
  disturb(sim, 0.25 + rand(sim) * 0.5, 0.12, sim.beer > 20 ? 70 : 0);
  sim.agitation = Math.min(1, sim.agitation + 0.5);
}

function stepWaves(sim: Sim, dt: number): void {
  const { wave, waveV } = sim;
  const span = Math.max(12, sim.uR - sim.uL);
  const dx = span / (WAVE_N - 1);
  const k = Math.min((240 * 240) / (dx * dx), 0.3 / (dt * dt)) * dt;
  // A thick head of foam really does calm the surface underneath it.
  const damp = Math.exp(-(1.8 + 34 * (sim.foam / sim.capacity)) * dt);
  let mean = 0;
  for (let i = 0; i < WAVE_N; i++) {
    const l = wave[i > 0 ? i - 1 : 0];
    const r = wave[i < WAVE_N - 1 ? i + 1 : WAVE_N - 1];
    waveV[i] = (waveV[i] + (l + r - 2 * wave[i]) * k) * damp;
  }
  const limit = Math.min(11, span * 0.09);
  for (let i = 0; i < WAVE_N; i++) {
    wave[i] = clamp(wave[i] + waveV[i] * dt, -limit, limit);
    mean += wave[i];
  }
  mean /= WAVE_N;
  for (let i = 0; i < WAVE_N; i++) wave[i] -= mean;
}

function addBubble(sim: Sim, x: number, y: number, vx: number, vy: number, r: number): void {
  if (sim.bubbles.length > 90) return;
  sim.bubbles.push({ x, y, vx, vy, r, phase: rand(sim) * 6.28, life: 0 });
}

function stepBubbles(sim: Sim, dt: number): void {
  const { shape, nx, ny } = sim;
  const fullness = sim.beer / sim.capacity;
  const want = (14 * sim.fizz + 30 * sim.agitation) * fullness * dt;
  if (rand(sim) < want) {
    const x = (rand(sim) * 2 - 1) * shape.halfWidth;
    const y = shape.height * (0.25 + 0.75 * rand(sim));
    if (x * nx + y * ny > sim.beerT + 14 && insidePoly(shape.cavity, x, y)) {
      addBubble(sim, x, y, 0, 0, 0.7 + rand(sim) * rand(sim) * 2.1);
    }
  }
  const keep: Bubble[] = [];
  for (let i = 0; i < sim.bubbles.length; i++) {
    const b = sim.bubbles[i];
    b.life += dt;
    b.phase += dt * 9;
    const rise = 34 + 38 * Math.min(b.r, 3) + Math.max(0, b.r - 3) * 14;
    const wobble = Math.sin(b.phase) * (6 + b.r * 3);
    const ease = Math.min(1, dt * 7);
    b.vx += (-nx * rise + ny * wobble - b.vx) * ease;
    b.vy += (-ny * rise - nx * wobble - b.vy) * ease;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.r += dt * 0.12;
    const depth = b.x * nx + b.y * ny - sim.beerT;
    if (depth <= b.r * 0.4) {
      if (b.r > 4 && sim.uR > sim.uL) {
        // A big glug breaking the surface makes a proper ripple.
        const s = (b.x * ny - b.y * nx - sim.uL) / (sim.uR - sim.uL);
        disturb(sim, clamp(s, 0, 1), 0.14, b.r * 16);
      }
      continue;
    }
    if (b.life < 12 && (b.r > 4 || insidePoly(shape.cavity, b.x, b.y))) keep.push(b);
  }
  sim.bubbles = keep;
}

/** Vessel-frame point → screen frame. */
export function toScreen(sim: Sim, x: number, y: number): [number, number] {
  const c = Math.cos(sim.alpha), s = Math.sin(sim.alpha);
  const py = y - sim.shape.height / 2;
  return [x * c - py * s, x * s + py * c];
}

function addDrop(sim: Sim, x: number, y: number, vx: number, vy: number, r: number, foam: number): void {
  if (sim.drops.length < 60) sim.drops.push({ x, y, vx, vy, r, foam });
}

function stepStream(sim: Sim, dt: number): void {
  const gx = sim.sgx * G, gy = sim.sgy * G;
  const margin = 60;
  const slugs: Slug[] = [];
  let lost = false;
  for (let i = 0; i < sim.slugs.length; i++) {
    const s = sim.slugs[i];
    s.vx += gx * dt; s.vy += gy * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.age += dt;
    const out = Math.abs(s.x) > sim.halfW + margin || Math.abs(s.y) > sim.halfH + margin;
    if (out || s.age > 3) { lost = true; continue; }
    if (lost) s.gap = true;
    lost = false;
    slugs.push(s);
  }
  sim.slugs = slugs;

  const drops: Drop[] = [];
  for (let i = 0; i < sim.drops.length; i++) {
    const d = sim.drops[i];
    d.vx += gx * dt; d.vy += gy * dt;
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (Math.abs(d.x) < sim.halfW + margin && Math.abs(d.y) < sim.halfH + margin) drops.push(d);
  }
  sim.drops = drops;

  const cap = sim.cap;
  if (cap) {
    cap.vx += gx * dt; cap.vy += gy * dt;
    cap.x += cap.vx * dt; cap.y += cap.vy * dt;
    cap.rot += cap.vr * dt;
    if (Math.abs(cap.x) > sim.halfW + margin || Math.abs(cap.y) > sim.halfH + 200) sim.cap = null;
  }
}

/** Beer over the lip: how much leaves this step, and the stream it feeds. */
function stepPour(sim: Sim, dt: number): void {
  const { shape, nx, ny } = sim;
  const side = nx >= 0 ? 1 : -1;
  const lipX = shape.mouth * side;
  const lipDepth = lipX * nx;
  const waveAtLip = sim.wave[side > 0 ? WAVE_N - 1 : 0];
  // The opening itself limits how deep the overflow can be.
  const opening = shape.opening * Math.max(0.12, Math.abs(nx));
  const beerHead = clamp(lipDepth - sim.beerT + waveAtLip, 0, opening);
  const foamHead = clamp(lipDepth - sim.foamT + waveAtLip, 0, opening);

  let throttle = 1;
  if (shape.glug > 0 && beerHead > opening * 0.45) {
    // The neck is choked with beer, so air has to fight its way in.
    const before = Math.sin(sim.glugPhase);
    sim.glugPhase += dt * (19 + 5 * Math.sin(sim.time * 1.7));
    const now = Math.sin(sim.glugPhase);
    throttle = 1 - shape.glug * (0.32 - 0.32 * now);
    if (before <= 0 && now > 0) {
      const r = shape.mouth * (shape.type === 'bottle' ? 0.62 : 0.2) * (0.8 + 0.4 * rand(sim));
      addBubble(sim, 0, r + 6, 0, 150, r);
      sim.agitation = Math.min(1, sim.agitation + 0.25);
    }
  }

  // Without the cling, flow would only ever fade towards zero and a glass held
  // still would dribble for half a minute.
  const beerRun = Math.pow(Math.max(0, beerHead - CLING), 1.5);
  const foamRun = Math.pow(Math.max(0, foamHead - CLING), 1.5);
  let beerOut = shape.flow * beerRun * throttle;
  let foamOut = 0.4 * shape.flow * Math.max(0, foamRun - beerRun);

  if (beerOut + foamOut < DRIP_STOP * sim.capacity) {
    beerOut = 0;
    foamOut = 0;
  }

  // The last mouthful runs down the wall and out once you tip far enough.
  const left = (sim.beer + sim.foam) / sim.capacity;
  if (Math.abs(sim.theta) > DREGS_TILT && left < DREGS) {
    const run = sim.capacity * (0.05 + 0.09 * clamp((Math.abs(sim.theta) - DREGS_TILT) / 0.5, 0, 1));
    beerOut = Math.max(beerOut, run);
    foamOut = Math.max(foamOut, run * (sim.beer > 0 ? 0.3 : 1));
  }

  beerOut = Math.min(beerOut, sim.beer / dt);
  foamOut = Math.min(foamOut, sim.foam / dt);
  const out = beerOut + foamOut;
  sim.beer -= beerOut * dt;
  sim.foam = Math.max(0, sim.foam - foamOut * dt + beerOut * 0.025 * dt);
  sim.lipSide = side;
  sim.head = Math.max(beerHead, foamHead * 0.7);
  sim.flowRate = out;

  // Drawing from one side pulls the surface down there and makes it ripple.
  if (beerOut > 400) {
    disturb(sim, side > 0 ? 1 : 0, 0.16, (rand(sim) - 0.62) * Math.min(26, beerOut * 0.0016));
    sim.agitation = Math.min(1, sim.agitation + beerOut * dt * 0.00012);
  }

  const [lx, ly] = toScreen(sim, lipX, 0);
  const c = Math.cos(sim.alpha), s = Math.sin(sim.alpha);
  const screen = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  // Beer runs out along the horizon, or down the wall once that slopes away.
  const past = Math.max(0, Math.abs(sim.phi) - Math.PI / 2);
  const cp = Math.cos(past), sp = Math.sin(past);
  const [dx, dy] = screen(side * ny * cp + nx * sp, -side * nx * cp + ny * sp);

  const rate = out * dt;
  const last = sim.slugs.length ? sim.slugs[sim.slugs.length - 1] : null;
  const broken = !last || last.age > 0.05;
  const steady = sim.capacity * (broken ? STREAM_START : STREAM_HOLD);
  if (out > steady) {
    const h = clamp(Math.max(sim.head, Math.sqrt(out) * 0.1), 3, shape.sealed ? shape.opening * 0.92 : 64);
    const v = 60 + Math.sqrt(2 * G * Math.min(h, 40)) * 0.42;
    const [ux, uy] = screen(-nx * h * 0.5, -ny * h * 0.5);
    sim.slugs.push({
      x: lx + ux, y: ly + uy, vx: dx * v, vy: dy * v,
      w0: h, v0: v, age: 0, seed: rand(sim), foam: out > 0 ? foamOut / out : 0, gap: broken,
    });
    if (rand(sim) < dt * (4 + h * 0.5)) {
      const k = 0.75 + rand(sim) * 0.6;
      addDrop(sim, lx + ux, ly + uy, dx * v * k + (rand(sim) - 0.5) * 60, dy * v * k + (rand(sim) - 0.5) * 60,
        0.9 + rand(sim) * 1.7, 0);
    }
  } else if (rate > 0) {
    // Too little for a stream: beads swell at the lip and let go one by one.
    sim.drip += rate;
    const bead = 40 + 90 * (out / steady);
    if (sim.drip > bead) {
      addDrop(sim, lx, ly + 2, dx * 22, dy * 22, Math.sqrt(sim.drip / Math.PI) * 0.62, foamOut > beerOut ? 1 : 0);
      sim.drip = 0;
    }
  }
}

/** Run the tap: the stream drops in, then beer and foam rise together. */
function stepFill(sim: Sim, dt: number): void {
  const { shape, capacity } = sim;
  const t = sim.phaseTime - FILL_DELAY;
  sim.tapHead = clamp(t / 0.3, 0, 1);
  const p = clamp((t - 0.3) / FILL_TIME, 0, 1);
  // Ease off towards the top, the way anyone careful pours.
  const poured = p < 0.7 ? p * 1.12 : 0.784 + (1 - Math.pow(Math.max(0, 1 - (p - 0.7) / 0.3), 1.7)) * 0.216;
  sim.beer = shape.beerFill * capacity * poured;
  sim.foam = shape.foamFill * capacity * Math.min(1, Math.pow(poured, 0.6));
  if (p > 0 && p < 1) {
    sim.agitation = 1;
    disturb(sim, 0.5 + (rand(sim) - 0.5) * 0.12, 0.13, -(10 + rand(sim) * 16) * (1 - p * 0.45));
    if (rand(sim) < dt * 75) {
      const depth = 6 + rand(sim) * 20;
      const mid = (sim.uL + sim.uR) / 2 + (rand(sim) - 0.5) * 18;
      const d = sim.beerT + depth;
      addBubble(sim, mid * sim.ny + d * sim.nx, -mid * sim.nx + d * sim.ny,
        (rand(sim) - 0.5) * 190, 110 + rand(sim) * 260, 0.8 + rand(sim) * 2.2);
    }
  }
  if (p >= 1) {
    sim.tapTail = clamp(sim.tapTail + dt / 0.28, 0, 1);
    if (sim.tapTail >= 1) setPhase(sim, PHASE_READY);
  }
}

/**
 * Advance the simulation.
 *
 * @param gsx,gsy gravity (in g) in screen axes: x right, y down
 * @param alpha   rotation of the vessel on screen, radians clockwise
 */
export function stepSim(sim: Sim, frameDt: number, gsx: number, gsy: number, alpha: number): void {
  const dt = clamp(frameDt, 0.001, 1 / 20);
  sim.time += dt;
  sim.phaseTime += dt;
  sim.alpha = alpha;

  // With the phone lying flat there is no "down" on screen; settle upright.
  const mag = Math.sqrt(gsx * gsx + gsy * gsy);
  const trust = clamp((mag - 0.12) / 0.25, 0, 1);
  const tx = gsx * trust, ty = gsy * trust + (1 - trust);
  const ease = 1 - Math.exp(-dt / 0.032);
  sim.sgx += (tx - sim.sgx) * ease;
  sim.sgy += (ty - sim.sgy) * ease;
  const ca = Math.cos(alpha), sa = Math.sin(alpha);
  sim.gx = sim.sgx * ca + sim.sgy * sa;
  sim.gy = -sim.sgx * sa + sim.sgy * ca;

  let target = Math.atan2(sim.gx, sim.gy);
  if (sim.phase === PHASE_FILLING) target = clamp(target, -MAX_FILL_TILT, MAX_FILL_TILT);
  let turn = target - sim.theta;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  // Swing over (don't snap) when the fill clamp lets go.
  turn = clamp(turn, -14 * dt, 14 * dt);
  sim.theta += turn;
  if (sim.theta > Math.PI) sim.theta -= 2 * Math.PI;
  if (sim.theta < -Math.PI) sim.theta += 2 * Math.PI;
  const rate = turn / dt;
  const jolt = clamp(rate - sim.rate, -4, 4);
  sim.rate = rate;
  sim.sloshV -= jolt * SLOSH_COUPLING;
  if (Math.abs(jolt) > 0.02) {
    for (let i = 0; i < WAVE_N; i++) {
      sim.waveV[i] += Math.sin((i / (WAVE_N - 1) - 0.5) * Math.PI * 3) * jolt * 9;
    }
  }

  if (sim.phase === PHASE_FILLING) {
    if (sim.shape.sealed) {
      if (sim.phaseTime > 0.55) {
        if (sim.shape.type === 'bottle') {
          const [cx, cy] = toScreen(sim, 0, -4);
          sim.cap = { x: cx, y: cy, vx: 150 + rand(sim) * 90, vy: -780, rot: 0, vr: 13 };
        }
        sim.agitation = 1;
        setPhase(sim, PHASE_READY);
      }
    } else {
      stepFill(sim, dt);
    }
  }

  // Surface level: conserve area at whatever angle the glass is held.
  sim.phi = sim.theta + sim.slosh;
  sim.nx = Math.sin(sim.phi);
  sim.ny = Math.cos(sim.phi);
  const cavity = sim.shape.cavity;
  sim.beerT = solveLevel(cavity, sim.nx, sim.ny, sim.beer);
  sim.foamT = sim.foam > 1 ? solveLevel(cavity, sim.nx, sim.ny, sim.beer + sim.foam) : sim.beerT;
  const span = surfaceSpan(cavity, sim.nx, sim.ny, sim.beerT);
  sim.uL = span[0]; sim.uR = span[1];
  const top = surfaceSpan(cavity, sim.nx, sim.ny, sim.foamT);
  sim.fL = top[0]; sim.fR = top[1];

  sim.acc = Math.min(sim.acc + dt, 0.06);
  while (sim.acc >= SUBSTEP) {
    sim.acc -= SUBSTEP;
    sim.sloshV += (-SLOSH_FREQ * SLOSH_FREQ * sim.slosh - 2 * SLOSH_DAMPING * SLOSH_FREQ * sim.sloshV) * SUBSTEP;
    sim.slosh = clamp(sim.slosh + sim.sloshV * SUBSTEP, -0.3, 0.3);
    stepWaves(sim, SUBSTEP);
  }

  stepStream(sim, dt);
  sim.flowRate = 0;
  if (sim.phase !== PHASE_FILLING) stepPour(sim, dt);
  stepBubbles(sim, dt);

  sim.flowEase += ((sim.flowRate > 0 ? 1 : 0) - sim.flowEase) * Math.min(1, dt * 8);
  sim.fizz += (1 - sim.fizz) * dt * 0.35;
  sim.agitation *= Math.exp(-dt * 1.6);
  if (sim.phase !== PHASE_FILLING) {
    const film = Math.min(sim.shape.foamFill * 0.3 * sim.capacity, sim.beer * 0.2);
    if (sim.foam > film) sim.foam -= (sim.foam - film) * 0.02 * dt;
  }

  const left = (sim.beer + sim.foam) / sim.capacity;
  const tipped = Math.abs(sim.theta) > 0.6;
  sim.stalled = tipped && sim.flowRate < sim.capacity * 0.004 ? sim.stalled + dt : 0;
  if (sim.phase === PHASE_READY && sim.flowRate > sim.capacity * 0.03) setPhase(sim, PHASE_POURING);
  if (sim.phase === PHASE_POURING) {
    if (left < EMPTY) {
      setPhase(sim, PHASE_DONE); // the last drops keep running out
    } else if (!tipped && sim.flowRate <= 0) {
      setPhase(sim, PHASE_READY);
    }
  }
}
