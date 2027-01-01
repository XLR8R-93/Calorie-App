import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { Day } from '../core/dates';
import type { FoodItem } from '../core/food';
import type { ExerciseLog, FoodLog, Meal, SavedMeal } from '../core/types';
import { useData } from '../store';
import { ExerciseSheet } from './exercise';
import { CustomFood, FoodPicker, PortionSheet } from './food';
import { Celebration, closeSheet, Icon, Toast, useToday } from './kit';
import { logSaved, mealTitle, SaveMealSheet } from './meals';
import { GoalSheet, Progress, WeightSheet } from './progress';
import { Scanner } from './scanner';
import { Onboarding, PendingSheet, Settings } from './settings';
import { Today } from './today';
import { Week } from './week';

type Open =
  | { type: 'weight' | 'goal' | 'pending' }
  // `meal` is set when food is added from one meal's own + button.
  | { type: 'scan' | 'food'; meal?: Meal }
  | { type: 'saveMeal'; saved: SavedMeal }
  | { type: 'exercise'; log?: ExerciseLog }
  | { type: 'portion'; food: FoodItem; log?: FoodLog; meal?: Meal }
  | { type: 'custom'; initial: Partial<FoodItem>; note?: string; log?: FoodLog; meal?: Meal };

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'progress', label: 'Progress' },
  { id: 'profile', label: 'Profile' },
] as const;

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** An old log may outlive its food after a restore, so rebuild it from what was logged. */
function foodFor(log: FoodLog, foods: FoodItem[]): FoodItem {
  const k = 100 / log.gramsConsumed;
  return (
    foods.find((f) => f.barcode === log.barcode) ?? {
      barcode: log.barcode, name: log.foodName, brand: '', servingSizeG: null, isCustom: true,
      kcalPer100g: log.calculatedKcal * k, proteinPer100g: log.proteinG * k, carbsPer100g: log.carbsG * k, fatPer100g: log.fatG * k,
    }
  );
}

