import AsyncStorage from '@react-native-async-storage/async-storage';
import { POUR_STYLES, PourStyle, PourStylePreference } from '../data/pourStyles';

const PROGRESS_KEY = 'pour_progress';
const STYLE_KEY = 'pour_style';

/** What it takes to unlock things. */
export const KNOCKS_FOR_CARTOON = 10;
export const POURS_FOR_PIXEL = 8;
export const COLD_ONES_FOR_CHALK = 5;
/** The neon sign is lit from midnight until this hour. */
export const NEON_CLOSES_AT = 5;

export interface PourProgress {
  /** Beers poured all the way out. */
  poured: number;
  unlocked: PourStyle[];
}

function isPourStyle(value: unknown): value is PourStyle {
  return POUR_STYLES.some((s) => s.id === value);
}

export async function getPourProgress(): Promise<PourProgress> {
  const progress: PourProgress = { poured: 0, unlocked: ['classic'] };
  const saved = await AsyncStorage.getItem(PROGRESS_KEY);
  if (!saved) return progress;
  try {
    const { poured, unlocked } = JSON.parse(saved);
    if (Number.isFinite(poured) && poured > 0) progress.poured = Math.floor(poured);
    if (Array.isArray(unlocked)) {
      progress.unlocked = POUR_STYLES.map((s) => s.id).filter((id) => id === 'classic' || unlocked.includes(id));
    }
  } catch {
    // Unreadable: start over rather than crash the opening screen.
  }
  return progress;
}

// Two unlocks can land at once (a tenth knock as the last drop falls), so
// updates take turns.
let queue: Promise<unknown> = Promise.resolve();

/** Apply a change and save it. Resolves with whatever it newly unlocked. */
function update(change: (progress: PourProgress) => PourStyle[]): Promise<PourStyle[]> {
  const next = queue.then(async () => {
    const progress = await getPourProgress();
    const earned = change(progress).filter((id) => !progress.unlocked.includes(id));
    progress.unlocked = [...progress.unlocked, ...earned];
    await AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    return earned;
  });
  queue = next.catch(() => {});
  return next;
}

/** A beer was poured all the way out. */
export function recordPour(now: Date = new Date()): Promise<PourStyle[]> {
  return update((progress) => {
    progress.poured += 1;
    const earned: PourStyle[] = ['backbar'];
    if (progress.poured >= POURS_FOR_PIXEL) earned.push('pixel');
    if (now.getHours() < NEON_CLOSES_AT) earned.push('neon');
    return earned;
  });
}

/** Somebody knocked on the glass until it answered. */
export function recordKnocks(): Promise<PourStyle[]> {
  return update(() => ['cartoon']);
}

/** The glass was held upside down. */
export function recordFlip(): Promise<PourStyle[]> {
  return update(() => ['space']);
}

/** A recipe was cooked to the end. */
export async function recordCook(coldOnes: number): Promise<PourStyle[]> {
  return coldOnes >= COLD_ONES_FOR_CHALK ? update(() => ['chalk']) : [];
}

export async function savePourStyle(style: PourStylePreference): Promise<void> {
  await AsyncStorage.setItem(STYLE_KEY, style);
}

export async function getPourStyle(): Promise<PourStylePreference> {
  const value = await AsyncStorage.getItem(STYLE_KEY);
  return value === 'random' || isPourStyle(value) ? value : 'classic';
}

/** The style to actually draw: never one that is still locked. */
export function choosePourStyle(
  preference: PourStylePreference, unlocked: PourStyle[], random: () => number = Math.random,
): PourStyle {
  if (preference === 'random') return unlocked[Math.floor(random() * unlocked.length)] ?? 'classic';
  return unlocked.includes(preference) ? preference : 'classic';
}
