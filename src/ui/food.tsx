import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { dayOf, type Day } from '../core/dates';
import { fromUnit, toUnit, type EnergyUnit } from '../core/energy';
import { loadCatalogue, suggest } from '../catalogue';
import { looksWrong, portion, type FoodItem, type Measure } from '../core/food';
import { makeEntry, plain, search } from '../core/search';
import { mealForHour } from '../core/summary';
import { MEALS, type FoodLog, type Meal, type SavedMeal } from '../core/types';
import { getData, newId, put, remove, useData, write } from '../store';
import { SavedMealRows } from './meals';
import { energy, Field, grams, Icon, inRange, NumberField, parseNumber, Segmented, Sheet, show, toast, unitName } from './kit';

const mealOptions = MEALS.map((m) => ({ value: m, label: m }));

/** Keeps a log on the day being viewed, at the current time of day. */
export function timeOn(day: Day): number {
  const now = new Date();
  if (dayOf(now) === day) return now.getTime();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes()).getTime();
}

/** Foods matching what has been typed so far: the person's own first, then the built-in lists. */
function useSuggestions(q: string, limit: number): { foods: FoodItem[]; ready: boolean | null } {
  const data = useData();
  // null while loading, false if the lists couldn't be fetched.
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    loadCatalogue().then(() => !gone && setReady(true), () => !gone && setReady(false));
    return () => void (gone = true);
  }, []);
  const own = useMemo(() => {
    const times = new Map<string, number>();
    for (const l of data.foodLogs) times.set(l.barcode, (times.get(l.barcode) ?? 0) + 1);
    return data.foods.map((f) => makeEntry(f, Math.min(5, times.get(f.barcode) ?? 0)));
  }, [data.foods, data.foodLogs]);
  const foods = useMemo(() => {
    if (!q.trim()) return [];
    const mine = search(own, q, 5);
    const known = new Set(own.map((e) => e.food.barcode));
    return [...mine, ...suggest(q, limit).filter((f) => !known.has(f.barcode))].slice(0, limit);
  }, [own, q, ready]);
  return { foods, ready };
}

/** The amount a new log starts on, in words: "1 egg (47 g)", "½ cup (78 g)" or "100 g". */
function usualAmount(food: FoodItem): [grams: number, words: string] {
  const [label, g] = food.measures?.[0] ?? ['serve', food.servingSizeG];
  if (!g) return [100, '100 g'];
  return [g, `${/^[a-z]/i.test(label) ? '1 ' : ''}${label}, ${show(g, 0)} g`];
}

function FoodRow({ food, unit, onPick }: { food: FoodItem; unit: EnergyUnit; onPick: (f: FoodItem) => void }) {
  const [g, words] = usualAmount(food);
  const p = portion(food, g);
  return (
    <button type="button" class="row food" onClick={() => onPick(food)}>
      <span class="grow">
        <b>{food.name}</b>
        <small>{food.brand && `${food.brand} · `}{words}</small>
        <small>Protein {show(p.protein, 0)}&nbsp;g · Carbs {show(p.carbs, 0)}&nbsp;g · Fat {show(p.fat, 0)}&nbsp;g</small>
      </span>
      <span class="num">{energy(p.kcal, unit)} {unitName(unit)}</span>
    </button>
  );
}

