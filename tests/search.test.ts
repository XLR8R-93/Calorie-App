import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fromBasic, fromProduct, respell, search } from '../src/core/search';

const foods = (file: string) => JSON.parse(readFileSync(`public/${file}`, 'utf8')).foods;
const basics = foods('basics.json').map(fromBasic);
const all = [...basics, ...foods('products.json').map(fromProduct)];
const names = (q: string, n = 5) => search(all, q, n).map((f) => f.name);

// What people mean when they type the everyday word, or only the start of it.
it.each([
  ['eg', 'Egg, boiled'], ['eggs', 'Egg, boiled'], ['fried egg', 'Egg, fried'], ['ban', 'Banana'], ['strawberries', 'Strawberries'], ['milk', 'Milk, full cream'],
  ['brown rice', 'Rice, brown, cooked'], ['chicken breast', 'Chicken breast, cooked'], ['steak', 'Steak, cooked, trimmed'], ['toast', 'Toast, white'],
  ['yogurt', 'Yoghurt, natural'], ['hummus', 'Hummus'], ['hommus', 'Hummus'], ['fries', 'Hot chips (fries), takeaway'], ['nuts', 'Mixed nuts, salted'],
  ['flat white', 'Coffee, flat white, latte or cappuccino, full cream milk'], ['weetbix', 'Wheat biscuits (like Weet-Bix)'], ['tim tam', 'Tim Tams'],
])('"%s" starts with %s', (typed, first) => expect(names(typed, 1)).toEqual([first]));

it('needs every word, in any order', () => {
  expect(names('sandwich egg', 1)).toEqual(['Sandwich, egg']);
  expect(search(all, 'egg zzzz')).toEqual([]);
  expect(search(all, '  ')).toEqual([]);
});

it('lists a product sold in several sizes once', () => {
  const r = search(all, 'vegemite', 30).map((f) => `${f.name} ${f.brand}`.toLowerCase());
  expect(new Set(r).size).toBe(r.length);
});

it('forgives one wrong letter', () => {
  const words = new Set<string>(basics.flatMap((e: { text: string }) => e.text.trim().split(' ')));
  expect(respell('brocoli', words)).toBe('broccoli');
  expect(respell('avacado', words)).toBe('avocado');
  expect(respell('banana', words)).toBeNull();
});

it('has believable numbers and amounts', () => {
  for (const { food: f } of all) {
    const macros = f.proteinPer100g + f.carbsPer100g + f.fatPer100g;
    if (!(f.kcalPer100g >= 0 && f.kcalPer100g <= 950 && macros >= 0 && macros <= 110)) throw new Error(JSON.stringify(f));
    for (const [label, g] of f.measures ?? []) if (!label || !(g > 0 && g < 6000)) throw new Error(JSON.stringify(f));
  }
  const egg = search(all, 'egg boiled', 1)[0];
  expect(egg.measures?.[0]).toEqual(['egg', 47]);
  expect(egg.kcalPer100g).toBe(136);
});
