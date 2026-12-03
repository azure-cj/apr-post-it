import { DAILY_CAP, DAILY_GOAL, type GoalRow, type GoalState } from '@/core/goal';
import { Pill } from '../../components';
import './DailyGoal.css';

/**
 * The daily goal (1.1.10), drawn: a bar to the cap, with the goal marked on it.
 * Short of the goal it is gold, met it is green, past the cap it is amber.
 */
export function GoalBar({
  count,
  size = 'small',
  goal = DAILY_GOAL,
  cap = DAILY_CAP,
}: {
  readonly count: number;
  readonly size?: 'small' | 'large' | undefined;
  /** The goal and cap it is drawn against: the day's unless given (a week's on Assign). */
  readonly goal?: number | undefined;
  readonly cap?: number | undefined;
}) {
  const filled = Math.min(count, cap) / cap;
  const state = count >= goal ? (count > cap ? 'over' : 'met') : 'short';
  return (
    <span className={`goal-bar goal-bar--${size} goal-bar--${state}`} aria-hidden="true">
      <span className="goal-bar__fill" style={{ width: `${filled * 100}%` }} />
      <span className="goal-bar__mark" style={{ insetInlineStart: `${(goal / cap) * 100}%` }} />
    </span>
  );
}

const PILL: Record<GoalState, { readonly tone: 'ok' | 'warn' | 'neutral'; readonly word: (count: number) => string }> = {
  none: { tone: 'neutral', word: () => 'Not started' },
  short: { tone: 'warn', word: (count) => `${DAILY_GOAL - count} to go` },
  met: { tone: 'ok', word: () => 'Met' },
  over: { tone: 'warn', word: () => 'Over cap' },
};

export function GoalPill({ count, state, className }: { readonly count: number; readonly state: GoalState; readonly className?: string | undefined }) {
  const pill = PILL[state];
  return (
    <Pill tone={pill.tone} dot className={className}>
      {pill.word(count)}
    </Pill>
  );
}

/** Everyone's day against the goal, one line each, the furthest from it first. */
export function GoalList({ rows }: { readonly rows: readonly GoalRow[] }) {
  if (rows.length === 0) return <p className="tracker__quiet">No active agents.</p>;
  const met = rows.filter((r) => r.state === 'met' || r.state === 'over').length;
  return (
    <>
      <p className="goal-summary">
        <strong className="tabular">
          {met} of {rows.length}
        </strong>{' '}
        met today&rsquo;s goal of {DAILY_GOAL}
      </p>
      <ul className="goal-list" aria-label="Daily goal, by agent">
        {rows.map((r) => (
          <li key={r.name} className="goal-row">
            <span className="goal-row__name" title={r.name}>
              {r.name}
            </span>
            <GoalBar count={r.count} />
            <span className="goal-row__count tabular" aria-label={`${r.count} of ${DAILY_GOAL}`}>
              {r.count}
              <span className="goal-row__of">/{DAILY_GOAL}</span>
            </span>
            <GoalPill count={r.count} state={r.state} className="goal-row__pill" />
          </li>
        ))}
      </ul>
    </>
  );
}
