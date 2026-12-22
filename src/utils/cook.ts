/**
 * A cook in progress: which step you're on and when its timer runs out.
 *
 * Times are kept as clock times, never as counters, so the phone can sleep or
 * the app can be shut down and the numbers are still right afterwards.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Recipe, recipes } from '../data/recipes';

const COOK_KEY = 'active_cook';
/** An unfinished cook this old was abandoned, not paused. */
const FORGET_AFTER_MS = 12 * 60 * 60 * 1000;
/** iOS keeps at most 64 pending notifications per app; stay well inside that. */
export const MAX_COLD_ONE_ALERTS = 40;
export const STEP_ALERT = 'cook-step';

export type CookState = 'ready' | 'cooking' | 'paused' | 'step-done' | 'finished';

export interface Cook {
  recipeId: string;
  stepIndex: number;
  state: CookState;
  /** While cooking: when this step's timer runs out (ms). */
  endsAt: number;
  /** While paused: seconds left on it. */
  remaining: number;
  /** Seconds timed in the steps before this one. */
  elapsed: number;
}

export interface CookAlert { id: string; at: number; title: string; body: string }

export function newCook(recipeId: string): Cook {
  return { recipeId, stepIndex: 0, state: 'ready', endsAt: 0, remaining: 0, elapsed: 0 };
}

function stepSeconds(cook: Cook, recipe: Recipe): number {
  return (recipe.steps[cook.stepIndex]?.timeMinutes ?? 0) * 60;
}

export function secondsLeft(cook: Cook, now: number): number {
  if (cook.state === 'cooking') return Math.max(0, (cook.endsAt - now) / 1000);
  return cook.state === 'paused' ? cook.remaining : 0;
}

/** How much of this step's time is left, 1 to 0. A step that hasn't started is full. */
export function shareLeft(cook: Cook, recipe: Recipe, now: number): number {
  if (cook.state === 'ready') return 1;
  const seconds = stepSeconds(cook, recipe);
  return seconds ? secondsLeft(cook, now) / seconds : 0;
}

/** Seconds on the clock so far, across every step. */
export function secondsCooked(cook: Cook, recipe: Recipe, now: number): number {
  const timing = cook.state === 'cooking' || cook.state === 'paused';
  return cook.elapsed + (timing ? stepSeconds(cook, recipe) - secondsLeft(cook, now) : 0);
}

export function startStep(cook: Cook, recipe: Recipe, now: number): Cook {
  const seconds = stepSeconds(cook, recipe);
  if (!seconds) return { ...cook, state: 'step-done' };
  return { ...cook, state: 'cooking', endsAt: now + seconds * 1000 };
}

export function pauseStep(cook: Cook, now: number): Cook {
  return { ...cook, state: 'paused', remaining: secondsLeft(cook, now), endsAt: 0 };
}

export function resumeStep(cook: Cook, now: number): Cook {
  return { ...cook, state: 'cooking', endsAt: now + cook.remaining * 1000, remaining: 0 };
}

/** Move on if the timer has run out; otherwise hand back the same cook. */
export function checkTimer(cook: Cook, recipe: Recipe, now: number): Cook {
  if (cook.state !== 'cooking' || now < cook.endsAt) return cook;
  return { ...cook, state: 'step-done', elapsed: cook.elapsed + stepSeconds(cook, recipe), endsAt: 0 };
}

/** On to the next step. Skipping a paused one keeps the time already spent on it. */
export function nextStep(cook: Cook, recipe: Recipe, now: number): Cook {
  const last = cook.stepIndex >= recipe.steps.length - 1;
  return {
    ...cook,
    elapsed: secondsCooked(cook, recipe, now),
    stepIndex: last ? cook.stepIndex : cook.stepIndex + 1,
    state: last ? 'finished' : 'ready',
    endsAt: 0,
    remaining: 0,
  };
}

/** Whole Cold Ones that have gone by. */
export function coldOnesPassed(cook: Cook, recipe: Recipe, coldOneSeconds: number, now: number): number {
  return Math.floor(secondsCooked(cook, recipe, now) / coldOneSeconds);
}

/** Cold Ones measure time here, so the wording is about the clock, not the drinking. */
export function coldOneMessage(count: number, recipe: Recipe): { title: string; body: string } {
  return {
    title: count === 1 ? "That's 1 Cold One" : `That's ${count} Cold Ones`,
    body: `${recipe.name} is still cooking.`,
  };
}

/**
 * Everything the phone should announce while this step cooks. Pass null for
 * `coldOneSeconds` when reminders are off.
 */
export function cookAlerts(cook: Cook, recipe: Recipe, coldOneSeconds: number | null, now: number): CookAlert[] {
  if (cook.state !== 'cooking' || cook.endsAt <= now) return [];
  const next = recipe.steps[cook.stepIndex + 1];
  const alerts: CookAlert[] = [{
    id: STEP_ALERT,
    at: cook.endsAt,
    title: `${recipe.name}: time's up`,
    body: next ? `Next: ${next.instruction}` : "That was the last step. It's ready!",
  }];
  if (!coldOneSeconds) return alerts;
  const started = now - secondsCooked(cook, recipe, now) * 1000;
  const first = coldOnesPassed(cook, recipe, coldOneSeconds, now) + 1;
  for (let n = first; n < first + MAX_COLD_ONE_ALERTS; n++) {
    const at = started + n * coldOneSeconds * 1000;
    if (at >= cook.endsAt) break;
    alerts.push({ id: `cold-one-${n}`, at, ...coldOneMessage(n, recipe) });
  }
  return alerts;
}

/** 4:05.2 up close, 5:59:30 for the long haul. */
export function formatCountdown(totalSeconds: number): string {
  const pad = (n: number) => Math.floor(n).toString().padStart(2, '0');
  if (totalSeconds >= 3600) return `${Math.floor(totalSeconds / 3600)}:${pad((totalSeconds % 3600) / 60)}:${pad(totalSeconds % 60)}`;
  return `${pad(totalSeconds / 60)}:${pad(totalSeconds % 60)}.${Math.floor((totalSeconds % 1) * 10)}`;
}

/** Remember the cook, so it survives the app being shut down. */
export async function saveCook(cook: Cook, now: number = Date.now()): Promise<void> {
  await AsyncStorage.setItem(COOK_KEY, JSON.stringify({ ...cook, savedAt: now }));
}

export async function clearCook(): Promise<void> {
  await AsyncStorage.removeItem(COOK_KEY);
}

/** The cook to go back to, if there is one. */
export async function loadCook(now: number = Date.now()): Promise<Cook | null> {
  const saved = await AsyncStorage.getItem(COOK_KEY);
  if (!saved) return null;
  try {
    const { recipeId, stepIndex, state, endsAt, remaining, elapsed, savedAt } = JSON.parse(saved);
    const steps = recipes.find((r) => r.id === recipeId)?.steps.length ?? 0;
    const numbers = [stepIndex, endsAt, remaining, elapsed, savedAt].every(Number.isFinite);
    const known = ['ready', 'cooking', 'paused', 'step-done'].includes(state);
    const lastActive = Math.max(savedAt, endsAt);
    if (!numbers || !known || !(stepIndex >= 0 && stepIndex < steps) || now - lastActive > FORGET_AFTER_MS) return null;
    return { recipeId, stepIndex, state, endsAt, remaining, elapsed };
  } catch {
    return null;
  }
}
