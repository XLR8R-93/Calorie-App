import { describe, expect, it } from 'vitest';
import { fromBackup, toBackup, toCsvFiles } from '../src/core/backup';
import { goalOn, repeatable, summarise, weightOn } from '../src/core/summary';
import { emptyData, type Data, type FoodLog } from '../src/core/types';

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

describe('backup', () => {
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
