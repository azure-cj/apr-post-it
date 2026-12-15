import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { postLinkProblem } from '@/core/links';
import { WEEKLY_GOAL, postsInWeek } from '@/core/goal';
import { currentQueue, unfinishedQueues, type QueuePeriod } from '@/core/queues';
import { weekOf } from '@/core/week';
import { fridayWarning, fridayWarningWords, postingProblem, PROBLEM_WORDS, queueProgress, waitingPosts } from '@/core/summary';
import { canManage, type AssignmentStatus, type Property } from '@/core/types';
import { Button, CategoryDot, EmptyState, FillerRows, Notice, PAGE_SIZE, Pagination, Pill, TextInput, categoryKind, categoryLabel, usePaged } from '../../components';
import {
  manilaTime,
  paths,
  sentenceOf,
  useApp,
  useAssignments,
  useDirectoryList,
  useHighlights,
  useNotify,
  usePosts,
  usePrefetch,
  useRegisterRefresh,
  useUser,
  type FromList,
} from '../../state';
import { shortDate } from './format';
import { Waiting } from './shared';
import { Highlighted } from './Highlighted';
import { idOf, nextToPost, openable, propertyFinder, queueItems, type QueueItem } from './queueItems';
import { WaitingPosts } from './WaitingPosts';
import './QueueScreen.css';

const FROM_QUEUE: FromList = { section: 'queue' };

// The interns' own word for a slot not posted yet, in sentence case.
const STATUS_WORD: Record<AssignmentStatus, string> = { 'Not Shared': 'Not shared', Pending: 'Pending', Posted: 'Posted' };
const STATUS_TONE = { 'Not Shared': 'neutral', Pending: 'warn', Posted: 'ok' } as const;

/**
 * Your queue now, in the order the admin set, due on its own deadline (v14:
 * a queue runs 1 to 3 weeks of working days). Once it is over, the next one
 * the admin has set, if any. The next one to post sits on top with the
 * screen's one gold button; every row opens its listing in one click.
 */
