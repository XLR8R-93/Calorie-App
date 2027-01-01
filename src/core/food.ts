import { kjToKcal } from './energy';

export interface Nutrition {
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

/** A household amount and its weight, such as "1 medium" and 44 g. */
export type Measure = [label: string, grams: number];

export interface FoodItem extends Nutrition {
  barcode: string;
  name: string;
  brand: string;
  servingSizeG: number | null;
  isCustom: boolean;
  measures?: Measure[];
}

export function portion(food: Nutrition, grams: number) {
  const k = grams / 100;
  return { kcal: food.kcalPer100g * k, protein: food.proteinPer100g * k, carbs: food.carbsPer100g * k, fat: food.fatPer100g * k };
}

/**
 * Open Food Facts is filled in by volunteers and some entries are wrong. Protein
 * and carbs carry about 4 kcal a gram and fat 9, so energy far from that total
 * deserves a look at the label. The upper limit leaves room for alcohol and fibre.
 */
export function looksWrong(f: Nutrition): boolean {
  const expected = 4 * f.proteinPer100g + 4 * f.carbsPer100g + 9 * f.fatPer100g;
  return Math.abs(f.kcalPer100g - expected) > 10 && (f.kcalPer100g < expected * 0.6 || f.kcalPer100g > expected * 1.6 + 85);
}

/** Digits only, UPC-A widened to EAN-13. Null when the length or check digit is wrong. */
export function normaliseBarcode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return null;
  const body = [...digits].map(Number);
  const check = body.pop()!;
  const sum = body.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  if ((10 - (sum % 10)) % 10 !== check) return null;
  return digits.length === 12 ? `0${digits}` : digits;
}

export type LookupResult =
  | { kind: 'found'; food: FoodItem }
  /** Listed, but without the energy value we need. The name helps prefill a custom food. */
  | { kind: 'incomplete'; name: string; brand: string }
  | { kind: 'not-found' }
  | { kind: 'offline' }
  | { kind: 'busy' };

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads both the long-standing `nutriments` fields and the `nutrition` block that API 3.5 introduced. */
export function parseProduct(barcode: string, json: any): LookupResult {
  const p = json?.product;
  if (!p || json?.result?.id === 'product_not_found') return { kind: 'not-found' };

  const old = p.nutriments ?? {};
  const set = p.nutrition?.aggregated_set;
  const perHundred = set?.per === '100g' || set?.per === '100ml' ? set.nutrients ?? {} : {};
  const get = (key: string) =>
    num(old[`${key}_100g`]) ?? num(perHundred[key]?.value) ?? num(perHundred[key]?.value_computed);

  const kj = get('energy-kj') ?? get('energy');
  const kcal = get('energy-kcal') ?? (kj === null ? null : kjToKcal(kj));
  const name = String(p.product_name || p.product_name_en || p.generic_name || '').trim();
  const brand = (Array.isArray(p.brands) ? p.brands.join(', ') : String(p.brands ?? '')).split(',')[0].trim();
  // Pure fat is about 900 kcal per 100 g, so anything above is a data entry mistake.
  if (kcal === null || kcal > 950 || !name) return { kind: 'incomplete', name, brand };

  const serving = num(p.serving_quantity);
  return {
    kind: 'found',
    food: {
      barcode,
      name,
      brand,
      kcalPer100g: kcal,
      proteinPer100g: get('proteins') ?? 0,
      carbsPer100g: get('carbohydrates') ?? 0,
      fatPer100g: get('fat') ?? 0,
      servingSizeG: serving && serving > 0 ? serving : null,
      isCustom: false,
    },
  };
}

const FIELDS = 'code,product_name,product_name_en,generic_name,brands,nutriments,nutrition,serving_quantity';

export const productUrl = (barcode: string) =>
  `https://au.openfoodfacts.org/api/v3/product/${barcode}.json?fields=${FIELDS}`;

export async function lookupBarcode(barcode: string, fetcher: typeof fetch = fetch): Promise<LookupResult> {
  let res: Response;
  try {
    res = await fetcher(productUrl(barcode), { signal: AbortSignal.timeout(10_000) });
  } catch {
    return { kind: 'offline' };
  }
  if (res.status === 404) return { kind: 'not-found' };
  if (!res.ok) return { kind: 'busy' };
  try {
    return parseProduct(barcode, await res.json());
  } catch {
    return { kind: 'busy' };
  }
}
