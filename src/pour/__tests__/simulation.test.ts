import { ALL_CONTAINERS, SHAPES, ContainerType } from '../containers';
import {
  areaBelow, createSim, PHASE_DONE, PHASE_FILLING, PHASE_POURING, PHASE_READY, Sim, solveLevel, stepSim,
} from '../simulation';

const DEG = Math.PI / 180;
const FRAME = 1 / 60;

/** Run with the phone held at `deg` (clockwise), i.e. gravity rotated on screen. */
function hold(sim: Sim, seconds: number, deg: number) {
  for (let t = 0; t < seconds; t += FRAME) {
    stepSim(sim, FRAME, Math.sin(deg * DEG), Math.cos(deg * DEG), 0);
  }
}
function served(type: ContainerType): Sim {
  const sim = createSim(SHAPES[type], 200, 420, 7);
  hold(sim, 4.5, 0);
  return sim;
}
const left = (sim: Sim) => (sim.beer + sim.foam) / sim.capacity;

describe('liquid level', () => {
  test.each(ALL_CONTAINERS)('%s conserves volume at every angle', (type) => {
    const poly = SHAPES[type].cavity;
    const capacity = areaBelow(poly, 0, 1, -1);
    for (let deg = -180; deg <= 180; deg += 15) {
      const nx = Math.sin(deg * DEG), ny = Math.cos(deg * DEG);
      for (const fill of [0.1, 0.5, 0.9]) {
        const area = areaBelow(poly, nx, ny, solveLevel(poly, nx, ny, fill * capacity));
        expect(area / capacity).toBeCloseTo(fill, 2);
      }
    }
  });
});

describe('serving', () => {
  test('a pint starts empty and is filled from the tap', () => {
    const sim = createSim(SHAPES.pint, 200, 420, 7);
    expect(sim.phase).toBe(PHASE_FILLING);
    expect(left(sim)).toBe(0);
    hold(sim, 4.5, 0);
    expect(sim.phase).toBe(PHASE_READY);
    expect(left(sim)).toBeGreaterThan(0.85);
  });

  test('tilting the phone while filling does not spill', () => {
    const sim = createSim(SHAPES.pint, 200, 420, 7);
    hold(sim, 3, 70);
    expect(sim.phase).toBe(PHASE_FILLING);
    expect(sim.slugs).toHaveLength(0);
  });
});

describe.each(ALL_CONTAINERS)('pouring the %s', (type) => {
  test('nothing leaves while held upright, or nearly', () => {
    const sim = served(type);
    const before = left(sim);
    hold(sim, 3, 0);
    hold(sim, 3, 6);
    expect(sim.phase).toBe(PHASE_READY);
    expect(before - left(sim)).toBeLessThan(0.01);
  });

  test('the surface settles level with the horizon', () => {
    const sim = served(type);
    hold(sim, 5, 40);
    expect(sim.phi).toBeCloseTo(40 * DEG, 1);
  });

  test('holding an angle pours to the lip, then stops', () => {
    const sim = served(type);
    hold(sim, 12, 60);
    const settled = left(sim);
    expect(settled).toBeGreaterThan(0.1);
    hold(sim, 3, 60);
    expect(settled - left(sim)).toBeLessThan(0.02);
    expect(sim.stalled).toBeGreaterThan(1);
  });

  test('stopping partway does not leave it dribbling', () => {
    const sim = served(type);
    for (let a = 0; a < 70; a++) hold(sim, FRAME / 2, a);
    let streamEnd = 0;
    let lastDrip = 0;
    for (let t = 0; t < 12; t += FRAME) {
      hold(sim, FRAME / 2, 70);
      if (sim.flowRate <= 0) continue;
      lastDrip = t;
      if (sim.slugs.length && sim.slugs[sim.slugs.length - 1].age === 0) streamEnd = t;
    }
    expect(lastDrip - streamEnd).toBeLessThan(2.5);
    expect(sim.stalled).toBeGreaterThan(1.1);
  });

  test('a slow, jerky tilt still drains every drop', () => {
    const sim = served(type);
    for (let t = 0; t < 14; t += FRAME) hold(sim, FRAME / 2, Math.min(125, Math.floor(t / 0.7) * 12));
    expect(sim.phase).toBe(PHASE_DONE);
    expect(left(sim)).toBeLessThan(0.002);
  });

  test.each([[1], [-1]])('pours from the lower lip (direction %i)', (dir) => {
    const sim = served(type);
    let started = false;
    for (let i = 0; i < 240 && !started; i++) {
      hold(sim, FRAME / 2, dir * Math.min(100, 20 + i));
      started = sim.slugs.length > 8;
    }
    expect(started).toBe(true);
    expect(sim.phase).toBe(PHASE_POURING);
    expect(sim.lipSide).toBe(dir);
    expect(Math.sign(sim.slugs[0].x)).toBe(dir);
  });

  test('tipping right over empties it in a sensible time', () => {
    const sim = served(type);
    let seconds = 0;
    while (sim.phase !== PHASE_DONE && seconds < 30) {
      hold(sim, FRAME / 2, Math.min(125, 20 + seconds * 70));
      seconds += FRAME;
    }
    expect(sim.phase).toBe(PHASE_DONE);
    expect(seconds).toBeGreaterThan(1.5);
    expect(seconds).toBeLessThan(12);
  });
});

test('stays finite through violent shaking', () => {
  const sim = served('pint');
  for (let i = 0; i < 1200; i++) {
    stepSim(sim, i % 50 ? FRAME : 0.4, Math.sin(i * 1.3) * 2.5, Math.cos(i * 0.7) * 2.5, 0);
  }
  expect(Number.isFinite(sim.beerT + sim.slosh + sim.beer + sim.foam)).toBe(true);
  sim.wave.forEach((w) => expect(Math.abs(w)).toBeLessThan(25));
  expect(sim.beer).toBeGreaterThanOrEqual(0);
});
