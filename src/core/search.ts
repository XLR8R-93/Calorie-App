import type { FoodItem, Measure } from './food';

/** One searchable food. */
export interface Entry {
  food: FoodItem;
  /** The name and brand as plain words. */
  name: string;
  /** Every word that finds it, with a space either side: the name, other spellings of it, then the rest. */
  text: string;
  /** Where the name and its other spellings end in `text`. */
  end: number;
  /** Extra points for everyday foods, well-known products and short, plain names. */
  bonus: number;
}

/** Different words and spellings for the same food. Typing any of them finds all of them. */
const ALIKE = [
  ['yoghurt', 'yogurt'], ['hommus', 'hummus', 'houmous', 'humus'], ['chilli', 'chili'], ['omelette', 'omelet'], ['cappuccino', 'cappucino'],
  ['sausage', 'snag'], ['prawn', 'shrimp'], ['zucchini', 'courgette'], ['eggplant', 'aubergine'], ['coriander', 'cilantro'], ['potato', 'spud'],
  ['chips', 'fries'], ['wholemeal', 'wholewheat'], ['mcdonalds', 'maccas'], ['doughnut', 'donut'], ['biscuit', 'cookie', 'bikkie'], ['lolly', 'candy'],
  ['rockmelon', 'cantaloupe'], ['lasagne', 'lasagna'], ['feta', 'fetta'], ['haloumi', 'halloumi'], ['vegetable', 'veggie', 'vegie'], ['chicken', 'chook'],
  ['hamburger', 'burger'], ['multigrain', 'mixed grain'], ['weet bix', 'weetbix'], ['barbecue', 'bbq'],
];
/** Short forms that are only worth swapping once typed in full. */
const SHORT: Record<string, string> = { oj: 'orange juice', avos: 'avocado', brekkie: 'breakfast', soda: 'soft drink', weetbix: 'weet bix' };

export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();

/** "eggs" finds "egg", "berries" finds "berry" and "tomatoes" finds "tomato". */
function singular(w: string): string {
  if (w.length < 4 || w === 'fries' || /(ss|us|is)$/.test(w)) return w;
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(o|x|ch|sh|s)es$/.test(w)) return w.slice(0, -2);
  return w.endsWith('s') ? w.slice(0, -1) : w;
}

const others = new Map(ALIKE.flatMap((group) => group.map((w) => [singular(w), group.filter((x) => x !== w).join(' ')] as const)));

const EVERYDAY = 15;

export const makeEntry = (food: FoodItem, bonus = 0, alsoCalled = ''): Entry => {
  const name = plain(`${food.name} ${food.brand}`);
  const spellings = (words: string) => [words, ...words.split(' ').flatMap((w) => others.get(singular(w)) ?? [])].join(' ');
  const called = spellings(name);
  // Everyday foods already come in a chosen order, so only the rest are ordered by length.
  return { food, name, bonus: bonus >= EVERYDAY ? bonus : bonus - Math.min(8, name.length / 8), text: ` ${called} ${spellings(plain(alsoCalled))} `, end: called.length };
};

/** Points for one typed word, or -1 if the food doesn't have it. Whole words beat beginnings of words. */
function wordScore({ text, end: shown }: Entry, word: string): number {
  let best = -1;
  const stem = singular(word);
  for (const w of stem === word ? [word] : [word, stem]) {
    for (let at = text.indexOf(` ${w}`); at >= 0; at = text.indexOf(` ${w}`, at + 1)) {
      const end = text.indexOf(' ', at + 1);
      const found = text.slice(at + 1, end);
      // "eg" is closer to "egg" than to "eggplant".
      let s = singular(found) === stem ? 12 : 8 * (w.length / found.length);
      // A word that isn't in the name shown counts for less.
      if (at > shown) s /= 3;
      if (s > best) best = s;
    }
  }
  return best;
}

export function search(entries: Entry[], query: string, limit = 30): FoodItem[] {
  const words = plain(query).split(' ').filter(Boolean).flatMap((w) => (SHORT[w] ?? w).split(' '));
  if (!words.length) return [];
  const hits: { e: Entry; s: number }[] = [];
  next: for (const e of entries) {
    let s = e.bonus;
    let leads = false;
    for (const word of words) {
      const w = wordScore(e, word);
      if (w < 0) continue next;
      s += w;
      leads ||= e.name.startsWith(word) || e.name.startsWith(singular(word));
    }
    if (leads) s += 10;
    hits.push({ e, s });
  }
  // The same product is often listed several times, once for each pack size.
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  for (const { e } of hits.sort((a, b) => b.s - a.s)) {
    if (out.length === limit) break;
    if (seen.has(e.name)) continue;
    seen.add(e.name);
    out.push(e.food);
  }
  return out;
}

/** Swaps, drops or adds one letter in the last resort, so "brocoli" still finds broccoli. */
export function respell(query: string, vocabulary: Set<string>): string | null {
  let changed = false;
  const words = plain(query).split(' ').map((w) => {
    if (w.length < 4 || vocabulary.has(w) || vocabulary.has(singular(w))) return w;
    for (const v of vocabulary) {
      if (v[0] === w[0] && Math.abs(v.length - w.length) <= 1 && oneEditApart(v, w)) {
        changed = true;
        return v;
      }
    }
    return w;
  });
  return changed ? words.join(' ') : null;
}

function oneEditApart(a: string, b: string): boolean {
  if (a.length < b.length) [a, b] = [b, a];
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** Still found, but never ahead of what most people mean. */
const UNUSUAL = /\b(emu|quail|duck|goat|kangaroo|camel|buffalo|crocodile|venison|uncooked|dry powder|infant|toddler|breast milk|preserved|dehydrated|commercial|offal|tongue|brain)\b/i;

type BasicRow = [id: string, name: string, kcal: number, protein: number, carbs: number, fat: number, alsoCalled: string, measures: Measure[], everyday: number];
type ProductRow = [barcode: string, name: string, brand: string, kcal: number, protein: number, carbs: number, fat: number, serving: number];

export const fromBasic = ([id, name, kcal, p, c, f, alsoCalled, measures, everyday]: BasicRow): Entry =>
  makeEntry(
    {
      barcode: `basic-${id}`, name, brand: '', kcalPer100g: kcal, proteinPer100g: p, carbsPer100g: c, fatPer100g: f,
      servingSizeG: measures[0]?.[1] ?? null, isCustom: false, ...(measures.length ? { measures } : {}),
    },
    everyday ? EVERYDAY + 3 - Math.min(3, everyday / 100) : UNUSUAL.test(name) ? 0 : 6,
    alsoCalled,
  );

export const fromProduct = ([barcode, name, brand, kcal, p, c, f, serving]: ProductRow, index: number): Entry =>
  makeEntry(
    { barcode, name, brand, kcalPer100g: kcal, proteinPer100g: p, carbsPer100g: c, fatPer100g: f, servingSizeG: serving || null, isCustom: false },
    // Best-known products come first in the file. Entries without a brand are often vague.
    Math.max(0, 4 - Math.log10(index + 1)) - (brand ? 0 : 5),
  );
