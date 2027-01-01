import { useState } from 'preact/hooks';
import table from '../../shared/activities.json';
import { ageOn, type Day } from '../core/dates';
import { exerciseBurn, MIN_RELIABLE_HEART_RATE } from '../core/energy';
import { weightOn } from '../core/summary';
import type { ExerciseLog } from '../core/types';
import { newId, put, useData } from '../store';
import { energy, Icon, inRange, NumberField, parseNumber, Sheet, show, unitName } from './kit';
import { timeOn } from './food';

type Activity = (typeof table.activities)[number];

export function ExerciseSheet({ day, log, onClose }: { day: Day; log?: ExerciseLog; onClose: () => void }) {
  const data = useData();
  const profile = data.profile[0];
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Pick<Activity, 'name' | 'met'> | null>(log ? { name: log.activityName, met: log.metValue } : null);
  const [minutes, setMinutes] = useState(show(log?.durationMinutes ?? 30));
  const [hr, setHr] = useState(show(log?.avgHeartRate));

  if (!picked) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = table.activities.filter((a) => words.every((w) => `${a.name} ${a.group}`.toLowerCase().includes(w)));
    const recent = [...data.exercises].sort((a, b) => b.at - a.at).map((e) => e.activityName);
    const recents = [...new Set(recent)].slice(0, 4).flatMap((n) => hits.filter((a) => a.name === n));
    const groups = [...new Set(hits.map((a) => a.group))].map((g) => ({ name: g, items: hits.filter((a) => a.group === g) }));
    return (
      <Sheet title="Log exercise" onClose={onClose}>
        <label class="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search activities" aria-label="Search activities" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        {[...(recents.length ? [{ name: 'Recent', items: recents }] : []), ...groups].map((g) => (
          <section key={g.name}>
            <h3 class="section">{g.name}</h3>
            <div class="card list">
              {g.items.map((a) => (
                <button type="button" class="row" key={a.code} onClick={() => setPicked(a)}>
                  <span class="grow">{a.name}</span>
                  <small>{a.met} MET</small>
                </button>
              ))}
            </div>
          </section>
        ))}
        {hits.length === 0 && <p class="empty">No activity matches. Try a simpler word, such as “walk” or “gym”.</p>}
      </Sheet>
    );
  }

  const mins = parseNumber(minutes);
  const rate = hr.trim() === '' ? null : parseNumber(hr);
  const hrOk = hr.trim() === '' || inRange(rate, 40, 230);
  const valid = inRange(mins, 1, 1440) && hrOk;
  const theDay = log?.day ?? day;
  const burn = exerciseBurn({
    sex: profile.sex,
    weightKg: weightOn(data.weights, theDay)!,
    age: ageOn(profile.birthDate, theDay),
    met: picked.met,
    minutes: inRange(mins, 1, 1440) ? mins : 0,
    heartRate: hrOk ? rate : null,
  });
  const save = async () => {
    if (!valid) return;
    await put('exercises', {
      id: log?.id ?? newId(),
      day: theDay,
      at: log?.at ?? timeOn(day),
      activityName: picked.name,
      durationMinutes: mins!,
      metValue: picked.met,
      avgHeartRate: rate,
      calculationMethod: burn.method,
      netCaloriesBurned: burn.netKcal,
    });
    onClose();
  };
  return (
    <Sheet title={log ? 'Change exercise' : 'Log exercise'} onClose={onClose} back={() => setPicked(null)}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="food-title"><h3>{picked.name}</h3></div>
        <p class="big"><b>{energy(burn.netKcal, profile.preferredUnit)}</b> {unitName(profile.preferredUnit)}</p>
        <p class="hint center">On top of what you burn at rest</p>
        <div class="card pad">
          <div class="stepper">
            <button type="button" aria-label="5 minutes less" onClick={() => setMinutes(show(Math.max(1, (mins ?? 0) - 5)))}>−</button>
            <label><input inputMode="decimal" aria-label="Minutes" value={minutes} onInput={(e) => setMinutes((e.target as HTMLInputElement).value)} /> min</label>
            <button type="button" aria-label="5 minutes more" onClick={() => setMinutes(show((mins ?? 0) + 5))}>+</button>
          </div>
          <input type="range" aria-label="Duration in minutes" min={5} max={Math.max(120, mins ?? 0)} step={5} value={mins ?? 5} onInput={(e) => setMinutes((e.target as HTMLInputElement).value)} />
        </div>
        <div class="card list">
          <NumberField label="Average heart rate" value={hr} onInput={setHr} inputMode="numeric" placeholder="Optional" suffix="bpm" error={hrOk ? null : 'Enter a heart rate between 40 and 230.'} />
        </div>
        <p class="hint">
          {rate !== null && hrOk && rate < MIN_RELIABLE_HEART_RATE
            ? `Heart rate only gives a good estimate above ${MIN_RELIABLE_HEART_RATE} bpm, so this uses the activity instead.`
            : burn.method === 'Keytel'
              ? 'Estimated from your heart rate.'
              : 'Estimated from the activity. Add your heart rate for a closer figure.'}
        </p>
        <button class="primary" disabled={!valid}>{log ? 'Save' : 'Log exercise'}</button>
      </form>
    </Sheet>
  );
}
