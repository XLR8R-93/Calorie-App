import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// WebKit is the engine Safari uses. Chromium adds a fake camera for the scanner test.
const local = process.env.LOCAL_CHROMIUM;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:4173/', timezoneId: 'Australia/Sydney', locale: 'en-AU' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/', reuseExistingServer: !process.env.CI },
  projects: [
    ...(local ? [] : [{
            name: 'webkit',
            // Playwright can't fake network replies for a page that a service worker controls.
            // live.spec.ts covers the two together.
            use: { ...devices['iPhone 15'], serviceWorkers: process.env.LIVE ? ('allow' as const) : ('block' as const) },
            testIgnore: /scanner/,
          }]),
    {
      name: 'chromium',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 393, height: 760 },
        permissions: ['camera'],
        launchOptions: {
          executablePath: local || undefined,
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${resolve('e2e/barcode.mjpeg')}`],
        },
      },
    },
  ],
});
