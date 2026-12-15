import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, CloseButton, Card, Icon, Notice, PAGE_SIZE, Pagination, Pill, Spinner, usePaged } from '../../components';
import { useRegisterRefresh } from '../../state';
import { clockTime } from '@/core/records';
import {
  activeInterns,
  DOC_ISSUES,
  docHealth,
  docLink,
  docsToFix,
  longDate,
  newestFirst,
  peopleIn,
  type DirectoryRow,
  type DocIssue,
  type DocProblem,
  type TeamMember,
} from '@/core/summary';
import { DAILY_CAP, DAILY_GOAL, dailyGoals, type GoalRow } from '@/core/goal';
import { initials, type Assignment, type PostLogEntry } from '@/core/types';
import { rowsInWeek } from '@/core/queues';
import { monitorWeek } from './InternsParts';
import { RouteLink } from './TrackerLink';
import './TrackerScreen.css';

export interface TrackerScreenProps {
  /** Today on the tracker's calendar, yyyy-MM-dd: the only day the Tracker shows (1.1.10). */
  readonly today: string;
  /** Every Posts row. */
  readonly posts: readonly PostLogEntry[];
  /** Every Assignments row. */
  readonly assignments: readonly Assignment[];
  /** Every listing in the directory, with its Issues text (and DocId) when the list carries them. */
  readonly properties: readonly DirectoryRow[];
  /** The team: every active agent is held to the daily goal. Without it, those with a queue this week or a post today. */
  readonly team?: readonly TeamMember[] | undefined;
  /** Read the rows again: the title bar's Refresh, and Try again. */
  readonly onRefresh?: (() => void) | undefined;
  readonly refreshing?: boolean | undefined;
  /** The rows are being read and haven't arrived yet. */
  readonly loading?: boolean | undefined;
  /** Why the rows couldn't be read, as a sentence. */
  readonly error?: string | null | undefined;
  /** When the rows were read, on the tracker's clock: "10:42". */
  readonly updatedAt?: string | null | undefined;
  /** Opens a link in the browser: a post, a doc, a folder. Without it, no open buttons. */
  readonly onOpenLink?: ((url: string) => void) | undefined;
  /** The agents' week (Records → Agents): "See all" on Progress. Without it, no link. */
  readonly internsHref?: string | undefined;
  readonly onOpenInterns?: (() => void) | undefined;
  /** Records on today: "See all in Records" under a long day. Without it, no link. */
  readonly recordsHref?: string | undefined;
  readonly onOpenRecords?: (() => void) | undefined;
  /** Settings → Listings, where Rebuild is: the word "Settings" in Files to fix links there. */
  readonly settingsHref?: string | undefined;
  readonly onOpenSettings?: (() => void) | undefined;
  /** The clock beside today, for tests: the time now in ms. */
  readonly now?: (() => number) | undefined;
}

/** How many of the day's posts show before "See all in Records": a short list, newest first (1.1.10). */
export const POSTS_LIMIT = 5;
/** How many listings a document group shows a page. */
export const LIST_LIMIT = PAGE_SIZE;

type PostFilter = 'all' | 'Posted' | 'Pending';

/** How many of Today's posts sweep in when the view switches: about what the card shows. */
const ROWS_THAT_SWEEP = 10;
/** The sweep, left to right: each column a beat after the one before, each row a touch after the row above. */
const COLUMN_STEP = 60;
const ROW_STEP = 22;
const CELL_MS = 340;
const POSTS_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

type Overlay = null | 'completed' | 'files';

/**
 * Today at a glance (1.1.10: always today, no other day): four counts that each
 * open what they count, each agent's progress to the daily goal, and the day's
 * posts. Files to fix open in an overlay. The week and the past are on Records.
 */
