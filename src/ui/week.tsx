import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addDays, daysBetween, dayToDate, mondayOf, type Day } from '../core/dates';
import type { EnergyUnit } from '../core/energy';
import { dayStats, firstDay, summariseWeek, type DayStat } from '../core/week';
import { useData } from '../store';
import { energy, Icon, unitName } from './kit';

const letter = new Intl.DateTimeFormat('en-AU', { weekday: 'narrow' });
const weekday = new Intl.DateTimeFormat('en-AU', { weekday: 'short' });
const longDate = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' });
/** Compares what is shown, so a day that reads "1,674 of 1,674" isn't marked as over. */
const isOver = (d: DayStat) => Math.round(d.eaten) > Math.round(d.allowed);
const WEEKS_SHOWN = 12;

function describe(d: DayStat, unit: EnergyUnit, today: Day) {
  const name = `${longDate.format(dayToDate(d.day))}${d.day === today ? ', today' : ''}`;
  if (!d.logged) return `${name}. Nothing logged`;
  return `${name}. ${energy(d.eaten, unit)} of ${energy(d.allowed, unit)} ${unitName(unit)}${isOver(d) ? ', over budget' : ''}`;
}

const LEN = 2 * Math.PI * 15;
function DayRing({ d, unit, today, selected, onPick }: { d: DayStat; unit: EnergyUnit; today: Day; selected: boolean; onPick: () => void }) {
  const used = d.allowed > 0 ? Math.min(1, d.eaten / d.allowed) : 0;
  return (
    <button type="button" class={`day ${isOver(d) ? 'over' : ''}`} disabled={d.day > today} aria-label={describe(d, unit, today)} aria-current={selected ? 'date' : undefined} onClick={onPick}>
      <small>{letter.format(dayToDate(d.day))}</small>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" class="ring-track" />
        {used > 0 && <circle cx="18" cy="18" r="15" class="ring-fill" stroke-dasharray={`${used * LEN} ${LEN}`} stroke-linecap="round" transform="rotate(-90 18 18)" />}
      </svg>
      <span>{Number(d.day.slice(8))}</span>
    </button>
  );
}

