import { describe, expect, it } from 'vitest';
import vectors from '../shared/test-vectors.json';
import table from '../shared/activities.json';
import { bmr, exerciseBurn, keytelGrossKcal, keytelNetKcal, kjToKcal, metNetKcal, type Sex } from '../src/core/energy';
import { dailyBudget, macroTargets, targetDateForRate } from '../src/core/budget';
import { addDays, ageOn, daysBetween } from '../src/core/dates';
import { movingAverage, trajectoryKg } from '../src/core/trend';
import { looksWrong, lookupBarcode, normaliseBarcode, parseProduct, portion } from '../src/core/food';

describe('shared vectors', () => {
  it.each(vectors.bmr)('BMR $sex $weightKg kg', (v) => {
    expect(bmr(v.sex as Sex, v.weightKg, v.heightCm, v.age)).toBeCloseTo(v.expected, 3);
  });
  it.each(vectors.met)('MET $met for $minutes min', (v) => {
    expect(metNetKcal(v.met, v.weightKg, v.minutes)).toBeCloseTo(v.expected, 3);
  });
  it.each(vectors.keytel)('Keytel $sex at $heartRate bpm', (v) => {
    const args = [v.sex as Sex, v.heartRate, v.weightKg, v.age, v.minutes] as const;
    expect(keytelGrossKcal(...args)).toBeCloseTo(v.expectedGross, 3);
    expect(keytelNetKcal(...args)).toBeCloseTo(v.expectedNet, 3);
  });
  it.each(vectors.budget)('budget: $name', (v) => {
    const goal =
      v.daysLeft === null
        ? null
        : { startWeightKg: v.startWeightKg!, targetWeightKg: v.targetWeightKg!, daysLeft: v.daysLeft };
    const b = dailyBudget({ ...v, sex: v.sex as Sex, goal });
    expect(b.tdee).toBeCloseTo(v.expectedTdee, 3);
    expect(b.kcal).toBeCloseTo(v.expectedBudget, 3);
    expect(b.status).toBe(v.expectedStatus);
  });
});

describe('exercise', () => {
  const base = { sex: 'female' as Sex, weightKg: 65, age: 35, met: 7.5, minutes: 30 };
  it('uses heart rate when given, MET otherwise or when the rate is too low to trust', () => {
    expect(exerciseBurn({ ...base, heartRate: 140 }).method).toBe('Keytel');
    expect(exerciseBurn(base).method).toBe('MET');
    expect(exerciseBurn({ ...base, heartRate: 70 }).method).toBe('MET');
  });
  it('has a clean activity table', () => {
    expect(new Set(table.activities.map((a) => a.code)).size).toBe(table.activities.length);
    expect(table.activities.every((a) => a.met > 1 && a.met < 20)).toBe(true);
  });
});

describe('dates and goals', () => {
  it('handles birthdays and daylight saving', () => {
    expect(ageOn('1990-06-15', '2027-06-14')).toBe(36);
    expect(ageOn('1990-06-15', '2027-06-15')).toBe(37);
    expect(daysBetween('2027-04-03', '2027-04-05')).toBe(2);
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
  it('turns a weekly rate into a date', () => {
    expect(targetDateForRate('2027-01-01', 70, 65, 0.5)).toBe('2027-03-12');
  });
  it('splits macros so they add up to the budget', () => {
    const m = macroTargets(1800, 110);
    expect(m.protein * 4 + m.carbs * 4 + m.fat * 9).toBeCloseTo(1800);
  });
});

describe('weight trend', () => {
  it('averages the trailing seven calendar days only', () => {
    const avg = movingAverage([
      { day: '2027-01-01', kg: 70 },
      { day: '2027-01-07', kg: 68 },
      { day: '2027-01-08', kg: 66 },
      { day: '2027-01-08', kg: 68 },
    ]);
    expect(avg.map((a) => a.kg)).toEqual([70, 69, 67.5]);
  });
  it('follows a straight line to the goal', () => {
    const g = { startDate: '2027-01-01', targetDate: '2027-01-11', startWeightKg: 70, targetWeightKg: 69 };
    expect(trajectoryKg(g, '2027-01-06')).toBeCloseTo(69.5);
    expect(trajectoryKg(g, '2027-03-01')).toBe(69);
  });
});

describe('food', () => {
  it('checks barcodes', () => {
    expect(normaliseBarcode('3017624010701')).toBe('3017624010701');
    expect(normaliseBarcode('3017624010702')).toBeNull();
    expect(normaliseBarcode('036000291452')).toBe('0036000291452');
    expect(normaliseBarcode('96385074')).toBe('96385074');
    expect(normaliseBarcode('https://x.y')).toBeNull();
  });
  const wrap = (product: unknown) => ({ status: 'success', result: { id: 'product_found' }, product });
  it('reads nutriments, including kJ-only labels and string numbers', () => {
    const r = parseProduct('1', wrap({ product_name: 'Oats', brands: 'A,B', serving_quantity: '40', nutriments: { 'energy-kj_100g': '1600', proteins_100g: 12 } }));
    expect(r.kind).toBe('found');
    if (r.kind !== 'found') return;
    expect(r.food.kcalPer100g).toBeCloseTo(kjToKcal(1600));
    expect(r.food).toMatchObject({ brand: 'A', servingSizeG: 40, proteinPer100g: 12 });
    expect(portion(r.food, 50).protein).toBe(6);
  });
  it('reads the newer nutrition block', () => {
    const r = parseProduct('1', wrap({ product_name: 'X', nutrition: { aggregated_set: { per: '100g', nutrients: { 'energy-kcal': { value: 250 }, fat: { value: 9 } } } } }));
    expect(r).toMatchObject({ kind: 'found', food: { kcalPer100g: 250, fatPer100g: 9 } });
  });
  it('flags entries whose energy and macros disagree', () => {
    const n = (kcalPer100g: number, proteinPer100g: number, carbsPer100g: number, fatPer100g: number) => ({ kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g });
    expect(looksWrong(n(6, 0, 5, 0))).toBe(true); // Vegemite, as listed on 1 Jan 2027
    expect(looksWrong(n(900, 10, 20, 5))).toBe(true);
    expect(looksWrong(n(539, 6.3, 57.5, 30.9))).toBe(false); // Nutella
    expect(looksWrong(n(85, 0.1, 2.6, 0))).toBe(false); // wine
    expect(looksWrong(n(1, 0, 0, 0))).toBe(false); // diet cola
  });
  it('does not invent energy values', () => {
    expect(parseProduct('1', wrap({ product_name: 'Mystery', nutriments: {} }))).toMatchObject({ kind: 'incomplete', name: 'Mystery' });
    expect(parseProduct('1', wrap({ product_name: 'Typo', nutriments: { 'energy-kcal_100g': 2100 } })).kind).toBe('incomplete');
  });
  it('tells offline, missing and busy apart', async () => {
    const say = (status: number, body = '{}') => (async () => new Response(body, { status })) as typeof fetch;
    expect((await lookupBarcode('1', (async () => { throw new TypeError(); }) as typeof fetch)).kind).toBe('offline');
    expect((await lookupBarcode('1', say(404))).kind).toBe('not-found');
    expect((await lookupBarcode('1', say(503))).kind).toBe('busy');
    expect((await lookupBarcode('1', say(200, '<html>'))).kind).toBe('busy');
  });
});
