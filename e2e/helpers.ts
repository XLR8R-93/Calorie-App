import { expect, type Page } from '@playwright/test';

export const product = (name: string, kj = 1600) => ({
  status: 'success',
  result: { id: 'product_found' },
  product: { product_name: name, brands: 'Test Brand', serving_quantity: 40, nutriments: { 'energy-kj_100g': kj, proteins_100g: 12, carbohydrates_100g: 58, fat_100g: 8 } },
});

export async function signUp(page: Page) {
  await page.goto('./');
  const skip = page.getByRole('button', { name: 'Use it in the browser instead' });
  await expect(skip.or(page.getByRole('heading', { name: 'About you' }))).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Date of birth').fill('1991-06-01');
  await page.getByLabel('Height').fill('165');
  await page.getByLabel('Weight').fill('70');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
}

export async function typeBarcode(page: Page, code: string) {
  await page.getByRole('button', { name: 'Scan barcode' }).first().click();
  await page.getByLabel('Barcode number').fill(code);
  await page.getByRole('button', { name: 'Look up' }).click();
}
