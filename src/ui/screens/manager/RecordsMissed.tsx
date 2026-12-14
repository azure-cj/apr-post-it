import { Button, Icon } from '../../components';
import { periodLabel, rowsOf, type QueuePeriod } from '@/core/queues';
import type { QueueWeek } from '@/core/records';
import { isDate, lastPostOf, plural, samePerson } from '@/core/summary';
import { initials, queueStatus, type Assignment, type PostLogEntry } from '@/core/types';
import './RecordsMissed.css';

/**
 * A queue's missed rows, as queueProgress counts them: Not Shared, and not
 * posted (or pending) by its agent while it ran. What Missed lists and what
 * Requeue moves.
 */
export function missedRows(
  intern: string,
  period: Pick<QueuePeriod, 'key' | 'start' | 'due'>,
  assignments: readonly Assignment[],
  posts: readonly PostLogEntry[],
): Assignment[] {
  const theirs = posts.filter(
    (p) =>
      (p.status === 'Posted' || p.status === 'Pending') &&
      samePerson(p.postedBy, intern) &&
      isDate(p.date) &&
      p.date >= period.start &&
      p.date <= period.due,
  );
  return rowsOf(intern, period.key, assignments).filter(
    (r) => queueStatus(r.status) === 'Not Shared' && !lastPostOf(theirs, { id: r.propertyId.trim(), name: r.propertyName }),
  );
}

export interface RecordsMissedProps {
  /** The period's queues (records.queueWeeks): those over with listings missed are listed. */
  readonly weeks: readonly QueueWeek[];
  /** Every Assignments row: the missed listings' names. */
  readonly assignments: readonly Assignment[];
  /** Every Posts row: a listing posted while its queue ran isn't missed. */
  readonly posts: readonly PostLogEntry[];
  /** Puts an agent's missed listings in their next queue, on Assign (its key: the queue's Monday). Without it, no Requeue. */
  readonly onRequeue?: ((intern: string, week: string) => void) | undefined;
}

/**
 * Records → Missed (by request, 7 Dec): each queue whose deadline passed with
 * listings not shared, and those listings. Requeue opens the agent's next
 * queue on Assign with them added, as Assign's own Requeue
 * does: the same checks, and Assign saves it on its own.
 */
export function RecordsMissed({ weeks, assignments, posts, onRequeue }: RecordsMissedProps) {
  const queues = weeks
    .filter((w) => w.over && w.missed > 0)
    .map((w) => ({
      ...w,
      listings: missedRows(w.intern, { key: w.week, start: w.week, due: w.due }, assignments, posts)
        .map((r) => r.propertyName.trim())
        .filter(Boolean),
    }))
    .sort((a, b) => b.missed - a.missed || a.intern.localeCompare(b.intern, 'en', { sensitivity: 'base' }));

  if (queues.length === 0) return <p className="missed-list__quiet">Nothing was missed.</p>;

  return (
    <ul className="missed-list">
      {queues.map((q) => (
        <li key={`${q.intern}|${q.week}`} className="missed-list__queue">
          <div className="missed-list__head">
            <span className="avatar" aria-hidden="true">
              {initials(q.intern)}
            </span>
            <span className="missed-list__who">
              <span className="missed-list__name">{q.intern}</span>
              <span className="missed-list__meta tabular">
                Queue {periodLabel({ start: q.week, due: q.due })} · {q.missed} missed of {q.target}
              </span>
            </span>
            {onRequeue ? (
              <Button
                size="small"
                className="missed-list__requeue"
                icon={<Icon name="requeue" size={18} />}
                onClick={() => onRequeue(q.intern, q.week)}
                aria-label={`Requeue ${q.intern}'s ${plural(q.missed, 'missed listing', 'missed listings')}`}
              >
                Requeue
              </Button>
            ) : null}
          </div>
          <ul className="missed-list__items">
            {q.listings.map((name, i) => (
              <li key={`${name}-${i}`} className="missed-list__item">
                {name}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
