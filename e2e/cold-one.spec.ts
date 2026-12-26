import { dialog, expect, given, openHome, see, stored, tap, test } from './app';

test('type in a time by tapping the boxes, and recipes show it', async ({ page }) => {
  await openHome(page);
  await expect(see(page, 'No Cold One time set')).toBeVisible();
  await tap(page, 'Time a Cold One');
  await tap(page, 'Enter time manually instead');
  // Real taps and key presses: filling the boxes by script once hid that
  // nobody could type in them.
  for (const [box, digits] of [['Minutes', '4'], ['Seconds', '30']]) {
    await page.getByLabel(box).tap();
    await page.waitForTimeout(150); // no one starts typing the instant they tap
    await page.keyboard.type(digits, { delay: 60 });
  }
  await tap(page, 'Save Cold One Time');
  await expect(dialog(page)).toContainText('Your Cold One is 4m 30s');
  await dialog(page).getByRole('button', { name: 'Nice!' }).tap();
  await expect(see(page, '4m 30s')).toBeVisible();
  await tap(page, 'Recipes');
  await expect(see(page, '2 Cold Ones')).toBeVisible(); // Classic Burger, 9 min
});

test('an empty time asks for one instead of saving', async ({ page }) => {
  await openHome(page);
  await tap(page, 'Time a Cold One');
  await tap(page, 'Enter time manually instead');
  await tap(page, 'Save Cold One Time');
  await expect(see(page, 'Put in a time first.')).toBeVisible();
  expect(await stored(page, 'cold_one_seconds')).toBeNull();
});

test('time a drink with the stopwatch, try again, then save', async ({ page }) => {
  await openHome(page);
  await tap(page, 'Time a Cold One');
  await page.clock.install();
  await tap(page, 'Start Drinking');
  await page.clock.runFor(3000);
  await tap(page, 'Done!');
  await tap(page, 'Try Again');
  await expect(see(page, '00:00.0')).toBeVisible();
  await tap(page, 'Start Drinking');
  await page.clock.runFor(5 * 60_000);
  await page.locator('text="Done!"').filter({ visible: true }).last().tap();
  await tap(page, 'Save as My Cold One');
  await expect(dialog(page)).toContainText(/Your Cold One is 5m 0\ds/);
  expect(await stored(page, 'cold_one_seconds')).toBeGreaterThanOrEqual(300);
});

test('settings remember the glass, style and reminders, and hint at secrets', async ({ page }) => {
  await given(page, { pour_progress: { poured: 1, unlocked: ['classic', 'backbar'] } });
  await openHome(page);
  await tap(page, 'Settings');
  await tap(page, 'Can');
  await tap(page, 'Back Bar');
  await see(page, '???').tap();
  await expect(see(page, 'There is no "up" in space. Turn it all the way over.')).toBeVisible();
  await page.getByRole('switch').first().click();
  await page.reload();
  await expect(see(page, '2 of 7 unlocked. Tap a locked one for a hint.')).toBeVisible();
  expect([await stored(page, 'glass_style'), await stored(page, 'pour_style'), await stored(page, 'cold_one_reminders_enabled')])
    .toEqual(['can', 'backbar', false]);
  await expect(see(page, 'For Jim O. and my father.')).toBeVisible();
  await expect(see(page, 'Privacy Policy')).toBeVisible();
  await expect(page.getByText('Six Pack')).toHaveCount(0); // hidden until payments work
});
