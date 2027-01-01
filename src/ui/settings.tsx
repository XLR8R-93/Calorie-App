import { useRef, useState } from 'preact/hooks';
import { fromBackup, toBackup, toCsvFiles } from '../core/backup';
import { ageOn, dayOf, type Day } from '../core/dates';
import { ACTIVITY_LEVELS, type EnergyUnit, type Sex } from '../core/energy';
import { summarise, weightOn } from '../core/summary';
import { ACCENTS, type Data, type UserProfile } from '../core/types';
import { processQueue } from '../pending';
import { getData, newId, put, remove, replaceAll, useData, write } from '../store';
import { closeSheet, energy, Field, inRange, NumberField, parseNumber, Segmented, Sheet, show, toast, unitName } from './kit';

const sexes = [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }] as const;
const units = [{ value: 'kcal', label: 'cals' }, { value: 'kJ', label: 'kJ' }] as const;

function checkBody(height: string, birth: string, today: Day) {
  const h = parseNumber(height);
  const age = /^\d{4}-\d\d-\d\d$/.test(birth) ? ageOn(birth, today) : null;
  return {
    h,
    heightError: inRange(h, 120, 230) ? null : 'Enter a height between 120 and 230 cm.',
    birthError: age === null ? 'Enter a date of birth.' : inRange(age, 18, 100) ? null : 'The formulas here only work for adults aged 18 to 100.',
  };
}

const nameProps = { autocomplete: 'given-name', autocapitalize: 'words', maxLength: 20 } as const;
const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Asked once of anyone who set the app up before it used names. */
export function NameCard({ profile }: { profile: UserProfile }) {
  const [name, setName] = useState('');
  const save = (v: string) => void put('profile', { ...profile, name: cleanName(v) });
  return (
    <form class="card name-card" onSubmit={(e) => { e.preventDefault(); save(name); }}>
      <Field {...nameProps} label="What’s your name?" value={name} onInput={setName} placeholder="First name" />
      <div class="name-actions">
        <button type="button" class="link quiet" onClick={() => save('')}>No thanks</button>
        <button class="pill strong" disabled={!cleanName(name)}>Save</button>
      </div>
    </form>
  );
}

function ActivityPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <>
      <h2 class="section">Daily activity, not counting workouts</h2>
      <div class="card list" role="radiogroup" aria-label="Daily activity">
        {ACTIVITY_LEVELS.map((a) => (
          <label class="row choice" key={a.value}>
            <span class="grow"><b>{a.label}</b><small>{a.detail}</small></span>
            <input type="radio" name="activity" checked={a.value === value} onChange={() => onChange(a.value)} />
          </label>
        ))}
      </div>
      <p class="hint">Workouts you log are added to your budget on the day, so leave them out here.</p>
    </>
  );
}

export function Onboarding({ today }: { today: Day }) {
  const [name, setName] = useState('');
  const [sex, setSex] = useState<Sex>('female');
  const [birth, setBirth] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<number>(1.2);
  const [unit, setUnit] = useState<EnergyUnit>('kcal');
  const [tried, setTried] = useState(false);
  const c = checkBody(height, birth, today);
  const kg = parseNumber(weight);
  const weightError = inRange(kg, 30, 350) ? null : 'Enter a weight between 30 and 350 kg.';
  const start = async () => {
    setTried(true);
    if (c.heightError || c.birthError || weightError) return;
    await write([
      {
        table: 'profile',
        put: [{
          id: 'me', name: cleanName(name), sex, birthDate: birth, heightCm: c.h!, activityMultiplier: activity, preferredUnit: unit,
          proteinFloorG: Math.round((kg! * 1.2) / 5) * 5, dailyWaterGoalMl: 2000,
        }],
      },
      { table: 'weights', put: [{ id: newId(), day: today, at: Date.now(), weightKg: kg!, note: '' }] },
    ]);
  };
  return (
    <main class="onboarding">
      <header class="top"><h1>About you</h1></header>
      <p class="lead">This sets your daily budget. It stays on this phone.</p>
      <form onSubmit={(e) => { e.preventDefault(); void start(); }}>
        <div class="card list">
          <Field {...nameProps} label="First name" value={name} onInput={setName} placeholder="Optional" />
        </div>
        <Segmented label="Biological sex" options={sexes} value={sex} onChange={setSex} />
        <div class="card list">
          <Field label="Date of birth" type="date" max={today} value={birth} onInput={setBirth} error={tried ? c.birthError : null} />
          <NumberField label="Height" value={height} onInput={setHeight} suffix="cm" error={tried ? c.heightError : null} />
          <NumberField label="Weight" value={weight} onInput={setWeight} suffix="kg" error={tried ? weightError : null} />
        </div>
        <ActivityPicker value={activity} onChange={setActivity} />
        <h2 class="section">Show energy in</h2>
        <Segmented label="Energy unit" options={units} value={unit} onChange={setUnit} />
        <p class="hint">The budget isn’t suitable during pregnancy or breastfeeding, or with a history of an eating disorder.</p>
        <button class="primary">Get started</button>
      </form>
      <Restore label="Restore from a backup" />
    </main>
  );
}

