import { bmr, KCAL_PER_KG, type Sex } from './energy';
import { addDays, daysBetween, type Day } from './dates';

/** Fastest change the budget will plan for: 1% of body weight a week. */
export const MAX_WEEKLY_CHANGE = 0.01;
export const MIN_BUDGET: Record<Sex, number> = { female: 1200, male: 1500 };

export type BudgetStatus = 'none' | 'on-track' | 'capped' | 'floor' | 'reached' | 'expired';

export interface BudgetInput {
  sex: Sex;
  weightKg: number;
  heightCm: number;
  age: number;
  activityMultiplier: number;
  goal?: { startWeightKg: number; targetWeightKg: number; daysLeft: number } | null;
}

export interface Budget {
  bmr: number;
  tdee: number;
  kcal: number;
  status: BudgetStatus;
}

export function dailyBudget(i: BudgetInput): Budget {
  const rest = bmr(i.sex, i.weightKg, i.heightCm, i.age);
  const tdee = rest * i.activityMultiplier;
  const maintain = (status: BudgetStatus): Budget => ({ bmr: rest, tdee, kcal: tdee, status });
  const { goal } = i;
  if (!goal) return maintain('none');

  const losing = goal.targetWeightKg < goal.startWeightKg;
  const reached = losing ? i.weightKg <= goal.targetWeightKg : i.weightKg >= goal.targetWeightKg;
  if (reached) return maintain('reached');
  if (goal.daysLeft <= 0) return maintain('expired');

  const wanted = ((goal.targetWeightKg - i.weightKg) * KCAL_PER_KG) / goal.daysLeft;
  const cap = (MAX_WEEKLY_CHANGE * i.weightKg * KCAL_PER_KG) / 7;
  const change = Math.max(-cap, Math.min(cap, wanted));
  // Someone whose maintenance is already below the minimum is never told to eat above it.
  const floor = Math.min(MIN_BUDGET[i.sex], tdee);
  if (tdee + change < floor) return { bmr: rest, tdee, kcal: floor, status: 'floor' };
  return { bmr: rest, tdee, kcal: tdee + change, status: change === wanted ? 'on-track' : 'capped' };
}

/** Goal date for a weekly rate such as 0.5 kg. */
export function targetDateForRate(start: Day, startKg: number, targetKg: number, kgPerWeek: number): Day {
  return addDays(start, Math.ceil((Math.abs(targetKg - startKg) / Math.abs(kgPerWeek)) * 7));
}

export function weeklyRate(start: Day, target: Day, startKg: number, targetKg: number): number {
  const days = daysBetween(start, target);
  return days > 0 ? ((targetKg - startKg) / days) * 7 : 0;
}

/** Protein sits at the chosen floor, fat at 30% of energy, carbs take the rest. */
export function macroTargets(kcal: number, proteinFloorG: number) {
  const fat = (kcal * 0.3) / 9;
  return { protein: proteinFloorG, fat, carbs: Math.max(0, (kcal - proteinFloorG * 4 - fat * 9) / 4) };
}
