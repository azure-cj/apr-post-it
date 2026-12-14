import { useId, useMemo, useState } from 'react';
import { Button, Card, Notice, Pill, Spinner } from '../../components';
import {
  fridayWarning,
  fridayWarningWords,
  lastPostBy,
  monitorNames,
  samePerson,
  teamWeek,
  type FridayWarning,
  type TeamMember,
  type TeamWeekRow,
} from '@/core/summary';
import type { ReportedPost } from '@/core/refused';
import { isWeekOver, weekDays } from '@/core/week';
import { initials, type Assignment, type PostLogEntry } from '@/core/types';
import { NoInterns } from './AssignPicker';
import { activityOf, ActivityCell, lastPostWords, WeekBar } from './InternsParts';
import { RefusedPosts } from './InternsRefused';
import { WhoPosted } from './InternsWhoPosted';
import { RecordsViews, type RecordsView } from './RecordsViews';
import { WeekPicker } from './WeekPicker';
import './InternsScreen.css';

export { lastPostWords, monitorWeek } from './InternsParts';

export interface InternsScreenProps {
  /** The week shown: its Monday, yyyy-MM-dd. */
  readonly week: string;
  /** Today on the tracker's calendar, yyyy-MM-dd. */
  readonly today: string;
  /** The Team tab without its keys; null until it has been read. */
  readonly team: readonly TeamMember[] | null;
  /** Every Posts row. */
  readonly posts: readonly PostLogEntry[];
  /** Every Assignments row. */
  readonly assignments: readonly Assignment[];
  /** Show another week (a Monday). */
  readonly onWeekChange: (week: string) => void;
  /** Read the team and the rows again: Refresh, and Try again after an error. */
  readonly onRefresh?: (() => void) | undefined;
  readonly refreshing?: boolean | undefined;
  /** Why something couldn't be read, as a sentence. */
  readonly error?: string | null | undefined;
  /** When the rows were read, on the tracker's clock: "10:42". */
  readonly updatedAt?: string | null | undefined;
  /** Opens a link in the browser (platform.open). Without it, no Open buttons. */
  readonly onOpenLink?: ((url: string) => void) | undefined;
  /** The Refused posts tab (v18); null until read, or when it can't be (an older server). Without it, none shown. */
  readonly refused?: readonly ReportedPost[] | null | undefined;
  /** Marks a refused post handled. Rejects when it couldn't be saved, having said why. */
  readonly onHandleRefused?: ((post: ReportedPost) => Promise<void>) | undefined;
  /** The team is Alpha Listing Hub's people (v13): with no agents, it says to add them there. */
  readonly managedInHub?: boolean | undefined;
  /** Goes to Records' other view, the posts (1.1.10: this page is Records → Agents). Without it, no switch. */
  readonly onSwitchView?: ((view: RecordsView) => void) | undefined;
}

/**
 * Records → Agents (1.1.10; was the Agents page). The weekly monitor, pared to what an admin looks for: is each agent posting,
 * how far through their queue they are, and whether that is on pace, worst
 * first. The panel a row opened is gone (by request, 7 Dec): what an agent
 * left undone is on Records → Missed, with Requeue. "Who posted?" is
 * a small search over the table, for inquiries. Revoked people are kept apart, folded away.
 */
