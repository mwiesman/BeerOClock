import { expect, Page, test as base } from '@playwright/test';

// Node's own modules; the app itself has no use for Node typings.
const fs = require('fs'), path = require('path');

/** Skia for the browser, from node_modules, so tests need no network. */
function skiaFile(): string {
  const here: string = eval('__dirname');
  const store = path.join(here, '../node_modules/.pnpm');
  const folder = fs.readdirSync(store).find((name: string) => name.startsWith('canvaskit-wasm@'));
  return path.join(store, folder!, 'node_modules/canvaskit-wasm/bin/full/canvaskit.wasm');
}

/** Every test gets the app with a clean slate, and fails if the page throws. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/canvaskit.wasm', (route) => route.fulfill({ path: skiaFile(), contentType: 'application/wasm' }));
    await use(page);
    expect(errors, 'errors thrown by the page').toEqual([]);
  },
});
export { expect };

/** Put things in the app's storage before it starts (first load only). */
export async function given(page: Page, saved: Record<string, unknown>): Promise<void> {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', 'yes');
    for (const [key, value] of Object.entries(items)) {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
  }, saved);
}

export async function stored(page: Page, key: string): Promise<any> {
  const value = await page.evaluate((k) => localStorage.getItem(k), key);
  try { return JSON.parse(value ?? 'null'); } catch { return value; }
}

/** Something on the screen in front; screens underneath stay in the page. */
export const see = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).last();
export const tap = (page: Page, text: string | RegExp) => see(page, text).tap();
export const dialog = (page: Page) => page.getByRole('dialog');

/** Drag sideways to tip the glass, as far as it goes unless told otherwise. */
export async function pour(page: Page, distance = 190): Promise<void> {
  await expect(see(page, 'Drag sideways to pour one out')).toBeVisible();
  const { width, height } = page.viewportSize()!;
  const x = width / 2 - distance / 2;
  await page.mouse.move(x, height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(x + (distance * i) / 20, height / 2);
}

/** Skip the opening pour and wait for the home screen. */
export async function openHome(page: Page): Promise<void> {
  await page.goto('/');
  await tap(page, 'Skip');
  await expect(see(page, 'Cooking time, measured in Cold Ones')).toBeVisible();
}
