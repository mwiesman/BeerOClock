import AsyncStorage from '@react-native-async-storage/async-storage';
import { recipes } from '../../data/recipes';
import {
  checkTimer, clearCook, Cook, cookAlerts, coldOnesPassed, formatCountdown, loadCook, MAX_COLD_ONE_ALERTS, newCook,
  nextStep, pauseStep, resumeStep, saveCook, secondsCooked, secondsLeft, shareLeft, startStep, STEP_ALERT,
} from '../cook';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const strip = recipes.find((r) => r.id === 'ny-strip')!; // prep, 4 min, 4 min, rest 5 min
const longest = recipes.reduce((a, b) => (b.totalTimeMinutes > a.totalTimeMinutes ? b : a));
const at = (stepIndex: number, elapsed = 0): Cook => ({ ...newCook(strip.id), stepIndex, elapsed });

describe('cook timer', () => {
  it('goes straight to done on steps without a timer', () => {
    expect(startStep(at(0), strip, T0).state).toBe('step-done');
  });

  it('counts down by the clock, however rarely it is checked', () => {
    const cook = startStep(at(1), strip, T0);
    expect(secondsLeft(cook, T0)).toBe(240);
    expect(secondsLeft(cook, T0 + 3 * MIN)).toBe(60);
    expect(checkTimer(cook, strip, T0 + 4 * MIN - 1)).toBe(cook);
    // Checked an hour late: the step is done, and only its own time counts.
    const done = checkTimer(cook, strip, T0 + 60 * MIN);
    expect(done.state).toBe('step-done');
    expect(secondsCooked(done, strip, T0 + 60 * MIN)).toBe(240);
  });

  it('drains the beer in step with the clock', () => {
    expect(shareLeft(at(1), strip, T0)).toBe(1);
    const cook = startStep(at(1), strip, T0);
    expect(shareLeft(cook, strip, T0 + MIN)).toBeCloseTo(0.75);
    expect(shareLeft(pauseStep(cook, T0 + MIN), strip, T0 + 50 * MIN)).toBeCloseTo(0.75);
    expect(shareLeft(checkTimer(cook, strip, T0 + 4 * MIN), strip, T0 + 4 * MIN)).toBe(0);
  });

  it('does not lose or gain time across a pause', () => {
    const paused = pauseStep(startStep(at(1), strip, T0), T0 + MIN);
    expect(secondsLeft(paused, T0 + 50 * MIN)).toBe(180);
    expect(secondsCooked(paused, strip, T0 + 50 * MIN)).toBe(60);
    const cook = resumeStep(paused, T0 + 50 * MIN);
    expect(secondsLeft(cook, T0 + 51 * MIN)).toBe(120);
  });

  it('keeps the time already spent when a step is skipped', () => {
    const skipped = nextStep(pauseStep(startStep(at(1, 100), strip, T0), T0 + MIN), strip, T0 + 9 * MIN);
    expect(skipped).toMatchObject({ stepIndex: 2, state: 'ready', elapsed: 160 });
  });

  it('finishes after the last step', () => {
    const last = strip.steps.length - 1;
    expect(nextStep({ ...at(last), state: 'step-done' }, strip, T0)).toMatchObject({ stepIndex: last, state: 'finished' });
  });

  it('counts Cold Ones across steps', () => {
    const cook = startStep(at(2, 240), strip, T0);
    expect(coldOnesPassed(cook, strip, 300, T0)).toBe(0);
    expect(coldOnesPassed(cook, strip, 300, T0 + MIN)).toBe(1);
  });
});