export function FoodPicker({ title, unit, onClose, onPick, onScan, onCustom, onSavedMeal, onEditMeal }: {
  title: string; unit: EnergyUnit; onClose: () => void; onPick: (f: FoodItem) => void; onScan: () => void; onCustom: (name: string) => void;
  onSavedMeal: (m: SavedMeal) => void; onEditMeal: (m: SavedMeal) => void;
}) {
  const data = useData();
  const [q, setQ] = useState('');
  const { foods, ready } = useSuggestions(q, 40);
  const recent = useMemo(() => {
    const last = new Map<string, number>();
    for (const l of data.foodLogs) last.set(l.barcode, Math.max(last.get(l.barcode) ?? 0, l.at));
    return [...data.foods]
      .sort((a, b) => (last.get(b.barcode) ?? 0) - (last.get(a.barcode) ?? 0) || a.name.localeCompare(b.name))
      .slice(0, 40);
  }, [data.foods, data.foodLogs]);
  const typing = q.trim() !== '';
  const shown = typing ? foods : recent;
  const meals = data.savedMeals
    .filter((m) => plain(q).split(' ').every((w) => plain(m.name).includes(w)))
    .sort((a, b) => b.savedAt - a.savedAt);
  return (
    <Sheet title={title} onClose={onClose} tall>
      <label class="search sticky">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Type a food, such as eggs" aria-label="Search foods" autocomplete="off" autocorrect="off" spellcheck={false} enterkeyhint="search" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </label>
      {!typing && (
        <div class="two">
          <button type="button" class="tile" onClick={onScan}><Icon name="scan" />Scan barcode</button>
          <button type="button" class="tile" onClick={() => onCustom('')}><Icon name="plus" />New food</button>
        </div>
      )}
      {!typing && meals.length > 0 && <h3 class="section">Saved meals</h3>}
      {meals.length > 0 && <SavedMealRows meals={meals} unit={unit} onLog={onSavedMeal} onEdit={onEditMeal} />}
      {!typing && recent.length > 0 && <h3 class="section">Recent</h3>}
      {shown.length > 0 && (
        <div class="card list" aria-label={typing ? 'Suggestions' : 'Recent foods'} role="group">
          {shown.map((f) => <FoodRow key={f.barcode} food={f} unit={unit} onPick={onPick} />)}
        </div>
      )}
      {typing && ready === null && <p class="empty">Loading the food list…</p>}
      {typing && ready === false && <p class="note">The food list couldn’t be loaded, so only your own foods are shown. Connect to the internet and open this again.</p>}
      {typing && ready === true && foods.length + meals.length === 0 && <p class="empty">Nothing matches “{q.trim()}”.</p>}
      {typing && ready !== null && (
        <button type="button" class="secondary wide" onClick={() => onCustom(q.trim())}>Add “{q.trim()}” as a new food</button>
      )}
    </Sheet>
  );
}

