// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserFacingError, type Assignment, type PostLogEntry } from '@/core/types';
import type { DirectoryRow, TeamWeekRow } from '@/core/summary';
import { AppShell, routerFuture } from '../../App';
import { AppStateProvider } from '../../state/AppState';
import { EXEC, fakeServer, intern as janUser, manager } from '../../state/testing';
import { AssignScreen, type AssignScreenProps, type QueueSave } from './index';
import { cardOrder, cardStatus } from './AssignPicker';
import { QuickFill } from './AssignLibrary';

// Wednesday of the week 26–30 Oct.
const TODAY = '2026-10-28';
const WEEK = '2026-10-26';
const LAST_WEEK = '2026-10-19';
const NEXT_WEEK = '2026-11-02';
const JAN = 'Jan Dela Cruz';
const MIKA = 'Mika Reyes';
const BEA = 'Bea Lim';
const DANA = 'Dana Uy';

function listing(id: string, name: string, category: string, extra: Partial<DirectoryRow> = {}): DirectoryRow {
  return { id, name, category, listingType: 'FOR SALE', subCategory: '', photoCount: 5, hasIssues: false, ...extra };
}

const CONDO = 'CONDO / HOUSE AND LOT';
const LIBRARY: readonly DirectoryRow[] = [
  listing('f1', 'Verdant Hills Lot 12', CONDO),
  listing('f2', 'Verdant Hills Lot 7', CONDO),
  listing('f3', 'Casa Amara House & Lot', CONDO, { city: 'Tagaytay', size: '320' }),
  listing('f4', 'Seaside Residences 2BR', CONDO),
  listing('f5', 'Sta. Rosa Lot 22', CONDO),
  listing('w1', 'Valenzuela Warehouse A', 'WAREHOUSE'),
  listing('w2', 'Meycauayan Warehouse B', 'WAREHOUSE'),
  listing('w3', 'Calamba Warehouse C', 'WAREHOUSE'),
  listing('o1', 'BGC Office 18F', 'OFFICE SPACE'),
  listing('o2', 'Ortigas Office 9F', 'OFFICE SPACE'),
  listing('o3', 'Alabang Office 3F', 'OFFICE SPACE'),
  listing('k1', 'Kapitolyo Retail', 'COMMERCIAL SPACE', { availability: 'Sold' }),
  listing('k2', 'Makati Retail', 'COMMERCIAL SPACE', { hasIssues: true, issues: 'No separator line' }),
];

const link = (n: number) => `https://www.facebook.com/groups/x/posts/${n}/`;

function post(date: string, title: string, propertyId: string, status: PostLogEntry['status'] = 'Posted', n = 1): PostLogEntry {
  return { date, time: '14:20', type: 'Warehouse', title, status, fbAccount: 'APG Main', postLink: link(n), postedBy: JAN, propertyId };
}

const POSTS: readonly PostLogEntry[] = [
  // Yesterday, waiting for the group's approval: in its cooldown.
  post('2026-10-27', 'Verdant Hills Lot 7', 'f2', 'Pending', 7),
  post('2026-10-27', 'Ortigas Office 9F', 'o2', 'Posted', 9),
  // Long ago: due for repost.
  post('2026-10-01', 'Calamba Warehouse C', 'w3', 'Posted', 3),
  // Last week, eight days ago: out of its cooldown.
  post('2026-10-20', 'Valenzuela Warehouse A', 'w1', 'Posted', 1),
];

const row = (week: string, assignedTo: string, propertyName: string, propertyId: string, status: Assignment['status'] = 'Not Shared'): Assignment => ({
  date: week,
  week,
  assignedTo,
  propertyName,
  propertyId,
  status,
});

const ASSIGNMENTS: readonly Assignment[] = [
  row(WEEK, MIKA, 'Seaside Residences 2BR', 'f4'),
  row(WEEK, MIKA, 'BGC Office 18F', 'o1'),
  row(WEEK, JAN, 'Verdant Hills Lot 12', 'f1'),
  row(WEEK, JAN, 'Sta. Rosa Lot 22', 'f5'),
  row(WEEK, JAN, 'Verdant Hills Lot 7', 'f2', 'Pending'),
  row(WEEK, JAN, 'Ortigas Office 9F', 'o2', 'Posted'),
  row(WEEK, DANA, 'Alabang Office 3F', 'o3', 'Posted'),
  // Last week: one posted, two missed. Missed rows hold nothing any more.
  row(LAST_WEEK, JAN, 'Valenzuela Warehouse A', 'w1', 'Posted'),
  row(LAST_WEEK, JAN, 'Meycauayan Warehouse B', 'w2'),
  row(LAST_WEEK, JAN, 'Calamba Warehouse C', 'w3'),
];

type Overrides = Partial<AssignScreenProps>;

/** The screen as the shell would hold it: intern and week are the shell's. */
function Harness(props: Overrides & { onSaveSpy?: (save: QueueSave) => void }) {
  const [intern, setIntern] = useState<string | null>(props.intern === undefined ? JAN : props.intern);
  const [week, setWeek] = useState(props.week ?? WEEK);
  return (
    <AssignScreen
      interns={[DANA, BEA, MIKA, JAN]}
      today={TODAY}
      properties={LIBRARY}
      posts={POSTS}
      assignments={ASSIGNMENTS}
      settings={{ cooldownDays: 7, repostDueDays: 14, perWeek: 40 }}
      onSave={async (save) => {
        props.onSaveSpy?.(save);
      }}
      {...props}
      intern={intern}
      week={week}
      onInternChange={(name) => {
        props.onInternChange?.(name);
        setIntern(name);
      }}
      onWeekChange={(monday) => {
        props.onWeekChange?.(monday);
        setWeek(monday);
      }}
    />
  );
}

const queueNames = () =>
  Array.from(document.querySelectorAll('.assign-queue .queue-row__name')).map((n) => n.textContent);
const groupNames = (name: string) =>
  Array.from(screen.getByRole('region', { name }).querySelectorAll('.queue-row__name')).map((n) => n.textContent);
/** A library row's listing name, without the words read only to screen readers or the holder after it. */
const rowName = (li: Element) =>
  Array.from(li.querySelector('.lib-row__name')?.childNodes ?? [])
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join('');
const listNames = () => Array.from(document.querySelectorAll('.lib__list .lib-row')).map(rowName);
const libRow = (name: string) =>
  Array.from(document.querySelectorAll('.lib__list .lib-row')).find((li) => rowName(li) === name) as HTMLElement;
