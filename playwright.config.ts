import { defineConfig, devices } from '@playwright/test';

/**
 * Whole-app tests: the web version, driven in a real browser the way a person
 * would. `pnpm test:e2e` builds the app first.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    deviceScaleFactor: 1,
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    // Draws the pour without needing a graphics card.
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'node e2e/server.js', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
