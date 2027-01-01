import { useState } from 'preact/hooks';
import type { Day } from '../core/dates';
import type { EnergyUnit } from '../core/energy';
import { pricedItems, sameItems } from '../core/summary';
import { MEALS, type FoodLog, type Meal, type SavedItem, type SavedMeal } from '../core/types';
import { getData, newId, put, remove, useData } from '../store';
import { deleteWithUndo, repeatLogs, timeOn } from './food';
import { energy, Field, grams, Icon, Segmented, Sheet, SwipeRow, toast, unitName } from './kit';

export const mealTitle = (m: Meal) => (m === 'Snack' ? 'Snacks' : m);
const total = (xs: { calculatedKcal: number }[]) => xs.reduce((a, x) => a + x.calculatedKcal, 0);
const savedKcal = (m: SavedMeal) => total(pricedItems(m, getData().foods));

/** Logs every food in a saved meal at once, with one tap to take it back. */
export async function logSaved(saved: SavedMeal, day: Day, meal: Meal = saved.mealType) {
  const at = timeOn(day);
  const logs: FoodLog[] = pricedItems(saved, getData().foods).map((x, i) => ({ ...x, id: newId(), day, at: at + i, mealType: meal }));
  await put('foodLogs', ...logs);
  toast(`${saved.name} logged`, () => void remove('foodLogs', ...logs.map((l) => l.id)));
}

/** A new saved meal from foods already logged. */
export const draftMeal = (meal: Meal, logs: FoodLog[]): SavedMeal => ({
  id: newId(),
  name: `My usual ${meal.toLowerCase()}`,
  mealType: meal,
  savedAt: Date.now(),
  items: logs.map(({ barcode, foodName, gramsConsumed, calculatedKcal, proteinG, carbsG, fatG }) => ({ barcode, foodName, gramsConsumed, calculatedKcal, proteinG, carbsG, fatG })),
});

export function MealSection({ meal, logs, before, beforeLabel, day, today, unit, onAdd, onEdit, onSave }: {
  meal: Meal;
  logs: FoodLog[];
  /** The same meal on the day before, offered while this one is empty. */
  before: FoodLog[];
  beforeLabel: string;
  day: Day;
  today: Day;
  unit: EnergyUnit;
  onAdd: () => void;
  onEdit: (l: FoodLog) => void;
  onSave: (m: SavedMeal) => void;
}) {
  const { savedMeals } = useData();
  const usual = logs.length ? [] : savedMeals.filter((m) => m.mealType === meal).sort((a, b) => b.savedAt - a.savedAt).slice(0, 4);
  const repeat = logs.length ? [] : before;
  const canSave = logs.length > 1 && !savedMeals.some((m) => sameItems(m.items, logs));
  const title = mealTitle(meal);
  return (
    <section class="card list meal" aria-label={title}>
      <header class="meal-head">
        <h2 class="grow">{title}</h2>
        {logs.length > 0 && <span class="num">{energy(total(logs), unit)} {unitName(unit)}</span>}
        <button type="button" class="add" aria-label={`Add to ${title.toLowerCase()}`} onClick={onAdd}><Icon name="plus" size={20} /></button>
      </header>
      {logs.map((l) => (
        <SwipeRow
          key={l.id}
          label={`${l.foodName}, ${energy(l.calculatedKcal, unit)} ${unitName(unit)}. Change portion`}
          onTap={() => onEdit(l)}
          actions={[
            { label: 'Repeat', icon: 'repeat', run: () => void repeatLogs([l], today, `${l.foodName} logged again${day === today ? '' : ' today'}`) },
            { label: 'Delete', icon: 'trash', danger: true, run: () => void deleteWithUndo('foodLogs', l, 'Deleted') },
          ]}
        >
          <span class="grow"><b>{l.foodName}</b><small>{grams(l.gramsConsumed)} g</small></span>
          <span class="num">{energy(l.calculatedKcal, unit)}</span>
        </SwipeRow>
      ))}
      {(repeat.length > 0 || usual.length > 0) && (
        <div class="chips quick">
          {repeat.length > 0 && (
            <button type="button" class="chip" aria-label={`${title} same as ${beforeLabel}`} onClick={() => void repeatLogs(repeat, day, `${title} copied`)}>
              <Icon name="repeat" size={16} /><span>Same as {beforeLabel}</span><small>{energy(total(repeat), unit)}</small>
            </button>
          )}
          {usual.map((m) => (
            <button type="button" class="chip" key={m.id} aria-label={`Log ${m.name}`} onClick={() => void logSaved(m, day)}>
              <Icon name="saved" size={16} /><span>{m.name}</span><small>{energy(savedKcal(m), unit)}</small>
            </button>
          ))}
        </div>
      )}
      {canSave && (
        <button type="button" class="row link slim" onClick={() => onSave(draftMeal(meal, logs))}><Icon name="saved" size={16} />Save as a meal</button>
      )}
    </section>
  );
}

