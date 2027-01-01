import type { FoodItem } from './core/food';
import { fromBasic, fromProduct, respell, search, type Entry } from './core/search';

/** The food lists that come with the app: everyday foods, and products sold in Australia. */
let basics: Entry[] = [];
let products: Entry[] = [];
let all: Entry[] = [];
let vocabulary: Set<string> | null = null;
let loading: Promise<void> | null = null;

async function list<T>(file: string): Promise<T[]> {
  const res = await fetch(`./${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return ((await res.json()) as { foods: T[] }).foods;
}

/** Loads once. If it fails, for example on the first visit with no signal, the next call tries again. */
export function loadCatalogue(): Promise<void> {
  loading ??= Promise.all([list<Parameters<typeof fromBasic>[0]>('basics.json'), list<Parameters<typeof fromProduct>[0]>('products.json')])
    .then(([b, p]) => {
      basics = b.map(fromBasic);
      products = p.map(fromProduct);
      all = [...basics, ...products];
    })
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

export function suggest(query: string, limit = 30): FoodItem[] {
  const hits = search(all, query, limit);
  if (hits.length >= 8 || !all.length) return hits;
  // Few matches can mean a slip of the finger. Everyday foods have reliable spelling to check against.
  vocabulary ??= new Set(basics.flatMap((e) => e.text.trim().split(' ')));
  const better = respell(query, vocabulary);
  return better ? [...new Set([...hits, ...search(all, better, limit)])].slice(0, limit) : hits;
}

export const listedProduct = (barcode: string) => products.find((e) => e.food.barcode === barcode)?.food;