function Restore({ label }: { label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const apply = async (d: Data) => {
    await replaceAll(d);
    closeSheet(() => setLoaded(null));
    toast('Backup restored');
  };
  return (
    <>
      <button type="button" class="row link" onClick={() => input.current!.click()}>{label}</button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const el = e.target as HTMLInputElement;
          const file = el.files?.[0];
          setError('');
          if (!file) return;
          try {
            const d = fromBackup(await file.text());
            if (getData().profile.length) setLoaded(d);
            else await apply(d);
          } catch (err) {
            setError((err as Error).message);
          }
          el.value = '';
        }}
      />
      {error && <p class="error" role="alert">{error}</p>}
      {loaded && (
        <Sheet title="Restore backup" onClose={() => closeSheet(() => setLoaded(null))}>
          <p class="note">This replaces everything in the app with the backup, which has {loaded.foodLogs.length} food entries and {loaded.weights.length} weigh-ins. It can’t be undone.</p>
          <button type="button" class="primary danger" onClick={() => void apply(loaded)}>Replace everything</button>
        </Sheet>
      )}
    </>
  );
}

/** Uses the iOS share sheet, so a backup can go to Files or Mail. Falls back to a download. */
async function shareFiles(files: { name: string; text: string; type: string }[]) {
  const list = files.map((f) => new File([f.text], f.name, { type: f.type }));
  if (navigator.canShare?.({ files: list })) {
    try {
      await navigator.share({ files: list });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast('Sharing didn’t work. Try again.');
    }
    return;
  }
  for (const f of list) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
}

export function Settings({ today, onGoal, onPending }: { today: Day; onGoal: () => void; onPending: () => void }) {
  const data = useData();
  const p = data.profile[0];
  const s = summarise(data, today)!;
  const [edit, setEdit] = useState(false);
  const waiting = data.pending.length;
  const save = (change: Partial<UserProfile>) => void put('profile', { ...p, ...change });
  return (
    <main>
      <header class="top"><h1>Profile</h1></header>
      <div class="card list">
        <NameField value={p.name ?? ''} onSave={(name) => save({ name })} />
        <div class="field">
          <span>Colour</span>
          <div class="swatches" role="radiogroup" aria-label="Colour">
            {ACCENTS.map((a) => (
              <label key={a} class="swatch" data-accent={a}>
                <input type="radio" name="accent" aria-label={a[0].toUpperCase() + a.slice(1)} checked={a === (p.accent ?? 'green')} onChange={() => save({ accent: a })} />
              </label>
            ))}
          </div>
        </div>
      </div>
      <div class="card list">
        <div class="field"><span>Current weight</span><span class="suffix">{show(weightOn(data.weights, today))} kg</span></div>
        <div class="field"><span>Height</span><span class="suffix">{show(p.heightCm)} cm</span></div>
        <div class="field"><span>Age</span><span class="suffix">{ageOn(p.birthDate, today)}</span></div>
        <div class="field"><span>Sex</span><span class="suffix">{p.sex === 'female' ? 'Female' : 'Male'}</span></div>
        <button type="button" class="row link" onClick={() => setEdit(true)}>Edit details</button>
      </div>

      <ActivityPicker value={p.activityMultiplier} onChange={(activityMultiplier) => save({ activityMultiplier })} />

      <h2 class="section">Daily budget</h2>
      <div class="card list">
        <div class="field"><span>Burned at rest</span><span class="suffix">{energy(s.budget.bmr, p.preferredUnit)} {unitName(p.preferredUnit)}</span></div>
        <div class="field"><span>With daily activity</span><span class="suffix">{energy(s.budget.tdee, p.preferredUnit)} {unitName(p.preferredUnit)}</span></div>
        <div class="field"><span>Your budget</span><span class="suffix"><b>{energy(s.budget.kcal, p.preferredUnit)} {unitName(p.preferredUnit)}</b></span></div>
        <button type="button" class="row link" onClick={onGoal}>Set a new goal</button>
      </div>

      <h2 class="section">Targets and units</h2>
      <Segmented label="Energy unit" options={units} value={p.preferredUnit} onChange={(preferredUnit) => save({ preferredUnit })} />
      <div class="card list">
        <TargetField label="Protein, at least" suffix="g" value={p.proteinFloorG} min={0} max={400} onSave={(proteinFloorG) => save({ proteinFloorG })} />
        <TargetField label="Water" suffix="ml" value={p.dailyWaterGoalMl} min={250} max={10000} onSave={(dailyWaterGoalMl) => save({ dailyWaterGoalMl })} />
      </div>

      <h2 class="section">Your data</h2>
      <div class="card list">
        <button type="button" class="row" onClick={onPending}><span class="grow">Saved barcodes</span><small>{waiting || 'None'}</small></button>
        <button type="button" class="row link" onClick={() => void shareFiles([{ name: `calories-backup-${dayOf(Date.now())}.json`, text: toBackup(getData()), type: 'application/json' }])}>Back up</button>
        <button type="button" class="row link" onClick={() => void shareFiles(toCsvFiles(getData()).map((f) => ({ ...f, type: 'text/csv' })))}>Export as spreadsheets (CSV)</button>
        <Restore label="Restore a backup" />
      </div>
      <p class="hint">Everything is stored only on this phone. Removing the app deletes it, so save a backup to Files now and then.</p>
      <p class="hint">Product data from <a href="https://au.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, under the Open Database Licence. Everyday foods from <a href="https://www.foodstandards.gov.au/science-data/food-nutrient-databases/ausnut" target="_blank" rel="noreferrer">AUSNUT 2023</a>, © Food Standards Australia New Zealand, <a href="https://creativecommons.org/licenses/by/3.0/au/" target="_blank" rel="noreferrer">CC BY 3.0 AU</a>, with names shortened. Exercise values from the <a href="https://pacompendium.com" target="_blank" rel="noreferrer">2024 Compendium of Physical Activities</a>.</p>
      {edit && <EditProfile profile={p} today={today} onClose={() => closeSheet(() => setEdit(false))} />}
    </main>
  );
}