export function InternsScreen({
  week,
  today,
  team,
  posts,
  assignments,
  onWeekChange,
  onRefresh,
  refreshing = false,
  error,
  updatedAt,
  onOpenLink,
  refused,
  onHandleRefused,
  managedInHub = false,
  onSwitchView,
}: InternsScreenProps) {
  // The agents, and each admin with a queue that week (D31), who is marked Admin.
  const shown = useMemo(() => (team ? monitorNames(team, week, assignments, today) : null), [team, week, assignments, today]);
  const rows = useMemo<readonly TeamWeekRow[]>(() => {
    if (!shown) return [];
    // Worst first, as teamWeek orders them; then those with no queue that week, who have nothing to be behind on.
    const all = teamWeek(shown.names, week, assignments, posts, today);
    return [...all.filter((r) => r.target > 0), ...all.filter((r) => r.target === 0)];
  }, [shown, week, assignments, posts, today]);
  // Warnings before each queue's deadline: from its third working day, who is behind and by how much, most left first.
  const behindForFriday = useMemo(
    () =>
      rows
        .map((row) => ({ name: row.name, warning: fridayWarning(row, week, today) }))
        .filter((r): r is { name: string; warning: FridayWarning } => r.warning !== null)
        .sort((a, b) => b.warning.left - a.warning.left),
    [rows, week, today],
  );

  const revoked = useMemo<readonly TeamMember[]>(() => {
    if (!team) return [];
    const out: TeamMember[] = [];
    for (const member of team) {
      if (member.role !== 'Intern' || member.active !== false || !member.name.trim()) continue;
      if (rows.some((r) => samePerson(r.name, member.name)) || out.some((m) => samePerson(m.name, member.name))) continue;
      out.push(member);
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  }, [team, rows]);

  const waiting = team === null && !error;
  const nobody = team !== null && rows.length === 0 && revoked.length === 0;
  // Today is in the week shown: the table can say who is posting. Another week says when each last posted.
  const live = weekDays(week).includes(today);
  const dayIndex = weekDays(week).indexOf(today);
  const lastOf = useMemo(() => new Map(rows.map((r) => [r.name, lastPostBy(posts, r.name)])), [rows, posts]);

  return (
    <div className="page interns">
      <header className="page-header interns__header">
        <h1 className="page-header__title" tabIndex={-1}>
          {onSwitchView ? 'Records' : 'Agents'}
        </h1>
        {/* In Records, the week sits beside Posts | Agents under the gold line, as on Posts (by request, 7 Dec). */}
        <div data-tour="interns-controls" className="interns__controls">
          {onSwitchView ? null : <WeekPicker week={week} today={today} onChange={onWeekChange} />}
          {onRefresh ? (
            <Button size="small" busy={refreshing} onClick={onRefresh}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          ) : null}
          {updatedAt ? <span className="interns__updated">Updated {updatedAt}</span> : null}
        </div>
      </header>

      {onSwitchView ? (
        <RecordsViews view="agents" onSwitch={onSwitchView}>
          <WeekPicker week={week} today={today} onChange={onWeekChange} />
        </RecordsViews>
      ) : null}

      {error ? (
        <Notice
          tone="danger"
          live
          className="interns__notice"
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

      {refused && onHandleRefused ? <RefusedPosts refused={refused} onHandle={onHandleRefused} onOpenLink={onOpenLink} /> : null}

      {waiting ? (
        <div className="interns__waiting">
          <Spinner label="Reading the team" />
          <span>Reading the team…</span>
        </div>
      ) : team === null ? null : nobody ? (
        <NoInterns managedInHub={managedInHub} />
      ) : (
        <>
          {behindForFriday.length > 0 ? (
            <Notice
              tone="warn"
              className="interns__friday"
              title={behindForFriday.length === 1 ? '1 agent behind schedule' : `${behindForFriday.length} agents behind schedule`}
            >
              <ul className="interns__friday-list">
                {behindForFriday.map(({ name, warning }) => (
                  <li key={name}>
                    <strong>{name}</strong>: {fridayWarningWords(warning)}
                  </li>
                ))}
              </ul>
            </Notice>
          ) : null}

          <WhoPosted posts={posts} today={today} onOpenLink={onOpenLink} />

          <div className="interns__body">
            <Card data-tour="interns-list" className="interns__list" padding="tight">
              {rows.length === 0 ? (
                <p className="interns__quiet">No active agents.</p>
              ) : (
                <WeekTable
                  rows={rows}
                  admins={shown?.admins ?? NO_ADMINS}
                  today={today}
                  live={live}
                  dayIndex={dayIndex}
                  now={updatedAt}
                  lastOf={lastOf}
                />
              )}
            </Card>

          </div>

          {revoked.length > 0 ? <Revoked people={revoked} /> : null}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the week's table

const NO_ADMINS: ReadonlySet<string> = new Set();

interface WeekTableProps {
  readonly rows: readonly TeamWeekRow[];
  /** The rows that are an admin's queue (D31), by name as the rows have it: marked Admin. */
  readonly admins: ReadonlySet<string>;
  readonly today: string;
  /** Today is in the week shown: the second column says who is posting. Else it says when each last posted. */
  readonly live: boolean;
  /** Today's place in the week, 0 to 4; -1 when it isn't in it. */
  readonly dayIndex: number;
  /** When the rows were read, "10:42": what "posting now" is measured against. */
  readonly now: string | null | undefined;
  /** Each agent's last post, by name. */
  readonly lastOf: ReadonlyMap<string, PostLogEntry | undefined>;
}

/**
 * Three things a row: who, are they posting, and how far through the queue.
 * Pace and Needs a look are gone (by request, 7 Dec): the queue bar and
 * Tracker's alert say the same.
 */
function WeekTable({ rows, admins, today, live, dayIndex, now, lastOf }: WeekTableProps) {
  return (
    <div className="week-table__wrap">
      <table className="week-table">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col">{live ? 'Activity' : 'Last post'}</th>
            <th scope="col">Queue</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const last = lastOf.get(row.name);
            return (
              <tr key={row.name} className="week-table__row">
                <th scope="row">
                  <span className="week-table__who">
                    <span className="avatar" aria-hidden="true">
                      {initials(row.name)}
                    </span>
                    <span className="week-table__name">{row.name}</span>
                    {admins.has(row.name) ? <span className="week-table__role">Admin</span> : null}
                  </span>
                </th>
                <td>
                  {live ? (
                    <ActivityCell activity={activityOf(row, last, today, now)} last={last} postedToday={row.byDay[dayIndex] ?? 0} today={today} />
                  ) : last ? (
                    <span className="tabular">{lastPostWords(last, today)}</span>
                  ) : (
                    <span className="interns__quiet">Never</span>
                  )}
                </td>
                <td className="week-table__queue">
                  <WeekBar progress={row} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ revoked

function Revoked({ people }: { readonly people: readonly TeamMember[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <Card
      className="interns__revoked"
      padding="tight"
      title="Revoked"
      headingLevel={2}
      actions={
        <Button size="small" variant="quiet" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide' : `Show (${people.length})`}
        </Button>
      }
    >
      {open ? (
        <ul className="interns-revoked" id={listId}>
          {people.map((member) => {
            const accounts = member.fbAccounts ?? [];
            return (
              <li key={member.name} className="interns-revoked__row">
                <span className="avatar" aria-hidden="true">
                  {initials(member.name)}
                </span>
                <span className="interns-revoked__name">{member.name}</span>
                <Pill tone="neutral">Revoked</Pill>
                <span className="interns-revoked__accounts">{accounts.length === 0 ? 'Any FB account' : accounts.join(', ')}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}