/** Logs a new portion, or changes one already logged. */
export function PortionSheet({ food, log, meal: preset, day, unit, onClose, onEditFood }: { food: FoodItem; log?: FoodLog; meal?: Meal; day: Day; unit: EnergyUnit; onClose: () => void; onEditFood: () => void }) {
  const last = useRef(
    getData().foodLogs.filter((l) => l.barcode === food.barcode).sort((a, b) => b.at - a.at)[0]?.gramsConsumed,
  ).current;
  const start = log?.gramsConsumed ?? last ?? food.servingSizeG ?? 100;
  const [text, setText] = useState(show(start));
  const [meal, setMeal] = useState<Meal>(log?.mealType ?? preset ?? mealForHour(new Date().getHours()));
  const g = parseNumber(text);
  const valid = inRange(g, 0.1, 5000);
  const p = portion(food, valid ? g : 0);
  const measures = food.measures ?? [];
  const [measure, setMeasure] = useState<Measure | null>(
    () => [...measures].reverse().find(([, w]) => Math.abs(start / w - Math.round(start / w)) < 0.01) ?? measures[0] ?? null,
  );
  const serving = measure?.[1] ?? food.servingSizeG;
  const max = Math.max(300, Math.ceil(((serving ?? 0) * 4) / 50) * 50, Math.ceil((start * 1.5) / 50) * 50);
  const step = serving ?? 10;
  const set = (n: number) => setText(show(Math.max(0, n)));

  const save = async () => {
    if (!valid) return;
    const entry: FoodLog = {
      id: log?.id ?? newId(),
      day: log?.day ?? day,
      at: log?.at ?? timeOn(day),
      mealType: meal,
      barcode: food.barcode,
      foodName: food.name,
      gramsConsumed: g,
      calculatedKcal: p.kcal,
      proteinG: p.protein,
      carbsG: p.carbs,
      fatG: p.fat,
    };
    // A food from the built-in lists joins the person's own foods once it is logged.
    const isNew = !getData().foods.some((f) => f.barcode === food.barcode);
    await write([{ table: 'foodLogs', put: [entry] }, ...(isNew ? [{ table: 'foods' as const, put: [food] }] : [])]);
    const done = getData().pending.filter((x) => x.barcode === food.barcode).map((x) => x.id);
    if (done.length) await remove('pending', ...done);
    onClose();
  };

  return (
    <Sheet title={log ? 'Change portion' : 'Log food'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="food-title">
          <h3>{food.name}</h3>
          <p>{food.brand}{food.brand && ' · '}<button type="button" class="link" onClick={onEditFood}>Edit details</button></p>
        </div>
        {!food.isCustom && !food.barcode.startsWith('basic-') && looksWrong(food) && (
          <p class="note">These numbers don’t add up: {energy(food.kcalPer100g, unit)} {unitName(unit)} per 100 g. Compare them with the label and tap Edit details to fix them.</p>
        )}
        <p class="big"><b>{energy(p.kcal, unit)}</b> {unitName(unit)}</p>
        <div class="three">
          <div><b>{grams(p.protein)} g</b><small>Protein</small></div>
          <div><b>{grams(p.carbs)} g</b><small>Carbs</small></div>
          <div><b>{grams(p.fat)} g</b><small>Fat</small></div>
        </div>
        <div class="card pad">
          <div class="stepper">
            <button type="button" aria-label={serving ? 'One serving less' : '10 grams less'} onClick={() => set((g ?? 0) - step)}>−</button>
            <label><input inputMode="decimal" aria-label="Grams" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} /> g</label>
            <button type="button" aria-label={serving ? 'One serving more' : '10 grams more'} onClick={() => set((g ?? 0) + step)}>+</button>
          </div>
          <input type="range" aria-label="Portion in grams" min={0} max={max} step={5} value={valid ? g : 0} onInput={(e) => set(Number((e.target as HTMLInputElement).value))} />
          <p class="hint">
            {measure ? `${show((g ?? 0) / measure[1], 2)} × ${measure[0]} (${show(measure[1])} g)` : serving ? `${show((g ?? 0) / serving, 2)} × ${show(serving)} g serving` : 'For drinks, use ml as grams.'}
          </p>
        </div>
        {measures.length > 1 && (
          <div class="chips" role="group" aria-label="Amounts">
            {measures.map((m) => (
              <button type="button" class="chip" key={m[0]} aria-pressed={m === measure} onClick={() => { setMeasure(m); set(m[1]); }}>{m[0]}</button>
            ))}
          </div>
        )}
        <Segmented label="Meal" options={mealOptions} value={meal} onChange={setMeal} />
        <button class="primary" disabled={!valid}>{log ? 'Save' : 'Log food'}</button>
      </form>
    </Sheet>
  );
}

