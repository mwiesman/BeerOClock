import type { GlassStyle } from '../utils/storage';

export type ContainerType = Exclude<GlassStyle, 'random'>;
export const ALL_CONTAINERS: ContainerType[] = ['pint', 'mug', 'bottle', 'can'];

/**
 * Geometry of one drinking vessel, seen from the side.
 *
 * Coordinates are in "design units": x = 0 is the centre line, y = 0 is the
 * mouth and y grows towards the base. Outlines are flat [x0, y0, x1, y1, …]
 * polygons that start at the left of the mouth and run clockwise, so they can
 * be handed to the UI thread as plain numbers.
 */
export interface ContainerShape {
  type: ContainerType;
  height: number;
  /** Widest half-width, used to scale the vessel to the screen. */
  halfWidth: number;
  /** The space beer can occupy. */
  cavity: number[];
  /** The outside of the vessel. */
  outer: number[];
  /** Half-width of the opening (the pour lips are at ±mouth, y = 0). */
  mouth: number;
  /** How much of the mouth is actually open, measured in from the lip. */
  opening: number;
  /** Fraction of the cavity taken up by beer / foam once served. */
  beerFill: number;
  foamFill: number;
  /** How freely liquid leaves over the lip. */
  flow: number;
  /** Narrow necks have to breathe: 0 = open glass, 1 = full "glug glug". */
  glug: number;
  /** Bottles and cans arrive already full. */
  sealed: boolean;
}

type Profile = Array<[number, number]>;

/** Mirror a right-hand profile (mouth → base) into a closed outline. */
function mirror(profile: Profile): number[] {
  const out: number[] = [];
  out.push(-profile[0][0], profile[0][1]);
  for (const [x, y] of profile) out.push(x, y);
  for (let i = profile.length - 1; i > 0; i--) out.push(-profile[i][0], profile[i][1]);
  return out;
}

/** Straight (or tapered) wall ending in a rounded bottom corner. */
function tumbler(top: number, bottom: number, height: number, radius: number): Profile {
  const pts: Profile = [];
  const wallEnd = height - radius;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push([top + (bottom - top) * t, wallEnd * t]);
  }
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push([bottom - radius + radius * Math.cos(a), wallEnd + radius * Math.sin(a)]);
  }
  return pts;
}

function longneck(inset: number, bottomInset: number): Profile {
  const height = 370 - bottomInset;
  const radius = 10;
  const neckTop = 14 - inset;
  const neckBottom = 18 - inset;
  const body = 54 - inset;
  const pts: Profile = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    pts.push([neckTop + (neckBottom - neckTop) * t, 92 * t]);
  }
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    pts.push([neckBottom + (body - neckBottom) * t * t * (3 - 2 * t), 92 + 80 * t]);
  }
  pts.push([body, height - radius]);
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    pts.push([body - radius + radius * Math.cos(a), height - radius + radius * Math.sin(a)]);
  }
  return pts;
}

const CAN_OUTER: Profile = [
  [54, 0], [55.5, 4], [54, 8], [55, 12], [59, 18], [63, 25], [65.3, 33], [66, 41],
  [66, 254], [65, 262], [62, 270], [57, 277], [54.5, 281], [54, 286], [52.5, 290], [48, 292],
];
const CAN_CAVITY: Profile = [
  [48, 0], [53, 12], [61, 25], [64, 41], [64, 254], [60, 270], [46, 282],
];

export const SHAPES: Record<ContainerType, ContainerShape> = {
  pint: {
    type: 'pint',
    height: 300,
    halfWidth: 90,
    outer: mirror(tumbler(90, 65, 300, 9)),
    cavity: mirror(tumbler(86, 62.5, 272, 12)),
    mouth: 86,
    opening: 172,
    beerFill: 0.81,
    foamFill: 0.105,
    flow: 90,
    glug: 0,
    sealed: false,
  },
  mug: {
    type: 'mug',
    height: 272,
    halfWidth: 112,
    outer: mirror(tumbler(88, 86, 272, 16)),
    cavity: mirror(tumbler(79, 77, 242, 16)),
    mouth: 79,
    opening: 158,
    beerFill: 0.78,
    foamFill: 0.12,
    flow: 88,
    glug: 0,
    sealed: false,
  },
  bottle: {
    type: 'bottle',
    height: 370,
    halfWidth: 62,
    outer: mirror(longneck(0, 0)),
    cavity: mirror(longneck(3, 8)),
    mouth: 11,
    opening: 22,
    beerFill: 0.95,
    foamFill: 0.012,
    flow: 95,
    glug: 1,
    sealed: true,
  },
  can: {
    type: 'can',
    height: 292,
    halfWidth: 70,
    outer: mirror(CAN_OUTER),
    cavity: mirror(CAN_CAVITY),
    mouth: 48,
    opening: 27,
    beerFill: 0.92,
    foamFill: 0.02,
    flow: 62,
    glug: 0.6,
    sealed: true,
  },
};
