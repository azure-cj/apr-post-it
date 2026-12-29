import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Card, EmptyState, Icon, SearchBox, type Tone } from '../../components';
import { accountWords } from '@/core/account';
import { postsInWeek, WEEKLY_CAP, WEEKLY_GOAL } from '@/core/goal';
import { plural, samePerson, shortDate, teamWeek, type TeamWeekRow } from '@/core/summary';
import { ManagerIcon } from './ManagerIcon';
import type { Assignment, PostLogEntry } from '@/core/types';

export interface AssignPickerProps {
  /** Whose queues can be built, in the order to show them. */
  readonly interns: readonly string[];
  /**
   * D31: the active admins, who may be given a queue too. They get a group of
   * their own after the agents; one who is also listed as an agent is shown once,
   * as an agent. None: the agents alone, as before.
   */
  readonly admins?: readonly string[] | undefined;
  /** Who is signed in: their own card says You. */
  readonly me?: string | undefined;
  /** The team is Alpha Listing Hub's people (v13): with no agents, it says to add them there. */
  readonly managedInHub?: boolean | undefined;
  /** The week shown, as its Monday. */
  readonly week: string;
  readonly assignments: readonly Assignment[];
  readonly posts: readonly PostLogEntry[];
  /** yyyy-MM-dd */
  readonly today: string;
  /** The search, when the screen draws it (Assign's header). Absent: the picker draws its own. */
  readonly query?: string | undefined;
  /**
   * Assign's own layout (by request, 3 Dec): the agents only, under their
   * heading, in a box that scrolls. Admins are not shown.
   */
  readonly agentsOnly?: boolean | undefined;
  /**
   * Ticking agents to fill their queues (by request, 3 Dec), with agentsOnly: a
   * box at each card's top right; once one is ticked, Select all and Fill queues.
   */
  readonly selected?: ReadonlySet<string> | undefined;
  readonly onSelectedChange?: ((selected: ReadonlySet<string>) => void) | undefined;
  /** Opens Fill queues for the ticked agents. */
  readonly onFill?: (() => void) | undefined;
  /** Select / Cancel at the end of the Agents row (by request, 3 Dec): shows or hides the boxes. */
  readonly onSelectingChange?: ((on: boolean) => void) | undefined;
  readonly onPick: (intern: string) => void;
  /** Asks to clear someone's queue of what isn't shared yet. With it, a card with such listings has Clear queue. */
  readonly onClear?: ((row: TeamWeekRow) => void) | undefined;
}

/** The one word a card says about an intern's week. */
export type CardStatus = 'behind' | 'not-started' | 'missed' | 'no-queue' | 'on-track' | 'done';

export const STATUS: Record<CardStatus, { readonly label: string; readonly tone: Tone }> = {
  behind: { label: 'Behind', tone: 'warn' },
  'not-started': { label: 'Not started', tone: 'danger' },
  missed: { label: 'Missed', tone: 'danger' },
  'no-queue': { label: 'No queue', tone: 'neutral' },
  'on-track': { label: 'On track', tone: 'info' },
  done: { label: 'Done', tone: 'ok' },
};

/** Who needs a look first: behind, then not started, missed, on track, done; those with no queue last, as small cards. */
const ORDER: readonly CardStatus[] = ['behind', 'not-started', 'missed', 'on-track', 'done', 'no-queue'];

/** A team the size of a screen needs no search. */
const SEARCH_FROM = 9;

const NONE: readonly string[] = [];

export function cardStatus(row: TeamWeekRow): CardStatus {
  return row.target === 0 ? 'no-queue' : row.pace;
}

/** The interns' weeks in the order to show them: who needs a look first. teamWeek's order breaks ties. */
export function cardOrder(rows: readonly TeamWeekRow[]): TeamWeekRow[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => ORDER.indexOf(cardStatus(a.row)) - ORDER.indexOf(cardStatus(b.row)) || a.i - b.i)
    .map(({ row }) => row);
}

/**
 * Step one: whose queue. A card per agent: their name, the week's progress, one
 * word. With admins (D31), a second group of the same cards after the agents'.
 */
