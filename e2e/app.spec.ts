import { expect, test } from '@playwright/test';
import { openWithOldData, product, signUp, typeBarcode } from './helpers';

const CODE = '9300000000019';
const API = '**/api/v3/product/**';

// No camera here, so the barcode is always typed. scanner.spec.ts covers the camera.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined });
  }),
);

test('set up, log food, exercise, water and weight', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.route(API, (r) => r.fulfill({ json: product('Rolled Oats') }));
  await signUp(page);
  // 10*70 + 6.25*165 - 5*35 - 161 = 1395.25, times 1.2. Age depends on today's date, so read it back.
  const ring = page.locator('.ring-text b');
  const budget = Number((await ring.innerText()).replace(',', ''));
  expect(budget).toBeGreaterThan(1550);
  expect(budget).toBeLessThan(1700);

  await typeBarcode(page, CODE);
  await expect(page.getByRole('heading', { name: 'Rolled Oats' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Grams' }).fill('50');
  await expect(page.locator('.big')).toContainText('191');
  await page.getByRole('radio', { name: 'Breakfast' }).check();
  await page.getByRole('button', { name: 'Log food' }).click();
  await expect(ring).toHaveText((budget - 191).toLocaleString('en-AU'));

  await page.getByRole('button', { name: '+250 ml' }).click();
  await expect(page.getByLabel('Water')).toContainText('0.25 L');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Water')).toContainText('0 L');

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Log exercise' }).click();
  await page.getByLabel('Search activities').fill('pilates');
  await page.getByRole('button', { name: /Pilates/ }).click();
  // (2.8 - 1) * 3.5 * 70 / 200 * 30
  await expect(page.locator('.big')).toContainText('66');
  await page.getByLabel('Average heart rate').fill('140');
  await expect(page.getByText('Estimated from your heart rate.')).toBeVisible();
  await page.getByRole('button', { name: 'Log exercise' }).click();
  await expect(page.getByLabel('Exercise', { exact: true }).locator('.swipe')).toContainText('Pilates');

  await page.getByRole('button', { name: 'Progress' }).click();
  await page.getByRole('button', { name: 'Log weight' }).click();
  await page.getByRole('textbox', { name: /^Weight/ }).fill('69,4');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('69.4 kg')).toBeVisible();
  await page.getByRole('button', { name: 'Set a goal', exact: true }).click();
  await page.getByLabel('Target weight').fill('40');
  await expect(page.getByText(/below the healthy range/)).toBeVisible();
  await page.getByLabel('Target weight').fill('64');
  await expect(page.locator('.preview')).toContainText('cals a day');
  await page.getByRole('button', { name: 'Start goal' }).click();
  await expect(page.getByText('69.4 → 64 kg')).toBeVisible();

  // A forecast needs a couple of weeks of weigh-ins.
  await expect(page.getByLabel('Goal forecast')).toContainText('Ready around');

  await page.reload();
  await expect(page.getByText('Rolled Oats')).toBeVisible();
  expect(problems).toEqual([]);
});

test('kilojoule entry, saved for the next scan', async ({ page }) => {
  await page.route(API, (r) => r.fulfill({ status: 404, json: {} }));
  await signUp(page);
  await typeBarcode(page, CODE);
  await expect(page.getByText(/isn’t in the database yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Save food' }).click();
  await expect(page.getByText('Give it a name.')).toBeVisible();
  await page.getByLabel('Name').fill('Lamington');
  await page.getByLabel('Energy', { exact: false }).first().fill('1464');
  await expect(page.getByText('= 350 cals')).toBeVisible();
  await page.getByRole('radio', { name: 'cals' }).check();
  await expect(page.getByLabel('Energy', { exact: false }).first()).toHaveValue('349.9');
  await page.getByRole('button', { name: 'Save food' }).click();
  await page.getByRole('button', { name: 'Log food' }).click();
  await typeBarcode(page, CODE);
  await expect(page.getByRole('heading', { name: 'Lamington' })).toBeVisible();
});

test('works offline and looks up saved barcodes later', async ({ page, context }) => {
  await page.route(API, (r) => r.abort());
  await signUp(page);
  const webkit = test.info().project.name === 'webkit';
  if (!webkit) await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await typeBarcode(page, CODE);
  await expect(page.getByText('1 saved barcode', { exact: true })).toBeVisible();
  await page.unroute(API);
  await page.route(API, (r) => r.fulfill({ json: product('Found Later') }));
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.getByText('Found. Tap to log it').click();
  await page.getByRole('button', { name: 'Log food' }).click();
  await expect(page.getByText('Found. Tap to log it')).toHaveCount(0);
  test.skip(webkit, 'Needs the service worker, which is blocked in this project');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Found Later')).toBeVisible();
});

test('repeat, same as yesterday, delete and undo', async ({ page }) => {
  await page.route(API, (r) => r.fulfill({ json: product('Porridge') }));
  await signUp(page);
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible();
  await typeBarcode(page, CODE);
  await page.getByRole('radio', { name: 'Breakfast' }).check();
  await page.getByRole('button', { name: 'Log food' }).click();
  await page.getByRole('button', { name: 'Next day' }).click();
  await page.getByRole('button', { name: 'Breakfast same as yesterday' }).click();
  const rows = page.locator('.swipe');
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Repeat' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete' }).first().click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(2);
});

test('suggests foods while typing, with amounts', async ({ page }) => {
  await signUp(page);
  await expect(page.locator('body')).not.toContainText('kcal');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Add food' }).click();
  const search = page.getByLabel('Search foods');
  const list = page.getByRole('group', { name: 'Suggestions' });
  // Clicking waits for the sheet to open, as a person would.
  await search.click();
  await search.pressSequentially('eg');
  await expect(list.getByRole('button').first()).toContainText('Egg, boiled');
  await expect(list.getByRole('button').first()).toContainText('1 egg, 47 g');
  await expect(list.getByRole('button').first()).toContainText('64 cals');
  await search.fill('weetbix');
  await expect(list).toContainText('Sanitarium');
  await search.fill('banana');
  await list.getByRole('button', { name: /^Banana\b/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Grams' })).toHaveValue('127.4');
  await page.getByRole('button', { name: 'small banana' }).click();
  await expect(page.locator('.big')).toContainText('68 cals');
  await page.getByRole('button', { name: 'Log food' }).click();
  await expect(page.locator('.swipe')).toContainText('Banana');

  // A name that isn't listed carries over to the form, where suggestions keep coming.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Add food' }).click();
  await page.getByLabel('Search foods').fill('Nan’s secret stew');
  await page.getByRole('button', { name: /as a new food/ }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Nan’s secret stew');
  await page.getByLabel('Name').fill('boiled eg');
  await list.getByRole('button', { name: /Egg, boiled/ }).click();
  await expect(page.getByRole('heading', { name: 'Egg, boiled' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('kcal');
});

test('suggestions work offline', async ({ page, context }) => {
  test.skip(test.info().project.name === 'webkit', 'Needs the service worker, which is blocked in this project');
  await signUp(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Add food' }).click();
  await page.getByLabel('Search foods').fill('avo');
  await expect(page.getByRole('group', { name: 'Suggestions' })).toContainText('Avocado');
});

test('an update keeps everything logged before it, and asks for a name once', async ({ page }) => {
  await openWithOldData(page);
  await expect(page.getByLabel('Lunch', { exact: true })).toContainText('Chicken and salad wrap');
  await page.getByLabel('What’s your name?').fill('  Alex ');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^(Hello|Morning|Afternoon|Evening), Alex$/ })).toBeVisible();
  await expect(page.getByLabel('What’s your name?')).toHaveCount(0);

  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('radio', { name: 'Purple' }).check();
  // Straight away, because nobody waits before closing an app.
  await page.reload();
  await expect(page.getByRole('heading', { name: /, Alex$/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'purple');
  await page.getByRole('button', { name: 'Progress' }).click();
  await expect(page.getByText('71 → 65 kg')).toBeVisible();
});

test('a saved meal is logged in one tap', async ({ page }) => {
  await openWithOldData(page);
  const breakfast = page.getByLabel('Breakfast', { exact: true });
  await page.getByRole('button', { name: 'Breakfast same as yesterday' }).click();
  await expect(breakfast.locator('.swipe')).toHaveCount(2);
  await expect(breakfast.locator('.meal-head')).toContainText('357 cals');
  await breakfast.getByRole('button', { name: 'Save as a meal' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('My usual breakfast');
  await page.getByRole('button', { name: 'Save meal' }).click();
  // Already saved, so it isn't offered again.
  await expect(breakfast.getByRole('button', { name: 'Save as a meal' })).toHaveCount(0);

  // From an empty section on another day, with undo.
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(breakfast.locator('.swipe')).toHaveCount(0);
  await breakfast.getByRole('button', { name: 'Log My usual breakfast' }).click();
  await expect(breakfast.locator('.swipe')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(breakfast.locator('.swipe')).toHaveCount(0);

  // From the food list of another meal, found by typing its name. It goes in that meal.
  const snacks = page.getByLabel('Snacks', { exact: true });
  await snacks.getByRole('button', { name: 'Add to snacks' }).click();
  await page.getByLabel('Search foods').fill('usual');
  await page.getByRole('group', { name: 'Saved meals' }).getByRole('button', { name: /^Log My usual breakfast/ }).click();
  await expect(snacks.locator('.swipe')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await snacks.getByRole('button', { name: 'Add to snacks' }).click();
  await page.getByRole('group', { name: 'Saved meals' }).getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Remove Flat white' }).click();
  await page.getByRole('button', { name: 'Save meal' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await snacks.getByRole('button', { name: 'Add to snacks' }).click();
  await expect(page.getByRole('group', { name: 'Saved meals' })).toContainText('247 cals');
  await page.getByRole('group', { name: 'Saved meals' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('group', { name: 'Saved meals' })).toHaveCount(0);
});

test('food added from a meal goes in that meal', async ({ page }) => {
  await signUp(page);
  for (const [button, section] of [['Add to dinner', 'Dinner'], ['Add to breakfast', 'Breakfast']]) {
    await page.getByRole('button', { name: button }).click();
    await page.getByLabel('Search foods').fill('banana');
    await page.getByRole('group', { name: 'Suggestions' }).getByRole('button', { name: /^Banana\b/ }).first().click();
    await page.getByRole('button', { name: 'Log food' }).click();
    await expect(page.getByLabel(section, { exact: true }).locator('.swipe')).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('the week strip, the week tab and goals', async ({ page }) => {
  await openWithOldData(page);
  const strip = page.getByLabel('Days');
  await expect(strip.locator('[aria-current]')).toHaveAttribute('aria-label', /, today\. 504 of 1,\d+ cals$/);
  await expect(strip.locator('[aria-current]')).toBeInViewport();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible();
  await expect(strip.locator('[aria-current]')).toBeInViewport();
  const eaten = (await strip.locator('[aria-current]').getAttribute('aria-label'))!.match(/\. ([\d,]+) of/)![1];

  await page.getByRole('button', { name: 'Week', exact: true }).click();
  const readout = page.locator('.readout');
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('heading', { name: 'Last week' })).toBeVisible();
  await expect(readout).toContainText('cals a day');
  await expect(page.locator('.bar-day')).toHaveCount(7);
  await page.locator('.bar-day').nth(0).click();
  await expect(readout).toContainText('Monday');
  await page.getByRole('button', { name: 'Open day' }).click();
  await expect(strip.locator('[aria-current]')).toHaveAttribute('aria-label', /^Monday/);
  await expect(strip.locator('[aria-current]')).toBeInViewport();

  // Tapping Today again comes back to today.
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(strip.locator(`[aria-label*=" ${eaten} of"]`).last()).toBeVisible();
  await page.getByRole('button', { name: '+250 ml' }).click();
  await expect(page.getByText('Water goal reached')).toBeVisible();
  await expect(page.getByText('Water goal reached')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('kcal');
});

test('the goal forecast follows the weigh-ins', async ({ page }) => {
  await openWithOldData(page);
  await page.getByRole('button', { name: 'Progress' }).click();
  const card = page.getByLabel('Goal forecast');
  await expect(card).toContainText('At your current pace of 0.6 kg a week, you’ll reach 65 kg then, about 5 weeks ahead of your goal date.');
  await expect(card).toContainText('1.3 kg down, 4.7 kg to go');
  const chart = page.locator('.chart');
  await expect(chart.locator('path.next')).toBeVisible();
  // Touching the line ahead of today reads out the forecast.
  const box = (await chart.locator('svg').boundingBox())!;
  await chart.locator('svg').hover({ position: { x: box.width * 0.75, y: 100 } });
  await expect(chart.locator('.tip')).toContainText('kg forecast');

  await page.getByRole('button', { name: 'Log weight' }).click();
  await page.getByRole('textbox', { name: /^Weight/ }).fill('64.9');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('You’ve reached 65 kg');
});
