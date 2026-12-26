import { Page } from '@playwright/test';
import { dialog, expect, given, openHome, see, stored, tap, test } from './app';

/** From the home screen to NY Strip's first timer, running. */
async function startStrip(page: Page): Promise<void> {
  await openHome(page);
  await tap(page, 'Recipes');
  await tap(page, 'NY Strip Steak');
  await tap(page, 'Start Grilling');
  await tap(page, 'Done with this step');
  await tap(page, 'Next Step');
  await expect(see(page, '04:00.0')).toBeVisible();
  await page.clock.install();
  await tap(page, 'Start (4 min)');
  await expect(see(page, 'Pause')).toBeVisible();
}

test('cook a whole recipe, with Cold One reminders, and earn the chalkboard', async ({ page }) => {
  await given(page, { cold_one_seconds: '150' }); // 13 minutes is 5.2 Cold Ones
  await startStrip(page);
  await page.clock.runFor(151_000);
  await expect(dialog(page)).toContainText("That's 1 Cold One");
  await dialog(page).getByRole('button').tap();
  await page.clock.runFor(90_000);
  await tap(page, 'Next Step');
  for (const last of [false, true]) {
    await tap(page, /^Start \(/);
    await page.clock.runFor(301_000);
    while (await dialog(page).count()) await dialog(page).last().getByRole('button').tap();
    await tap(page, last ? 'Finish!' : 'Next Step');
  }
  await expect(see(page, 'Your NY Strip Steak is ready!')).toBeVisible();
  await expect(see(page, 'New pour style unlocked: Chalkboard. Find it in Settings.')).toBeVisible();
  await tap(page, 'Back to Home');
  await expect(see(page, 'Cooking time, measured in Cold Ones')).toBeVisible();
  expect(await stored(page, 'active_cook')).toBeNull();
});

test('pausing stops the clock', async ({ page }) => {
  await startStrip(page);
  await page.clock.runFor(60_000);
  await tap(page, 'Pause');
  const time = await see(page, /^0\d:\d\d\.\d$/).textContent();
  await page.clock.runFor(10 * 60_000);
  await expect(see(page, time!)).toBeVisible();
  await tap(page, 'Resume');
  await page.clock.runFor(60_000);
  await expect(see(page, /^01:5\d\.\d$|^02:0\d\.\d$/)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('Quit asks first, and only then throws the cook away', async ({ page }) => {
  await startStrip(page);
  await tap(page, 'Quit');
  await dialog(page).getByRole('button', { name: 'Keep Cooking' }).tap();
  await expect(see(page, 'Pause')).toBeVisible();
  await tap(page, 'Quit');
  await dialog(page).getByRole('button', { name: 'Quit' }).tap();
  await expect(see(page, 'Start Grilling')).toBeVisible();
  expect(await stored(page, 'active_cook')).toBeNull();
});

test('reopening the app mid-cook goes straight back to the timer', async ({ page }) => {
  await given(page, {
    cold_one_seconds: '300',
    active_cook: {
      recipeId: 'brisket', stepIndex: 1, state: 'cooking', remaining: 0, elapsed: 0,
      endsAt: Date.now() + 150 * 60_000, savedAt: Date.now() - 90 * 60_000,
    },
  });
  await page.goto('/');
  await expect(see(page, 'Smoke fat-side up at 225°F.')).toBeVisible();
  await expect(see(page, /^2:29:\d\d$/)).toBeVisible();
  await tap(page, 'Quit');
  await dialog(page).getByRole('button', { name: 'Quit' }).tap();
  await expect(see(page, 'Cooking time, measured in Cold Ones')).toBeVisible();
});

test('the timer fits a small phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await startStrip(page);
  await tap(page, 'Pause');
  for (const button of ['Quit', 'Resume', 'Skip Step']) await expect(see(page, button)).toBeInViewport({ ratio: 1 });
});