/** Saved meals at the top of the food list. Tapping one logs all of it. */
export function SavedMealRows({ meals, unit, onLog, onEdit }: { meals: SavedMeal[]; unit: EnergyUnit; onLog: (m: SavedMeal) => void; onEdit: (m: SavedMeal) => void }) {
  return (
    <div class="card list" role="group" aria-label="Saved meals">
      {meals.map((m) => (
        <SwipeRow
          key={m.id}
          label={`Log ${m.name}, ${energy(savedKcal(m), unit)} ${unitName(unit)}`}
          onTap={() => onLog(m)}
          actions={[
            { label: 'Edit', icon: 'edit', run: () => onEdit(m) },
            { label: 'Delete', icon: 'trash', danger: true, run: () => void deleteWithUndo('savedMeals', m, 'Saved meal deleted') },
          ]}
        >
          <span class="row-icon"><Icon name="saved" size={20} /></span>
          <span class="grow"><b>{m.name}</b><small class="cut">{m.items.map((x) => x.foodName).join(', ')}</small></span>
          <span class="num">{energy(savedKcal(m), unit)} {unitName(unit)}</span>
        </SwipeRow>
      ))}
    </div>
  );
}

const mealOptions = MEALS.map((m) => ({ value: m, label: m }));

export function SaveMealSheet({ meal, unit, onClose }: { meal: SavedMeal; unit: EnergyUnit; onClose: () => void }) {
  const [name, setName] = useState(meal.name);
  const [type, setType] = useState<Meal>(meal.mealType);
  const [items, setItems] = useState<SavedItem[]>(() => pricedItems(meal, getData().foods));
  const ok = name.trim() !== '' && items.length > 0;
  const save = async () => {
    if (!ok) return;
    await put('savedMeals', { ...meal, name: name.trim(), mealType: type, items });
    toast('Saved. Log it in one tap next time.');
    onClose();
  };
  return (
    <Sheet title="Saved meal" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="card list">
          <Field label="Name" value={name} onInput={setName} error={name.trim() ? null : 'Give it a name.'} autocapitalize="sentences" />
        </div>
        <Segmented label="Meal" options={mealOptions} value={type} onChange={setType} />
        <div class="card list">
          {items.map((x, i) => (
            <div class="row" key={i}>
              <span class="grow"><b>{x.foodName}</b><small>{grams(x.gramsConsumed)} g · {energy(x.calculatedKcal, unit)} {unitName(unit)}</small></span>
              <button type="button" class="link quiet" aria-label={`Remove ${x.foodName}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          {items.length === 0 && <p class="empty">A saved meal needs at least one food.</p>}
        </div>
        <p class="big"><b>{energy(total(items), unit)}</b> {unitName(unit)}</p>
        <button class="primary" disabled={!ok}>Save meal</button>
      </form>
    </Sheet>
  );
}
