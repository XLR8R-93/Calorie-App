import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, type Day } from '../src/core/dates';
import { forecastGoal, roughLength, roughly } from '../src/core/forecast';
import type { GoalRecord, WeightEntry } from '../src/core/types';

const TODAY = '2027-03-01';
const goal: GoalRecord = { id: 'g', startWeightKg: 70, targetWeightKg: 65, startDate: '2027-01-01', targetDate: '2027-06-01', isActive: true };
/** One weigh-in every `gap` days up to `end`. `kg` gets the days before today. */
const weigh = (n: number, gap: number, kg: (back: number) => number, end: Day = TODAY): WeightEntry[] =>
  Array.from({ length: n }, (_, i) => {
    const day = addDays(end, -i * gap);
    return { id: String(i), day, at: 1, note: '', weightKg: kg(daysBetween(day, TODAY)) };
  });
const at = (weights: WeightEntry[], g = goal, goals = [g]) => forecastGoal(weights, goals, g, TODAY);

describe('goal forecast', () => {
  it('follows the pace of the last four weeks, not the whole goal', () => {
    // 0.35 kg a week lately, after a much faster start.
    const f = at(weigh(50, 1, (b) => (b <= 28 ? 67.01 + b * 0.05 : 68.41 + (b - 28) * 0.2)));
    // The 7-day average is 67.16, so 2.16 kg at 0.05 a day takes 43.2.
    expect(f).toMatchObject({ kind: 'ready', day: addDays(TODAY, 44), eased: false, ahead: daysBetween(addDays(TODAY, 44), '2027-06-01') });
    expect(f.kind === 'ready' && f.kgPerWeek).toBeCloseTo(0.35);
  });
  it('sees through daily ups and downs', () => {
    const f = at(weigh(28, 1, (b) => 67 + b * 0.06 + [0.5, -0.4, 0.2, -0.3][b % 4]));
    expect(f.kind === 'ready' && f.kgPerWeek).toBeGreaterThan(0.35);
    expect(f.kind === 'ready' && f.kgPerWeek).toBeLessThan(0.5);
  });
  it('works for weekly and fortnightly weigh-ins, and for gaining', () => {
    expect(at(weigh(5, 7, (b) => 67 + b * 0.05)).kind).toBe('ready');
    expect(at(weigh(4, 14, (b) => 67 + b * 0.05)).kind).toBe('ready');
    expect(at(weigh(20, 1, (b) => 58 - b * 0.04), { ...goal, startWeightKg: 57, targetWeightKg: 60 })).toMatchObject({ kind: 'ready', eased: false });
  });
  it('waits for two weeks and four weigh-ins', () => {
    const fresh = { ...goal, startDate: '2027-02-27' };
    expect(at(weigh(3, 1, () => 70), fresh)).toEqual({ kind: 'early', readyOn: '2027-03-13', weighInsToGo: 1 });
    // Nothing since the goal was set.
    expect(at(weigh(3, 1, () => 70, '2027-02-20'), fresh)).toEqual({ kind: 'early', readyOn: '2027-03-15', weighInsToGo: 4 });
    expect(at(weigh(2, 15, () => 70))).toEqual({ kind: 'early', readyOn: null, weighInsToGo: 2 });
  });
  it('gives no date when there isn’t an honest one', () => {
    expect(at(weigh(20, 1, () => 68)).kind).toBe('unclear');
    expect(at(weigh(20, 1, (b) => 68 - b * 0.03)).kind).toBe('away');
    expect(at(weigh(28, 1, (b) => 69 + b * 0.008), { ...goal, targetWeightKg: 60 }).kind).toBe('far');
    expect(at(weigh(10, 2, (b) => 67 + b * 0.05, addDays(TODAY, -11))).kind).toBe('stale');
  });
  it('notices the goal is reached or close', () => {
    expect(at(weigh(20, 1, (b) => 65 + b * 0.05)).kind).toBe('reached');
    expect(at(weigh(20, 1, (b) => 65.02 + b * 0.04)).kind).toBe('close');
  });
  it('never forecasts a pace the app wouldn’t plan for', () => {
    const f = at(weigh(20, 1, (b) => 68 + b * 0.3));
    expect(f).toMatchObject({ kind: 'ready', eased: true });
    expect(f.kind === 'ready' && f.kgPerWeek).toBeCloseTo(0.689, 2);
  });
  it('keeps the pace when the target changes, but not when it turns around', () => {
    const now = { ...goal, id: 'n', startDate: '2027-02-27', targetWeightKg: 64 };
    const weights = weigh(20, 1, (b) => 67 + b * 0.05);
    expect(at(weights, now, [now, { ...goal, isActive: false, endDate: '2027-02-27' }]).kind).toBe('ready');
    expect(at(weights, now, [now, { ...goal, targetWeightKg: 75, isActive: false, endDate: '2027-02-27' }]).kind).toBe('early');
  });
  it('doesn’t compare with a goal date that has passed', () => {
    expect(at(weigh(20, 1, (b) => 67 + b * 0.05), { ...goal, targetDate: '2027-02-28' })).toMatchObject({ kind: 'ready', ahead: null });
  });
  it('is only as exact as a forecast can be', () => {
    expect(roughly('2027-03-20', TODAY)).toBe('20 March');
    expect(['2027-05-10', '2027-05-11', '2027-05-21', '2028-01-15'].map((d) => roughly(d, TODAY))).toEqual(['early May', 'mid-May', 'late May', 'mid-January 2028']);
    expect([10, 21, 62, 120].map(roughLength)).toEqual(['1 week', '3 weeks', '2 months', '4 months']);
  });
});