/** Seven rings for the week in view. Swiping sideways goes back through earlier weeks. */
export function WeekStrip({ today, day, setDay }: { today: Day; day: Day; setDay: (d: Day) => void }) {
  const data = useData();
  const unit = data.profile[0].preferredUnit;
  const thisWeek = mondayOf(today);
  const weeks = useMemo(() => {
    const first = [mondayOf(firstDay(data) ?? today), mondayOf(day)].sort()[0];
    // Far enough back for the day in view, and otherwise no more than three months.
    const back = Math.max(Math.min(WEEKS_SHOWN - 1, daysBetween(first, thisWeek) / 7), daysBetween(mondayOf(day), thisWeek) / 7, 0);
    const from = addDays(thisWeek, -7 * back);
    const days = dayStats(data, from, 7 * (back + 1));
    return Array.from({ length: back + 1 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  }, [data, thisWeek, mondayOf(day)]);
  const strip = useRef<HTMLDivElement>(null);
  const page = weeks.findIndex((w) => w[0].day === mondayOf(day));
  const shown = useRef(0);
  useLayoutEffect(() => {
    const el = strip.current!;
    const show = (behavior: 'smooth' | 'auto') => {
      shown.current = el.clientWidth;
      el.scrollTo({ left: page * el.clientWidth, behavior });
    };
    show(shown.current ? 'smooth' : 'auto');
    // Turning the phone changes the width of a week.
    const sizes = new ResizeObserver(() => void (shown.current !== el.clientWidth && show('auto')));
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [day, page, weeks.length]);
  return (
    <div class="strip" ref={strip} role="group" aria-label="Days">
      {weeks.map((w) => (
        <div class="strip-week" key={w[0].day}>
          {w.map((d) => <DayRing key={d.day} d={d} unit={unit} today={today} selected={d.day === day} onPick={() => setDay(d.day)} />)}
        </div>
      ))}
    </div>
  );
}

function Dots({ days, hit, today }: { days: DayStat[]; hit: (d: DayStat) => boolean; today: Day }) {
  return (
    <div class="dots" aria-hidden="true">
      {days.map((d) => <i key={d.day} class={hit(d) ? 'hit' : d.day > today ? 'later' : ''} />)}
    </div>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;

export function Week({ today, onDay, onWeight }: { today: Day; onDay: (d: Day) => void; onWeight: () => void }) {
  const data = useData();
  const unit = data.profile[0].preferredUnit;
  const thisWeek = mondayOf(today);
  const [monday, setMonday] = useState(thisWeek);
  const [picked, setPicked] = useState<Day | null>(null);
  useEffect(() => { setMonday(thisWeek); setPicked(null); }, [thisWeek]);
  const w = useMemo(() => summariseWeek(data, monday, today), [data, monday, today]);
  const last = useMemo(() => summariseWeek(data, addDays(monday, -7), today), [data, monday, today]);
  const first = mondayOf(firstDay(data) ?? today);
  const go = (n: number) => { setMonday(addDays(monday, 7 * n)); setPicked(null); };
  const title = monday === thisWeek ? 'This week' : monday === addDays(thisWeek, -7) ? 'Last week' : 'Earlier';
  const top = Math.max(1, ...w.days.map((d) => Math.max(d.logged ? d.eaten : 0, d.day <= today ? d.allowed : 0))) * 1.06;
  const d = w.days.find((x) => x.day === picked);
  const name = unitName(unit);
  // Two or three logged days can't say much about a week.
  const versus = w.average !== null && last.average !== null && w.countedDays > 2 && last.countedDays > 2 ? w.average - last.average : null;
  const hits = (f: (d: DayStat) => boolean) => w.days.filter((x) => x.day <= today && f(x)).length;

  return (
    <main>
      <header class="top">
        <div>
          <p class="over-title">{shortDate.format(dayToDate(monday))} to {shortDate.format(dayToDate(addDays(monday, 6)))}</p>
          <h1>{title}</h1>
        </div>
        <div class="top-actions">
          <button type="button" class="round" aria-label="Previous week" disabled={monday <= first} onClick={() => go(-1)}><Icon name="left" size={20} /></button>
          <button type="button" class="round" aria-label="Next week" disabled={monday >= thisWeek} onClick={() => go(1)}><Icon name="right" size={20} /></button>
        </div>
      </header>

      <section class="card pad" aria-label="Food">
        <div class="readout" aria-live="polite">
          {d ? (
            <>
              <p class="big-left"><b>{d.logged ? energy(d.eaten, unit) : '–'}</b> {name}</p>
              <p class="hint">
                {longDate.format(dayToDate(d.day))}. {d.logged ? `${energy(Math.abs(d.allowed - d.eaten), unit)} ${isOver(d) ? 'over' : 'under'} budget.` : 'Nothing logged.'}{' '}
                <button type="button" class="link inline" onClick={() => onDay(d.day)}>Open day</button>
              </p>
            </>
          ) : w.average === null ? (
            <>
              <p class="big-left"><b>–</b> {name}</p>
              <p class="hint">Nothing logged {monday === thisWeek ? 'yet this week' : 'that week'}. {monday === thisWeek && last.loggedDays > 0 && <button type="button" class="link inline" onClick={() => go(-1)}>See last week</button>}</p>
            </>
          ) : (
            <>
              <p class="big-left"><b>{energy(w.average, unit)}</b> {name} a day</p>
              <p class="hint">
                {w.countsToday ? 'Today so far' : `Average of ${count(w.countedDays, 'logged day')}`}, {energy(Math.abs(w.spare!), unit)} {Math.round(w.spare!) < 0 ? 'over' : 'under'} budget.
                {versus !== null && Math.round(versus) !== 0 && ` ${energy(Math.abs(versus), unit)} ${versus < 0 ? 'less' : 'more'} a day than the week before.`}
              </p>
            </>
          )}
        </div>
        <div class="bars" role="group" aria-label="Each day">
          {w.days.map((x) => (
            <button type="button" key={x.day} class={`bar-day ${isOver(x) ? 'over' : ''}`} disabled={x.day > today} aria-pressed={picked === x.day} aria-label={describe(x, unit, today)} onClick={() => setPicked(picked === x.day ? null : x.day)}>
              <span class="plot">
                {x.logged && <i style={{ height: `${(x.eaten / top) * 100}%` }} />}
                {x.day <= today && <em style={{ bottom: `${(x.allowed / top) * 100}%` }} />}
              </span>
              <small>{weekday.format(dayToDate(x.day))}</small>
            </button>
          ))}
        </div>
        <div class="legend">
          <span><i class="k-bar" />Eaten</span>
          {w.days.some(isOver) && <span><i class="k-bar over" />Over budget</span>}
          <span><i class="k-budget" />Budget with exercise</span>
        </div>
      </section>

      <div class="two stats">
        <section class="card pad stat" aria-label="Protein goal">
          <small>Protein goal hit</small>
          <b>{count(hits((x) => x.proteinHit), 'day')}</b>
          <Dots days={w.days} hit={(x) => x.proteinHit} today={today} />
        </section>
        <section class="card pad stat water-stat" aria-label="Water goal">
          <small>Water goal hit</small>
          <b>{count(hits((x) => x.waterHit), 'day')}</b>
          <Dots days={w.days} hit={(x) => x.waterHit} today={today} />
        </section>
        <section class="card pad stat" aria-label="Exercise">
          <small>Exercise</small>
          <b>{w.workouts ? count(w.workouts, 'workout') : monday === thisWeek ? 'None yet' : 'None'}</b>
          <small>{w.workouts ? `${w.minutes.toLocaleString('en-AU')} min, ${energy(w.burned, unit)} ${name}` : monday === thisWeek ? 'Log one from Today' : 'That week'}</small>
        </section>
        <section class="card pad stat" aria-label="Weight">
          <small>Weight</small>
          {w.weightKg === null ? (
            <>
              <b>No weigh-in</b>
              {monday === thisWeek ? <button type="button" class="link inline" onClick={onWeight}>Log weight</button> : <small>That week</small>}
            </>
          ) : (
            <>
              <b>{w.weightChange === null ? `${w.weightKg.toFixed(1)} kg` : `${signed(Math.round(w.weightChange * 10) / 10)} kg`}</b>
              <small>{w.weightChange === null ? 'First week of weigh-ins' : `Average now ${w.weightKg.toFixed(1)} kg`}</small>
            </>
          )}
        </section>
      </div>
      {monday === thisWeek && !w.countsToday && w.loggedDays > 0 && <p class="hint">Today joins the average once the day is over.</p>}
    </main>
  );
}
