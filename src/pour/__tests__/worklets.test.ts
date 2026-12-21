/**
 * On a phone the pour runs in a separate JavaScript runtime. Each worklet is
 * rebuilt there from its source text plus the variables it captured, and
 * anything captured that is not itself a worklet (or plain data) crashes the
 * app – on device only. This rebuilds them the same way, in an isolated VM,
 * and pours a whole beer in there.
 */
import { ALL_CONTAINERS, SHAPES } from '../containers';
import * as render from '../render';
import * as simulation from '../simulation';

// Node's own module; the app itself has no use for Node typings.
const vm = require('vm');

jest.mock('@shopify/react-native-skia', () => {
  // Enough of Skia to accept every drawing call and hand back more of itself.
  const make = (): unknown => {
    const target = () => undefined;
    const proxy: unknown = new Proxy(target, {
      get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : proxy),
      apply: () => proxy,
    });
    return proxy;
  };
  const names = ['BlurStyle', 'ClipOp', 'FillType', 'PaintStyle', 'StrokeCap', 'StrokeJoin', 'TileMode'];
  return { Skia: make(), ...Object.fromEntries(names.map((n) => [n, { Normal: 0 }])) };
});

type Worklet = ((...args: any[]) => any) & {
  __workletHash?: number;
  __closure?: Record<string, unknown>;
  __initData?: { code: string };
};

function transplant(root: Worklet, context: object) {
  const done = new Map<unknown, unknown>();
  const problems: string[] = [];
  const move = (value: unknown, trail: string): unknown => {
    if (value === undefined) {
      problems.push(`${trail} is undefined when captured (declare it above its caller)`);
      return value;
    }
    if (trail.endsWith('.Skia')) return value; // a native host object on device
    if (typeof value !== 'function') return value;
    if (done.has(value)) return done.get(value);
    const worklet = value as Worklet;
    if (!worklet.__workletHash || !worklet.__initData) {
      problems.push(`${trail} is not a worklet`);
      return value;
    }
    const closure: Record<string, unknown> = {};
    const rebuilt = vm.runInContext(`(${worklet.__initData.code})`, context).bind({ __closure: closure });
    done.set(value, rebuilt);
    for (const [name, captured] of Object.entries(worklet.__closure ?? {})) {
      closure[name] = move(captured, `${trail}.${name}`);
    }
    return rebuilt;
  };
  const fn = move(root, root.name) as (...args: any[]) => any;
  return { fn, problems };
}

test.each(ALL_CONTAINERS)('pouring a %s works in an isolated UI runtime', (type) => {
  const context = vm.createContext({});
  const load = (fn: unknown) => {
    const { fn: moved, problems } = transplant(fn as Worklet, context);
    expect(problems).toEqual([]);
    return moved;
  };
  const createSim = load(simulation.createSim);
  const stepSim = load(simulation.stepSim);
  const createArt = load(render.createArt);
  const recordFrame = load(render.recordFrame);

  const stage = { width: 390, height: 844, cx: 195, cy: 456, scale: 1.2 };
  const sim = createSim(SHAPES[type], 160, 380, 3);
  const art = createArt(SHAPES[type], stage);
  for (let t = 0; t < 14; t += 1 / 60) {
    const angle = Math.max(0, Math.min(2.2, (t - 4.5) * 0.9));
    stepSim(sim, 1 / 60, Math.sin(angle), Math.cos(angle), 0);
    recordFrame(sim, art, stage);
  }
  expect(sim.phase).toBe(simulation.PHASE_DONE);
});
