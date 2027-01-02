import { useMemo, useState } from 'preact/hooks';
import { dailyBudget, MIN_BUDGET, targetDateForRate, weeklyRate } from '../core/budget';
import { addDays, ageOn, daysBetween, dayToDate, type Day } from '../core/dates';
import { forecastGoal } from '../core/forecast';
import { goalOn, weightOn } from '../core/summary';
import { movingAverage } from '../core/trend';
import type { GoalRecord } from '../core/types';
import { newId, put, useData, write } from '../store';
import { WeightChart } from './chart';
import { deleteWithUndo, timeOn } from './food';
import { ForecastCard } from './forecast';
import { energy, Field, inRange, NumberField, parseNumber, Segmented, Sheet, show, SwipeRow, unitName } from './kit';

const full = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const date = (d: Day) => full.format(dayToDate(d));
const RANGES = [
  { value: '30', label: '1M' },
  { value: '91', label: '3M' },
  { value: '182', label: '6M' },
  { value: 'all', label: 'All' },
] as const;

export function Progress({ today, onWeight, onGoal }: { today: Day; onWeight: () => void; onGoal: () => void }) {
  const data = useData();
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('91');
  const [more, setMore] = useState(false);
  const weights = useMemo(() => [...data.weights].sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1)), [data.weights]);
  const points = useMemo(() => weights.map((w) => ({ day: w.day, kg: w.weightKg })), [weights]);
  const goal = goalOn(data.goals, today);
  const forecast = useMemo(() => goal && forecastGoal(data.weights, data.goals, goal, today), [data.weights, data.goals, goal?.id, today]);
  const from = range === 'all' ? (weights[0]?.day ?? today) : addDays(today, -Number(range));
  const goals = [...data.goals].sort((a, b) => Number(b.isActive) - Number(a.isActive) || (a.startDate < b.startDate ? 1 : -1));
  const recent = [...weights].reverse();
  return (
    <main>
      <header class="top">
        <h1>Progress</h1>
        <button type="button" class="pill strong" onClick={onWeight}>Log weight</button>
      </header>
      <ForecastCard forecast={forecast} goal={goal} kg={movingAverage(points).at(-1)!.kg} today={today} onGoal={onGoal} />
      <section class="card pad">
        <Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />
        <WeightChart weights={points} goal={goal} from={from} today={today} forecast={goal && forecast?.kind === 'ready' ? [forecast.from, { day: forecast.day, kg: goal.targetWeightKg }] : null} farthest={range === 'all' ? 365 : Number(range)} />
      </section>

      <h2 class="section">Goals</h2>
      <div class="card list">
        {goals.map((g) => <GoalRow key={g.id} goal={g} today={today} />)}
        <button type="button" class="row link" onClick={onGoal}>{goal ? 'Set a new goal' : 'Set a goal'}</button>
      </div>

      <h2 class="section">Weigh-ins</h2>
      <div class="card list">
        {(more ? recent : recent.slice(0, 5)).map((w) => (
          <SwipeRow
            key={w.id}
            // The budget needs at least one weight, so the last one can't be removed.
            actions={weights.length > 1 ? [{ label: 'Delete', icon: 'trash', danger: true, run: () => void deleteWithUndo('weights', w, 'Weigh-in deleted') }] : []}
          >
            <span class="grow"><b>{w.weightKg.toFixed(1)} kg</b>{w.note && <small>{w.note}</small>}</span>
            <small>{date(w.day)}</small>
          </SwipeRow>
        ))}
        {recent.length > 5 && <button type="button" class="row link" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${recent.length}`}</button>}
      </div>
    </main>
  );
}

function GoalRow({ goal, today }: { goal: GoalRecord; today: Day }) {
  const rate = weeklyRate(goal.startDate, goal.targetDate, goal.startWeightKg, goal.targetWeightKg);
  const left = daysBetween(today, goal.targetDate);
  return (
    <div class="row">
      <span class="grow">
        <b>{show(goal.startWeightKg)} → {show(goal.targetWeightKg)} kg</b>
        <small>{goal.isActive ? `By ${date(goal.targetDate)} · ${rate > 0 ? '+' : '−'}${Math.abs(rate).toFixed(2)} kg a week` : `${date(goal.startDate)} to ${date(goal.endDate ?? goal.targetDate)}`}</small>
      </span>
      <small class={goal.isActive ? 'tag on' : 'tag'}>{goal.isActive ? (left > 0 ? `${left} days left` : 'Date passed') : 'Archived'}</small>
    </div>
  );
}

export function WeightSheet({ today, onClose }: { today: Day; onClose: () => void }) {
  const data = useData();
  const [kg, setKg] = useState('');
  const [day, setDay] = useState(today);
  const [note, setNote] = useState('');
  const n = parseNumber(kg);
  const ok = inRange(n, 25, 350) && day !== '' && day <= today;
  const save = async () => {
    if (!ok) return;
    await put('weights', { id: newId(), day, at: timeOn(day), weightKg: n, note: note.trim() });
    onClose();
  };
  return (
    <Sheet title="Log weight" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="card list">
          <NumberField label="Weight" value={kg} onInput={setKg} suffix="kg" placeholder={show(weightOn(data.weights, today))} error={kg && !inRange(n, 25, 350) ? 'Enter a weight between 25 and 350 kg.' : null} />
          <Field label="Date" type="date" max={today} value={day} onInput={setDay} />
          <Field label="Note" value={note} onInput={setNote} placeholder="Optional" />
        </div>
        <button class="primary" disabled={!ok}>Save</button>
      </form>
    </Sheet>
  );
}

const RATES = ['0.25', '0.5', '0.75', '1'].map((v) => ({ value: v, label: `${v} kg` }));

export function GoalSheet({ today, onClose }: { today: Day; onClose: () => void }) {
  const data = useData();
  const p = data.profile[0];
  const weight = weightOn(data.weights, today)!;
  const [target, setTarget] = useState('');
  const [mode, setMode] = useState<'rate' | 'date'>('rate');
  const [rate, setRate] = useState('0.5');
  const [by, setBy] = useState(addDays(today, 84));
  const kg = parseNumber(target);
  const different = kg !== null && Math.abs(kg - weight) >= 0.1;
  const okKg = inRange(kg, 25, 350) && different;
  const bmi = okKg ? kg / (p.heightCm / 100) ** 2 : null;
  const tooLow = bmi !== null && bmi < 18.5 && kg! < weight;
  const targetDate = mode === 'date' ? by : okKg ? targetDateForRate(today, weight, kg, Number(rate)) : today;
  const ok = okKg && !tooLow && targetDate > today;
  const budget = ok
    ? dailyBudget({
        sex: p.sex, weightKg: weight, heightCm: p.heightCm, age: ageOn(p.birthDate, today), activityMultiplier: p.activityMultiplier,
        goal: { startWeightKg: weight, targetWeightKg: kg, daysLeft: daysBetween(today, targetDate) },
      })
    : null;
  const save = async () => {
    if (!ok) return;
    const old = data.goals.filter((g) => g.isActive).map((g) => ({ ...g, isActive: false, endDate: today }));
    const goal: GoalRecord = { id: newId(), startWeightKg: weight, targetWeightKg: kg, startDate: today, targetDate, isActive: true };
    await write([{ table: 'goals', put: [...old, goal] }]);
    onClose();
  };
  return (
    <Sheet title="New goal" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="card list">
          <div class="field"><span>Now</span><span class="suffix">{show(weight)} kg</span></div>
          <NumberField
            label="Target weight"
            value={target}
            onInput={setTarget}
            suffix="kg"
            error={tooLow ? `That is below the healthy range for your height. The lowest this app will plan for is ${show(Math.ceil(18.5 * (p.heightCm / 100) ** 2 * 10) / 10)} kg.` : kg !== null && target.length > 1 && !different ? 'That’s your weight now.' : null}
          />
        </div>
        <Segmented label="Set the pace by" options={[{ value: 'rate', label: 'Weekly rate' }, { value: 'date', label: 'Target date' }]} value={mode} onChange={setMode} />
        {mode === 'rate' ? (
          <Segmented label="Kilograms a week" options={RATES} value={rate} onChange={setRate} />
        ) : (
          <div class="card list"><Field label="Target date" type="date" min={addDays(today, 1)} value={by} onInput={setBy} /></div>
        )}
        {budget && (
          <div class="card pad preview">
            <p class="big"><b>{energy(budget.kcal, p.preferredUnit)}</b> {unitName(p.preferredUnit)} a day</p>
            <p class="hint center">
              {budget.status === 'on-track' && `Reaches ${show(kg)} kg around ${date(targetDate)}. Exercise you log is added on top.`}
              {budget.status === 'capped' && 'That pace is faster than is sensible, so the budget is limited to 1% of your weight a week. It will take longer than the date you set.'}
              {budget.status === 'floor' && `Held at a minimum of ${energy(Math.min(MIN_BUDGET[p.sex], budget.tdee), p.preferredUnit)} ${unitName(p.preferredUnit)} a day, so it will take longer than ${date(targetDate)}.`}
            </p>
          </div>
        )}
        {data.goals.some((g) => g.isActive) && <p class="hint">Your current goal will be archived.</p>}
        <button class="primary" disabled={!ok}>Start goal</button>
      </form>
    </Sheet>
  );
}
