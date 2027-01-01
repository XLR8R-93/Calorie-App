export type Sex = 'male' | 'female';
export type EnergyUnit = 'kcal' | 'kJ';

export const KJ_PER_KCAL = 4.184;
export const KCAL_PER_KG = 7700;

export const kjToKcal = (kj: number) => kj / KJ_PER_KCAL;
export const kcalToKj = (kcal: number) => kcal * KJ_PER_KCAL;
export const toUnit = (kcal: number, unit: EnergyUnit) => (unit === 'kJ' ? kcalToKj(kcal) : kcal);
export const fromUnit = (value: number, unit: EnergyUnit) => (unit === 'kJ' ? kjToKcal(value) : value);

/**
 * Daily movement WITHOUT workouts. Logged exercise is added to the budget
 * separately, so including workouts here would count them twice.
 */
export const ACTIVITY_LEVELS = [
  { value: 1.2, label: 'Mostly sitting', detail: 'Desk job, little walking' },
  { value: 1.375, label: 'Lightly active', detail: 'On your feet some of the day' },
  { value: 1.55, label: 'Active', detail: 'On your feet most of the day' },
  { value: 1.725, label: 'Very active', detail: 'Physical job' },
] as const;

/** Mifflin-St Jeor. */
export function bmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

/** One MET: what the body burns at rest, already part of the daily budget. */
const restingKcal = (weightKg: number, minutes: number) => ((3.5 * weightKg) / 200) * minutes;

export function metNetKcal(met: number, weightKg: number, minutes: number): number {
  return Math.max(0, met - 1) * restingKcal(weightKg, minutes);
}

/** Keytel et al. Gives gross calories, resting burn included. */
export function keytelGrossKcal(sex: Sex, heartRate: number, weightKg: number, age: number, minutes: number): number {
  const kjPerMin =
    sex === 'male'
      ? -55.0969 + 0.6309 * heartRate + 0.1988 * weightKg + 0.2017 * age
      : -20.4022 + 0.4472 * heartRate - 0.1263 * weightKg + 0.074 * age;
  return kjToKcal(kjPerMin) * minutes;
}

/** Keytel less resting burn, so it compares like for like with metNetKcal. */
export function keytelNetKcal(sex: Sex, heartRate: number, weightKg: number, age: number, minutes: number): number {
  return Math.max(0, keytelGrossKcal(sex, heartRate, weightKg, age, minutes) - restingKcal(weightKg, minutes));
}

/** Keytel was fitted on moderate to hard exercise; below this it is unreliable. */
export const MIN_RELIABLE_HEART_RATE = 90;

export interface ExerciseInput {
  sex: Sex;
  weightKg: number;
  age: number;
  met: number;
  minutes: number;
  heartRate?: number | null;
}

export function exerciseBurn(i: ExerciseInput): { method: 'MET' | 'Keytel'; netKcal: number } {
  if (i.heartRate && i.heartRate >= MIN_RELIABLE_HEART_RATE) {
    return { method: 'Keytel', netKcal: keytelNetKcal(i.sex, i.heartRate, i.weightKg, i.age, i.minutes) };
  }
  return { method: 'MET', netKcal: metNetKcal(i.met, i.weightKg, i.minutes) };
}
