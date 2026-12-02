import { useId, useMemo, useState } from 'react';
import { Button, Card, Icon, Notice, PAGE_SIZE, Pagination, Pill, Spinner, usePaged } from '../../components';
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
import { dailyGoals } from '@/core/goal';
import type { Assignment, PostLogEntry } from '@/core/types';
import { rowsInWeek } from '@/core/queues';
import { GoalList } from './DailyGoal';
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
  /** Read the rows again. Without it, there is no Refresh button. */
  readonly onRefresh?: (() => void) | undefined;
  readonly refreshing?: boolean | undefined;
  /** The rows are being read and haven't arrived yet. */
  readonly loading?: boolean | undefined;
  /** Why the rows couldn't be read, as a sentence. */
  readonly error?: string | null | undefined;
  /** When the rows were read, on the tracker's clock: "10:42". Said on Refresh's tooltip. */
  readonly updatedAt?: string | null | undefined;
  /** Opens a link in the browser: a post, a doc, a folder. Without it, no Open buttons. */
  readonly onOpenLink?: ((url: string) => void) | undefined;
  /** The agents' week (Records → Agents): "See the week" on Daily goal. Without it, no link. */
  readonly internsHref?: string | undefined;
  readonly onOpenInterns?: (() => void) | undefined;
  /** Records on today: "See all in Records" under a long day. Without it, no link. */
  readonly recordsHref?: string | undefined;
  readonly onOpenRecords?: (() => void) | undefined;
  /** Settings, where Rebuild is: the word "Settings" in Documents links there. */
  readonly settingsHref?: string | undefined;
  readonly onOpenSettings?: (() => void) | undefined;
}

/** How many of the day's posts show before "See all in Records": a short list, newest first (1.1.10). */
export const POSTS_LIMIT = 5;
/** How many listings a document group shows a page. */
export const LIST_LIMIT = PAGE_SIZE;

/**
 * Today at a glance (1.1.10: always today, no other day): the latest posts,
 * each agent's day against the daily goal, and the documents to fix. The
 * week and the past are on Records.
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
  updatedAt,
  onOpenLink,
  internsHref,
  onOpenInterns,
  recordsHref,
  onOpenRecords,
  settingsHref,
  onOpenSettings,
}: TrackerScreenProps) {
  const dayPosts = useMemo(() => newestFirst(posts.filter((p) => p.date === today)), [posts, today]);

  const health = useMemo(() => docHealth(properties), [properties]);
  const toFix = docsToFix(health);

  // Every active agent, held to the goal; without the team, those the rows name.
  const goals = useMemo(() => {
    const names = team ? activeInterns(team) : peopleIn(rowsInWeek(assignments, monitorWeek(today), today), dayPosts);
    return dailyGoals(names, posts, today);
  }, [team, assignments, posts, dayPosts, today]);

  const waiting = loading && posts.length === 0 && assignments.length === 0 && properties.length === 0;

  return (
    <div className="page tracker">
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
          <Spinner label="Reading the tracker" />
          <span>Reading the tracker…</span>
        </div>
      ) : (
        <>
          <div className="tracker__grid">
            <Card data-tour="tracker-posts" className="tracker__posts" title="Today's posts" padding="tight">
              <DayPosts posts={dayPosts} onOpenLink={onOpenLink} />
              {dayPosts.length > POSTS_LIMIT && recordsHref ? (
                <div className="tracker__more">
                  <RouteLink href={recordsHref} onNavigate={onOpenRecords}>
                    See all {dayPosts.length} in Records
                  </RouteLink>
                </div>
              ) : null}
            </Card>

            <Card
              data-tour="tracker-goal"
              className="tracker__goal"
              title="Daily goal"
              padding="tight"
              actions={
                internsHref ? (
                  <RouteLink href={internsHref} onNavigate={onOpenInterns} aria-label="See the agents' week">
                    See the week
                  </RouteLink>
                ) : undefined
              }
            >
              <GoalList rows={goals} />
            </Card>

            <Card data-tour="tracker-docs" className="tracker__docs" title="Documents" padding="tight">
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
                      <RouteLink href={settingsHref} onNavigate={onOpenSettings} className="button button--link docs__settings">
                        Settings
                      </RouteLink>
                    ) : (
                      'Settings'
                    )}{' '}
                    to refresh these counts.
                  </p>
                  <ul className="docs">
                    {DOC_ISSUES.filter((kind) => health[kind].length > 0).map((kind) => (
                      <DocGroup key={kind} kind={kind} items={health[kind]} onOpenLink={onOpenLink} />
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the day's posts

/** A day's posts, newest first: the time, the listing, who (unless they are all yours), and Open. */
export function DayPosts({
  posts,
  onOpenLink,
  showWho = true,
  limit = POSTS_LIMIT,
  empty = 'No posts yet today.',
}: {
  readonly posts: readonly PostLogEntry[];
  readonly onOpenLink?: ((url: string) => void) | undefined;
  readonly showWho?: boolean | undefined;
  readonly limit?: number | undefined;
  readonly empty?: string | undefined;
}) {
  if (posts.length === 0) return <p className="tracker__quiet">{empty}</p>;
  return (
    <table className="day-posts">
      <colgroup>
        <col className="day-posts__col-time" />
        <col />
        {showWho ? <col className="day-posts__col-who" /> : null}
        <col className="day-posts__col-status" />
        <col className="day-posts__col-open" />
      </colgroup>
      <thead className="visually-hidden">
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Listing</th>
          {showWho ? <th scope="col">Agent</th> : null}
          <th scope="col">Status</th>
          <th scope="col">Post</th>
        </tr>
      </thead>
      <tbody>
        {posts.slice(0, limit).map((post, index) => (
          <tr key={`${index}-${post.time}-${post.title}`}>
            <td className="day-posts__time tabular">{post.time ? clockTime(post.time) : '–'}</td>
            <td className="day-posts__listing" title={post.title}>
              {post.title}
            </td>
            {showWho ? (
              <td className="day-posts__who" title={post.postedBy}>
                {post.postedBy}
              </td>
            ) : null}
            <td className="day-posts__status">
              <Pill tone={post.status === 'Posted' ? 'ok' : 'warn'} dot>
                {post.status}
              </Pill>
            </td>
            <td className="day-posts__open">
              {onOpenLink && post.postLink.trim() !== '' ? (
                <Button variant="link" onClick={() => onOpenLink(post.postLink)} aria-label={`Open the post of ${post.title}`}>
                  Open
                </Button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
  onOpenLink,
}: {
  readonly kind: DocIssue;
  readonly items: readonly DocProblem[];
  readonly onOpenLink?: ((url: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const count = items.length;
  const paged = usePaged(items, LIST_LIMIT);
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
              return (
                <li key={item.id} className="docs-item">
                  <span className="docs-item__name" title={item.name}>
                    {item.name}
                  </span>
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
