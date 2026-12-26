import { expect, given, pour, see, stored, tap, test } from './app';

test('a first visit: pour one out, unlock Back Bar, land on the home screen', async ({ page }) => {
  await given(page, { glass_style: 'pint' });
  await page.goto('/');
  await pour(page);
  await expect(see(page, 'One poured out. Cheers.')).toBeVisible();
  await expect(see(page, 'Unlocked: Back Bar. Find it in Settings.')).toBeVisible();
  await expect(see(page, 'Cooking time, measured in Cold Ones')).toBeVisible();
  expect(await stored(page, 'pour_progress')).toEqual({ poured: 1, unlocked: ['classic', 'backbar'] });
});

test('stopping partway asks you to keep tipping', async ({ page }) => {
  await given(page, { glass_style: 'pint' });
  await page.goto('/');
  await pour(page, 95);
  await expect(see(page, "Keep tipping, there's more in there")).toBeVisible();
});

test('skipping does not count as a pour', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Skip');
  await expect(see(page, 'Cooking time, measured in Cold Ones')).toBeVisible();
  expect(await stored(page, 'pour_progress')).toBeNull();
});

test('tapping the glass ten times wakes up the cartoon', async ({ page }) => {
  await given(page, { glass_style: 'mug' });
  await page.goto('/');
  await expect(see(page, 'Drag sideways to pour one out')).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.touchscreen.tap(12, height / 2); // beside the glass: doesn't count
  for (let i = 0; i < 9; i++) await page.touchscreen.tap(width / 2 + i, height * 0.54);
  await expect(see(page, /Unlocked/)).toHaveCount(0);
  await page.touchscreen.tap(width / 2, height * 0.54);
  await expect(see(page, 'Unlocked: Cartoon. Find it in Settings.')).toBeVisible();
});

test('the eighth pour, after midnight, unlocks two styles at once', async ({ page }) => {
  await given(page, { glass_style: 'pint', pour_progress: { poured: 7, unlocked: ['classic', 'backbar'] } });
  await page.addInitScript(() => { Date.prototype.getHours = () => 1; });
  await page.goto('/');
  await pour(page);
  await expect(see(page, 'Unlocked: 8-Bit and Neon Sign. Find them in Settings.')).toBeVisible();
});

/** Hold a pretend phone at an angle, with readings signed the way each system does. */
async function phoneAt(page: import('@playwright/test').Page, degrees: number): Promise<void> {
  await page.evaluate((angle) => {
    const w = window as unknown as { tilting?: number };
    clearInterval(w.tilting);
    const flip = /iPhone/.test(navigator.userAgent) ? -1 : 1;
    w.tilting = window.setInterval(() => {
      const event = new Event('devicemotion');
      const a = (angle * Math.PI) / 180;
      Object.assign(event, { accelerationIncludingGravity: { x: -Math.sin(a) * 9.81 * flip, y: Math.cos(a) * 9.81 * flip, z: 0 } });
      window.dispatchEvent(event);
    }, 16);
  }, degrees);
}

for (const [system, userAgent] of [['Android', undefined], ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)']] as const) {
  test.describe(system, () => {
    if (userAgent) test.use({ userAgent });

    test('tilting the phone pours, and holding it level does not', async ({ page }) => {
      await given(page, { glass_style: 'pint' });
      await page.goto('/');
      await expect(see(page, 'Drag sideways to pour one out')).toBeVisible();
      await phoneAt(page, 0);
      await expect(see(page, 'Tilt your phone to pour one out')).toBeVisible();
      await page.waitForTimeout(1500);
      await expect(see(page, 'Tilt your phone to pour one out')).toBeVisible();
      await phoneAt(page, 110);
      await expect(see(page, 'One poured out. Cheers.')).toBeVisible();
    });
  });
}

test('turning the phone upside down unlocks the space age', async ({ page }) => {
  await given(page, { glass_style: 'bottle' });
  await page.goto('/');
  await expect(see(page, 'Drag sideways to pour one out')).toBeVisible();
  await phoneAt(page, 175);
  await expect(see(page, /Unlocked: .*Space Age/)).toBeVisible();
});

const styles = ['classic', 'backbar', 'cartoon', 'pixel', 'chalk', 'neon', 'space'];
const glasses = ['pint', 'mug', 'bottle', 'can'];
styles.forEach((style, i) => {
  const glass = glasses[i % glasses.length];
  test(`${style} draws, and a ${glass} empties in it`, async ({ page }) => {
    await given(page, { glass_style: glass, pour_style: style, pour_progress: { poured: 20, unlocked: styles } });
    await page.goto('/');
    await pour(page);
    // A blank or single-colour canvas squeezes down to almost nothing.
    expect((await page.locator('canvas').screenshot()).length).toBeGreaterThan(12_000);
    await expect(see(page, 'One poured out. Cheers.')).toBeVisible({ timeout: 40_000 });
  });
});
