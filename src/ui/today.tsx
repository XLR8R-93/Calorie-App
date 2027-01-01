import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays, dayToDate, type Day } from '../core/dates';
import { toUnit } from '../core/energy';
import type { FoodItem } from '../core/food';
import { greeting, repeatable, summarise } from '../core/summary';
import { MEALS, type ExerciseLog, type FoodLog, type Meal, type SavedMeal } from '../core/types';
import { newId, put, remove, useData } from '../store';
import { deleteWithUndo, timeOn } from './food';
import { celebrate, energy, Icon, SwipeRow, toast, unitName, useCountUp, useHour } from './kit';
import { MealSection } from './meals';
import { NameCard } from './settings';
import { WeekStrip } from './week';

export type TodayAction =
  | { type: 'scan' | 'exercise' | 'goal' | 'pending' }
  | { type: 'food'; meal?: Meal }
  | { type: 'saveMeal'; saved: SavedMeal }
  | { type: 'editLog'; log: FoodLog }
  | { type: 'editExercise'; log: ExerciseLog }
  | { type: 'portion'; food: FoodItem };

function Ring({ remaining, total, unit }: { remaining: number; total: number; unit: 'kcal' | 'kJ' }) {
  const r = 84;
  const len = 2 * Math.PI * r;
  const shown = useCountUp(remaining);
  const over = Math.round(toUnit(shown, unit)) < 0;
  const used = total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 1;
  return (
    <div class={`ring ${over ? 'over' : ''}`}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={r} class="ring-track" />
        <circle cx="100" cy="100" r={r} class="ring-fill" stroke-dasharray={`${used * len} ${len}`} stroke-linecap={used > 0.005 ? 'round' : 'butt'} transform="rotate(-90 100 100)" />
      </svg>
      <div class="ring-text">
        <b>{energy(Math.abs(shown), unit)}</b>
        <span>{unitName(unit)} {over ? 'over' : 'left'}</span>
      </div>
    </div>
  );
}

function Macro({ name, value, target, floor }: { name: string; value: number; target: number; floor?: boolean }) {
  // The floor marker sits at 80% so going past it stays visible.
  const scale = floor ? target / 0.8 : target;
  const pct = scale > 0 ? Math.min(100, (value / scale) * 100) : 0;
  const hit = floor && target > 0 && value >= target;
  return (
    <div class="macro">
      <div class="macro-head">
        <span>{name}</span>
        <small>{hit ? '✓ ' : ''}{Math.round(value)} / {Math.round(target)} g{floor ? ' min' : ''}</small>
      </div>
      <div class={`bar ${name.toLowerCase()}`}>
        <i style={{ width: `${pct}%` }} />
        {floor && <em />}
      </div>
    </div>
  );
}

const longDay = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });

const cheered = new Set<string>();
/** Celebrates the moment a goal is reached today, once per goal. */
function useCheer(day: Day, today: Day, goal: string, hit: boolean) {
  const last = useRef({ day, hit });
  useEffect(() => {
    const was = last.current;
    last.current = { day, hit };
    const key = `${day} ${goal}`;
    if (day !== today || was.day !== day || was.hit || !hit || cheered.has(key)) return;
    cheered.add(key);
    // Lets the sheet slide away first.
    setTimeout(() => celebrate(`${goal} goal reached`), 300);
  }, [day, today, hit]);
}