export function QueueScreen() {
  const app = useApp();
  const user = useUser();
  const navigate = useNavigate();
  const queue = useAssignments({ maxAgeMs: 15_000, pollMs: 60_000 });
  const posts = usePosts({ maxAgeMs: 15_000 });
  const list = useDirectoryList();
  // 1.1.6: what the admins want advertised first. Not loaded, or failed: nothing shown.
  const highlights = useHighlights({ maxAgeMs: 60_000 });
  const today = app.today();

  // The queue running today, else the next to start.
  const period = useMemo(() => currentQueue(user.name, queue.data ?? [], today), [user.name, queue.data, today]);
  const upcoming = period !== undefined && today < period.start;

  // A queue item names its listing by folder id, and by name when an older row has no id.
  const items = useMemo(
    (): readonly QueueItem[] =>
      period ? queueItems(user.name, period, queue.data ?? [], posts.data ?? [], propertyFinder(app.directory, list)) : [],
    [queue.data, posts.data, list, period, user.name, app.directory],
  );

  const progress = useMemo(
    () => queueProgress(user.name, period, queue.data ?? [], posts.data ?? [], today),
    [user.name, period, queue.data, posts.data, today],
  );
  // The week against the weekly goal, as Assign's cards count it: every post this week, posted or pending, out of 20.
  const week = useMemo(() => {
    const mine = postsInWeek(posts.data ?? [], user.name, weekOf(today));
    return { posted: mine.filter((p) => p.status === 'Posted').length, pending: mine.filter((p) => p.status === 'Pending').length };
  }, [posts.data, user.name, today]);

  // Warnings before the deadline: from the queue's third working day, when behind, what is left and how many a day.
  const behind = queue.data !== null && period ? fridayWarning(progress, period.key, today) : null;

  // Pending posts this week's queue doesn't already show: earlier weeks', and ones logged from Find.
  const waiting = useMemo(() => {
    const shown = new Set(items.map((i) => i.post).filter(Boolean));
    return waitingPosts(posts.data ?? [], user.name, today).filter((w) => !shown.has(w.post));
  }, [items, posts.data, user.name, today]);

  // The last queue's deadline passed with listings left: said for a week, since they are gone from the list.
  const unfinished = useMemo(() => unfinishedQueues([user.name], queue.data ?? [], today)[0], [user.name, queue.data, today]);

  const toPost = items.filter((i) => i.status === 'Not Shared');
  const pending = items.filter((i) => i.status === 'Pending');
  const posted = items.filter((i) => i.status === 'Posted');
  const next = nextToPost(items, list !== null);
  const rest = items.filter((i) => i !== next);
  // A week can hold forty: ten a page. The page stays put as items move between groups.
  const paged = usePaged(rest);

  // Read ahead (D45): Next up first, then the rest to post, then what waits for a link.
  // The hook compares the ids, not the array, so a new one each render costs nothing.
  const ahead = [next, ...toPost, ...pending].filter((i): i is QueueItem => i !== undefined && openable(i, list !== null)).map(idOf);
  usePrefetch('queue', ahead);
  usePrefetch('highlights', (highlights.data ?? []).slice(0, 3).map((h) => h.propertyId));

  const reload = () => {
    queue.reload();
    posts.reload();
    highlights.reload();
  };
  // The title bar's Refresh reads the queue again (15 Dec: no refresh button of its own).
  useRegisterRefresh(reload, queue.loading);

  return (
    <div className="page page--fill queue">
      <header data-tour="queue-head" className="page-header">
        <div className="page-header__row queue__title-row">
          <h1 className="page-header__title" tabIndex={-1}>
            My queue
          </h1>
          <div className="queue__freshness">
            {queue.loading ? (
              <Waiting>{queue.data ? 'Checking…' : 'Loading…'}</Waiting>
            ) : queue.loadedAt !== null ? (
              <>
                <span className="meta">Updated {manilaTime(queue.loadedAt)}</span>
              </>
            ) : null}
          </div>
        </div>
      </header>

      {unfinished ? (
        <Notice tone="warn" title="Your last queue wasn't finished" className="queue__behind">
          {unfinished.missed} of {unfinished.total} {unfinished.total === 1 ? 'listing' : 'listings'} weren't posted by {shortDate(unfinished.period.due)}.
          They were cleared from your queue, and your admin can see it.
        </Notice>
      ) : null}

      {behind ? (
        <Notice tone="warn" title="Behind schedule" className="queue__behind">
          {fridayWarningWords(behind)}
        </Notice>
      ) : null}

      <Highlighted highlights={highlights.data ?? []} from={FROM_QUEUE} />

      <WaitingPosts waiting={waiting} onChanged={reload} />

      {queue.data === null ? (
        queue.error && !queue.loading ? (
          <Notice
            tone="danger"
            live
            title="Your queue didn't load"
            action={
              <Button size="small" onClick={reload}>
                Try again
              </Button>
            }
          >
            {queue.error}
          </Notice>
        ) : (
          <Waiting className="queue__loading">Loading your queue…</Waiting>
        )
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing in your queue"
          action={<Button onClick={() => navigate(paths.find)}>Find a property</Button>}
        >
          You can still find a listing and post it.
        </EmptyState>
      ) : (
        <div className="queue__body">
          {queue.error && !queue.loading ? (
            <Notice tone="warn" title="May be out of date">
              {queue.error}
            </Notice>
          ) : null}
          {posts.error && !posts.data ? <Notice tone="warn">{posts.error}</Notice> : null}

          {/* The week's progress beside the one to post now: one row, side by side. */}
          <div className="queue__top">
            {period ? (
              <WeekHeader
                upcoming={upcoming}
                period={period}
                today={today}
                done={week.posted + week.pending}
                posted={week.posted}
                pending={week.pending}
                target={WEEKLY_GOAL}
              />
            ) : null}
            {next ? (
              <NextUp item={next} />
            ) : toPost.length === 0 && pending.length === 0 ? (
              <Notice tone="ok" title="Queue done" className="queue__done">
                All {items.length} posted.
              </Notice>
            ) : null}
          </div>

          {rest.length > 0 ? (
            <div className="queue__panel">
              <ol data-tour="queue-list"
                className="queue__list"
                aria-label={next ? 'The rest of the queue' : 'This queue'}
                ref={paged.topRef}
                start={(paged.page - 1) * PAGE_SIZE + 1}
              >
                {paged.items.map((item) => (
                  <Row
                    key={`${item.assignment.propertyId || item.assignment.propertyName}-${item.status}`}
                    item={item}
                    listLoaded={list !== null}
                    onChanged={reload}
                  />
                ))}
              </ol>
              <FillerRows rowHeight={70} />
              <Pagination {...paged.pagination} className="queue__pages" />
            </div>
          ) : (
            <div className="queue__panel queue__panel--empty">
              <FillerRows rowHeight={70} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The next one to post: the whole card opens Post now, and it carries the screen's one gold button. */
function NextUp({ item }: { readonly item: QueueItem }) {
  const { assignment, property } = item;
  return (
    <section className="next-up" aria-label="Next up" data-tour="queue-next">
      <Link className="next-up__open" to={paths.postNow(idOf(item))} state={FROM_QUEUE}>
        <span className="next-up__main">
          <span className="next-up__label">Next up</span>
          <span className="next-up__name">{property?.name ?? assignment.propertyName}</span>
          {property ? <Category property={property} /> : null}
        </span>
        <span className="button button--primary queue__go" aria-hidden="true">
          <span className="button__label">Post now</span>
        </span>
        <span className="visually-hidden">, next to post</span>
      </Link>
    </section>
  );
}

/** One queue item: name, category, status. The name's link covers the row, so one click opens it. */
function Row({ item, listLoaded, onChanged }: { readonly item: QueueItem; readonly listLoaded: boolean; readonly onChanged: () => void }) {
  const { assignment, property, post, status } = item;
  const canOpen = openable(item, listLoaded);
  const name = property?.name ?? assignment.propertyName;
  // An admin's own queue (D31): they are the one who fixes it.
  const manager = canManage(useUser());
  // Queued before it broke (1.1.10): it can't be posted until it is fixed, and says why.
  const problem = status === 'Not Shared' && property ? postingProblem(property) : undefined;

  return (
    <li className={`queue-item queue-item--${status === 'Not Shared' ? 'to-post' : status.toLowerCase()}${canOpen ? ' queue-item--link' : ''}`}>
      <div className="queue-item__main">
        {canOpen ? (
          <Link className="queue-item__name queue-item__stretch" to={paths.property(idOf(item))} state={FROM_QUEUE}>
            {name}
          </Link>
        ) : (
          <span className="queue-item__name">{name}</span>
        )}
        {property ? (
          <Category property={property} />
        ) : listLoaded ? (
          <span className="meta">
            {manager ? 'Not in the property list. Run Rebuild in Settings, or take it off in Assign.' : 'Not in the property list. Tell your admin.'}
          </span>
        ) : null}
      </div>
      <div className="queue-item__end">
        {problem ? (
          <Pill tone="danger" dot>
            {PROBLEM_WORDS[problem]}
          </Pill>
        ) : status === 'Not Shared' && canOpen ? (
          <Link className="button button--ghost button--small queue-item__post" to={paths.postNow(idOf(item))} state={FROM_QUEUE} aria-label={`Post now: ${name}`}>
            <span className="button__label">Post now</span>
          </Link>
        ) : (
          <Pill tone={STATUS_TONE[status]} dot>
            {STATUS_WORD[status]}
          </Pill>
        )}
        {status === 'Pending' ? <PendingActions item={item} onChanged={onChanged} /> : null}
        {status === 'Posted' && post?.postLink ? <ViewPost link={post.postLink} /> : null}
      </div>
    </li>
  );
}

function Category({ property }: { readonly property: Property }) {
  return (
    <span className="queue-item__category">
      <CategoryDot kind={categoryKind(property.category)} />
      {categoryLabel(property.category)}
    </span>
  );
}

/**
 * Approved by the group admin: one click marks it posted, since its link was
 * logged with it. An old pending row logged without a link asks for it first.
 */
function PendingActions({ item, onChanged }: { readonly item: QueueItem; readonly onChanged: () => void }) {
  const app = useApp();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const { assignment, post } = item;
  const needsLink = post !== undefined && !post.postLink.trim();

  const markPosted = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await app.tracker.setStatus(assignment, 'Posted');
      notify(`Marked posted: ${assignment.propertyName}.`);
      onChanged();
    } catch (err) {
      setError(sentenceOf(err));
      setBusy(false);
    }
  };

  const addLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !post) return;
    const live = link.trim();
    const problem = live ? postLinkProblem(live) : 'Paste the post link.';
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await app.tracker.addLink(post, live);
      notify(`Marked posted: ${assignment.propertyName}.`);
      onChanged();
    } catch (err) {
      setError(sentenceOf(err));
      setBusy(false);
    }
  };

  if (needsLink) {
    return (
      <form className="queue-item__form" onSubmit={(e) => void addLink(e)} noValidate>
        <TextInput
          label="Post link"
          type="url"
          inputMode="url"
          placeholder="https://www.facebook.com/…"
          autoComplete="off"
          spellCheck={false}
          value={link}
          readOnly={busy}
          error={error ?? undefined}
          onChange={(event) => {
            setLink(event.target.value);
            if (error) setError(null);
          }}
        />
        <Button type="submit" size="small" busy={busy}>
          {busy ? 'Saving…' : 'Mark posted'}
        </Button>
      </form>
    );
  }

  return (
    <>
      {post?.postLink ? <ViewPost link={post.postLink} /> : null}
      <Button size="small" busy={busy} onClick={() => void markPosted()} aria-label={`Mark ${assignment.propertyName} posted`}>
        {busy ? 'Saving…' : 'Mark posted'}
      </Button>
      {error ? (
        <p className="queue-item__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function ViewPost({ link }: { readonly link: string }) {
  const app = useApp();
  const notify = useNotify();
  const view = async () => {
    try {
      await app.platform.open(link);
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    }
  };
  return (
    <Button size="small" variant="quiet" onClick={() => void view()}>
      View post
    </Button>
  );
}

interface WeekHeaderProps {
  /** The queue shown hasn't started yet. */
  readonly upcoming: boolean;
  /** When it runs. */
  readonly period: QueuePeriod;
  readonly today: string;
  /** Posted and pending: what counts toward the week. */
  readonly done: number;
  readonly posted: number;
  readonly pending: number;
  readonly target: number;
}

/** "This week's queue · 12 of 20" (the weekly goal), a bar, and when it is due: its deadline, today, or (before it starts) when it starts. */
function WeekHeader({ upcoming, period, today, done, posted, pending, target }: WeekHeaderProps) {
  const due = period.due;
  const share = (n: number) => `${target === 0 ? 0 : Math.min(100, (n / target) * 100)}%`;
  return (
    <div className="queue__week">
      <div className="queue__week-row">
        <p className="queue__week-title">
          <span className="queue__week-label">{upcoming ? "Next week's queue" : "This week's queue"}</span>
          <span className="queue__week-sep">{' · '}</span>
          <span className="queue__week-count tabular">
            <span className="queue__week-done">{done}</span> of {target}
          </span>
        </p>
        {upcoming ? (
          <span className="queue__due">
            Starts {shortDate(period.start)} · due {shortDate(due)}
          </span>
        ) : today === due ? (
          <span className="queue__due queue__due--today">Due today</span>
        ) : (
          <span className="queue__due">Due {shortDate(due)}</span>
        )}
      </div>
      <div className="queue__bar" aria-hidden="true">
        <span className="queue__bar-posted" style={{ width: share(posted) }} />
        <span className="queue__bar-pending" style={{ width: share(pending) }} />
      </div>
      <ul className="queue__counts" aria-label="This week's counts">
        <li className="queue__count--posted">
          <span className="tabular">{posted}</span> posted
        </li>
        <li className="queue__count--pending">
          <span className="tabular">{pending}</span> pending
        </li>
        <li>
          <span className="tabular">{Math.max(0, target - done)}</span> not posted
        </li>
      </ul>
    </div>
  );
}