export function AssignPicker({ interns, admins = NONE, me, managedInHub = false, week, assignments, posts, today, query: outer, agentsOnly = false, selected, onSelectedChange, onFill, onSelectingChange, onPick, onClear }: AssignPickerProps) {
  const [own, setQuery] = useState('');
  const query = outer ?? own;
  const agentRows = useMemo(
    () => cardOrder(teamWeek(interns, week, assignments, posts, today)),
    [interns, week, assignments, posts, today],
  );
  const adminRows = useMemo(() => {
    const own = admins.filter((name) => !interns.some((n) => samePerson(n, name)));
    return cardOrder(teamWeek(own, week, assignments, posts, today));
  }, [admins, interns, week, assignments, posts, today]);

  const grouped = !agentsOnly && adminRows.length > 0;
  const q = query.trim().toLowerCase();
  // The Everyone / Has a queue / No queue yet chips are gone (by request, 3 Dec): the cards say it.
  const selecting = agentsOnly && selected !== undefined && onSelectedChange !== undefined;
  const matches = (r: TeamWeekRow) => q === '' || r.name.toLowerCase().includes(q);
  // The arrow beside Agents (by request, 3 Dec): No queue cards first, or last as usual.
  const [noneFirst, setNoneFirst] = useState(false);
  // By this week's posts, most first (by request, 4 Dec); ties keep the team's order.
  const weekCount = (r: TeamWeekRow) => postsInWeek(posts, r.name, week).length;
  // At the week's goal or past the cap, an agent is finished for the week: on top with the queued
  // cards, queue or not, and no more queuing until the week resets (by request, 4 Dec).
  const finished = (r: TeamWeekRow) => weekCount(r) >= WEEKLY_GOAL;
  const mostFirst = (rows: readonly TeamWeekRow[]) =>
    rows
      .map((r, i) => ({ r, i, n: weekCount(r) }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .map((x) => x.r);
  const filtered = agentRows.filter(matches);
  const ordered = mostFirst(filtered.filter((r) => r.target > 0 || finished(r)));
  // No queue cards, those with posts this week first, most first too (by request, 4 Dec).
  const none = mostFirst(filtered.filter((r) => r.target === 0 && !finished(r)));
  const agentsShown = noneFirst ? [...none, ...ordered] : [...ordered, ...none];
  const adminsShown = adminRows.filter(matches);
  const found = agentsShown.length + adminsShown.length;
  const toggle = (name: string) => {
    if (!selected || !onSelectedChange) return;
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    onSelectedChange(next);
  };
  // A finished agent can't be ticked for Fill queues, nor by Select all.
  const tickable = agentsShown.filter((r) => !finished(r));
  const allShownTicked = selecting && tickable.length > 0 && tickable.every((r) => selected!.has(r.name));
  const card = (row: TeamWeekRow) => (
    <li key={row.name}>
      <InternCard
        row={row}
        weekPosts={postsInWeek(posts, row.name, week)}
        you={me !== undefined && samePerson(row.name, me)}
        ticked={selecting ? selected!.has(row.name) : undefined}
        onTick={selecting ? () => toggle(row.name) : undefined}
        onPick={() => onPick(row.name)}
        locked={finished(row)}
        // Only while there is something to clear: listings not shared yet, in a queue still running.
        onClear={onClear && row.notShared > 0 && row.pace !== 'missed' ? () => onClear(row) : undefined}
      />
    </li>
  );

  return (
    <section data-tour="assign-people" className="assign-pick" aria-label={grouped ? 'Agents and admins this week' : 'Agents this week'}>
      {outer === undefined && agentRows.length + adminRows.length >= SEARCH_FROM ? (
        <SearchBox
          label={grouped ? 'Search people' : 'Search agents'}
          placeholder="Search"
          value={query}
          onValueChange={setQuery}
          className="assign-pick__search"
        />
      ) : null}
      {agentsOnly ? (
        agentRows.length === 0 ? (
          <Group title="Agents" empty={`No agents yet. ${addThem(managedInHub)}`} />
        ) : agentsShown.length === 0 && q !== '' ? (
          <p className="assign__quiet assign-pick__none" role="status">
            No agent matches “{query.trim()}”.
          </p>
        ) : (
          <Group
            title="Agents"
            scroll
            after={
              <button
                type="button"
                className="assign-pick__order"
                aria-pressed={noneFirst}
                aria-label={noneFirst ? 'No queue first: show them last' : 'Show No queue first'}
                title={noneFirst ? 'No queue first' : 'No queue last'}
                onClick={() => setNoneFirst(!noneFirst)}
              >
                <ManagerIcon name={noneFirst ? 'chevronUp' : 'chevronDown'} size={16} />
              </button>
            }
            end={
              <div className="assign-pick__selection" role="group" aria-label="Select agents">
                {selecting && selected!.size > 0 ? (
                  <>
                  <label className="assign-pick__all">
                    <input
                      type="checkbox"
                      checked={allShownTicked}
                      onChange={() => {
                        const next = new Set(selected);
                        for (const r of tickable) {
                          if (allShownTicked) next.delete(r.name);
                          else next.add(r.name);
                        }
                        onSelectedChange!(next);
                      }}
                    />
                    <span className="assign-pick__box" aria-hidden="true" />
                    Select all
                  </label>
                  <span className="assign-pick__ticked tabular" aria-live="polite">
                    {selected!.size} selected
                  </span>
                  {onFill ? (
                    <Button size="small" variant="primary" className="assign-pick__fill" onClick={onFill}>
                      Fill queues
                    </Button>
                  ) : null}
                  </>
                ) : null}
                {onSelectingChange ? (
                  <button
                    type="button"
                    className="assign-pick__select"
                    aria-pressed={selecting}
                    onClick={() => onSelectingChange(!selecting)}
                    data-tour="assign-fill"
                  >
                    {selecting ? 'Cancel' : 'Select'}
                  </button>
                ) : null}
              </div>
            }
          >
            {agentsShown.map(card)}
            {fillers(agentsShown.length)}
          </Group>
        )
      ) : found === 0 && q !== '' ? (
        <p className="assign__quiet assign-pick__none" role="status">
          {grouped ? 'No one matches' : 'No agent matches'} “{query.trim()}”.
        </p>
      ) : grouped ? (
        <>
          {agentRows.length === 0 ? (
            <Group title="Agents" empty={`No agents yet. ${addThem(managedInHub)}`} />
          ) : agentsShown.length > 0 ? (
            <Group title="Agents">{agentsShown.map(card)}</Group>
          ) : null}
          {adminsShown.length > 0 ? <Group title="Admins">{adminsShown.map(card)}</Group> : null}
        </>
      ) : (
        <ul className="assign-pick__grid" aria-label="Agents">
          {agentsShown.map(card)}
        </ul>
      )}
      <p className="visually-hidden" role="status">
        {q === '' ? '' : grouped ? plural(found, 'person', 'people') : plural(agentsOnly ? agentsShown.length : found, 'agent', 'agents')}
      </p>
    </section>
  );
}

/** One group of cards under its own small heading, which names the list. `empty`: a line instead, when it has nobody. */
function Group({
  title,
  empty,
  scroll = false,
  tour,
  end,
  after,
  children,
}: {
  readonly title: string;
  /** The tour's anchor for this group's heading row. */
  readonly tour?: string | undefined;
  /** Shown at the end of the heading's row: what to do with ticked cards. */
  readonly end?: ReactNode;
  /** Shown just after the heading: the With queue / No queue filter while selecting. */
  readonly after?: ReactNode;
  readonly empty?: string | undefined;
  /** The cards in a box of their own that scrolls, as the Tracker's lists do. */
  readonly scroll?: boolean;
  readonly children?: ReactNode;
}) {
  const id = useId();
  const scrollTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(scrollTimer.current), []);
  return (
    <div className="assign-pick__group">
      <div className="assign-pick__head" data-tour={tour}>
        <div className="assign-pick__head-start">
          <h2 className="assign-pick__heading" id={id}>
            {title}
          </h2>
          {after}
        </div>
        {end}
      </div>
      {empty ? (
        <p className="assign__quiet">{empty}</p>
      ) : scroll ? (
        <div
          className="assign-pick__scroll"
          tabIndex={0}
          role="region"
          aria-label={`${title}, scrolls`}
          onScroll={(e) => {
            // The bar shows only while scrolling (by request, 3 Dec), then fades.
            const box = e.currentTarget;
            box.classList.add('is-scrolling');
            window.clearTimeout(scrollTimer.current);
            scrollTimer.current = window.setTimeout(() => box.classList.remove('is-scrolling'), 900);
          }}
        >
          <ul className="assign-pick__grid" aria-labelledby={id}>
            {children}
          </ul>
        </div>
      ) : (
        <ul className="assign-pick__grid" aria-labelledby={id}>
          {children}
        </ul>
      )}
    </div>
  );
}

function InternCard({
  row,
  weekPosts,
  you,
  ticked,
  onTick,
  onPick,
  onClear,
  locked = false,
}: {
  readonly row: TeamWeekRow;
  /** Their posts that week, posted and pending (1.1.10): the bar and count, out of the weekly goal. */
  readonly weekPosts: readonly PostLogEntry[];
  readonly you: boolean;
  /** With onTick: the box at the card's top right, for Fill queues. */
  readonly ticked?: boolean | undefined;
  readonly onTick?: (() => void) | undefined;
  readonly onPick: () => void;
  readonly onClear?: (() => void) | undefined;
  /** Done or over the cap this week: shown in full, but not opened or ticked until the week resets. */
  readonly locked?: boolean;
}) {
  // The week's posts against the weekly goal of 20 (the owner's 1.1.10, as asked on 3 Dec).
  const posted = weekPosts.filter((p) => p.status === 'Posted').length;
  const pending = weekPosts.length - posted;
  const done = weekPosts.length;
  const of = WEEKLY_GOAL;
  // The dot follows the bar (by request, 4 Dec): no posts yet, short of the goal, or the goal met.
  // Past the week's cap (30) has its own colour (by request, 4 Dec).
  const dot = done === 0 ? 'idle' : done < WEEKLY_GOAL ? 'going' : done > WEEKLY_CAP ? 'over' : 'done';
  const dotWord =
    dot === 'idle'
      ? 'No posts this week'
      : dot === 'going'
        ? `${WEEKLY_GOAL - done} to go this week`
        : dot === 'over'
          ? `Over the week's cap of ${WEEKLY_CAP}`
          : "Met the week's goal";
  const has = row.target > 0 || locked;
  // No queue: a small card, the name and that there is none. Nothing else to say about it.
  // A box of its own beside the card's button, never inside it: two controls, side by side.
  const tick = onTick && !locked ? (
    <label className="assign-pick__tick">
      <input type="checkbox" checked={!!ticked} onChange={onTick} aria-label={`Select ${row.name} for Fill queues`} />
      <span className="assign-pick__box" aria-hidden="true" />
    </label>
  ) : null;
  const cellClass = `assign-pick__cell${ticked ? ' assign-pick__cell--ticked' : ''}`;
  // While selecting (by request, 3 Dec), a card's click ticks it rather than open the queue.
  const open = locked ? undefined : (onTick ?? onPick);
  const pressed = onTick && !locked ? !!ticked : undefined;
  // The week's bar: green posted, yellow pending, the count under its end.
  const postedShare = (Math.min(posted, of) / of) * 100;
  const pendingShare = (Math.min(pending, Math.max(of - posted, 0)) / of) * 100;
  const progress = (
    <span className="assign-pick__progress">
      <span className="assign-pick__bar" aria-hidden="true">
        <span className="assign-pick__bar-posted" style={{ width: `${postedShare}%` }} />
        <span
          className="assign-pick__bar-pending"
          // Grows from the bar's start, with posted, so the two fill up as one (by request, 7 Dec).
          style={{
            width: `${pendingShare}%`,
            transformOrigin: `${pendingShare > 0 ? (-postedShare / pendingShare) * 100 : 0}% 50%`,
          }}
        />
      </span>
      <span className="assign-pick__count tabular">
        {done} / {WEEKLY_GOAL}
        <span className="visually-hidden">
          {' '}
          posts this week{pending > 0 ? `, ${pending} pending` : ''}, {WEEKLY_CAP} at most
        </span>
      </span>
    </span>
  );
  // Done, or the over-cap warning, at the foot, left (by request, 4 Dec); a No queue card with posts has them too.
  const badge =
    dot === 'done' ? (
      <span className="assign-pick__done">
        <Icon name="check" size={12} />
        Done
      </span>
    ) : dot === 'over' ? (
      // Over the cap: a warning sign only, no words or fill (by request, 4 Dec): stop posting.
      <span className="assign-pick__over hover-tip" data-tip="Warning: stop posting, might get flagged">
        <Icon name="warn" size={16} />
        <span className="visually-hidden">Warning: stop posting, might get flagged</span>
      </span>
    ) : null;
  if (!has) {
    const none = (
      <button
        type="button"
        className={`assign-pick__card assign-pick__card--none${done > 0 ? ' assign-pick__card--none-posted' : ''}`}
        onClick={open}
        aria-pressed={pressed}
      >
        <span className="assign-pick__who">
          <span className="assign-pick__name">{row.name}</span>
          {you ? <span className="assign-pick__you">You</span> : null}
        </span>
        <span className="assign-pick__none-word">No queue</span>
        {/* Cleared or never queued, posts this week still show (by request, 4 Dec). */}
        {done > 0 ? (
          progress
        ) : (
          // Nothing yet: faint empty slots where the bar and count go, so the card reads as empty, not blank (by request, 4 Dec).
          <span className="assign-pick__ghost" aria-hidden="true">
            <span className="assign-pick__ghost-bar" />
            <span className="assign-pick__ghost-n" />
          </span>
        )}
      </button>
    );
    return tick ? (
      <div className={cellClass}>
        {none}
        {tick}
      </div>
    ) : (
      none
    );
  }
  return (
    <div className={cellClass}>
    <button
      type="button"
      // A queue with no posts yet is gold like one under way, edge and dot, so it reads as queued (by request, 4 Dec).
      className={`assign-pick__card assign-pick__card--assigned assign-pick__card--${dot}${dot === 'idle' ? ' assign-pick__card--going' : ''}${locked ? ' assign-pick__card--locked' : ''}`}
      onClick={open}
      aria-pressed={pressed}
      aria-disabled={locked || undefined}
    >
      {locked ? <span className="visually-hidden">No more queues for {row.name} until the week resets.</span> : null}
      <span className="assign-pick__top">
        <span className="assign-pick__who">
          <span className="assign-pick__name">{row.name}</span>
          {you ? <span className="assign-pick__you">You</span> : null}
        </span>
      </span>
      {/* Only a dot, where the box shows while selecting (by request, 3 Dec): green done, grey not started, yellow in between. */}
      {onTick && !locked ? null : (
        <span className={`assign-pick__dot assign-pick__dot--${dot === 'idle' ? 'going' : dot}`} title={dotWord}>
          <span className="visually-hidden">{dotWord}</span>
        </span>
      )}
      {badge}
      {progress}
    </button>
      {onClear ? (
        <button type="button" className="assign-pick__clear" aria-label={`Clear ${row.name}'s queue`} onClick={onClear}>
          Clear queue
        </button>
      ) : null}
      {tick}
    </div>
  );
}

/**
 * Empty slots that finish the grid's last row, so it ends in faint cards rather than a gap
 * (by request, 4 Dec). Three columns need one count, two another; CSS shows the right ones.
 */
function fillers(count: number): ReactNode {
  const three = (3 - (count % 3)) % 3;
  const two = count % 2;
  return Array.from({ length: Math.max(three, two) }, (_, i) => (
    <li
      key={`filler-${i}`}
      className={`assign-pick__filler${i < three ? ' assign-pick__filler--c3' : ''}${i < two ? ' assign-pick__filler--c2' : ''}`}
      aria-hidden="true"
    >
      <span className="assign-pick__filler-name" />
      <span className="assign-pick__ghost">
        <span className="assign-pick__ghost-bar" />
        <span className="assign-pick__ghost-n" />
      </span>
    </li>
  ));
}

/** Where agents are added: Settings → Team, or, signed in by account, where the accounts are made (v13, D49). */
function addThem(managedInHub: boolean): string {
  return managedInHub ? accountWords().add : 'Add them in Settings → Team.';
}

/** No agents yet: Assign's first step, and the Agents screen. */
export function NoInterns({ managedInHub = false }: { readonly managedInHub?: boolean | undefined }) {
  return (
    <Card>
      <EmptyState title="No agents yet">{addThem(managedInHub)}</EmptyState>
    </Card>
  );
}