function NameField({ value, onSave }: { value: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(value);
  return <Field {...nameProps} label="First name" value={text} placeholder="Add your name" onInput={(v) => { setText(v); onSave(cleanName(v)); }} />;
}

function TargetField({ label, suffix, value, min, max, onSave }: { label: string; suffix: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  const [text, setText] = useState(show(value));
  const ok = inRange(parseNumber(text), min, max);
  return (
    <NumberField
      label={label}
      suffix={suffix}
      value={text}
      error={ok ? null : `Enter a number from ${min} to ${max.toLocaleString('en-AU')}.`}
      onInput={(v) => {
        setText(v);
        const n = parseNumber(v);
        if (inRange(n, min, max)) onSave(n);
      }}
    />
  );
}

function EditProfile({ profile, today, onClose }: { profile: UserProfile; today: Day; onClose: () => void }) {
  const [sex, setSex] = useState(profile.sex);
  const [birth, setBirth] = useState(profile.birthDate);
  const [height, setHeight] = useState(show(profile.heightCm));
  const c = checkBody(height, birth, today);
  const save = async () => {
    if (c.heightError || c.birthError) return;
    await put('profile', { ...getData().profile[0], sex, birthDate: birth, heightCm: c.h! });
    onClose();
  };
  return (
    <Sheet title="Your details" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Segmented label="Biological sex" options={sexes} value={sex} onChange={setSex} />
        <div class="card list">
          <Field label="Date of birth" type="date" max={today} value={birth} onInput={setBirth} error={c.birthError} />
          <NumberField label="Height" value={height} onInput={setHeight} suffix="cm" error={c.heightError} />
        </div>
        <p class="hint">To change your weight, log a weigh-in on the Progress tab.</p>
        <button class="primary">Save</button>
      </form>
    </Sheet>
  );
}

export function PendingSheet({ onClose, onLog, onManual }: { onClose: () => void; onLog: (barcode: string) => void; onManual: (barcode: string) => void }) {
  const data = useData();
  const rows = [...data.pending].sort((a, b) => b.scannedDate - a.scannedDate);
  const when = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const retry = async () => {
    const failed = data.pending.filter((p) => p.status === 'failed').map((p) => ({ ...p, status: 'pending' as const, attempts: 0 }));
    if (failed.length) await put('pending', ...failed);
    if (!navigator.onLine) toast('Still offline. They’ll be looked up when you’re connected.');
    void processQueue();
  };
  return (
    <Sheet title="Saved barcodes" onClose={onClose}>
      {rows.length === 0 ? (
        <p class="empty">Nothing waiting. Barcodes you scan without reception are kept here and looked up later.</p>
      ) : (
        <>
          <div class="card list">
            {rows.map((p) => (
              <div class="row pending" key={p.id}>
                <span class="grow">
                  <b>{data.foods.find((f) => f.barcode === p.barcode)?.name ?? p.barcode}</b>
                  <small>{p.status === 'ready' ? 'Found' : p.status === 'failed' ? 'Not found' : 'Waiting for a connection'} · {when.format(p.scannedDate)}</small>
                </span>
                {p.status === 'ready' ? (
                  <button type="button" class="pill" onClick={() => onLog(p.barcode)}>Log</button>
                ) : (
                  <button type="button" class="pill" onClick={() => onManual(p.barcode)}>Enter</button>
                )}
                <button type="button" class="link quiet" aria-label={`Remove ${p.barcode}`} onClick={() => void remove('pending', p.id)}>Remove</button>
              </div>
            ))}
          </div>
          {rows.some((p) => p.status !== 'ready') && <button type="button" class="secondary wide" onClick={() => void retry()}>Try again now</button>}
        </>
      )}
    </Sheet>
  );
}
