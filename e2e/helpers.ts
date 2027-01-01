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

/** What the phone held before saved meals, names and colours existed: three weeks of logs. */
export async function openWithOldData(page: Page) {
  await page.route('**/blank.html', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Blank</title>' }));
  await page.goto('./blank.html');
  await page.evaluate(async () => {
    const dayOf = (back: number) => {
      const d = new Date();
      d.setDate(d.getDate() - back);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const food = (barcode: string, name: string, kcalPer100g: number, proteinPer100g: number) => ({ barcode, name, brand: '', kcalPer100g, proteinPer100g, carbsPer100g: 20, fatPer100g: 5, servingSizeG: null, isCustom: true });
    const foods = [food('a', 'Porridge with milk', 95, 4), food('b', 'Flat white', 50, 3), food('c', 'Chicken and salad wrap', 210, 14), food('d', 'Salmon, rice and greens', 165, 12), food('e', 'Greek yoghurt', 98, 9)];
    const foodLogs: object[] = [];
    const log = (back: number, mealType: string, i: number, gramsConsumed: number, at: number) => {
      const f = foods[i];
      const k = gramsConsumed / 100;
      foodLogs.push({ id: `f${foodLogs.length}`, day: dayOf(back), at, mealType, barcode: f.barcode, foodName: f.name, gramsConsumed, calculatedKcal: f.kcalPer100g * k, proteinG: f.proteinPer100g * k, carbsG: f.carbsPer100g * k, fatG: f.fatPer100g * k });
    };
    for (let back = 0; back < 21; back++) {
      if (back === 5 || back === 12) continue;
      if (back > 0) {
        log(back, 'Breakfast', 0, 260, 1);
        log(back, 'Breakfast', 1, 220, 2);
        log(back, 'Dinner', 3, 380 + ((back * 37) % 5) * 70, 4);
      }
      log(back, 'Lunch', 2, 240, 3);
      if (back % 2) log(back, 'Snack', 4, 170, 5);
    }
    const rows: Record<string, object[]> = {
      profile: [{ id: 'me', sex: 'female', birthDate: '1991-06-01', heightCm: 165, activityMultiplier: 1.375, preferredUnit: 'kcal', proteinFloorG: 85, dailyWaterGoalMl: 2000 }],
      goals: [{ id: 'g', startWeightKg: 71, targetWeightKg: 65, startDate: dayOf(20), targetDate: dayOf(-90), isActive: true }],
      weights: Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, day: dayOf(20 - i * 2), at: i, weightKg: 71 - i * 0.17, note: '' })),
      water: Array.from({ length: 20 }, (_, i) => ({ id: `h${i}`, day: dayOf(i), at: 1, amountMl: i === 0 ? 1750 : i % 3 ? 2000 : 1250 })),
      foods,
      pending: [],
      foodLogs,
      exercises: [1, 3, 8, 10].map((back) => ({ id: `x${back}`, day: dayOf(back), at: 6, activityName: 'Pilates', durationMinutes: 45, metValue: 2.8, calculationMethod: 'MET', netCaloriesBurned: 99 })),
    };
    await new Promise<void>((done, fail) => {
      const open = indexedDB.open('calorie-app', 1);
      open.onupgradeneeded = () => {
        for (const t in rows) for (const r of rows[t]) (open.result.objectStoreNames.contains(t) ? open.transaction!.objectStore(t) : open.result.createObjectStore(t, { keyPath: t === 'foods' ? 'barcode' : 'id' })).put(r);
        if (!open.result.objectStoreNames.contains('pending')) open.result.createObjectStore('pending', { keyPath: 'id' });
      };
      open.onsuccess = () => (open.result.close(), done());
      open.onerror = () => fail(open.error);
    });
  });
  await page.goto('./');
  const skip = page.getByRole('button', { name: 'Use it in the browser instead' });
  await expect(skip.or(page.getByLabel('Days'))).toBeVisible();
  if (await skip.isVisible()) await skip.click();
}
