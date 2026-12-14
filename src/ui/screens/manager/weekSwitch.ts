import { addWorkdays, currentQueue, freeStart, queuesOf, type QueuePeriod } from '@/core/queues';
import type { Assignment } from '@/core/types';
import { weekFriday, weekOf } from '@/core/week';

export interface WeekSwitch {
  /** This week's queue (its key), or where one would start this week. */
  readonly thisKey: string;
  /** Next week, as its Monday: the queue after this one, or where it would start. */
  readonly nextKey: string;
  /** Their saved queue in next week, if any. */
  readonly nextQueue: QueuePeriod | undefined;
}

/**
 * Assign's This week / Next week for one agent (by request, 7 Dec). Requeue puts what
 * was missed in next week's queue, so Records and Assign both ask here where that is.
 */
export function weekSwitch(intern: string, assignments: readonly Assignment[], today: string): WeekSwitch {
  const queues = queuesOf(intern, assignments);
  const now = currentQueue(intern, assignments, today);
  const thisKey = now && now.start <= today ? now.key : weekOf(freeStart(queues, today));
  const thisQueue = queues.find((q) => q.key === thisKey);
  const thisDue = thisQueue ? thisQueue.due : weekFriday(thisKey);
  // Their queue after this one if there is one (a Requeue may have made it), else where one would start.
  const nextQueue = queues.filter((q) => q.start > thisDue).sort((x, y) => x.start.localeCompare(y.start))[0];
  const nextKey = nextQueue ? weekOf(nextQueue.start) : weekOf(freeStart(queues, addWorkdays(thisDue, 1)));
  return { thisKey, nextKey, nextQueue };
}