describe('cook alerts', () => {
  it('announces the end of the step and what comes next', () => {
    const [done] = cookAlerts(startStep(at(1), strip, T0), strip, null, T0);
    expect(done).toMatchObject({ id: STEP_ALERT, at: T0 + 4 * MIN, body: `Next: ${strip.steps[2].instruction}` });
    const last = strip.steps.length - 1;
    expect(cookAlerts(startStep(at(last), strip, T0), strip, null, T0)[0].body).toMatch(/last step/);
  });

  it('carries Cold Ones over from earlier steps', () => {
    // 4 min cooked already, 90 s Cold Ones: number 3 is due 30 s into this step.
    const alerts = cookAlerts(startStep(at(2, 240), strip, T0), strip, 90, T0);
    expect(alerts.slice(1).map((a) => [a.id, (a.at - T0) / 1000])).toEqual([['cold-one-3', 30], ['cold-one-4', 120], ['cold-one-5', 210]]);
  });

  it('does not double up when a Cold One lands exactly on the end', () => {
    expect(cookAlerts(startStep(at(1), strip, T0), strip, 240, T0)).toHaveLength(1);
  });

  it('is unchanged by a pause, apart from the wait', () => {
    const cook = resumeStep(pauseStep(startStep(at(1), strip, T0), T0 + MIN), T0 + 11 * MIN);
    const alerts = cookAlerts(cook, strip, 90, T0 + 11 * MIN);
    expect(alerts.map((a) => (a.at - T0) / MIN)).toEqual([14, 11.5, 13]);
  });

  it('says nothing unless a timer is running', () => {
    const cook = startStep(at(1), strip, T0);
    expect(cookAlerts(pauseStep(cook, T0), strip, 90, T0)).toEqual([]);
    expect(cookAlerts(at(1), strip, 90, T0)).toEqual([]);
    expect(cookAlerts(cook, strip, 90, T0 + 5 * MIN)).toEqual([]);
  });

  it('stays under the 64 notifications iOS allows on the longest cook', () => {
    const stepIndex = longest.steps.findIndex((s) => (s.timeMinutes ?? 0) > 100);
    const cook = startStep({ ...newCook(longest.id), stepIndex }, longest, T0);
    const alerts = cookAlerts(cook, longest, 60, T0);
    expect(alerts).toHaveLength(MAX_COLD_ONE_ALERTS + 1);
    expect(alerts[0].id).toBe(STEP_ALERT);
  });

  it('talks about time, not about drinking more', () => {
    for (const { title, body } of cookAlerts(startStep(at(1), strip, T0), strip, 60, T0)) {
      expect(`${title} ${body}`).not.toMatch(/drink|crack|another|beer/i);
    }
  });
});

describe('picking a cook back up', () => {
  beforeEach(() => AsyncStorage.clear());

  it('restores a running cook after the app was shut down', async () => {
    const cook = startStep(at(1), strip, T0);
    await saveCook(cook, T0);
    expect(await loadCook(T0 + 2 * MIN)).toEqual(cook);
  });

  it('still has it hours after a long step began', async () => {
    const stepIndex = longest.steps.findIndex((s) => (s.timeMinutes ?? 0) > 100);
    const cook = startStep({ ...newCook(longest.id), stepIndex }, longest, T0);
    await saveCook(cook, T0);
    expect(await loadCook(cook.endsAt + 60 * MIN)).toEqual(cook);
  });

  it('forgets cooks that were cleared, abandoned or damaged', async () => {
    const cook = startStep(at(1), strip, T0);
    await saveCook(cook, T0);
    expect(await loadCook(T0 + 24 * 60 * MIN)).toBeNull();
    await clearCook();
    expect(await loadCook(T0)).toBeNull();
    for (const bad of ['nope', '{}', 'null', JSON.stringify({ ...cook, savedAt: T0, recipeId: 'gone' }), JSON.stringify({ ...cook, savedAt: T0, stepIndex: 99 })]) {
      await AsyncStorage.setItem('active_cook', bad);
      expect(await loadCook(T0)).toBeNull();
    }
  });
});

it('formats the countdown for short and long steps', () => {
  expect(formatCountdown(65.25)).toBe('01:05.2');
  expect(formatCountdown(3599.9)).toBe('59:59.9');
  expect(formatCountdown(6 * 3600 - 30)).toBe('5:59:30');
});
