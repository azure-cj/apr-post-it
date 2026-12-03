/**
 * The daily goal (1.1.10): every agent posts at least DAILY_GOAL listings a
 * day, and no more than DAILY_CAP. A post counts the day it was logged,
 * posted or pending approval: either way it is on Facebook. The cap only
 * warns; nothing is refused for it.
 */
import { addDays } from './dates';
import { samePerson } from './summary';
import type { PostLogEntry } from './types';

/** Posts a day each agent must reach. */
export const DAILY_GOAL = 4;
/** Posts a day no agent should go past. */
export const DAILY_CAP = 6;

/** Nothing yet; some, short of the goal; the goal met, within the cap; past the cap. */
export type GoalState = 'none' | 'short' | 'met' | 'over';

export function goalState(count: number): GoalState {
  if (count <= 0) return 'none';
  if (count < DAILY_GOAL) return 'short';
  if (count <= DAILY_CAP) return 'met';
  return 'over';
}

/** One person's posts on a day, posted and pending. */
export function postsOn(posts: readonly PostLogEntry[], name: string, date: string): readonly PostLogEntry[] {
  return posts.filter((p) => p.date === date && samePerson(p.postedBy, name));
}

export interface GoalRow {
  readonly name: string;
  /** Their posts that day, posted and pending. */
  readonly count: number;
  readonly state: GoalState;
}

/** Each person's day against the goal: the furthest from it first, then by name. */
export function dailyGoals(names: readonly string[], posts: readonly PostLogEntry[], date: string): readonly GoalRow[] {
  return names
    .map((name) => {
      const count = postsOn(posts, name, date).length;
      return { name, count, state: goalState(count) };
    })
    .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
}

/** What the day asks of you now, in one sentence. */
export function goalSentence(count: number): string {
  const state = goalState(count);
  if (state === 'none') return `Post ${DAILY_GOAL} listings today. You can post up to ${DAILY_CAP}.`;
  if (state === 'short') {
    const left = DAILY_GOAL - count;
    return `${left} more to reach today's goal.`;
  }
  if (count < DAILY_CAP) {
    const room = DAILY_CAP - count;
    return `Goal met. You can post up to ${room} more today.`;
  }
  if (count === DAILY_CAP) return `Goal met, and today's cap of ${DAILY_CAP} reached. That's enough for today.`;
  return `Past today's cap of ${DAILY_CAP}. Post more only if your admin asks.`;
}

/** Working days in a queue's week, Monday to Friday. */
export const WORK_DAYS = 5;
/** Posts a week each agent must reach: the daily goal, every working day. */
export const WEEKLY_GOAL = DAILY_GOAL * WORK_DAYS;
/** Posts a week no agent should go past: the daily cap, every working day. */
export const WEEKLY_CAP = DAILY_CAP * WORK_DAYS;

/**
 * Listings in one week's queue: the rules' number, kept between the weekly
 * goal and cap (20 to 30), and the cap when there is none. A queue holds no
 * more than can be posted, and enough to meet the goal.
 */
export function weeklyQueueSize(perWeek?: number | undefined): number {
  if (perWeek === undefined || !Number.isFinite(perWeek)) return WEEKLY_CAP;
  return Math.min(WEEKLY_CAP, Math.max(WEEKLY_GOAL, Math.round(perWeek)));
}

/** One person's posts in the week starting `monday` (yyyy-MM-dd), posted and pending, Monday to Sunday. */
export function postsInWeek(posts: readonly PostLogEntry[], name: string, monday: string): readonly PostLogEntry[] {
  const sunday = addDays(monday, 6);
  return posts.filter((p) => p.date >= monday && p.date <= sunday && samePerson(p.postedBy, name));
}
