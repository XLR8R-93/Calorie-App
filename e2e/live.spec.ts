import { expect, test, type Page } from '@playwright/test';
import { signUp, typeBarcode } from './helpers';

// The real service, called from the built app with its service worker and security policy in place.
test.skip(!process.env.LIVE, 'Set LIVE=1 to run');

async function lookUp(page: Page, code: string, expected: RegExp) {
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await signUp(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await typeBarcode(page, code);
  await page.locator('.typed').waitFor({ state: 'detached', timeout: 15_000 });
  const shown = (await page.locator('dialog, .toast, .banner').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  console.log(`\n::notice title=${test.info().project.name} ${code}::${shown.slice(0, 200)}`);
  expect(shown).toMatch(expected);
}

test('finds a real product', ({ page }) => lookUp(page, '3017624010701', /nutella/i));
test('says when a product is unknown', ({ page }) => lookUp(page, '9399999999992', /isn’t in the database yet/));
