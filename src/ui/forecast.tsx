import type { Day } from '../core/dates';
import { roughLength, roughly, type Forecast } from '../core/forecast';
import type { GoalRecord } from '../core/types';
import { show } from './kit';

function words(f: Forecast, goal: GoalRecord, today: Day): [title: string, detail: string] {
  const target = `${show(goal.targetWeightKg)} kg`;
  const down = goal.targetWeightKg < goal.startWeightKg;
  switch (f.kind) {
    case 'ready': {
      const plan =
        f.ahead === null ? '' : Math.abs(f.ahead) <= 7 ? ', right on time for your goal date' : `, about ${roughLength(Math.abs(f.ahead))} ${f.ahead > 0 ? 'ahead of' : 'after'} your goal date`;
      const pace = `${f.kgPerWeek.toFixed(1)} kg a week`;
      return [
        `Around ${roughly(f.day, today)}`,
        f.eased
          ? `You’re ${down ? 'losing' : 'gaining'} faster than is easy to keep up, so this allows for a steadier ${pace}. You’ll reach ${target} then${plan}.`
          : `At your current pace of ${pace}, you’ll reach ${target} then${plan}.`,
      ];
    }
    case 'early':
      return f.readyOn
        ? [`Ready around ${roughly(f.readyOn, today)}`, `Weigh in every few days until then, and this will show when you’re likely to reach ${target}.`]
        : ['Nearly ready', `Log ${f.weighInsToGo === 1 ? 'one more weigh-in' : `${f.weighInsToGo} more weigh-ins`} over the next few days to see when you’re likely to reach ${target}.`];
    case 'stale':
      return ['Time for a weigh-in', `It’s been a while since the last one. Log your weight to see when you’re likely to reach ${target}.`];
    case 'reached':
      return [`You’ve reached ${target}`, 'Your budget now keeps you there. Set a new goal whenever you like.'];
    case 'close':
      return ['Almost there', `Your 7-day average is nearly at ${target}.`];
    case 'unclear':
      return ['Holding steady', 'Your weight isn’t clearly moving either way at the moment. A date will show here once it is.'];
    case 'away':
      return ['No date just now', `Your weight has gone ${down ? 'up' : 'down'} a little lately, which happens. A date will show here once it turns.`];
    case 'far':
      return ['A long way off', `At your current pace, ${target} is more than two years away. A nearer goal may feel better to work towards.`];
  }
}

export function ForecastCard({ forecast, goal, kg, today, onGoal }: { forecast: Forecast | null; goal: GoalRecord | null; kg: number; today: Day; onGoal: () => void }) {
  if (!goal || !forecast) {
    return (
      <section class="card pad forecast" aria-label="Goal forecast">
        <small>Goal forecast</small>
        <p>Choose a goal weight, and this will show when you’re likely to reach it.</p>
        <button type="button" class="link inline" onClick={onGoal}>Set a goal weight</button>
      </section>
    );
  }
  const [title, detail] = words(forecast, goal, today);
  const whole = goal.targetWeightKg - goal.startWeightKg;
  const done = forecast.kind === 'reached' ? 1 : Math.min(1, Math.max(0, (kg - goal.startWeightKg) / whole));
  const changed = Math.abs(whole) * done;
  const left = Math.abs(goal.targetWeightKg - kg);
  return (
    <section class="card pad forecast" aria-label="Goal forecast">
      <small>Goal forecast</small>
      <b>{title}</b>
      <p>{detail}</p>
      <div class="journey">
        <div class="bar"><i style={{ width: `${done * 100}%` }} /></div>
        <div class="ends">
          <small>{show(goal.startWeightKg)} kg</small>
          {forecast.kind !== 'reached' && <small>{changed >= 0.1 ? `${changed.toFixed(1)} kg ${whole < 0 ? 'down' : 'up'}, ` : ''}{left.toFixed(1)} kg to go</small>}
          <small>{show(goal.targetWeightKg)} kg</small>
        </div>
      </div>
    </section>
  );
}
