import { useId, useMemo, useState, type ReactNode } from 'react';
import { RecordsViews, type RecordsView } from './RecordsViews';
import { Button, Icon, Notice, Spinner } from '../../components';
import {
  byCategory,
  byIntern,
  chartBuckets,
  compareToPrevious,
  comparisonLabel,
  comparisonSpan,
  elapsedSpan,
  missedInPeriod,
  mondayOf,
  periodLabel,
  periodTotals,
  queueWeeks,
  spanLabel,
  type Change,
  type ChartBucket,
  type Period,
  type Span,
} from '@/core/records';
import { addDays, samePerson, shortDate } from '@/core/summary';
import type { Assignment, PostLogEntry } from '@/core/types';
import { RecordsBreakdown, type BreakdownTab } from './RecordsBreakdown';
import { RecordsLeaderboard } from './RecordsLeaderboard';
import { RecordsMissed } from './RecordsMissed';
import { dayMonth } from './assignListing';
import { TrackerDialog } from './TrackerScreen';
import { ChartLegend, RecordsChart } from './RecordsChart';
import { RecordsPeriodPresets, RecordsPeriodStepper } from './RecordsPeriod';
import { recordsCsv, recordsCsvName } from './recordsCsv';
import { queuedPosts } from './queuedPosts';
import './InternsParts.css';
import './InternsScreen.css';
import './RecordsScreen.css';

export interface RecordsScreenProps {
  /** Goes to Records' other view, the agents' week (1.1.10). Without it, no switch. */
  readonly onSwitchView?: ((view: RecordsView) => void) | undefined;
  /** Every Posts row. */
  readonly posts: readonly PostLogEntry[];
  /** Every Assignments row: what was queued, so what was missed. */
  readonly assignments?: readonly Assignment[] | undefined;
  /** Today, yyyy-MM-dd. */
  readonly today: string;
  /** The period shown (from the link). */
  readonly period: Period;
  readonly onPeriodChange: (period: Period) => void;
  /** The active interns, so one who posted nothing still has a row. */
  readonly interns?: readonly string[] | undefined;
  /** The rows haven't arrived yet. */
  readonly loading?: boolean | undefined;
  readonly error?: string | null | undefined;
  /** The Interns screen on a week (its Monday): an intern's row links there. Without it, names are plain. */
  readonly internsHref?: ((week: string) => string) | undefined;
  /** Follows that link through the app's router. */
  readonly onOpenIntern?: ((name: string, week: string) => void) | undefined;
  /** Saves the period's records as a CSV in Downloads\APG Post-It\Records (by request, 7 Dec, in place of Copy summary). Without it, no button. */
  readonly onDownloadCsv?: ((fileName: string, csv: string) => void) | undefined;
  /** Opens an agent's next queue on Assign with a past queue's missed listings added (its key: that queue's Monday). Without it, no Requeue. */
  readonly onRequeue?: ((intern: string, week: string) => void) | undefined;
}

const NO_ASSIGNMENTS: readonly Assignment[] = [];
const NO_NAMES: readonly string[] = [];

/**
 * The record book: a period's numbers against the one before, posts per day,
 * and the same by agent and by category. An agent opens their week on
 * Agents. CSV downloads the period's numbers by agent, for a spreadsheet.
 */