/** A Not shared row's ✕: "Remove Sta. Rosa Lot 22, 2 of 2". */
const removeButton = (name: string) => screen.queryByRole('button', { name: (n) => n.startsWith(`Remove ${name}, `) });
/** Step one's only week: the This week chip in the header (by request, 3 Dec). */
const thisWeek = () => screen.getByRole('button', { name: 'This week' });
/** Step two's switch under the agent's name: This week / Next week (by request, 7 Dec). */
const weekRadio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;
const agentCards = () =>
  within(screen.getByRole('list', { name: 'Agents' }))
    .getAllByRole('button')
    .filter((b) => b.classList.contains('assign-pick__card'));
const cardNames = () => agentCards().map((c) => c.querySelector('.assign-pick__name')?.textContent);
/** The ✕ that closes an agent's queue, back to everyone's cards. */
const closeQueue = (name = JAN) => screen.getByRole('button', { name: `Close ${name}'s queue` });

/** The Type menu beside the Listings title: the categories, then "Show only" (by request, 4 Dec). */
async function openType() {
  if (!screen.queryByRole('group', { name: 'Type' })) await userEvent.click(screen.getByRole('button', { name: /^Type/ }));
}
const typeItem = (name: RegExp) => within(screen.getByRole('group', { name: 'Type' })).getByRole('button', { name });
/** Picks a category; the menu closes on its own. */
async function pickType(name: RegExp) {
  await openType();
  await userEvent.click(typeItem(name));
}
const filterBox = (name: string) =>
  within(screen.getByRole('group', { name: 'Show only' })).getByRole('checkbox', { name: new RegExp(`^${name}`) }) as HTMLInputElement;
async function filter(name: string) {
  await openType();
  await userEvent.click(filterBox(name));
}

/** How long after a change the queue saves itself (AssignScreen's AUTOSAVE_MS). */
const AUTOSAVE_MS = 800;

/**
 * Fake timers, so the auto-save waits until told. userEvent can't run under them here (Testing
 * Library drains each action with a setTimeout it only advances under Jest), so these tests
 * press with fireEvent instead.
 */
function fakeClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
}
/** A click as a person makes it: focus first, then the click. */
function press(el: HTMLElement) {
  act(() => el.focus());
  fireEvent.click(el);
}
async function tick(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

afterEach(() => {
  vi.useRealTimers();
});
afterEach(cleanup);

describe('Assign, step one: the agents this week', () => {
  it('shows each agent with the week’s posts against the goal, most posts first', async () => {
    const onInternChange = vi.fn();
    render(<Harness intern={null} onInternChange={onInternChange} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Assign');
    // Only this week, and its due date, in the header (by request, 3 Dec).
    expect(thisWeek().getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.assign__due')?.textContent).toBe('Due Fri Oct 30');

    // Most posts this week first, then the rest with a queue, then no queue (by request, 4 Dec).
    const cards = agentCards();
    expect(cardNames()).toEqual([JAN, MIKA, DANA, BEA]);
    // A dot says how the week goes; a card with no queue says so.
    expect(
      cards.map((c) => c.querySelector('.assign-pick__dot')?.getAttribute('title') ?? c.querySelector('.assign-pick__none-word')?.textContent),
    ).toEqual(['18 to go this week','No posts this week', 'No posts this week', 'No queue']);
    // Their posts that week against the weekly goal of 20 (1.1.10): Ortigas posted, Lot 7 pending.
    expect(cards[0]?.querySelector('.assign-pick__count')?.textContent).toContain('2 / 20');
    expect(cards[2]?.querySelector('.assign-pick__count')?.textContent).toContain('0 / 20');
    // Nothing else is said on a card.
    expect(cards[0]?.textContent).not.toMatch(/FB|not shared|today/i);
    // The grid ends in faint filler cells: 4 cards, then 2 to finish a row of 3.
    expect(document.querySelectorAll('.assign-pick__filler--c3')).toHaveLength(2);

    await userEvent.click(cards[0]!);
    expect(onInternChange).toHaveBeenCalledWith(JAN);
    expect(screen.getByRole('heading', { level: 1, name: JAN })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: `${JAN}'s queue` })).toBeTruthy();
  });

  it('sorts every status: behind, not started, missed, on track, done, then no queue', () => {
    const r = (name: string, pace: TeamWeekRow['pace'], target = 5): TeamWeekRow => ({
      name,
      pace,
      target,
      posted: 0,
      pending: 0,
      notShared: target,
      missed: 0,
      daysLeft: 3,
      expectedByToday: 3,
      byDay: [0, 0, 0, 0, 0],
    });
    const rows = [r('a', 'done'), r('b', 'on-track'), r('c', 'on-track', 0), r('d', 'missed'), r('e', 'not-started'), r('f', 'behind')];
    expect(cardOrder(rows).map(cardStatus)).toEqual(['behind', 'not-started', 'missed', 'on-track', 'done', 'no-queue']);
  });

  it('locks an agent at the week’s goal with Done, and one past the cap with a warning', async () => {
    // Mika: 20 posts this week, the goal. Bea: 31, past the cap of 30.
    const many = (who: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...post('2026-10-26', `TEST Listing ${i}`, `t${i}`, 'Posted', 100 + i), postedBy: who }));
    const onInternChange = vi.fn();
    render(<Harness intern={null} onInternChange={onInternChange} posts={[...POSTS, ...many(MIKA, 20), ...many(BEA, 31)]} />);
    expect(cardNames()).toEqual([BEA, MIKA, JAN, DANA]);
    const card = (name: string) => agentCards().find((c) => c.querySelector('.assign-pick__name')?.textContent === name)!;
    expect(card(MIKA).getAttribute('aria-disabled')).toBe('true');
    expect(card(MIKA).querySelector('.assign-pick__done')?.textContent).toContain('Done');
    expect(card(BEA).getAttribute('aria-disabled')).toBe('true');
    expect(card(BEA).querySelector('.assign-pick__over')?.textContent).toContain('Warning: stop posting, might get flagged');
    expect(card(JAN).getAttribute('aria-disabled')).toBeNull();
    // Locked: not opened until the week resets.
    await userEvent.click(card(MIKA));
    expect(onInternChange).not.toHaveBeenCalled();
  });

  it('with no agents, says so, and shows no admins on Assign (D31; agents only, by request, 3 Dec)', () => {
    render(<Harness intern={null} interns={[]} admins={['Ana Reyes']} me="Ana Reyes" />);
    const agents = screen.getByRole('heading', { level: 2, name: 'Agents' });
    expect(agents.closest('.assign-pick__group')?.querySelector('.assign__quiet')?.textContent).toBe('No agents yet. Add them in Settings → Team.');
    expect(screen.queryByRole('list', { name: 'Admins' })).toBeNull();

    // Nobody at all: the empty state.
    cleanup();
    render(<Harness intern={null} interns={[]} />);
    expect(screen.getByText('No agents yet')).toBeTruthy();
    expect(screen.getByText('Add them in Settings → Team.')).toBeTruthy();
  });

  it("signed in by account, says to add agents on Alpha Listing Hub's People screen", () => {
    render(<Harness intern={null} interns={[]} admins={['Ana Reyes']} managedInHub />);
    const agents = screen.getByRole('heading', { level: 2, name: 'Agents' });
    expect(agents.closest('.assign-pick__group')?.querySelector('.assign__quiet')?.textContent).toBe(
      "No agents yet. Add them on Alpha Listing Hub's People screen.",
    );

    cleanup();
    render(<Harness intern={null} interns={[]} managedInHub />);
    expect(screen.getByText('No agents yet')).toBeTruthy();
    expect(screen.getByText("Add them on Alpha Listing Hub's People screen.")).toBeTruthy();
    expect(screen.queryByText(/Settings → Team/)).toBeNull();
  });

  it('shows this week only: no other week to pick, and an older one goes back to it (1.1.10)', async () => {
    const onWeekChange = vi.fn();
    render(<Harness intern={null} week={LAST_WEEK} onWeekChange={onWeekChange} />);
    expect(screen.queryByRole('button', { name: 'Week before' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next week' })).toBeNull();
    await waitFor(() => expect(onWeekChange).toHaveBeenCalledWith(WEEK));
    expect(thisWeek().getAttribute('aria-pressed')).toBe('true');
    expect(agentCards()[0]?.querySelector('.assign-pick__count')?.textContent).toContain('2 / 20');
  });

  it('Select puts a box on each card; once one is ticked, Select all, a count and Fill queues', async () => {
    render(<Harness intern={null} onSaveQueues={vi.fn(async () => undefined) as unknown as AssignScreenProps['onSaveQueues']} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fill queues' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Select' }));
    // While selecting, a card's click ticks it rather than open the queue.
    await userEvent.click(agentCards()[0]!);
    expect((screen.getByRole('checkbox', { name: `Select ${JAN} for Fill queues` }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('1 selected')).toBeTruthy();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByText('4 selected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fill queues' })).toBeTruthy();
    // Cancel puts the boxes away and clears them.
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('Assign, the week switch and the link', () => {
  function Spy({ onPath }: { onPath: (path: string) => void }) {
    const location = useLocation();
    onPath(location.pathname + location.search);
    return null;
  }
  const week = (path: string) => new URLSearchParams(path.split('?')[1]).get('week');

  // Jan's queues on the server: last week's and this week's, each Monday to Friday.
  const JAN_ROWS = {
    assignments: {
      ok: true,
      assignments: [
        { date: LAST_WEEK, week: LAST_WEEK, assignedTo: janUser.name, property: 'Valenzuela Warehouse A', status: 'Posted', propertyId: 'w1' },
        { date: WEEK, week: WEEK, assignedTo: janUser.name, property: 'Sta. Rosa Lot 22', status: 'Not Shared', propertyId: 'f5' },
      ],
    },
  };

  function renderShell(now: number, at = '/assign', platform = fakeServer(JAN_ROWS)) {
    let path = '';
    render(
      <AppStateProvider platform={platform} initialUser={manager} initialSettings={{ scriptUrl: EXEC }} now={() => now}>
        <MemoryRouter initialEntries={[at]} future={routerFuture}>
          <AppShell />
          <Spy onPath={(p) => (path = p)} />
        </MemoryRouter>
      </AppStateProvider>,
    );
    return () => path;
  }

  it('opens on this week on a weekday, and keeps the week and the intern in the link', async () => {
    // Wednesday 28 Oct, 10:00 in Manila.
    const path = renderShell(Date.parse('2026-10-28T02:00:00Z'));
    const list = await screen.findByRole('list', { name: 'Agents' });
    expect(thisWeek().getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByText('Due Fri Oct 30')).toBeTruthy();

    await userEvent.click(await within(list).findByRole('button', { name: new RegExp(`^${janUser.name}`) }));
    expect(screen.getByRole('heading', { level: 1, name: janUser.name })).toBeTruthy();
    expect(new URLSearchParams(path().split('?')[1]).get('intern')).toBe(janUser.name);
    expect(week(path())).toBe(WEEK);
    expect(weekRadio(/^This week/).checked).toBe(true);

    // Next week: the queue after this one, from the Monday after its deadline (by request, 7 Dec).
    await userEvent.click(weekRadio(/^Next week/));
    expect(week(path())).toBe(NEXT_WEEK);
    expect(weekRadio(/^Next week/).checked).toBe(true);
    await userEvent.click(weekRadio(/^This week/));
    expect(week(path())).toBe(WEEK);

    await userEvent.click(closeQueue(janUser.name));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: janUser.name })).toBeNull());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Assign');
    expect(path()).not.toContain('intern=');
    expect(week(path())).toBe(WEEK);
  });

  it('opens on next week from Saturday: the reset has happened', async () => {
    // Saturday 31 Oct, 10:00 in Manila.
    const path = renderShell(Date.parse('2026-10-31T02:00:00Z'));
    await screen.findByRole('list', { name: 'Agents' });
    expect(thisWeek().getAttribute('aria-pressed')).toBe('true');
    // The link names no week: the shell's own is the coming one.
    expect(week(path()) ?? NEXT_WEEK).toBe(NEXT_WEEK);
  });

  it('keeps the library’s page in the link, and drops it for a new search', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      id: `m${i}`,
      name: `Marikina Warehouse ${String(i + 1).padStart(2, '0')}`,
      category: 'WAREHOUSE',
      listingType: 'FOR LEASE/ FOR RENT',
      subCategory: '',
      photoCount: 3,
      hasIssues: false,
    }));
    const at = `/assign?intern=${encodeURIComponent(janUser.name)}&week=${WEEK}&page=2`;
    const path = renderShell(Date.parse('2026-10-28T02:00:00Z'), at, fakeServer({ ...JAN_ROWS, properties: { ok: true, properties: many } }));
    await screen.findByRole('heading', { level: 1, name: janUser.name });
    await waitFor(() => expect(listNames()[0]).toBe('Marikina Warehouse 11'));
    const nav = screen.getByRole('navigation', { name: 'Pages' });
    expect(within(nav).getByRole('button', { name: 'Page 2' }).getAttribute('aria-current')).toBe('page');

    await userEvent.click(within(nav).getByRole('button', { name: 'Page 3' }));
    expect(new URLSearchParams(path().split('?')[1]).get('page')).toBe('3');
    expect(listNames()).toHaveLength(5);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search listings' }), 'marikina');
    await waitFor(() => expect(new URLSearchParams(path().split('?')[1]).get('page')).toBeNull());
    expect(listNames()[0]).toBe('Marikina Warehouse 01');

    // Another week's queue starts at the first page too.
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('button', { name: 'Page 2' }));
    expect(new URLSearchParams(path().split('?')[1]).get('page')).toBe('2');
    await userEvent.click(weekRadio(/^Next week/));
    expect(new URLSearchParams(path().split('?')[1]).get('page')).toBeNull();
  });

  it('reads a week from the link, and an older link’s day as its week', async () => {
    const at = `/assign?intern=${encodeURIComponent(janUser.name)}&date=2026-10-21`;
    renderShell(Date.parse('2026-10-28T02:00:00Z'), at);
    await screen.findByRole('heading', { level: 1, name: janUser.name });
    // Jan's queue of Oct 19–23, over: read only, and neither This week nor Next week.
    await waitFor(() => expect(document.querySelector('.assign-review__sum')?.textContent).toBe('1 posted · 0 missed'));
    expect(weekRadio(/^This week/).checked).toBe(false);
    expect(weekRadio(/^Next week/).checked).toBe(false);
  });
});