export function Today({ today, day, setDay, act }: { today: Day; day: Day; setDay: (d: Day) => void; act: (a: TodayAction) => void }) {
  const data = useData();
  const [menu, setMenu] = useState(false);
  const hour = useHour();
  const s = summarise(data, day)!;
  const p = data.profile[0];
  useCheer(day, today, 'Protein', s.targets.protein > 0 && s.macros.protein >= s.targets.protein);
  useCheer(day, today, 'Water', s.waterMl >= p.dailyWaterGoalMl);
  const before = useRef(day);
  const slide = useRef('');
  if (before.current !== day) {
    slide.current = day > before.current ? 'from-right' : 'from-left';
    before.current = day;
  }
  const unit = p.preferredUnit;
  const yesterday = addDays(day, -1);
  const repeats = repeatable(data.foodLogs, day, yesterday);
  const ready = data.pending.filter((x) => x.status === 'ready').flatMap((x) => data.foods.filter((f) => f.barcode === x.barcode));
  const waiting = data.pending.filter((x) => x.status !== 'ready');
  const title = day === today ? (p.name ? `${greeting(hour)}, ${p.name}` : 'Today') : day === addDays(today, -1) ? 'Yesterday' : 'Earlier';

  const addWater = async (amountMl: number) => {
    const id = newId();
    await put('water', { id, day, at: timeOn(day), amountMl });
    toast(`${amountMl} ml added`, () => void remove('water', id));
  };

  return (
    <main>
      <header class="top">
        <div>
          <div class="day-nav">
            <button type="button" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><Icon name="left" size={18} /></button>
            <span>{longDay.format(dayToDate(day))}</span>
            {day < today && <button type="button" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}><Icon name="right" size={18} /></button>}
          </div>
          <h1 class={day === today && p.name ? 'greeting' : ''}>{title}</h1>
        </div>
        <div class="top-actions">
          <button type="button" class="round" aria-label="Scan barcode" onClick={() => act({ type: 'scan' })}><Icon name="scan" /></button>
          <button type="button" class="round fill" aria-label="Add" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="plus" /></button>
          {menu && (
            <>
              <div class="menu-away" onClick={() => setMenu(false)} />
              <div class="menu">
                <button type="button" onClick={() => { setMenu(false); act({ type: 'food' }); }}><Icon name="today" size={20} />Add food</button>
                <button type="button" onClick={() => { setMenu(false); act({ type: 'exercise' }); }}><Icon name="run" size={20} />Log exercise</button>
              </div>
            </>
          )}
        </div>
      </header>

      <WeekStrip today={today} day={day} setDay={setDay} />

      <div class={`day-body ${slide.current}`} key={day}>
      {p.name === undefined && day === today && <NameCard profile={p} />}
      <section class="card hero">
        <Ring remaining={s.remaining} total={s.budget.kcal + s.burned} unit={unit} />
        <div class="three">
          <div><b>{energy(s.budget.kcal, unit)}</b><small>Budget</small></div>
          <div><b>{energy(s.eaten, unit)}</b><small>Eaten</small></div>
          <div><b>{energy(s.burned, unit)}</b><small>Exercise</small></div>
        </div>
        {s.budget.status === 'expired' && (
          <button type="button" class="notice" onClick={() => act({ type: 'goal' })}>Your goal date has passed, so this is your maintenance budget. Set a new goal</button>
        )}
        {s.budget.status === 'reached' && (
          <button type="button" class="notice" onClick={() => act({ type: 'goal' })}>You’ve reached your goal weight. This budget keeps you there. Set a new goal</button>
        )}
        {!s.goal && day === today && (
          <button type="button" class="notice" onClick={() => act({ type: 'goal' })}>This budget keeps your weight steady. Set a goal</button>
        )}
      </section>

      <section class="card pad macros" aria-label="Macros">
        <Macro name="Protein" value={s.macros.protein} target={s.targets.protein} floor />
        <Macro name="Carbs" value={s.macros.carbs} target={s.targets.carbs} />
        <Macro name="Fat" value={s.macros.fat} target={s.targets.fat} />
      </section>

      <section class="card water" aria-label="Water">
        <Icon name="drop" />
        <div class="grow">
          <b>{(s.waterMl / 1000).toLocaleString('en-AU', { maximumFractionDigits: 2 })} L</b>
          <small>{s.waterMl >= p.dailyWaterGoalMl ? '✓ goal reached' : `of ${(p.dailyWaterGoalMl / 1000).toLocaleString('en-AU', { maximumFractionDigits: 2 })} L`}</small>
        </div>
        <button type="button" class="pill" onClick={() => void addWater(250)}>+250 ml</button>
        <button type="button" class="pill" onClick={() => void addWater(500)}>+500 ml</button>
      </section>

      {ready.map((f) => (
        <button type="button" class="card banner" key={f.barcode} onClick={() => act({ type: 'portion', food: f })}>
          <Icon name="scan" /><span class="grow"><b>{f.name}</b><small>Found. Tap to log it</small></span><Icon name="right" size={16} />
        </button>
      ))}
      {waiting.length > 0 && (
        <button type="button" class="card banner" onClick={() => act({ type: 'pending' })}>
          <Icon name="scan" /><span class="grow"><b>{waiting.length === 1 ? '1 saved barcode' : `${waiting.length} saved barcodes`}</b><small>{waiting.some((w) => w.status === 'failed') ? 'Needs your help' : 'Looked up when you’re back online'}</small></span><Icon name="right" size={16} />
        </button>
      )}

      {MEALS.map((meal) => (
        <MealSection
          key={meal}
          meal={meal}
          logs={s.meals.filter((l) => l.mealType === meal).sort((a, b) => a.at - b.at)}
          before={repeats.find((r) => r.meal === meal)?.logs ?? []}
          beforeLabel={day === today ? 'yesterday' : 'day before'}
          day={day}
          today={today}
          unit={unit}
          onAdd={() => act({ type: 'food', meal })}
          onEdit={(log) => act({ type: 'editLog', log })}
          onSave={(saved) => act({ type: 'saveMeal', saved })}
        />
      ))}

      <section class="card list meal" aria-label="Exercise">
        <header class="meal-head">
          <h2 class="grow">Exercise</h2>
          {s.exercises.length > 0 && <span class="num plus">+{energy(s.burned, unit)} {unitName(unit)}</span>}
          <button type="button" class="add" aria-label="Add exercise" onClick={() => act({ type: 'exercise' })}><Icon name="plus" size={20} /></button>
        </header>
        {[...s.exercises].sort((a, b) => a.at - b.at).map((x) => (
          <SwipeRow
            key={x.id}
            label={`${x.activityName}, ${energy(x.netCaloriesBurned, unit)} ${unitName(unit)} burned. Change`}
            onTap={() => act({ type: 'editExercise', log: x })}
            actions={[{ label: 'Delete', icon: 'trash', danger: true, run: () => void deleteWithUndo('exercises', x, 'Deleted') }]}
          >
            <span class="grow"><b>{x.activityName}</b><small>{x.durationMinutes} min{x.calculationMethod === 'Keytel' ? ` · ${x.avgHeartRate} bpm` : ''}</small></span>
            <span class="num plus">+{energy(x.netCaloriesBurned, unit)}</span>
          </SwipeRow>
        ))}
      </section>
      {s.meals.length + s.exercises.length > 0 && <p class="hint center">Swipe a row left to repeat or delete it.</p>}
      </div>
    </main>
  );
}