export function RecordsScreen({
  posts,
  assignments = NO_ASSIGNMENTS,
  today,
  period,
  onPeriodChange,
  interns = NO_NAMES,
  loading = false,
  error,
  internsHref,
  onOpenIntern,
  onDownloadCsv,
  onSwitchView,
  onRequeue,
}: RecordsScreenProps) {
  const [tab, setTab] = useState<BreakdownTab>('intern');
  // The full breakdown, over the page, from the leaderboard (by request, 7 Dec).
  const [allOpen, setAllOpen] = useState(false);
  // What was missed, listing by listing, with Requeue (by request, 7 Dec).
  const [missedOpen, setMissedOpen] = useState(false);
  const chartTitle = useId();

  const span: Span = useMemo(() => ({ from: period.from, to: period.to }), [period.from, period.to]);
  const elapsed = elapsedSpan(period, today);
  const before = comparisonSpan(period, today);

  // Every post counts; beside it, how many were of listings from the poster's own queues (by request, 7 Dec).
  const fromQueue = useMemo(() => queuedPosts(posts, assignments), [posts, assignments]);

  const report = useMemo(() => {
    const buckets = chartBuckets(posts, period, today);
    const now = periodTotals(posts, span);
    const prev = before ? periodTotals(posts, before) : null;
    const weeks = queueWeeks(assignments, posts, span, today);
    const missed = missedInPeriod(weeks);
    const prevMissed = before ? missedInPeriod(queueWeeks(assignments, posts, before, today)) : null;
    const trendBuckets = trendSpans(buckets);
    return {
      buckets,
      now,
      prev,
      weeks,
      missed,
      prevMissed,
      interns: byIntern(posts, weeks, span, trendBuckets, interns),
      categories: byCategory(posts, span),
    };
    // `before` is derived from period and today.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, assignments, period, span, today, interns]);

  // An intern's row opens Interns on the period's latest week that has begun.
  const internWeek = mondayOf(period.to < today ? period.to : today < period.from ? period.from : today);

  const waiting = loading && posts.length === 0;
  // Of the period's posts, those of listings from the poster's own queues: the whole, and by agent for the CSV.
  const queuedNow = periodTotals(fromQueue, span).posts;
  const queuedBy = (name: string) =>
    fromQueue.filter((p) => p.date >= span.from && p.date <= span.to && samePerson(p.postedBy, name)).length;
  const versus = comparisonLabel(period, today);
  const { now, prev, missed, prevMissed } = report;
  const nextFriday = firstFridayFrom(elapsed ? (today > period.from ? today : period.from) : period.from);
  const summary =
    elapsed === null
      ? `${periodLabel(period)} hasn't started.`
      : `${spanLabel(elapsed.from, elapsed.to)}: ${now.posts} posts, ${now.posted} posted, ${now.pending} pending.` +
        (now.busiest ? ` Busiest ${shortDate(now.busiest.date)}, ${now.busiest.count}.` : '');

  return (
    <div className="page records">
      <header className="page-header records__header">
        <h1 className="page-header__title" tabIndex={-1}>
          Records
        </h1>
        {/* Laid out as drawn in Figma (by request, 7 Dec): the presets and CSV on the title's row,
            the stepper beside Posts | Agents, what it is compared with on a line of its own. */}
        <div className="records__actions">
          <RecordsPeriodPresets period={period} today={today} onChange={onPeriodChange} />
          {onDownloadCsv ? (
            <Button
              size="small"
              className="records__export"
              icon={<Icon name="download" size={18} />}
              disabled={elapsed === null || waiting}
              onClick={() => onDownloadCsv(recordsCsvName(periodLabel(period), span), recordsCsv(report.interns, queuedBy))}
            >
              CSV
            </Button>
          ) : null}
        </div>
      </header>

      {/* Under the gold line, as drawn in Figma (by request, 7 Dec): the tabs and the stepper. */}
      <RecordsViews view="posts" onSwitch={onSwitchView}>
        <RecordsPeriodStepper period={period} today={today} onChange={onPeriodChange} />
      </RecordsViews>

      {versus && !waiting ? <p className="records__versus">Compared with {versus}</p> : null}

      {error ? (
        <Notice tone="danger" live className="records__notice">
          {error}
        </Notice>
      ) : null}

      {waiting ? (
        <div className="records__waiting">
          <Spinner label="Reading the posts" />
          <span>Reading the posts…</span>
        </div>
      ) : (
        <>
          <dl data-tour="records-tiles" className="records-tiles">
            <Tile
              label="Posts"
              value={now.posts}
              detail={now.posts > 0 ? `${queuedNow} from queue` : undefined}
              change={prev ? compareToPrevious(now.posts, prev.posts) : null} versus={versus} />
            <Tile label="Pending" value={now.pending} change={prev ? compareToPrevious(now.pending, prev.pending) : null} versus={versus} goodWhen="neither" />
            {missed.weeksOver > 0 ? (
              <Tile
                label="Missed"
                value={missed.total}
                change={prevMissed && prevMissed.weeksOver > 0 ? compareToPrevious(missed.total, prevMissed.total) : null}
                versus={versus}
                goodWhen="down"
                // Nothing to compare (no deadline in the period before): the corner stays empty (by request, 7 Dec).
                action={
                  missed.total > 0 ? (
                    <Button variant="link" className="records-tile__see" onClick={() => setMissedOpen(true)}>
                      See all
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <Tile label="Missed" value={null} note={nextFriday && nextFriday <= period.to ? dayMonth(nextFriday) : undefined} />
            )}
            <Tile label="Active agents" value={now.interns} change={prev ? compareToPrevious(now.interns, prev.interns) : null} versus={versus} />
          </dl>

          <div className="records__overview">
            <section className="card card--tight records-chart" aria-labelledby={chartTitle}>
              <div className="records-chart__head">
                <h2 id={chartTitle} className="records-chart__title">
                  {report.buckets[0]?.unit === 'week' ? 'Posts per week' : 'Posts per day'}
                </h2>
                <ChartLegend />
              </div>
              {/* Keyed by the period, so the bars grow again for each new one. */}
              <RecordsChart key={`${period.from}-${period.to}`} buckets={report.buckets} summary={summary} today={today} />
            </section>

            <RecordsLeaderboard key={`${period.from}-${period.to}`} rows={report.interns} onOpen={() => setAllOpen(true)} />
          </div>
        </>
      )}

      {allOpen ? (
        <TrackerDialog title={`Breakdown, ${periodLabel(period)}`} wide className="records-all" onClose={() => setAllOpen(false)}>
          <RecordsBreakdown
            tab={tab}
            onTabChange={setTab}
            interns={report.interns}
            categories={report.categories}
            internHref={internsHref ? () => internsHref(internWeek) : undefined}
            onIntern={onOpenIntern ? (name) => onOpenIntern(name, internWeek) : undefined}
          />
        </TrackerDialog>
      ) : null}

      {missedOpen ? (
        <TrackerDialog title={`Missed, ${periodLabel(period)}`} className="records-missed" onClose={() => setMissedOpen(false)}>
          <p className="tracker-dialog__lead">
            Not posted by the deadline. Requeue puts them in next week's queue.
          </p>
          <RecordsMissed weeks={report.weeks} assignments={assignments} posts={posts} onRequeue={onRequeue} />
        </TrackerDialog>
      ) : null}
    </div>
  );
}

/** The sparkline's points: a bar each, or a week each when there are more than two weeks of days. */
function trendSpans(buckets: readonly ChartBucket[]): Span[] {
  const past = buckets.filter((b) => !b.later);
  if (past.length <= 14 || past[0]?.unit === 'week') return past;
  const weeks = new Map<string, { from: string; to: string }>();
  for (const b of past) {
    const monday = mondayOf(b.from);
    const week = weeks.get(monday);
    if (week) week.to = b.to;
    else weeks.set(monday, { from: b.from, to: b.to });
  }
  return [...weeks.values()];
}

/** The first Friday on or after `date`. */
function firstFridayFrom(date: string): string {
  let d = date;
  for (let i = 0; i < 7; i++) {
    if (new Date(`${d}T00:00:00Z`).getUTCDay() === 5) return d;
    d = addDays(d, 1);
  }
  return d;
}

// ------------------------------------------------------------------ a tile

interface TileProps {
  readonly label: string;
  /** null: nothing to count yet, shown as a dash. */
  readonly value: number | null;
  /** Beside the number: the busiest day's date. */
  readonly detail?: string | undefined;
  readonly change?: Change | null | undefined;
  /** What it is compared with: "26–28 Oct". */
  readonly versus?: string | undefined;
  /** Missed is better lower; pending is neither (it is waiting, not failing). */
  readonly goodWhen?: 'up' | 'down' | 'neither' | undefined;
  /** In place of the change, when there is none. */
  readonly note?: string | undefined;
  /** Beside the number, on its right: Missed's See missed. */
  readonly action?: ReactNode;
}

/**
 * A number, what it counts, and how it moved: an arrow, the amount and what
 * it is compared with, in words as well as colour.
 */
function Tile({ label, value, detail, change, versus, goodWhen = 'up', note, action }: TileProps) {
  const tone =
    !change || change.direction === 'same' || goodWhen === 'neither' ? 'same' : change.direction === goodWhen ? 'good' : 'bad';
  const amount = change ? Math.abs(change.change).toLocaleString('en-PH') : '';
  return (
    <div className="records-tile">
      <dt className="records-tile__label">{label}</dt>
      <dd className={`records-tile__value${value === 0 || value === null ? ' records-tile__value--zero' : ''}`}>
        {value === null ? '–' : value.toLocaleString('en-PH')}
        {detail ? <span className="records-tile__detail"> {detail}</span> : null}
        {action}
      </dd>
      <dd className={`records-tile__change records-tile__change--${tone}${change && change.direction !== 'same' ? ' records-tile__change--moved' : ''}`}>
        {change && change.direction === 'same' ? (
          <span className="records-tile__versus">Same</span>
        ) : change ? (
          <>
            <span aria-hidden="true">{change.direction === 'up' ? '↑' : '↓'}</span>
            <span className="visually-hidden">{change.direction === 'up' ? 'Up' : 'Down'}</span>
            <span className="tabular"> {amount}</span>
            <span className="visually-hidden"> vs {versus}</span>
          </>
        ) : (
          <span className="records-tile__versus">{note ?? ' '}</span>
        )}
      </dd>
    </div>
  );
}

