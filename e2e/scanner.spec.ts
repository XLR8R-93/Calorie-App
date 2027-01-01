import { expect, test } from '@playwright/test';
import { product, signUp } from './helpers';

// The fake camera plays a drawn EAN-13 barcode, see scripts/make_barcode_video.py.
test('reads a barcode from the camera', async ({ page }) => {
  let asked = '';
  await page.route('**/api/v3/product/**', (r) => {
    asked = r.request().url();
    return r.fulfill({ json: product('Camera Biscuits') });
  });
  await signUp(page);
  await page.getByRole('button', { name: 'Scan barcode' }).click();
  await expect(page.getByRole('heading', { name: 'Camera Biscuits' })).toBeVisible({ timeout: 15_000 });
  expect(asked).toContain('/9300000000019.json');
});
