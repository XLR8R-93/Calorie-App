import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { dayOf, type Day } from '../core/dates';
import { fromUnit, toUnit, type EnergyUnit } from '../core/energy';
import { looksWrong, portion, type FoodItem } from '../core/food';
import { mealForHour } from '../core/summary';
import { MEALS, type FoodLog, type Meal } from '../core/types';
import { getData, newId, put, remove, useData, write } from '../store';
import { energy, Field, grams, Icon, inRange, NumberField, parseNumber, Segmented, Sheet, show, toast } from './kit';

const mealOptions = MEALS.map((m) => ({ value: m, label: m }));

/** Keeps a log on the day being viewed, at the current time of day. */
export function timeOn(day: Day): number {
  const now = new Date();
  if (dayOf(now) === day) return now.getTime();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes()).getTime();
}

export function FoodPicker({ unit, onClose, onPick, onScan, onCustom }: { unit: EnergyUnit; onClose: () => void; onPick: (f: FoodItem) => void; onScan: () => void; onCustom: () => void }) {
  const data = useData();
  const [q, setQ] = useState('');
  const foods = useMemo(() => {
    const last = new Map<string, number>();
    for (const l of data.foodLogs) last.set(l.barcode, Math.max(last.get(l.barcode) ?? 0, l.at));
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return data.foods
      .filter((f) => words.every((w) => `${f.name} ${f.brand}`.toLowerCase().includes(w)))
      .sort((a, b) => (last.get(b.barcode) ?? 0) - (last.get(a.barcode) ?? 0) || a.name.localeCompare(b.name))
      .slice(0, 60);
  }, [data, q]);
  return (
    <Sheet title="Add food" onClose={onClose}>
      <div class="two">
        <button type="button" class="tile" onClick={onScan}><Icon name="scan" />Scan barcode</button>
        <button type="button" class="tile" onClick={onCustom}><Icon name="plus" />New food</button>
      </div>
      {data.foods.length > 0 && (
        <label class="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search your foods" aria-label="Search your foods" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
      )}
      {foods.length > 0 ? (
        <div class="card list">
          {foods.map((f) => (
            <button type="button" class="row" key={f.barcode} onClick={() => onPick(f)}>
              <span class="grow"><b>{f.name}</b>{f.brand && <small>{f.brand}</small>}</span>
              <span class="num">{energy(f.kcalPer100g, unit)} <small>{unit} / 100 g</small></span>
            </button>
          ))}
        </div>
      ) : (
        <p class="empty">{q ? 'None of your saved foods match. Scan it or add it as a new food.' : 'Foods you scan or add are saved here, ready to log again.'}</p>
      )}
    </Sheet>
  );
}

/** Logs a new portion, or changes one already logged. */
export function PortionSheet({ food, log, day, unit, onClose, onEditFood }: { food: FoodItem; log?: FoodLog; day: Day; unit: EnergyUnit; onClose: () => void; onEditFood: () => void }) {
  const last = useRef(
    getData().foodLogs.filter((l) => l.barcode === food.barcode).sort((a, b) => b.at - a.at)[0]?.gramsConsumed,
  ).current;
  const start = log?.gramsConsumed ?? last ?? food.servingSizeG ?? 100;
  const [text, setText] = useState(show(start));
  const [meal, setMeal] = useState<Meal>(log?.mealType ?? mealForHour(new Date().getHours()));
  const g = parseNumber(text);
  const valid = inRange(g, 0.1, 5000);
  const p = portion(food, valid ? g : 0);
  const serving = food.servingSizeG;
  const max = Math.max(300, Math.ceil(((serving ?? 0) * 4) / 50) * 50, Math.ceil((start * 1.5) / 50) * 50);
  const step = serving ?? 10;
  const set = (n: number) => setText(show(Math.max(0, n)));

  const save = async () => {
    if (!valid) return;
    await put('foodLogs', {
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
    });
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
        {!food.isCustom && looksWrong(food) && (
          <p class="note">These numbers don’t add up: {energy(food.kcalPer100g, unit)} {unit} per 100 g. Compare them with the label and tap Edit details to fix them.</p>
        )}
        <p class="big"><b>{energy(p.kcal, unit)}</b> {unit}</p>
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
          <p class="hint">{serving ? `${show((g ?? 0) / serving, 2)} × ${show(serving)} g serving` : 'For drinks, use ml as grams.'}</p>
        </div>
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
    };
    await put('foods', food);
    onSaved(food);
  };

  return (
    <Sheet title={initial.kcalPer100g === undefined ? 'New food' : 'Edit food'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {note && <p class="note">{note}</p>}
        <div class="card list">
          <Field label="Name" value={name} onInput={setName} error={err('name')} placeholder="Required" autocapitalize="sentences" />
          <Field label="Brand" value={brand} onInput={setBrand} placeholder="Optional" />
        </div>
        <h3 class="section">From the “per 100 g” column</h3>
        <div class="card list">
          <NumberField
            label="Energy"
            value={en}
            onInput={setEn}
            error={err('energy')}
            suffix={unit}
          />
          <div class="unit-bar">
            <span class="hint">{kcal !== null ? `= ${energy(kcal, unit === 'kJ' ? 'kcal' : 'kJ')} ${unit === 'kJ' ? 'kcal' : 'kJ'}` : 'Labels show kJ first'}</span>
            <Segmented label="Energy unit" options={[{ value: 'kJ', label: 'kJ' }, { value: 'kcal', label: 'kcal' }]} value={unit} onChange={switchUnit} />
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

export async function deleteWithUndo(table: 'foodLogs' | 'exercises' | 'weights', row: { id: string }, message: string) {
  await remove(table, row.id);
  toast(message, () => void write([{ table, put: [row as never] }]));
}

export function useMounted() {
  const m = useRef(true);
  useEffect(() => () => void (m.current = false), []);
  return m;
}
