import { describe, expect, it } from 'vitest';
import { fromBackup, toBackup, toCsvFiles } from '../src/core/backup';
import { mondayOf } from '../src/core/dates';
import { goalOn, greeting, pricedItems, repeatable, sameItems, summarise, weightOn } from '../src/core/summary';
import { emptyData, type Data, type FoodLog, type SavedMeal } from '../src/core/types';
import { dayStats, summariseWeek } from '../src/core/week';

const log = (o: Partial<FoodLog>): FoodLog => ({ id: 'a', day: '2027-01-02', at: 1, mealType: 'Breakfast', barcode: '1', foodName: 'Oats', gramsConsumed: 100, calculatedKcal: 380, proteinG: 13, carbsG: 60, fatG: 7, ...o });
const sample = (): Data => ({
  ...emptyData(),
  profile: [{ id: 'me', heightCm: 165, birthDate: '1991-06-01', sex: 'female', activityMultiplier: 1.375, preferredUnit: 'kcal', proteinFloorG: 80, dailyWaterGoalMl: 2000 }],
  weights: [{ id: 'w1', day: '2027-01-01', at: 1, weightKg: 70, note: '' }, { id: 'w2', day: '2027-01-02', at: 2, weightKg: 69.5, note: '' }],
  goals: [
    { id: 'g1', startWeightKg: 72, targetWeightKg: 68, startDate: '2026-12-01', targetDate: '2027-03-01', isActive: false, endDate: '2027-01-02' },
    { id: 'g2', startWeightKg: 69.5, targetWeightKg: 65, startDate: '2027-01-02', targetDate: '2027-04-02', isActive: true },
  ],
  foodLogs: [log({}), log({ id: 'b', day: '2027-01-01', mealType: 'Lunch' }), log({ id: 'c', day: '2027-01-01' })],
  exercises: [{ id: 'e', day: '2027-01-02', at: 3, activityName: 'Pilates', durationMinutes: 30, metValue: 2.8, avgHeartRate: null, calculationMethod: 'MET', netCaloriesBurned: 60 }],
});

describe('daily summary', () => {
  it('remaining is budget less food plus exercise', () => {
    const s = summarise(sample(), '2027-01-02')!;
    expect(s.remaining).toBeCloseTo(s.budget.kcal - 380 + 60);
    expect(s.macros.protein).toBe(13);
  });
  it('uses the weight and goal in force on that day', () => {
    const d = sample();
    expect(weightOn(d.weights, '2027-01-01')).toBe(70);
    expect(weightOn(d.weights, '2026-12-01')).toBe(70);
    expect(goalOn(d.goals, '2027-01-01')?.id).toBe('g1');
    expect(goalOn(d.goals, '2027-01-02')?.id).toBe('g2');
  });
  it('offers only meals missing today', () => {
    expect(repeatable(sample().foodLogs, '2027-01-02', '2027-01-01').map((m) => m.meal)).toEqual(['Lunch']);
  });
});

const item = { barcode: '1', foodName: 'Oats', gramsConsumed: 50, calculatedKcal: 190, proteinG: 6.5, carbsG: 30, fatG: 3.5 };
const usual: SavedMeal = { id: 'm', name: 'Usual', mealType: 'Breakfast', savedAt: 1, items: [item, { ...item, barcode: '2', foodName: 'Milk' }] };

describe('saved meals', () => {
  it('uses a corrected food, and keeps its own numbers when the food is gone', () => {
    const oats = { barcode: '1', name: 'Rolled oats', brand: '', kcalPer100g: 400, proteinPer100g: 10, carbsPer100g: 60, fatPer100g: 8, servingSizeG: null, isCustom: true };
    const [a, b] = pricedItems(usual, [oats]);
    expect(a).toMatchObject({ foodName: 'Rolled oats', gramsConsumed: 50, calculatedKcal: 200, proteinG: 5 });
    expect(b).toEqual(usual.items[1]);
  });
  it('spots a meal that is already saved, in any order', () => {
    expect(sameItems(usual.items, [...usual.items].reverse())).toBe(true);
    expect(sameItems(usual.items, [item])).toBe(false);
    expect(sameItems([item], [{ ...item, gramsConsumed: 60 }])).toBe(false);
  });
});

