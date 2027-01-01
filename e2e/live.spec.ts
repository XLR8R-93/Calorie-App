import { expect, test } from '@playwright/test';
import { signUp, typeBarcode } from './helpers';

// The real service, called from the built app with its service worker and security policy in place.
test.skip(!process.env.LIVE, 'Set LIVE=1 to run');
test('finds a real product', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await signUp(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await typeBarcode(page, '3017624010701');
  await expect(page.getByRole('heading', { name: /nutella/i }), problems.join('; ')).toBeVisible({ timeout: 15_000 });
  console.log(`\n::notice title=${test.info().project.name} live lookup::${await page.locator('.big').innerText()}`);
});
