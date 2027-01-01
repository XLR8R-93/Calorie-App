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

export function WeightChart({ weights, goal, from, today }: { weights: DayWeight[]; goal: GoalRecord | null; from: Day; today: Day }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(340);
  const [at, setAt] = useState<Day | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const avg = useMemo(() => movingAverage(weights), [weights]);
  const span = Math.max(7, daysBetween(from, today));
  // Leave room ahead so the goal line visibly leads somewhere.
  const ahead = goal && goal.targetDate > today ? Math.min(Math.ceil(span * 0.25), daysBetween(today, goal.targetDate)) : 0;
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
  const all = [...raw, ...line, ...plan].map((w) => w.kg);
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
    setAt(line.reduce((a, b) => (Math.abs(x(b.day) - px) < Math.abs(x(a.day) - px) ? b : a)).day);
  };
  const sel = at && line.find((l) => l.day === at);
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
        {raw.map((p, i) => <circle key={i} cx={x(p.day)} cy={y(p.kg)} r={raw.length > 80 ? 2 : 3.5} class="raw" />)}
        {line.length > 1 && <path d={path(line)} class="avg" />}
        {sel && (
          <g>
            <line x1={x(sel.day)} x2={x(sel.day)} y1={PAD.t} y2={H - PAD.b} class="cross" />
            <circle cx={x(sel.day)} cy={y(sel.kg)} r="5" class="avg-dot" />
          </g>
        )}
      </svg>
      {sel && (
        <div class="tip" style={{ left: `${Math.min(Math.max(x(sel.day), 70), W - 70)}px` }}>
          <b>{sel.kg.toFixed(1)} kg average</b>
          <small>{short.format(dayToDate(sel.day))}{selRaw.length ? ` · weighed ${selRaw.at(-1)!.kg.toFixed(1)}` : ''}</small>
        </div>
      )}
      <div class="legend">
        <span><i class="k-avg" />7-day average</span>
        <span><i class="k-raw" />Weigh-in</span>
        {plan.length > 1 && <span><i class="k-plan" />Goal</span>}
      </div>
    </div>
  );
}