export function App() {
  const data = useData();
  const today = useToday();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('today');
  // Which side the next screen slides in from. Empty when the app opens.
  const [from, setFrom] = useState<'' | 'left' | 'right'>('');
  const [picked, setPicked] = useState<Day | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [inBrowser, setInBrowser] = useState(false);
  const day = picked ?? today;
  const close = () => closeSheet(() => setOpen(null));
  const goTab = (id: typeof tab) => {
    const at = (x: typeof tab) => TABS.findIndex((t) => t.id === x);
    if (id !== tab) setFrom(at(id) > at(tab) ? 'right' : 'left');
    // Tapping Today while on it comes back from an earlier day.
    else if (id === 'today') setPicked(null);
    setTab(id);
    scrollTo(0, 0);
  };
  const accent = data.profile[0]?.accent ?? 'green';
  useLayoutEffect(() => void (document.documentElement.dataset.accent = accent), [accent]);

  // A new day starts on the new day, even if yesterday was left open.
  useEffect(() => setPicked(null), [today]);
  // main.tsx holds back app updates while something is being entered.
  useEffect(() => void (document.documentElement.dataset.busy = open ? '1' : ''), [open]);

  if (!data.profile.length) {
    // Safari and the Home Screen app don't share storage, so install comes first.
    if (isIos && !isInstalled && !inBrowser) return <Install onSkip={() => setInBrowser(true)} />;
    return <><Onboarding today={today} /><Toast /></>;
  }
  const unit = data.profile[0].preferredUnit;
  const waiting = data.pending.length;

  return (
    <>
      <div class={`screen ${from && `from-${from}`}`} key={tab}>
      {tab === 'today' && (
        <Today
          today={today}
          day={day}
          setDay={(d) => setPicked(d === today ? null : d)}
          act={(a) => {
            if (a.type === 'editLog') setOpen({ type: 'portion', log: a.log, food: foodFor(a.log, data.foods) });
            else if (a.type === 'editExercise') setOpen({ type: 'exercise', log: a.log });
            else setOpen(a as Open);
          }}
        />
      )}
      {tab === 'week' && <Week today={today} onDay={(d) => { setPicked(d === today ? null : d); goTab('today'); }} onWeight={() => setOpen({ type: 'weight' })} />}
      {tab === 'progress' && <Progress today={today} onWeight={() => setOpen({ type: 'weight' })} onGoal={() => setOpen({ type: 'goal' })} />}
      {tab === 'profile' && <Settings today={today} onGoal={() => setOpen({ type: 'goal' })} onPending={() => setOpen({ type: 'pending' })} />}
      </div>

      <nav class="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button type="button" key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => goTab(t.id)}>
            <Icon name={t.id} />
            {t.id === 'today' && waiting > 0 && <i class="badge" aria-label={`${waiting} saved barcodes`}>{waiting}</i>}
            {t.label}
          </button>
        ))}
      </nav>

      {open?.type === 'scan' && (
        <Scanner
          onClose={close}
          onFood={(food) => setOpen({ type: 'portion', food, meal: open.meal })}
          onMissing={(barcode, name, brand) =>
            setOpen({
              type: 'custom',
              meal: open.meal,
              initial: { barcode, name, brand },
              note: name ? 'This product has no energy value yet. Copy the numbers from the label.' : 'This product isn’t in the database yet. Copy it from the label once, and the next scan will find it.',
            })
          }
        />
      )}
      {open?.type === 'food' && (
        <FoodPicker
          title={open.meal ? `Add to ${mealTitle(open.meal).toLowerCase()}` : 'Add food'}
          unit={unit}
          onClose={close}
          onPick={(food) => setOpen({ type: 'portion', food, meal: open.meal })}
          onScan={() => setOpen({ type: 'scan', meal: open.meal })}
          onCustom={(name) => setOpen({ type: 'custom', initial: { name }, meal: open.meal })}
          onSavedMeal={(m) => void logSaved(m, day, open.meal).then(close)}
          onEditMeal={(saved) => setOpen({ type: 'saveMeal', saved })}
        />
      )}
      {open?.type === 'portion' && (
        <PortionSheet key={open.food.barcode} food={open.food} log={open.log} meal={open.meal} day={day} unit={unit} onClose={close} onEditFood={() => setOpen({ type: 'custom', initial: open.food, log: open.log, meal: open.meal })} />
      )}
      {open?.type === 'custom' && (
        <CustomFood initial={open.initial} note={open.note} unit={unit} onClose={close} onSaved={(food) => setOpen({ type: 'portion', food, log: open.log, meal: open.meal })} />
      )}
      {open?.type === 'exercise' && <ExerciseSheet day={day} log={open.log} onClose={close} />}
      {open?.type === 'saveMeal' && <SaveMealSheet key={open.saved.id} meal={open.saved} unit={unit} onClose={close} />}
      {open?.type === 'weight' && <WeightSheet today={today} onClose={close} />}
      {open?.type === 'goal' && <GoalSheet today={today} onClose={close} />}
      {open?.type === 'pending' && (
        <PendingSheet
          onClose={close}
          onLog={(barcode) => setOpen({ type: 'portion', food: data.foods.find((f) => f.barcode === barcode)! })}
          onManual={(barcode) => setOpen({ type: 'custom', initial: { barcode } })}
        />
      )}
      <Celebration />
      <Toast />
    </>
  );
}

function Install({ onSkip }: { onSkip: () => void }) {
  return (
    <main class="install">
      <img src="./icon-192.png" alt="" width="84" height="84" />
      <h1>Add Calories to your Home Screen</h1>
      <ol class="card list">
        <li class="row"><Icon name="share" /><span class="grow">Tap the Share button in Safari. If you don’t see it, tap the ••• button first.</span></li>
        <li class="row"><Icon name="plus" /><span class="grow">Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</span></li>
        <li class="row"><Icon name="today" /><span class="grow">Open <b>Calories</b> from your Home Screen.</span></li>
      </ol>
      <button type="button" class="link" onClick={onSkip}>Use it in the browser instead</button>
      <p class="hint center">What you enter in the browser won’t carry over to the Home Screen app.</p>
    </main>
  );
}
