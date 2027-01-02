import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addDays, daysBetween, dayToDate, type Day } from '../core/dates';
import { movingAverage, trajectoryKg, type DayWeight } from '../core/trend';
import type { GoalRecord } from '../core/types';

const H = 240;
const PAD = { l: 8, r: 40, t: 12, b: 26 };
const short = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' });
const withYear = new Intl.DateTimeFormat('en-AU', { month: 'short', year: '2-digit' });

function ticks(min: number, max: number): number[] {
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (max - min) / s <= 5) ?? 100;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

export function WeightChart({ weights, goal, from, today, forecast, farthest }: {
  weights: DayWeight[];
  goal: GoalRecord | null;
  from: Day;
  today: Day;
  /** The latest average, and the day the goal would be reached. */
  forecast: [DayWeight, DayWeight] | null;
  /** How many days ahead the forecast may stretch the chart. */
  farthest: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(340);
  const [at, setAt] = useState<Day | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const avg = useMemo(() => movingAverage(weights), [weights]);
  // No empty stretch before the first weigh-in.
  const span = Math.max(7, Math.min(daysBetween(from, today), daysBetween(avg[0]?.day ?? from, today)));
  // Leave room ahead so the goal line visibly leads somewhere.
  const planAhead = goal && goal.targetDate > today ? Math.min(Math.ceil(span * 0.25), daysBetween(today, goal.targetDate)) : 0;
  const ahead = forecast ? Math.min(farthest, daysBetween(today, forecast[1].day)) : planAhead;
  const first = addDays(today, -span);
  const end = addDays(today, ahead);
  const raw = weights.filter((w) => w.day >= first);
  const line = avg.filter((w) => w.day >= first);
  let plan: DayWeight[] = [];
  if (goal) {
    const a = goal.startDate > first ? goal.startDate : first;
    const b = goal.targetDate < end ? goal.targetDate : end;
    if (a <= b) plan = [a, b].map((day) => ({ day, kg: trajectoryKg(goal, day) }));
  }
  // Kilograms on a day between the latest average and the goal.
  const later = (day: Day): number => {
    const [a, b] = forecast!;
    return a.kg + ((b.kg - a.kg) * daysBetween(a.day, day)) / daysBetween(a.day, b.day);
  };
  const next: DayWeight[] = forecast && forecast[0].day >= first ? [forecast[0], { day: end, kg: later(end) }] : [];
  const arrives = next.length > 0 && forecast![1].day === end;
  const all = [...raw, ...line, ...plan, ...next].map((w) => w.kg);
  if (!raw.length) {
    return <div ref={box} class="empty">No weigh-ins in this period.</div>;
  }
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const half = Math.max(1, (Math.max(...all) - Math.min(...all)) / 2 + 0.4);
  const [lo, hi] = [mid - half, mid + half];
  const total = daysBetween(first, end);
  const x = (d: Day) => PAD.l + (daysBetween(first, d) / total) * (W - PAD.l - PAD.r);
  const y = (kg: number) => PAD.t + ((hi - kg) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = (pts: DayWeight[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)},${y(p.kg).toFixed(1)}`).join('');
  const fmt = total > 300 ? withYear : short;
  const marks = [0, 1, 2].map((i) => addDays(first, Math.round((total * i) / 2)));

  const point = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (next.length && px > (x(today) + x(line.at(-1)!.day)) / 2 + 6) {
      const day = addDays(first, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * total));
      return setAt(day < end ? (day > today ? day : addDays(today, 1)) : end);
    }
    setAt(line.reduce((a, b) => (Math.abs(x(b.day) - px) < Math.abs(x(a.day) - px) ? b : a)).day);
  };
  const guess = at !== null && at > today && next.length > 0;
  const sel = at && (guess ? { day: at, kg: later(at) } : line.find((l) => l.day === at));
  const selRaw = raw.filter((r) => r.day === at);

  return (
    <div class="chart" ref={box}>
      <svg
        width={W}
        height={H}
        role="img"
        aria-label={`Weight from ${short.format(dayToDate(first))} to ${short.format(dayToDate(today))}. Latest 7-day average ${line.at(-1)!.kg.toFixed(1)} kg. All weigh-ins are listed below.`}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={() => setAt(null)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setAt(null)}
        onPointerCancel={() => setAt(null)}
      >
        {ticks(lo, hi).map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} class="grid" />
            <text x={W - PAD.r + 8} y={y(t) + 4}>{t}</text>
          </g>
        ))}
        {marks.map((d, i) => (
          <text key={d} x={x(d)} y={H - 6} text-anchor={['start', 'middle', 'end'][i] as 'start'}>{fmt.format(dayToDate(d))}</text>
        ))}
        {plan.length > 1 && <path d={path(plan)} class="plan" />}
        {next.length > 0 && <path d={path(next)} class="next" />}
        {raw.map((p, i) => <circle key={i} cx={x(p.day)} cy={y(p.kg)} r={raw.length > 80 ? 2 : 3.5} class="raw" />)}
        {line.length > 1 && <path d={path(line)} class="avg" />}
        {arrives && <circle cx={x(end)} cy={y(next[1].kg)} r="5" class="avg-dot" />}
        {sel && (
          <g>
            <line x1={x(sel.day)} x2={x(sel.day)} y1={PAD.t} y2={H - PAD.b} class="cross" />
            <circle cx={x(sel.day)} cy={y(sel.kg)} r="5" class="avg-dot" />
          </g>
        )}
      </svg>
      {sel && (
        <div class="tip" style={{ left: `${Math.min(Math.max(x(sel.day), 70), W - 70)}px` }}>
          <b>{sel.kg.toFixed(1)} kg {guess ? 'forecast' : 'average'}</b>
          <small>{short.format(dayToDate(sel.day))}{selRaw.length ? ` · weighed ${selRaw.at(-1)!.kg.toFixed(1)}` : ''}</small>
        </div>
      )}
      <div class="legend">
        <span><i class="k-avg" />7-day average</span>
        <span><i class="k-raw" />Weigh-in</span>
        {next.length > 0 && <span><i class="k-next" />Forecast</span>}
        {plan.length > 1 && <span><i class="k-plan" />Goal plan</span>}
      </div>
    </div>
  );
}