export function TrackerScreen({
  today,
  posts,
  assignments,
  properties,
  team,
  onRefresh,
  refreshing = false,
  loading = false,
  error,
  onOpenLink,
  internsHref,
  onOpenInterns,
  settingsHref,
  onOpenSettings,
  now = Date.now,
}: TrackerScreenProps) {
  useRegisterRefresh(onRefresh, refreshing);
  const dayPosts = useMemo(() => newestFirst(posts.filter((p) => p.date === today)), [posts, today]);
  const posted = dayPosts.filter((p) => p.status === 'Posted').length;
  const pending = dayPosts.filter((p) => p.status === 'Pending').length;

  const health = useMemo(() => docHealth(properties), [properties]);
  const toFix = docsToFix(health);
  const added = useMemo(() => new Map(properties.map((p) => [p.id, p.created ?? ''])), [properties]);

  // Every active agent, held to the goal; without the team, those the rows name.
  const goals = useMemo(() => {
    const names = team ? activeInterns(team) : peopleIn(rowsInWeek(assignments, monitorWeek(today), today), dayPosts);
    return dailyGoals(names, posts, today);
  }, [team, assignments, posts, dayPosts, today]);
  const met = goals.filter((g) => g.state === 'met' || g.state === 'over');
  // Anyone over the day's cap: a warning beside See all puts them on top (by request, 4 Dec).
  const anyOver = goals.some((g) => g.state === 'over');
  const [overFirst, setOverFirst] = useState(false);
  // Each press of the warning draws the list afresh, so the bars fill up again (by request, 7 Dec).
  const [progressRun, setProgressRun] = useState(0);
  // A check beside it shows only the agents who reached today's goal, as Completed counts them
  // (by request, 7 Dec); with no warning, the check takes its place.
  const anyDone = met.length > 0;
  const [doneOnly, setDoneOnly] = useState(false);
  const progressRows = useMemo(() => {
    const listed = doneOnly && anyDone ? goals.filter((g) => g.state === 'met' || g.state === 'over') : goals;
    // Pressed: everyone by today's posts, most first (by request, 4 Dec), so those over the cap
    // lead; ties keep the usual order.
    return overFirst && anyOver
      ? listed
          .map((g, i) => ({ g, i }))
          .sort((a, b) => b.g.count - a.g.count || a.i - b.i)
          .map((x) => x.g)
      : listed;
  }, [goals, overFirst, anyOver, doneOnly, anyDone]);

  const [filter, setFilter] = useState<PostFilter>('all');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const postsRef = useRef<HTMLDivElement>(null);
  const shown = filter === 'all' ? dayPosts : dayPosts.filter((p) => p.status === filter);

  const switchFilter = (next: PostFilter) => {
    if (next !== filter) setFilter(next);
  };

  const showPosts = (which: PostFilter) => {
    switchFilter(which);
    const card = postsRef.current;
    if (!card) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    card.querySelector<HTMLElement>('.card__title')?.focus({ preventScroll: true });
  };

  // Switching between All, Posted and Pending (by request, 7 Dec; left to right, a column at a
  // time, on request the same day): the list goes back to its top, then the posts sweep in
  // from the left, column after column (time, listing, agent, account, link, status), each
  // row a touch behind the one above. Only transform and opacity move. Nothing moves when
  // Windows' "Animation effects" is off, nor on the first showing.
  const shownFilter = useRef(filter);
  useLayoutEffect(() => {
    if (shownFilter.current === filter) return;
    shownFilter.current = filter;
    const card = postsRef.current;
    if (!card) return;
    card.querySelector('.day-posts__scroll')?.scrollTo?.({ top: 0 });
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rows = Array.from(card.querySelectorAll<HTMLElement>('.day-posts tbody tr')).slice(0, ROWS_THAT_SWEEP);
    rows.forEach((row, r) => {
      Array.from(row.children).forEach((cell, c) => {
        (cell as HTMLElement).animate?.(
          [
            { opacity: 0, transform: 'translateX(-14px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: CELL_MS, delay: c * COLUMN_STEP + r * ROW_STEP, easing: POSTS_EASE, fill: 'backwards' },
        );
      });
    });
    card.querySelector<HTMLElement>('.tracker__quiet')?.animate?.(
      [
        { opacity: 0, transform: 'translateX(-14px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: CELL_MS, easing: POSTS_EASE, fill: 'backwards' },
    );
  }, [filter]);

  const waiting = loading && posts.length === 0 && assignments.length === 0 && properties.length === 0;

  return (
    <div className="page tracker">
      <header className="page-header tracker__header">
        <h1 className="page-header__title" tabIndex={-1}>
          Tracker
        </h1>
        <div data-tour="tracker-day" className="tracker__day">
          <TodayClock today={today} now={now} />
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
          <Spinner label="Reading the tracker" />
          <span>Reading the tracker…</span>
        </div>
      ) : (
        <>
          <div className="tracker__top">
            <ul className="tracker-tiles" aria-label="Today in numbers" data-tour="tracker-tiles">
              <StatTile label="Posted" value={String(posted)} onView={() => showPosts('Posted')} viewLabel="View today's posted posts" />
              <StatTile label="Pending" value={String(pending)} onView={() => showPosts('Pending')} viewLabel="View today's pending posts" />
              <StatTile
                label="Completed"
                value={String(met.length)}
                of={String(goals.length)}
                onView={() => setOverlay('completed')}
                viewLabel="View who completed today's goal"
              />
              <StatTile label="Files to fix" value={String(toFix)} onView={() => setOverlay('files')} viewLabel="View the files to fix" />
            </ul>

            <Card
              data-tour="tracker-goal"
              className="tracker__progress"
              title="Progress"
              padding="tight"
              actions={
                anyOver || anyDone || internsHref ? (
                  <>
                    {anyDone ? (
                      <button
                        type="button"
                        className={`tracker__done-only hover-tip${doneOnly ? ' is-on' : ''}`}
                        data-tip={doneOnly ? 'Show everyone' : 'Agents done'}
                        aria-label="Agents done: show only them"
                        aria-pressed={doneOnly}
                        onClick={() => {
                          setDoneOnly((on) => !on);
                          setProgressRun((n) => n + 1);
                        }}
                      >
                        <Icon name="check" size={16} />
                      </button>
                    ) : null}
                    {anyOver ? (
                      <button
                        type="button"
                        className={`tracker__over-first hover-tip${overFirst ? ' is-on' : ''}`}
                        data-tip="Agents exceeded"
                        aria-label="Agents exceeded: put them on top"
                        aria-pressed={overFirst}
                        onClick={() => {
                          setOverFirst((on) => !on);
                          setProgressRun((n) => n + 1);
                        }}
                      >
                        <Icon name="warn" size={16} />
                      </button>
                    ) : null}
                    {internsHref ? (
                      <RouteLink href={internsHref} onNavigate={onOpenInterns} aria-label="See the agents' week">
                        See all
                      </RouteLink>
                    ) : null}
                  </>
                ) : undefined
              }
            >
              <ProgressList key={progressRun} rows={progressRows} />
            </Card>
          </div>

          <div className="tracker__rule" aria-hidden="true" />

          <div ref={postsRef} className="tracker__posts-anchor">
            <Card
              data-tour="tracker-posts"
              className="tracker__posts"
              title="Today's posts"
              padding="tight"
              actions={
                filter !== 'all' ? (
                  <button type="button" className="tracker__show-all" onClick={() => switchFilter('all')}>
                    Show all
                  </button>
                ) : undefined
              }
            >
              <DayPosts
                posts={shown}
                onOpenLink={onOpenLink}
                limit={Number.POSITIVE_INFINITY}
                scroll
                statusAsDot
                statusLabel=""
                whoLabel="Agent"
                empty={filter === 'all' ? 'No posts yet today.' : `No ${filter.toLowerCase()} posts today.`}
              />
            </Card>
          </div>
        </>
      )}

      {overlay === 'completed' ? (
        <CompletedDialog rows={met} of={goals.length} onClose={() => setOverlay(null)} />
      ) : null}

      {overlay === 'files' ? (
        <TrackerDialog title="Files to fix" wide onClose={() => setOverlay(null)}>
          {toFix === 0 ? (
            <p className="docs__clean">
              <Icon name="pass" size={18} className="docs__clean-icon" />
              All documents OK
            </p>
          ) : (
            <>
              <p className="docs__note">
                Fixed documents apply at once. Run Rebuild in{' '}
                {settingsHref ? (
                  <RouteLink
                    href={settingsHref}
                    onNavigate={
                      onOpenSettings
                        ? () => {
                            setOverlay(null);
                            onOpenSettings();
                          }
                        : undefined
                    }
                    className="button button--link docs__settings"
                  >
                    Settings
                  </RouteLink>
                ) : (
                  'Settings'
                )}{' '}
                to refresh these counts. Newest listings first.
              </p>
              <ul className="docs">
                {DOC_ISSUES.filter((kind) => health[kind].length > 0).map((kind, i) => (
                  <DocGroup key={kind} kind={kind} items={health[kind]} added={added} onOpenLink={onOpenLink} openFirst={i === 0} />
                ))}
              </ul>
            </>
          )}
        </TrackerDialog>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ today and the clock

const MANILA_CLOCK = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

/** "Today · Wed 2 Dec 2026" as one, and Manila's clock beside it, ticking. Shared with an agent's Tracker. */
export function TodayClock({ today, now }: { readonly today: string; readonly now: () => number }) {
  const [time, setTime] = useState(() => MANILA_CLOCK.format(now()));
  useEffect(() => {
    const tick = () => setTime(MANILA_CLOCK.format(now()));
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [now]);
  return (
    <>
      <p className="tracker-today">
        <span className="tracker__date">{longDate(today)}</span>
        <span className="tracker-today__chip">
          <Icon name="check" size={14} className="tracker-today__tick" />
          Today
        </span>
      </p>
      <time className="tracker-clock tabular" aria-label={`Manila time ${time}`}>
        {time}
      </time>
    </>
  );
}

// ------------------------------------------------------------------ the tiles

function StatTile({
  label,
  value,
  of,
  onView,
  viewLabel,
}: {
  readonly label: string;
  readonly value: string;
  readonly of?: string | undefined;
  readonly onView: () => void;
  readonly viewLabel: string;
}) {
  return (
    <li className="tracker-tile">
      <p className="tracker-tile__label">{label}</p>
      <p className="tracker-tile__value tabular">
        {value}
        {of !== undefined ? <span className="tracker-tile__of"> / {of}</span> : null}
      </p>
      <Button variant="link" className="tracker-tile__view" onClick={onView} aria-label={viewLabel}>
        View
      </Button>
    </li>
  );
}

// ------------------------------------------------------------------ progress

/** Everyone's day against the goal, one line each, the furthest from it first. */
function ProgressList({ rows }: { readonly rows: readonly GoalRow[] }) {
  if (rows.length === 0) return <p className="tracker__quiet">No active agents.</p>;
  return (
    <ul className="progress-list" aria-label={`Progress to today's goal of ${DAILY_GOAL}`}>
      {rows.map((r, i) => (
        <ProgressRow key={r.name} row={r} order={i} />
      ))}
    </ul>
  );
}

type Dot = 'none' | 'going' | 'done' | 'over';
// Over the day's cap has its own colour (by request, 4 Dec).
const DOT_WORD: Record<Dot, string> = { none: 'Not started', going: 'In progress', done: 'Done', over: 'Over the cap' };

/** How far apart, down the list, the bars start filling; rows past the tenth start with it. */
const FILL_STAGGER = 60;

function ProgressRow({ row, order }: { readonly row: GoalRow; readonly order: number }) {
  // The bar fills from empty, slowly, when it first shows (by request, 7 Dec): the share of the
  // goal reached, each row a moment after the one above.
  const share = Math.min(row.count, DAILY_GOAL) / DAILY_GOAL;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setShown(share));
    return () => window.cancelAnimationFrame(id);
  }, [share]);
  const state = row.state === 'met' ? 'met' : row.state === 'over' ? 'over' : 'short';
  const dot: Dot = row.state === 'none' ? 'none' : row.state === 'short' ? 'going' : row.state === 'over' ? 'over' : 'done';
  return (
    <li className={`progress-row progress-row--${dot}`}>
      <span className="progress-row__avatar" aria-hidden="true">
        {initials(row.name)}
      </span>
      <span className="progress-row__name" title={row.name}>
        {row.name}
      </span>
      <span
        className={`progress-row__bar progress-row__bar--${state}`}
        role="progressbar"
        aria-label={`${row.name}, ${row.count} of ${DAILY_GOAL}`}
        aria-valuemin={0}
        aria-valuemax={DAILY_GOAL}
        aria-valuenow={Math.min(row.count, DAILY_GOAL)}
      >
        <span
          className="progress-row__fill"
          style={{ transform: `scaleX(${shown})`, transitionDelay: `${Math.min(order, 10) * FILL_STAGGER}ms` }}
        />
      </span>
      <span className="progress-row__count tabular">
        {row.count}
        <span className="progress-row__of">/{DAILY_GOAL}</span>
      </span>
      <span className={`progress-row__dot progress-row__dot--${dot}`} title={DOT_WORD[dot]}>
        <span className="visually-hidden">{DOT_WORD[dot]}</span>
      </span>
    </li>
  );
}

// ------------------------------------------------------------------ the overlay

/** One overlay for the Tracker: a glass panel over a dim page. Escape closes it; focus goes back. */
/**
 * Who met today's goal, drawn like Assign's Fill dialog (by request, 4 Dec): one fixed size, the
 * usual Tracker heading and its X kept (by request); "n of N agents" on one line (a warning beside it when some went over the cap, its
 * words on hover), then a row each, most posts first: name, a bar (green at the goal, red past
 * the cap) and "n / 4"; faint empty slots under a short list; Close at the foot.
 */
function CompletedDialog({ rows, of, onClose }: { readonly rows: readonly GoalRow[]; readonly of: number; readonly onClose: () => void }) {
  const sorted = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.count - a.r.count || a.i - b.i)
    .map((x) => x.r);
  const over = rows.filter((r) => r.state === 'over').length;
  const overWords = `${over} over the day's cap of ${DAILY_CAP}.`;
  return (
    <TrackerDialog title="Completed today's goal" className="goal-done" onClose={onClose}>
      <section className="goal-done__plan" aria-label="Completed today's goal">
        <div className="goal-done__head">
          <span className="goal-done__total tabular">
            <span className="goal-done__n">{rows.length}</span>
            <span className="goal-done__muted"> of {of} agents</span>
            {over > 0 ? (
              <span className="goal-done__warn hover-tip" tabIndex={0} data-tip={overWords}>
                <Icon name="warn" size={16} />
                <span className="visually-hidden">{overWords}</span>
              </span>
            ) : null}
          </span>
        </div>
        <ul className="goal-done__rows">
          {sorted.length === 0 ? (
            <li className="goal-done__none">No one has met it yet today.</li>
          ) : (
            sorted.map((r) => (
              <li key={r.name} className={`goal-done__row${r.state === 'over' ? ' goal-done__row--over' : ''}`}>
                <span className="goal-done__name" title={r.name}>
                  {r.name}
                </span>
                <span className="goal-done__bar" aria-hidden="true">
                  <span />
                </span>
                <span className="goal-done__count tabular">
                  {r.count}
                  <span className="goal-done__muted"> / {DAILY_GOAL}</span>
                  {r.state === 'over' ? <span className="visually-hidden">, over the cap</span> : null}
                </span>
              </li>
            ))
          )}
          {Array.from({ length: Math.max(0, 8 - Math.max(sorted.length, 1)) }, (_, i) => (
            <li key={`empty-${i}`} className="goal-done__empty" aria-hidden="true">
              <span className="goal-done__empty-name" />
              <span className="goal-done__empty-bar" />
              <span className="goal-done__empty-n" />
            </li>
          ))}
        </ul>
      </section>
    </TrackerDialog>
  );
}

export function TrackerDialog({
  title,
  wide = false,
  className,
  onClose,
  children,
}: {
  readonly title: string;
  readonly wide?: boolean | undefined;
  readonly className?: string | undefined;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    return () => opener?.focus?.();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`tracker-dialog${wide ? ' tracker-dialog--wide' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the dimmed page around the panel closes it.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tracker-dialog__head">
        <h2 id={titleId} className="tracker-dialog__title">
          {title}
        </h2>
        <CloseButton className="tracker-dialog__close" label="Close" onClick={onClose} />
      </div>
      <div className="tracker-dialog__body">{children}</div>
    </dialog>
  );
}

// ------------------------------------------------------------------ the day's posts

/** A day's posts, newest first: the time, the listing, who, the broker account, the status and the post. */
export function DayPosts({
  posts,
  onOpenLink,
  showWho = true,
  showAccount = true,
  limit = POSTS_LIMIT,
  scroll = false,
  statusAsDot = false,
  statusLabel = 'Status',
  whoLabel = 'Agent name',
  empty = 'No posts yet today.',
}: {
  readonly posts: readonly PostLogEntry[];
  readonly onOpenLink?: ((url: string) => void) | undefined;
  readonly showWho?: boolean | undefined;
  readonly showAccount?: boolean | undefined;
  readonly limit?: number | undefined;
  /** In a box of its own height that scrolls, the column labels staying put (the Tracker's card). */
  readonly scroll?: boolean | undefined;
  /** Status as a dot beside the post's link (green posted, yellow pending); the word for screen readers and on hover. */
  readonly statusAsDot?: boolean | undefined;
  /** The status column's label: "Status", or what a filter shows ("Pending"), or none. */
  readonly statusLabel?: string | undefined;
  /** The poster's column label: "Agent name", or "Agent" where room is short. */
  readonly whoLabel?: string | undefined;
  readonly empty?: string | undefined;
}) {
  if (posts.length === 0) return <p className="tracker__quiet">{empty}</p>;
  const cols = (
    <colgroup>
      <col className="day-posts__col-time" />
      <col />
      {showWho ? <col className="day-posts__col-who" /> : null}
      {showAccount ? <col className="day-posts__col-account" /> : null}
      {statusAsDot ? null : <col className="day-posts__col-status" />}
      <col className={statusAsDot ? 'day-posts__col-statuslink' : 'day-posts__col-open'} />
    </colgroup>
  );
  const labels = (
    <tr>
      <th scope="col">
        <span className="visually-hidden">Time</span>
      </th>
      <th scope="col">Listing</th>
      {showWho ? <th scope="col">{whoLabel}</th> : null}
      {showAccount ? <th scope="col">Broker account</th> : null}
      {statusAsDot ? (
        <th scope="col" className="day-posts__statuslink-head">
          {statusLabel || <span className="visually-hidden">Status and post</span>}
        </th>
      ) : (
        <>
          <th scope="col">{statusLabel || <span className="visually-hidden">Status</span>}</th>
          <th scope="col">
            <span className="visually-hidden">Post</span>
          </th>
        </>
      )}
    </tr>
  );
  // A post keeps its key whichever view it's in, so the Tracker can slide it when the view switches.
  const seen = new Map<string, number>();
  const keyOf = (post: PostLogEntry): string => {
    const base = `${post.date}|${post.time}|${post.title}|${post.postedBy}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  };
  const body = (
    <tbody>
      {posts.slice(0, limit).map((post) => {
        const key = keyOf(post);
        return (
        <tr key={key} data-row={key}>
          <td className="day-posts__time tabular">{post.time ? clockTime(post.time) : '–'}</td>
          <td className="day-posts__listing" title={post.title}>
            {post.title}
          </td>
          {showWho ? (
            <td className="day-posts__who" title={post.postedBy}>
              {post.postedBy}
            </td>
          ) : null}
          {showAccount ? (
            <td className="day-posts__account" title={post.fbAccount}>
              {post.fbAccount || '–'}
            </td>
          ) : null}
          {statusAsDot ? null : (
            <td className="day-posts__status">
              <Pill tone={post.status === 'Posted' ? 'ok' : 'warn'} dot>
                {post.status}
              </Pill>
            </td>
          )}
          <td className={statusAsDot ? 'day-posts__open day-posts__statuslink' : 'day-posts__open'}>
            {onOpenLink && post.postLink.trim() !== '' ? (
              <button
                type="button"
                className="day-posts__open-button"
                onClick={() => onOpenLink(post.postLink)}
                aria-label={`Open the post of ${post.title}`}
                title="Open the post on Facebook"
              >
                <OpenLinkGlyph />
              </button>
            ) : null}
            {statusAsDot ? (
              <span className={`day-posts__dot day-posts__dot--${post.status === 'Posted' ? 'posted' : 'pending'}`} title={post.status}>
                <span className="visually-hidden">{post.status}</span>
              </span>
            ) : null}
          </td>
        </tr>
        );
      })}
    </tbody>
  );
  if (!scroll) {
    return (
      <table className="day-posts">
        {cols}
        <thead className="day-posts__head">{labels}</thead>
        {body}
      </table>
    );
  }
  // The labels sit above the box that scrolls, in a table of their own with the same
  // columns, so the rows pass under nothing. Screen readers get them on the rows' table.
  return (
    <div className="day-posts__frame">
      <div className="day-posts__labels" aria-hidden="true">
        <table className="day-posts">
          {cols}
          <thead className="day-posts__head">{labels}</thead>
        </table>
      </div>
      <div className="day-posts__scroll" tabIndex={0} role="region" aria-label="Today's posts, scrolls">
        <table className="day-posts">
          {cols}
          <thead className="visually-hidden">{labels}</thead>
          {body}
        </table>
      </div>
    </div>
  );
}

/** "Opens outside the app": a box with an arrow leaving it. */
function OpenLinkGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="day-posts__open-glyph">
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </svg>
  );
}

// ------------------------------------------------------------------ documents

const DOC_LABEL: Record<DocIssue, string> = {
  noSeparator: 'No separator',
  noDocument: 'No document',
  noPhotos: 'No photos',
  emptyAbove: 'Empty above separator',
  unreadable: "Couldn't read",
};

/** Only these are posted anyway; the rest stop a listing being posted, or are a folder to fill. */
const DOC_HINT: Partial<Record<DocIssue, string>> = {
  noSeparator: 'Shown to agents with a warning',
};

/** Can't be posted until fixed: nothing to copy. */
const BLOCKS: ReadonlySet<DocIssue> = new Set<DocIssue>(['noDocument', 'emptyAbove', 'unreadable']);

/** Where the fix is: the folder for a missing doc or photos, else the doc when the directory knows it. */
function fixLink(kind: DocIssue, item: DocProblem): { readonly label: string; readonly url: string } {
  if (kind !== 'noDocument' && kind !== 'noPhotos' && item.docId) return { label: 'Open doc', url: docLink(item.docId) };
  return { label: 'Open folder', url: item.folder };
}

function DocGroup({
  kind,
  items,
  added,
  onOpenLink,
  openFirst = false,
}: {
  readonly kind: DocIssue;
  readonly items: readonly DocProblem[];
  /** When each listing was first indexed (yyyy-MM-dd), by id: the date beside it, newest first. */
  readonly added: ReadonlyMap<string, string>;
  readonly onOpenLink?: ((url: string) => void) | undefined;
  readonly openFirst?: boolean | undefined;
}) {
  const [open, setOpen] = useState(openFirst);
  const listId = useId();
  const count = items.length;
  const dated = useMemo(
    () =>
      [...items].sort((a, b) => {
        const da = added.get(a.id) ?? '';
        const db = added.get(b.id) ?? '';
        return da === db ? a.name.localeCompare(b.name) : db.localeCompare(da);
      }),
    [items, added],
  );
  const paged = usePaged(dated, LIST_LIMIT);
  const hint = DOC_HINT[kind];
  return (
    <li className={`docs-group${open ? ' docs-group--open' : ''}`}>
      <button
        type="button"
        className="docs-group__toggle"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <svg className="docs-group__chevron" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m9.5 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <Icon
          name={BLOCKS.has(kind) ? 'fail' : 'warn'}
          size={18}
          className={`docs-group__icon docs-group__icon--${BLOCKS.has(kind) ? 'danger' : 'warn'}`}
        />
        <span className="docs-group__label">{DOC_LABEL[kind]}</span>
        <span className="docs-group__count tabular">
          <span aria-hidden="true">· </span>
          {count.toLocaleString('en-PH')}
        </span>
        {hint ? <span className="docs-group__hint">{hint}</span> : null}
      </button>
      {open ? (
        <div id={listId} className="docs-group__body">
          <ul className="docs-group__list" aria-label={DOC_LABEL[kind]} ref={paged.topRef}>
            {paged.items.map((item) => {
              const fix = fixLink(kind, item);
              const date = added.get(item.id);
              return (
                <li key={item.id} className="docs-item">
                  <span className="docs-item__name" title={item.name}>
                    {item.name}
                  </span>
                  <span className="docs-item__date tabular">{date ? `Added ${longDate(date)}` : 'No date'}</span>
                  {onOpenLink ? (
                    <Button
                      variant="link"
                      className="docs-item__open"
                      onClick={() => onOpenLink(fix.url)}
                      aria-label={`${fix.label}, ${item.name}`}
                    >
                      {fix.label}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Pagination {...paged.pagination} label={`${DOC_LABEL[kind]}, pages`} className="docs-group__pages" />
        </div>
      ) : null}
    </li>
  );
}