describe('Assign, step two: the library by category', () => {
  it('counts what can go in, per category, and filters by the Type menu', async () => {
    render(<Harness />);
    // Lot 12 and Sta. Rosa are Jan's this week; Casa Amara is free. Seaside is Mika's.
    // 1.1.9: Lot 7 and Ortigas Office, posted yesterday, count too: nothing waits between posts.
    await openType();
    expect(typeItem(/^All/).textContent).toContain('8');
    expect(typeItem(/^Warehouse/).textContent).toContain('3');
    expect(typeItem(/^Condo/).textContent).toContain('4');
    expect(typeItem(/^Office space/).textContent).toContain('1');

    await userEvent.click(typeItem(/^Warehouse/));
    // Picking one closes the menu, and its button shows the pick.
    expect(screen.queryByRole('group', { name: 'Type' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Type: Warehouse' })).toBeTruthy();
    // Never posted first, then the longest since posted. Last week's missed ones are free again.
    expect(listNames()).toEqual(['Meycauayan Warehouse B', 'Calamba Warehouse C', 'Valenzuela Warehouse A']);
    expect(libRow('Calamba Warehouse C').textContent).toContain('Posted 27 days ago');
    expect(libRow('Meycauayan Warehouse B').textContent).toContain('Never posted');

    await filter('Due for repost');
    expect(listNames()).toEqual(['Calamba Warehouse C']);
    expect(filterBox('Due for repost').checked).toBe(true);
    // Each filter says how many it would show in the category picked.
    expect(filterBox('Due for repost').closest('label')?.textContent).toContain('1');
    await filter('Due for repost');
    await filter('Never posted');
    expect(listNames()).toEqual(['Meycauayan Warehouse B']);
    await filter('Never posted');

    // Adding: a click (or Enter), and the row says it's in.
    await userEvent.click(screen.getByRole('button', { name: 'Add Valenzuela Warehouse A' }));
    expect(queueNames()).toContain('Valenzuela Warehouse A');
    expect(screen.getByRole('button', { name: 'Valenzuela Warehouse A, in the queue' }).getAttribute('aria-disabled')).toBe('true');
    screen.getByRole('button', { name: 'Add Meycauayan Warehouse B' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(queueNames()).toContain('Meycauayan Warehouse B');
  });

  it('pages the library ten at a time, back to page 1 on a new type, search or filter', async () => {
    const many = Array.from({ length: 23 }, (_, i) => listing(`m${i}`, `Marikina Warehouse ${String(i + 1).padStart(2, '0')}`, 'WAREHOUSE'));
    render(<Harness properties={[...LIBRARY, ...many]} />);
    await pickType(/^Warehouse/);
    expect(listNames()).toHaveLength(10);
    const nav = () => screen.getByRole('navigation', { name: 'Pages' });
    expect(nav().closest('.pagination')!.textContent).toContain('1–10 of 26');
    expect(screen.queryByRole('button', { name: /^Show .* more$/ })).toBeNull();

    await userEvent.click(within(nav()).getByRole('button', { name: 'Page 3' }));
    // Never posted first, then the longest since posted: the last page ends with the posted ones.
    expect(listNames()).toEqual([
      'Marikina Warehouse 21',
      'Marikina Warehouse 22',
      'Marikina Warehouse 23',
      'Meycauayan Warehouse B',
      'Calamba Warehouse C',
      'Valenzuela Warehouse A',
    ]);
    expect(document.activeElement).toBe(screen.getByRole('list', { name: 'Warehouse listings' }));

    await filter('Never posted');
    expect(within(nav()).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');
    await filter('Never posted');
    await userEvent.click(within(nav()).getByRole('button', { name: 'Next page' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search listings' }), 'warehouse');
    expect(listNames()[0]).toBe('Marikina Warehouse 01');
    await userEvent.click(within(nav()).getByRole('button', { name: 'Next page' }));
    await pickType(/^All/);
    expect(within(nav()).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');

    // Ten or fewer: a count, no pages.
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search listings' }));
    await pickType(/^Office space/);
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
  });

  it('searches within the type picked', async () => {
    render(<Harness />);
    await pickType(/^Condo/);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search listings' }), 'casa');
    expect(listNames()).toEqual(['Casa Amara House & Lot']);
    expect(libRow('Casa Amara House & Lot').textContent).toContain('Tagaytay · 320 sqm');
  });

  it('hides what can’t go in, and shows it greyed with why for a search, without an Add', async () => {
    render(<Harness />);
    expect(listNames()).not.toContain('Seaside Residences 2BR');
    expect(listNames()).not.toContain('Alabang Office 3F');
    // Started this week, so in the queue: it says so rather than hiding.
    expect(screen.getByRole('button', { name: 'Verdant Hills Lot 7, in the queue' })).toBeTruthy();
    // No Unavailable filter any more (by request, 4 Dec): a search shows them.
    await openType();
    expect(within(screen.getByRole('group', { name: 'Show only' })).queryByRole('checkbox', { name: /^Unavailable/ })).toBeNull();

    const search = screen.getByRole('searchbox', { name: 'Search listings' });
    const off = (name: string) => {
      expect(removeButton(name)).toBeNull();
      expect(screen.queryByRole('button', { name: `Add ${name}` })).toBeNull();
      expect(libRow(name).classList.contains('lib-row--off')).toBe(true);
    };
    await userEvent.type(search, 'office');
    // Held by another agent: their name after the listing's.
    expect(libRow('BGC Office 18F').querySelector('.lib-row__holder')?.textContent).toContain('Mika');
    expect(libRow('Alabang Office 3F').querySelector('.lib-row__holder')?.textContent).toContain('Dana');
    off('BGC Office 18F');
    off('Alabang Office 3F');

    await userEvent.clear(search);
    await userEvent.type(search, 'seaside');
    expect(libRow('Seaside Residences 2BR').querySelector('.lib-row__holder')?.textContent).toContain('Mika');
    off('Seaside Residences 2BR');

    await userEvent.clear(search);
    await userEvent.type(search, 'retail');
    expect(libRow('Kapitolyo Retail').textContent).toContain('Sold');
    expect(libRow('Makati Retail').textContent).toContain('No separator');
    off('Kapitolyo Retail');
    off('Makati Retail');
  });
});

describe('Assign, quick fill', () => {
  it('offers the week’s target, from the chosen category, tinted, with Undo', async () => {
    render(<Harness settings={{ cooldownDays: 7, repostDueDays: 14, perWeek: 2 }} />);
    await pickType(/^Warehouse/);
    await userEvent.click(screen.getByRole('button', { name: 'Add 26 from Warehouse' }));

    // A week's 20 asked for: every free warehouse goes in, and it says that is all.
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22', 'Meycauayan Warehouse B', 'Calamba Warehouse C', 'Valenzuela Warehouse A']);
    expect(document.querySelectorAll('.queue-row--preview')).toHaveLength(3);
    expect(screen.getByText("Added 3 from Warehouse. That's all that's free.")).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);
  });

  it('fills the queue up to 30, with no number to change (1.1.10)', () => {
    render(<Harness />);
    // 4 queued, posted ones too: Add puts in the 26 left. It reads just "Add".
    const add = screen.getByRole('button', { name: 'Add 26' });
    expect(add.textContent).toBe('Add');
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fewer' })).toBeNull();
  });

  it('says Full at 30, and adds nothing more', async () => {
    const onFill = vi.fn();
    render(<QuickFill count={0} scope="All" onFill={onFill} disabled={false} />);
    const full = screen.getByRole('button', { name: 'Queue full, 30' });
    expect(full.textContent).toBe('Full');
    expect(full.hasAttribute('disabled')).toBe(true);
    await userEvent.click(full);
    expect(onFill).not.toHaveBeenCalled();
  });

  it('never adds a held, sold or cooling listing, and says when it ran out', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add 26' }));
    const names = queueNames();
    expect(names).toEqual(expect.arrayContaining(['Casa Amara House & Lot', 'Meycauayan Warehouse B', 'Valenzuela Warehouse A', 'Calamba Warehouse C']));
    for (const no of ['Seaside Residences 2BR', 'BGC Office 18F', 'Verdant Hills Lot 7', 'Kapitolyo Retail', 'Makati Retail', 'Alabang Office 3F']) {
      expect(names).not.toContain(no);
    }
    expect(screen.getByText("Added 4. That's all that's free.")).toBeTruthy();
  });

  it('an empty week says so, and offers the fill', async () => {
    render(<Harness week={NEXT_WEEK} />);
    expect(screen.getByText('Nothing queued.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add 30' }));
    expect(queueNames().length).toBeGreaterThan(0);
  });
});

describe('Assign, the week’s queue by status', () => {
  it('groups it as Not shared, Pending and Posted, with a link to each post, and no Missed while the week runs', () => {
    render(<Harness onOpenLink={vi.fn()} />);
    expect(groupNames('Not shared')).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);
    expect(groupNames('Pending')).toEqual(['Verdant Hills Lot 7']);
    expect(groupNames('Posted')).toEqual(['Ortigas Office 9F']);
    expect(screen.queryByRole('region', { name: 'Missed' })).toBeNull();
    const open = within(screen.getByRole('region', { name: 'Posted' })).getByRole('link', { name: 'Open the post of Ortigas Office 9F' });
    expect(open.getAttribute('href')).toBe(link(9));
    // Only what isn't shared yet can be moved or removed.
    expect(removeButton('Ortigas Office 9F')).toBeNull();
    expect(removeButton('Verdant Hills Lot 7')).toBeNull();
    expect(removeButton('Sta. Rosa Lot 22')).toBeTruthy();
  });

  it('opens a post through the app', async () => {
    const onOpenLink = vi.fn();
    render(<Harness onOpenLink={onOpenLink} />);
    await userEvent.click(screen.getByRole('link', { name: 'Open the post of Ortigas Office 9F' }));
    expect(onOpenLink).toHaveBeenCalledWith(link(9));
  });

  it('shows a week that is over read only: what was posted and what was missed', () => {
    render(<Harness week={LAST_WEEK} />);
    expect(document.querySelector('.assign-review__sum')?.textContent).toBe('1 posted · 2 missed');
    expect(groupNames('Missed')).toEqual(['Meycauayan Warehouse B', 'Calamba Warehouse C']);
    expect(groupNames('Posted')).toEqual(['Valenzuela Warehouse A']);
    expect(screen.queryByRole('region', { name: 'Not shared' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByRole('searchbox', { name: 'Search listings' })).toBeNull();
    // A past week from Review is neither This week nor Next week.
    expect(weekRadio(/^This week/).checked).toBe(false);
    expect(weekRadio(/^Next week/).checked).toBe(false);
  });

  it('Requeue puts what was missed in next week’s queue, which then saves itself', async () => {
    const onSaveSpy = vi.fn();
    const onWeekChange = vi.fn();
    render(<Harness week={LAST_WEEK} onSaveSpy={onSaveSpy} onWeekChange={onWeekChange} />);
    await userEvent.click(screen.getByRole('button', { name: `Requeue ${JAN}'s 2 missed listings` }));
    // This week's queue runs to Friday: next week's starts on Monday.
    expect(onWeekChange).toHaveBeenCalledWith(NEXT_WEEK);
    expect(weekRadio(/^Next week/).checked).toBe(true);
    await waitFor(() => expect(document.querySelector('.assign-fill')?.textContent).toContain('Requeued 2 from Oct 19–23.'));
    expect(queueNames()).toEqual(['Meycauayan Warehouse B', 'Calamba Warehouse C']);
    expect(document.querySelectorAll('.queue-row--preview')).toHaveLength(2);

    // No Save button: it saves itself shortly after the change.
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
    await waitFor(() => expect(onSaveSpy).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const save = onSaveSpy.mock.calls[0]?.[0] as QueueSave;
    expect(save.week).toBe(NEXT_WEEK);
    expect(save.when).toEqual({ start: NEXT_WEEK, due: '2026-11-06' });
    expect(save.items.map((i) => i.propertyName)).toEqual(expect.arrayContaining(['Meycauayan Warehouse B', 'Calamba Warehouse C']));
  });
});

describe('Assign, the queue length', () => {
  it('starts a new queue for one week, with no length to choose (1.1.10)', async () => {
    const onSaveSpy = vi.fn();
    render(<Harness week={NEXT_WEEK} onSaveSpy={onSaveSpy} settings={{ cooldownDays: 7, repostDueDays: 14, perWeek: 30, queueWeeks: 3 }} />);
    expect(screen.queryByRole('button', { name: /^2 weeks/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add Casa Amara House & Lot' }));
    await waitFor(() => expect(onSaveSpy).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const save = onSaveSpy.mock.calls[0]?.[0] as QueueSave;
    expect(save).toMatchObject({ week: NEXT_WEEK, assignedTo: JAN, when: { start: NEXT_WEEK, due: '2026-11-06' } });
  });
});

describe('Assign, saving on its own', () => {
  it('marks the rows a held refusal names, keeps the rest, and removes them on request', async () => {
    const refusal = Object.assign(new UserFacingError('Casa Amara House & Lot is with Bea.'), {
      held: [{ propertyName: 'Casa Amara House & Lot', propertyId: 'f3', heldBy: BEA, date: WEEK }],
    });
    const onSave = vi.fn().mockRejectedValue(refusal);
    render(<Harness onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add Casa Amara House & Lot' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add Meycauayan Warehouse B' }));

    await screen.findByText('One listing is held by someone else. Remove it, then save again.', undefined, { timeout: 3000 });
    const refused = document.querySelector('.queue-row--refused')!;
    expect(refused.textContent).toContain('Casa Amara House & Lot');
    expect(refused.textContent).toContain('With Bea, Oct 26–30');
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22', 'Casa Amara House & Lot', 'Meycauayan Warehouse B']);

    await userEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22', 'Meycauayan Warehouse B']);
  });

  it('saves the week’s queue in its new order, keeping what was started, 800 ms after the change', async () => {
    fakeClock();
    const onSaveSpy = vi.fn();
    render(<Harness onSaveSpy={onSaveSpy} />);
    // Saved: a tick beside the Queue title.
    expect(document.querySelector('.assign-queue__saved')).toBeTruthy();
    removeButton('Sta. Rosa Lot 22')!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp', altKey: true });
    expect(queueNames()).toEqual(['Sta. Rosa Lot 22', 'Verdant Hills Lot 12']);
    // Changed, not saved yet: no tick.
    expect(document.querySelector('.assign-queue__saved')).toBeNull();
    await tick(AUTOSAVE_MS - 100);
    expect(onSaveSpy).not.toHaveBeenCalled();

    await tick(100);
    expect(onSaveSpy).toHaveBeenCalledTimes(1);
    const save = onSaveSpy.mock.calls[0]?.[0] as QueueSave;
    expect(save.week).toBe(WEEK);
    expect(save.assignedTo).toBe(JAN);
    expect(save.items.map((i) => [i.propertyName, i.status])).toEqual([
      ['Verdant Hills Lot 7', 'Pending'],
      ['Sta. Rosa Lot 22', 'Not Shared'],
      ['Verdant Hills Lot 12', 'Not Shared'],
      ['Ortigas Office 9F', 'Posted'],
    ]);
    await act(async () => undefined);
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(document.querySelector('.assign-queue__saved')).toBeTruthy();
    // Once: nothing more to save.
    await tick(AUTOSAVE_MS * 2);
    expect(onSaveSpy).toHaveBeenCalledTimes(1);
  });
});

describe('Assign, saving', () => {
  it('turns a circle beside the Queue title while the queue saves, then shows the check', async () => {
    fakeClock();
    let finish: () => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<Harness onSave={onSave} />);
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
    removeButton('Sta. Rosa Lot 22')!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp', altKey: true });
    // Changed, not saving yet: neither.
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
    expect(document.querySelector('.assign-queue__saved')).toBeNull();

    await tick(AUTOSAVE_MS);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.assign-queue__title .assign-queue__saving .spinner')).toBeTruthy();
    expect(document.querySelector('.assign-queue__saved')).toBeNull();
    expect(screen.getByText('Saving…')).toBeTruthy();

    await act(async () => finish());
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
    expect(document.querySelector('.assign-queue__saved')).toBeTruthy();
  });

  it('stops the circle when the save fails', async () => {
    fakeClock();
    let fail: (e: Error) => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((_, reject) => { fail = reject; }));
    render(<Harness onSave={onSave} />);
    removeButton('Sta. Rosa Lot 22')!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp', altKey: true });
    await tick(AUTOSAVE_MS);
    expect(document.querySelector('.assign-queue__saving')).toBeTruthy();

    await act(async () => fail(new Error('offline')));
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
    expect(document.querySelector('.assign-queue__saved')).toBeNull();
    expect(screen.getByText("The queue wasn't saved")).toBeTruthy();
  });

  it("doesn't turn the circle on the next queue opened while one is still saving", async () => {
    fakeClock();
    let finish: () => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<Harness onSave={onSave} />);
    press(removeButton('Sta. Rosa Lot 22')!);
    await tick(AUTOSAVE_MS);
    expect(document.querySelector('.assign-queue__saving')).toBeTruthy();

    press(weekRadio(/^Next week/));
    press(screen.getByRole('button', { name: 'Discard' }));
    expect(queueNames()).toEqual([]);
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
    expect(screen.queryByText('Saving…')).toBeNull();
    await act(async () => finish());
    expect(document.querySelector('.assign-queue__saving')).toBeNull();
  });
});

describe('Assign, reordering and leaving', () => {
  it('reorders from the keyboard, Alt+Up and Alt+Down from a row, keeping the focus on its ✕', async () => {
    render(<Harness />);
    // The ▲▼ arrows are gone (by request, 4 Dec).
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
    removeButton('Verdant Hills Lot 12')!.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(queueNames()).toEqual(['Sta. Rosa Lot 22', 'Verdant Hills Lot 12']);
    expect(document.activeElement).toBe(removeButton('Verdant Hills Lot 12'));

    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);

    // Already first: nothing moves.
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);
    expect(screen.getByText('Verdant Hills Lot 12 is already first.')).toBeTruthy();
  });

  it('drags a row to a new place with the pointer, and Escape puts it back', () => {
    render(<Harness />);
    const rowOf = (name: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('.assign-queue > li')).find((li) => li.querySelector('.queue-row__name')?.textContent === name)!;
    // jsdom lays nothing out (every row at 0): a pointer above the list lands first.
    const grab = () => {
      fireEvent.pointerDown(rowOf('Sta. Rosa Lot 22'), { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 10, clientY: -20 });
    };
    grab();
    // The row lifts: a solid copy follows the pointer.
    expect(document.querySelector('.queue-row--ghost')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('.queue-row--ghost')).toBeNull();
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);

    grab();
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(document.querySelector('.queue-row--ghost')).toBeNull();
    expect(queueNames()).toEqual(['Sta. Rosa Lot 22', 'Verdant Hills Lot 12']);
  });

  it('asks before throwing away unsaved changes when closing the queue, and keeps them on request', async () => {
    fakeClock();
    const onInternChange = vi.fn();
    render(<Harness onInternChange={onInternChange} />);
    press(removeButton('Sta. Rosa Lot 22')!);
    expect(queueNames()).toEqual(['Verdant Hills Lot 12']);

    // Before it has saved itself.
    const back = closeQueue();
    press(back);
    expect(onInternChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Unsaved changes');
    const keep = screen.getByRole('button', { name: 'Keep editing' });
    expect(document.activeElement).toBe(keep);

    press(keep);
    expect(onInternChange).not.toHaveBeenCalled();
    expect(queueNames()).toEqual(['Verdant Hills Lot 12']);
    expect(document.activeElement).toBe(back);

    press(back);
    press(screen.getByRole('button', { name: 'Discard' }));
    expect(onInternChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('list', { name: 'Agents' })).toBeTruthy();
  });

  it('asks before switching week too, and moves on once discarded', async () => {
    fakeClock();
    const onWeekChange = vi.fn();
    render(<Harness onWeekChange={onWeekChange} />);
    press(removeButton('Sta. Rosa Lot 22')!);
    press(weekRadio(/^Next week/));
    expect(onWeekChange).not.toHaveBeenCalled();
    press(screen.getByRole('button', { name: 'Discard' }));
    expect(onWeekChange).toHaveBeenCalledWith(NEXT_WEEK);
    expect(queueNames()).toEqual([]);
    expect(screen.getByText('Nothing queued.')).toBeTruthy();
  });

  it('tells the shell when there are unsaved changes, so it can guard leaving, until they save themselves', async () => {
    fakeClock();
    const onDirtyChange = vi.fn();
    const { unmount } = render(<Harness onDirtyChange={onDirtyChange} />);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    press(removeButton('Sta. Rosa Lot 22')!);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await tick(AUTOSAVE_MS);
    await act(async () => undefined);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    press(removeButton('Verdant Hills Lot 12')!);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    act(() => unmount());
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});

describe('Assign, the queue: its count, and Clear all', () => {
  it('heads the queue with its count of 30 and Clear all, above the rows, with no Save button', () => {
    render(<Harness />);
    const actions = document.querySelector('.assign-queue__actions') as HTMLElement;
    const rows = document.querySelector('.assign-queue__body') as HTMLElement;
    // 4 in the queue, posted and pending too.
    expect(actions.querySelector('.assign-meter__n')?.textContent).toContain('4 / 30');
    expect(within(actions).getByRole('button', { name: 'Clear all' })).toBeTruthy();
    expect(actions.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('clears what is not shared yet, keeps what is, and Undo puts it back; the note leaves on its own', async () => {
    fakeClock();
    const onDirtyChange = vi.fn();
    const onSaveSpy = vi.fn();
    render(<Harness onDirtyChange={onDirtyChange} onSaveSpy={onSaveSpy} />);
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);

    press(screen.getByRole('button', { name: 'Clear all' }));
    expect(queueNames()).toEqual([]);
    expect(document.querySelector('.assign-fill')?.textContent).toContain('Cleared 2 listings. 2 already shared stay.');
    expect(groupNames('Pending')).toEqual(['Verdant Hills Lot 7']);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect((screen.getByRole('button', { name: 'Clear all' }) as HTMLButtonElement).disabled).toBe(true);

    press(screen.getByRole('button', { name: 'Undo' }));
    expect(queueNames()).toEqual(['Verdant Hills Lot 12', 'Sta. Rosa Lot 22']);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(onSaveSpy).not.toHaveBeenCalled();

    press(screen.getByRole('button', { name: 'Clear all' }));
    await tick(AUTOSAVE_MS);
    const save = onSaveSpy.mock.calls[0]?.[0] as QueueSave;
    expect(save.items.map((i) => i.propertyName)).toEqual(['Verdant Hills Lot 7', 'Ortigas Office 9F']);

    // "Cleared …" and its Undo go away on their own a few seconds later.
    await tick(6000);
    expect(document.querySelector('.assign-fill')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('Assign, step one: who has a queue, and who did not finish one', () => {
  it('tells a card with a queue from one without, and can show those without first', async () => {
    render(<Harness intern={null} />);
    const card = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
    expect(card(JAN).className).toContain('assign-pick__card--assigned');
    expect(card(JAN).textContent).toContain('/ 20');
    // The due date sits once in the header, not on every card (by request, 3 Dec).
    expect(card(JAN).textContent).not.toContain('Due');
    expect(card(BEA).className).toContain('assign-pick__card--none');
    expect(card(BEA).textContent).toContain('No queue');
    // No bar or count on a card with no queue and no posts: faint empty slots instead.
    expect(card(BEA).querySelector('.pill, .assign-pick__bar')).toBeNull();
    expect(card(BEA).querySelector('.assign-pick__ghost')).toBeTruthy();

    // The arrow beside Agents puts the No queue cards first (it replaced the Show filter).
    const order = screen.getByRole('button', { name: 'Show No queue first' });
    await userEvent.click(order);
    expect(cardNames()).toEqual([BEA, JAN, MIKA, DANA]);
    expect(screen.getByRole('button', { name: 'No queue first: show them last' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('reminds the admin of a queue whose deadline passed with listings left, and Review opens it', async () => {
    const onInternChange = vi.fn();
    render(<Harness intern={null} onInternChange={onInternChange} />);
    // Jan's last week: one posted, two missed, due Fri Oct 23.
    const notice = screen.getByText("A queue wasn't finished").closest('.notice') as HTMLElement;
    expect(notice.textContent).toContain('Jan Dela Cruz missed 2 of 3, due Fri Oct 23');
    await userEvent.click(within(notice).getByRole('button', { name: "Review Jan Dela Cruz's missed listings" }));
    expect(onInternChange).toHaveBeenCalledWith(JAN);
    expect(document.querySelector('.assign-review__sum')?.textContent).toBe('1 posted · 2 missed');
    expect(screen.getByRole('button', { name: `Requeue ${JAN}'s 2 missed listings` })).toBeTruthy();
  });

  it('clears a queue from its card, after asking: what is not shared goes, what is posted or pending stays', async () => {
    const onSaveSpy = vi.fn();
    render(<Harness intern={null} onSaveSpy={onSaveSpy} />);
    // Bea has no queue, Dana's is all posted: nothing to clear on theirs.
    expect(screen.queryByRole('button', { name: `Clear ${BEA}'s queue` })).toBeNull();
    expect(screen.queryByRole('button', { name: `Clear ${DANA}'s queue` })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: `Clear ${JAN}'s queue` }));
    const dialog = screen.getByRole('dialog', { name: "Clear Jan's queue?" });
    expect(dialog.textContent).toContain('2 listings not shared yet will be taken out');
    expect(dialog.textContent).toContain('2 listings already posted or pending stay.');
    // Focus starts on Cancel, and Cancel saves nothing.
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onSaveSpy).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: `Clear ${JAN}'s queue` }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear 2' }));
    await waitFor(() => expect(onSaveSpy).toHaveBeenCalledTimes(1));
    const save = onSaveSpy.mock.calls[0]![0] as QueueSave;
    expect(save).toMatchObject({ week: WEEK, assignedTo: JAN, when: { start: WEEK, due: '2026-10-30' } });
    expect(save.items.map((i) => `${i.propertyName}:${i.status}`)).toEqual(['Verdant Hills Lot 7:Pending', 'Ortigas Office 9F:Posted']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says nothing once a week has gone by since the deadline', () => {
    render(<Harness intern={null} today="2026-11-09" week="2026-11-09" />);
    expect(screen.queryByText(/wasn't finished|weren't finished/)).toBeNull();
  });
});

describe('Assign, highlighted listings (1.1.6)', () => {
  const highlight = (propertyId: string, property: string, note = '') => ({ propertyId, property, note, by: 'Maria Santos', at: '2026-10-28 09:00' });

  it('Add gives the highlighted ones first, even one in its cooldown', async () => {
    // In a router: step one, with its highlighted list's links, stays drawn under the queue (by request, 7 Dec).
    render(
      <MemoryRouter future={routerFuture}>
        <Harness
          intern={DANA}
          settings={{ cooldownDays: 7, repostDueDays: 14, perWeek: 2 }}
          // Casa Amara was posted yesterday: in its cooldown.
          posts={[...POSTS, post('2026-10-27', 'Casa Amara House & Lot', 'f3', 'Posted', 33)]}
          highlights={[highlight('f3', 'Casa Amara House & Lot'), highlight('w2', 'Meycauayan Warehouse B')]}
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: /^Add \d+$/ }));
    const added = Array.from(document.querySelectorAll('.queue-row--preview .queue-row__name')).map((n) => n.textContent);
    expect(added.slice(0, 2).sort()).toEqual(['Casa Amara House & Lot', 'Meycauayan Warehouse B']);
  });

  it('lists them on step one, with Remove', async () => {
    const onRemoveHighlight = vi.fn(async () => undefined);
    render(
      <MemoryRouter future={routerFuture}>
        <Harness intern={null} highlights={[highlight('f3', 'Casa Amara House & Lot', 'Owner wants it out')]} onRemoveHighlight={onRemoveHighlight} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('region', { name: 'Highlighted listing' });
    expect(within(list).getByRole('link', { name: 'Casa Amara House & Lot' })).toBeTruthy();
    expect(within(list).getByText('Owner wants it out')).toBeTruthy();
    await userEvent.click(within(list).getByRole('button', { name: 'Remove the highlight on Casa Amara House & Lot' }));
    expect(onRemoveHighlight).toHaveBeenCalledWith(expect.objectContaining({ propertyId: 'f3' }));
  });

  it('shows nothing when there are none', () => {
    render(<Harness intern={null} highlights={[]} />);
    expect(screen.queryByRole('region', { name: /highlighted/i })).toBeNull();
  });
});
