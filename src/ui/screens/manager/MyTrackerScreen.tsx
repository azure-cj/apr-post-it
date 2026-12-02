import { useMemo } from 'react';
import { Button, Card, Notice, Spinner } from '../../components';
import { DAILY_CAP, DAILY_GOAL, goalSentence, goalState, postsOn } from '@/core/goal';
import { longDate, newestFirst } from '@/core/summary';
import type { PostLogEntry } from '@/core/types';
import { GoalBar, GoalPill } from './DailyGoal';
import { DayPosts } from './TrackerScreen';
import './TrackerScreen.css';
import './MyTrackerScreen.css';

export interface MyTrackerScreenProps {
  /** Who is signed in: only their posts count. */
  readonly me: string;
  /** Today on the tracker's calendar, yyyy-MM-dd. */
  readonly today: string;
  /** Your posts (the web app sends an agent only theirs). */
  readonly posts: readonly PostLogEntry[];
  readonly onRefresh?: (() => void) | undefined;
  readonly refreshing?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly error?: string | null | undefined;
  /** When the posts were read: "10:42". Said on Refresh's tooltip. */
  readonly updatedAt?: string | null | undefined;
  readonly onOpenLink?: ((url: string) => void) | undefined;
  /** Goes to My queue, where the next listing is. Without it, no button. */
  readonly onOpenQueue?: (() => void) | undefined;
}

/**
 * An agent's Tracker (1.1.10): their own day against the daily goal, and
 * their posts today. Nobody else's.
 */
export function MyTrackerScreen({ me, today, posts, onRefresh, refreshing = false, loading = false, error, updatedAt, onOpenLink, onOpenQueue }: MyTrackerScreenProps) {
  const mine = useMemo(() => newestFirst(postsOn(posts, me, today)), [posts, me, today]);
  const count = mine.length;
  const state = goalState(count);
  const waiting = loading && posts.length === 0;

  return (
    <div className="page tracker tracker--mine">
      <header className="page-header tracker__header">
        <h1 className="page-header__title" tabIndex={-1}>
          Tracker
        </h1>
        <div data-tour="tracker-day" className="tracker__day">
          <p className="tracker__date">{longDate(today)}</p>
          {onRefresh ? (
            <Button size="small" busy={refreshing} onClick={onRefresh} title={updatedAt ? `Updated ${updatedAt}` : undefined}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? (
        <Notice
          tone="danger"
          live
          className="tracker__notice"
          action={
            onRefresh ? (
              <Button size="small" onClick={onRefresh}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {error}
        </Notice>
      ) : null}

      {waiting ? (
        <div className="tracker__waiting">
          <Spinner label="Reading your posts" />
          <span>Reading your posts…</span>
        </div>
      ) : (
        <div className="tracker__grid">
          <Card data-tour="tracker-posts" className="tracker__posts" title="Your posts today" padding="tight">
            <DayPosts posts={mine} onOpenLink={onOpenLink} showWho={false} limit={Number.POSITIVE_INFINITY} empty="No posts yet today." />
          </Card>

          <Card data-tour="tracker-goal" className="tracker__goal my-goal" title="Daily goal" padding="tight" actions={<GoalPill count={count} state={state} />}>
            <p className="my-goal__count">
              <span className="my-goal__n tabular">{count}</span>
              <span className="my-goal__of">
                of {DAILY_GOAL} posts today
              </span>
            </p>
            <GoalBar count={count} size="large" />
            <p className="my-goal__scale" aria-hidden="true">
              <span>0</span>
              <span className="my-goal__scale-goal">Goal {DAILY_GOAL}</span>
              <span>Cap {DAILY_CAP}</span>
            </p>
            <p className="my-goal__say" role="status">
              {goalSentence(count)}
            </p>
            {onOpenQueue && count < DAILY_CAP ? (
              <Button variant={count < DAILY_GOAL ? 'primary' : undefined} size="small" className="my-goal__go" onClick={onOpenQueue}>
                Open My queue
              </Button>
            ) : null}
          </Card>
        </div>
      )}
    </div>
  );
}
