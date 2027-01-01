import type { Day } from './dates';
import type { EnergyUnit, Sex } from './energy';
import type { FoodItem } from './food';

export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
export type Meal = (typeof MEALS)[number];

export interface UserProfile {
  id: 'me';
  heightCm: number;
  birthDate: Day;
  sex: Sex;
  activityMultiplier: number;
  preferredUnit: EnergyUnit;
  proteinFloorG: number;
  dailyWaterGoalMl: number;
}
export interface GoalRecord {
  id: string;
  startWeightKg: number;
  targetWeightKg: number;
  startDate: Day;
  targetDate: Day;
  isActive: boolean;
  /** Day it was archived, so past days keep the goal they had. */
  endDate?: Day;
}
export interface WeightEntry { id: string; day: Day; at: number; weightKg: number; note: string }
export interface WaterLog { id: string; day: Day; at: number; amountMl: number }
export interface PendingBarcode {
  id: string;
  barcode: string;
  scannedDate: number;
  /** ready: details arrived and the food is waiting to be logged. */
  status: 'pending' | 'failed' | 'ready';
  attempts: number;
}
/** Name and nutrition are copied in, so editing a food never rewrites history. */
export interface FoodLog {
  id: string;
  day: Day;
  at: number;
  mealType: Meal;
  barcode: string;
  foodName: string;
  gramsConsumed: number;
  calculatedKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
export interface ExerciseLog {
  id: string;
  day: Day;
  at: number;
  activityName: string;
  durationMinutes: number;
  metValue: number;
  avgHeartRate: number | null;
  calculationMethod: 'MET' | 'Keytel';
  netCaloriesBurned: number;
}

export interface Data {
  profile: UserProfile[];
  goals: GoalRecord[];
  weights: WeightEntry[];
  water: WaterLog[];
  foods: FoodItem[];
  pending: PendingBarcode[];
  foodLogs: FoodLog[];
  exercises: ExerciseLog[];
}
export const TABLES = ['profile', 'goals', 'weights', 'water', 'foods', 'pending', 'foodLogs', 'exercises'] as const;
export type Table = (typeof TABLES)[number];
export const emptyData = (): Data => ({
  profile: [], goals: [], weights: [], water: [], foods: [], pending: [], foodLogs: [], exercises: [],
});