export function CustomFood({ initial, note, unit: preferred, onClose, onSaved }: { initial: Partial<FoodItem>; note?: string; unit: EnergyUnit; onClose: () => void; onSaved: (f: FoodItem) => void }) {
  const [name, setName] = useState(initial.name ?? '');
  const [brand, setBrand] = useState(initial.brand ?? '');
  // Australian labels lead with kilojoules.
  const [unit, setUnit] = useState<EnergyUnit>(initial.kcalPer100g === undefined ? 'kJ' : preferred);
  const [en, setEn] = useState(initial.kcalPer100g === undefined ? '' : show(toUnit(initial.kcalPer100g, preferred)));
  const [protein, setProtein] = useState(show(initial.proteinPer100g));
  const [carbs, setCarbs] = useState(show(initial.carbsPer100g));
  const [fat, setFat] = useState(show(initial.fatPer100g));
  const [serving, setServing] = useState(show(initial.servingSizeG));
  const [tried, setTried] = useState(false);

  const value = parseNumber(en);
  const kcal = value === null ? null : fromUnit(value, unit);
  const macro = (s: string) => (s.trim() === '' ? 0 : parseNumber(s));
  const [p, c, f] = [macro(protein), macro(carbs), macro(fat)];
  const s = serving.trim() === '' ? null : parseNumber(serving);
  const errors = {
    name: name.trim() ? null : 'Give it a name.',
    energy: inRange(kcal, 0, 950) ? null : value === null ? 'Enter the energy per 100 g.' : 'That’s more than pure fat. Check the number and the unit.',
    macros: inRange(p, 0, 100) && inRange(c, 0, 100) && inRange(f, 0, 100) && p + c + f <= 105 ? null : 'Protein, carbs and fat can’t add up to more than 100 g.',
    serving: serving.trim() === '' || inRange(s, 0.1, 5000) ? null : 'Enter a serving size in grams, or leave it empty.',
  };
  const err = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const switchUnit = (u: EnergyUnit) => {
    if (kcal !== null && u !== unit) setEn(show(toUnit(kcal, u)));
    setUnit(u);
  };
  // Suggestions appear under the name while it is typed, and go once one is chosen.
  const editing = initial.kcalPer100g !== undefined;
  const [suggesting, setSuggesting] = useState(false);
  const { foods: matches } = useSuggestions(!editing && suggesting && name.trim().length > 1 ? name : '', 5);
  const choose = (food: FoodItem) => {
    if (!initial.barcode) return onSaved(food);
    // A scanned barcode is being filled in, so copy the numbers and keep the barcode.
    setSuggesting(false);
    setName(food.name);
    if (!brand) setBrand(food.brand);
    setUnit(preferred);
    setEn(show(toUnit(food.kcalPer100g, preferred)));
    setProtein(show(food.proteinPer100g));
    setCarbs(show(food.carbsPer100g));
    setFat(show(food.fatPer100g));
    setServing(show(food.servingSizeG));
  };
  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const food: FoodItem = {
      barcode: initial.barcode ?? `custom-${newId()}`,
      name: name.trim(),
      brand: brand.trim(),
      kcalPer100g: kcal!,
      proteinPer100g: p!,
      carbsPer100g: c!,
      fatPer100g: f!,
      servingSizeG: s,
      isCustom: true,
      ...(initial.measures ? { measures: initial.measures } : {}),
    };
    await put('foods', food);
    onSaved(food);
  };

  return (
    <Sheet title={editing ? 'Edit food' : 'New food'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {note && <p class="note">{note}</p>}
        <div class="card list">
          <Field label="Name" value={name} onInput={(v) => { setName(v); setSuggesting(true); }} error={err('name')} placeholder="Required" autocapitalize="sentences" />
          {matches.length > 0 && (
            <div class="suggestions" role="group" aria-label="Suggestions">
              {matches.map((f) => <FoodRow key={f.barcode} food={f} unit={preferred} onPick={choose} />)}
            </div>
          )}
          <Field label="Brand" value={brand} onInput={setBrand} placeholder="Optional" />
        </div>
        <h3 class="section">From the “per 100 g” column</h3>
        <div class="card list">
          <NumberField
            label="Energy"
            value={en}
            onInput={setEn}
            error={err('energy')}
            suffix={unitName(unit)}
          />
          <div class="unit-bar">
            <span class="hint">{kcal !== null ? `= ${energy(kcal, unit === 'kJ' ? 'kcal' : 'kJ')} ${unit === 'kJ' ? 'cals' : 'kJ'}` : 'Labels show kJ first'}</span>
            <Segmented label="Energy unit" options={[{ value: 'kJ', label: 'kJ' }, { value: 'kcal', label: 'cals' }]} value={unit} onChange={switchUnit} />
          </div>
          <NumberField label="Protein" value={protein} onInput={setProtein} suffix="g" />
          <NumberField label="Carbs" value={carbs} onInput={setCarbs} suffix="g" />
          <NumberField label="Fat" value={fat} onInput={setFat} suffix="g" error={err('macros')} />
        </div>
        <div class="card list">
          <NumberField label="Serving size" value={serving} onInput={setServing} suffix="g" placeholder="Optional" error={err('serving')} />
        </div>
        <button class="primary">Save food</button>
      </form>
    </Sheet>
  );
}

/** Copies meals or workouts, with one tap to take it back. */
export async function repeatLogs(logs: FoodLog[], day: Day, message: string) {
  const at = timeOn(day);
  const copies = logs.map((l, i) => ({ ...l, id: newId(), day, at: at + i }));
  await put('foodLogs', ...copies);
  toast(message, () => void remove('foodLogs', ...copies.map((c) => c.id)));
}

export async function deleteWithUndo(table: 'foodLogs' | 'exercises' | 'weights' | 'savedMeals', row: { id: string }, message: string) {
  await remove(table, row.id);
  toast(message, () => void write([{ table, put: [row as never] }]));
}

export function useMounted() {
  const m = useRef(true);
  useEffect(() => () => void (m.current = false), []);
  return m;
}