describe('week', () => {
  // 2027-01-02 is a Saturday.
  it('starts on Monday', () => {
    expect(mondayOf('2027-01-02')).toBe('2026-12-28');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
  });
  it('agrees with the Today screen', () => {
    const s = summarise(sample(), '2027-01-02')!;
    const d = dayStats(sample(), '2026-12-28', 7)[5];
    expect(d).toMatchObject({ day: '2027-01-02', logged: true, eaten: 380, proteinHit: false, waterHit: false });
    expect(d.allowed - d.eaten).toBeCloseTo(s.remaining);
  });
  it('averages finished days that have food, and leaves out today until it is over', () => {
    const during = summariseWeek(sample(), '2026-12-28', '2027-01-02');
    expect(during).toMatchObject({ average: 760, countedDays: 1, loggedDays: 2, countsToday: false, workouts: 1, minutes: 30, burned: 60 });
    expect(summariseWeek(sample(), '2026-12-28', '2027-01-03')).toMatchObject({ average: 570, countedDays: 2 });
  });
  it('counts today when it is the only day logged', () => {
    const d = { ...sample(), foodLogs: [log({})] };
    expect(summariseWeek(d, '2026-12-28', '2027-01-02')).toMatchObject({ average: 380, countsToday: true });
  });
  it('compares weight with the week before, once there is one', () => {
    expect(summariseWeek(sample(), '2026-12-28', '2027-01-02')).toMatchObject({ weightKg: 69.75, weightChange: null });
    const d = sample();
    d.weights.push({ id: 'w0', day: '2026-12-20', at: 0, weightKg: 71, note: '' });
    expect(summariseWeek(d, '2026-12-28', '2027-01-02').weightChange).toBeCloseTo(-1.25);
  });
  it('has nothing to say about an empty week', () => {
    expect(summariseWeek(sample(), '2026-12-14', '2027-01-02')).toMatchObject({ average: null, spare: null, weightKg: null, workouts: 0 });
  });
  it('greets by the time of day', () => expect([2, 4, 11, 12, 17, 18, 23].map(greeting)).toEqual(['Hello', 'Morning', 'Morning', 'Afternoon', 'Afternoon', 'Evening', 'Evening']));
});

describe('backup', () => {
  it('restores a backup made before saved meals existed', () => {
    const old = JSON.parse(toBackup(sample()));
    delete old.data.savedMeals;
    expect(fromBackup(JSON.stringify(old))).toEqual(sample());
  });
  it('keeps saved meals, and refuses damaged ones', () => {
    const d = { ...sample(), savedMeals: [usual] };
    expect(fromBackup(toBackup(d))).toEqual(d);
    expect(() => fromBackup(toBackup({ ...d, savedMeals: [{ ...usual, items: [{ barcode: '1' }] } as unknown as SavedMeal] }))).toThrow(/damaged/);
  });
  it('round-trips', () => expect(fromBackup(toBackup(sample()))).toEqual(sample()));
  it('refuses files that would break the app', () => {
    expect(() => fromBackup('nope')).toThrow(/isn’t a backup/);
    expect(() => fromBackup('{"data":{}}')).toThrow(/isn’t a backup/);
    const bad = JSON.parse(toBackup(sample()));
    bad.data.foodLogs[0].calculatedKcal = '380';
    expect(() => fromBackup(JSON.stringify(bad))).toThrow(/damaged/);
  });
  it('writes CSV safely', () => {
    const d = sample();
    d.foodLogs = [log({ foodName: '=HYPERLINK("x"), pie' })];
    expect(toCsvFiles(d)[0].text).toContain(`"'=HYPERLINK(""x""), pie"`);
  });
});
