// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, PostLogEntry } from '@/core/types';
import type { DirectoryRow, TeamMember } from '@/core/summary';
import { TrackerScreen, type TrackerScreenProps } from './index';

/** Wed Nov 4, 2026: the week of Nov 2–6, three weekdays in. */
const TODAY = '2026-11-04';
const WEEK = '2026-11-02';

const NO_SEPARATOR = 'No separator line — the whole document is treated as postable. Check it.';

function listing(id: string, name: string, issues = '', docId?: string): DirectoryRow {
  return {
    id,
    name,
    category: 'WAREHOUSE',
    listingType: 'FOR LEASE/ FOR RENT',
    subCategory: '',
    photoCount: 4,
    hasIssues: issues !== '',
    ...(issues ? { issues } : {}),
    ...(docId ? { docId } : {}),
  };
}

const LIBRARY = [
  listing('a', 'Calamba Warehouse 3'),
  listing('b', 'Pampanga Logistics Hub 9', NO_SEPARATOR, 'docPampanga'),
  listing('c', 'Taguig FTI Warehouse 12', 'No photos', 'docTaguig'),
  listing('d', 'Bulacan Warehouse 5', `${NO_SEPARATOR} · No photos`),
  listing('e', 'Cavite Warehouse 2', 'No document'),
];

const post = (title: string, time: string, by: string, status: 'Posted' | 'Pending' = 'Posted', date = TODAY): PostLogEntry => ({
  date,
  time,
  type: 'Warehouse',
  title,
  status,
  fbAccount: 'APG Main',
  postLink: `https://www.facebook.com/groups/x/posts/${title.length}${time.replace(':', '')}/`,
  postedBy: by,
  propertyId: '',
});

const TEAM: TeamMember[] = [
  { name: 'Jan Dela Cruz', role: 'Intern' },
  { name: 'Mika Reyes', role: 'Intern' },
  { name: 'Maria Santos', role: 'Admin' },
];

const queued = (who: string, n: number, status: Assignment['status'] = 'Not Shared'): Assignment[] =>
  Array.from({ length: n }, (_, i) => ({ date: WEEK, week: WEEK, assignedTo: who, propertyName: `${who} ${status} ${i}`, propertyId: '', status }));

// Jan has posted 1 of 10 by Wednesday: behind. Mika 6 of 10: on track.
const ASSIGNMENTS = [...queued('Jan Dela Cruz', 1, 'Posted'), ...queued('Jan Dela Cruz', 9), ...queued('Mika Reyes', 6, 'Posted'), ...queued('Mika Reyes', 4)];

const POSTS: PostLogEntry[] = [
  post('Old listing', '09:00', 'Jan Dela Cruz', 'Posted', '2026-11-02'),
  post('Older pending', '09:30', 'Mika Reyes', 'Pending', '2026-11-03'),
  ...Array.from({ length: 10 }, (_, i) =>
    post(`Listing ${i}`, `${String(8 + i).padStart(2, '0')}:15`, i % 3 === 0 ? 'Jan Dela Cruz' : 'Mika Reyes', i === 4 ? 'Pending' : 'Posted'),
  ),
];

function renderTracker(props: Partial<TrackerScreenProps> = {}) {
  const callbacks = { onOpenLink: vi.fn(), onOpenInterns: vi.fn(), onOpenRecords: vi.fn(), onOpenSettings: vi.fn() };
  render(
    <TrackerScreen
      today={TODAY}
      posts={POSTS}
      assignments={ASSIGNMENTS}
      properties={LIBRARY}
      team={TEAM}
      internsHref="#/interns"
      recordsHref="#/records?period=custom&from=2026-11-04&to=2026-11-04"
      settingsHref="#/settings?tab=listings"
      {...callbacks}
      {...props}
    />,
  );
  return callbacks;
}

const tile = (label: string) => screen.getByText(label, { selector: '.tracker-tile__label' }).closest('.tracker-tile')!;

afterEach(cleanup);

describe('TrackerScreen', () => {
  it('has a heading, the date with Today beside it, and a clock: always today (1.1.10)', () => {
    const now = () => Date.UTC(2026, 10, 4, 7, 5, 9); // 3:05:09 PM in Manila
    render(<TrackerScreen today={TODAY} posts={[]} assignments={[]} properties={[]} onRefresh={vi.fn()} updatedAt="10:42" now={now} />);
    const header = document.querySelector('.tracker__header')!;
    expect(within(header as HTMLElement).getByRole('heading', { level: 1 }).textContent).toBe('Tracker');
    expect(header.querySelector('.tracker-today')!.textContent).toBe('Wed Nov 4, 2026Today');
    expect(header.querySelector('.tracker__date')!.textContent).toBe('Wed Nov 4, 2026');
    expect(header.querySelector('.tracker-clock')!.textContent).toBe('3:05:09 PM');
    // Refresh is the title bar's now, not the header's.
    expect(within(header as HTMLElement).queryByRole('button', { name: 'Refresh' })).toBeNull();
    expect(within(header as HTMLElement).queryByRole('group', { name: 'Day shown' })).toBeNull();
  });

  it('counts posted, pending, completed and files to fix, each with View', () => {
    renderTracker();
    const tiles = screen.getByRole('list', { name: 'Today in numbers' });
    expect(Array.from(tiles.querySelectorAll('.tracker-tile__label')).map((l) => l.textContent)).toEqual(['Posted', 'Pending', 'Completed', 'Files to fix']);
    // Today: 9 posted, 1 pending; Jan (4) and Mika (6) both met the goal of 4; 4 listings to fix (one has two problems).
    expect(tile('Posted').querySelector('.tracker-tile__value')!.textContent).toBe('9');
    expect(tile('Pending').querySelector('.tracker-tile__value')!.textContent).toBe('1');
    expect(tile('Completed').querySelector('.tracker-tile__value')!.textContent).toBe('2 / 2');
    expect(tile('Files to fix').querySelector('.tracker-tile__value')!.textContent).toBe('4');
    // The two cards (the posts' scrolling box is a region of its own, inside the second).
    expect(screen.getAllByRole('region').filter((r) => r.classList.contains('card')).map((r) => r.querySelector('.card__title')?.textContent)).toEqual(['Progress', "Today's posts"]);

    cleanup();
    render(<TrackerScreen today={TODAY} posts={[]} assignments={[]} properties={[listing('a', 'A')]} />);
    expect(screen.getByText('No posts yet today.')).toBeTruthy();
  });

  it("lists every one of today's posts newest first, under labelled columns, in a box that scrolls", async () => {
    const { onOpenLink } = renderTracker();
    const card = screen.getByRole('region', { name: "Today's posts" });
    // The labels drawn above the box are hidden from screen readers: they get the rows' own, once.
    expect(within(card).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Time', 'Listing', 'Agent', 'Broker account', 'Status and post']);
    expect(within(card).getByRole('region', { name: "Today's posts, scrolls" })).toBeTruthy();
    const rows = within(card).getAllByRole('row').slice(1);
    // All ten of today's; yesterday's are not today's.
    expect(rows).toHaveLength(10);
    expect(Array.from(rows[0]!.querySelectorAll('td')).map((td) => td.textContent)).toEqual(['5:15 PM', 'Listing 9', 'Jan Dela Cruz', 'APG Main', 'Posted']);
    await userEvent.click(within(rows[0]!).getByRole('button', { name: 'Open the post of Listing 9' }));
    expect(onOpenLink).toHaveBeenCalledWith('https://www.facebook.com/groups/x/posts/91715/');

    // No link to Records on the card: every post is in the box.
    expect(within(card).queryByRole('link')).toBeNull();
  });

  it("Pending's and Posted's View show only those of today's posts, until Show all", async () => {
    renderTracker();
    await userEvent.click(screen.getByRole('button', { name: "View today's pending posts" }));
    const card = screen.getByRole('region', { name: "Today's posts" });
    const rows = within(card).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('.day-posts__listing')!.textContent)).toEqual(['Listing 4']);
    // Filtered: Show all on the card's head says so, and goes back.
    expect(within(card).getByRole('button', { name: 'Show all' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: "View today's posted posts" }));
    // Every posted one, not only five.
    expect(within(card).getAllByRole('row').slice(1)).toHaveLength(9);

    await userEvent.click(within(card).getByRole('button', { name: 'Show all' }));
    expect(within(card).getAllByRole('row').slice(1)).toHaveLength(10);
    expect(within(card).queryByRole('button', { name: 'Show all' })).toBeNull();
  });

  it("shows every active agent's progress to the goal of 4, the furthest first, and links to the week", async () => {
    const { onOpenInterns } = renderTracker({ team: [...TEAM, { name: 'Lea Cruz', role: 'Intern' }] });
    const card = screen.getByRole('region', { name: 'Progress' });
    // Today: Jan 4, Mika 6 (one pending), Lea none. Maria is an admin: not held to it.
    expect(Array.from(card.querySelectorAll('.progress-row')).map((r) => r.textContent)).toEqual([
      'LCLea Cruz0/4Not started',
      'JDJan Dela Cruz4/4Done',
      'MRMika Reyes6/4Done',
    ]);
    expect(within(card).getByRole('progressbar', { name: 'Jan Dela Cruz, 4 of 4' }).getAttribute('aria-valuenow')).toBe('4');
    const link = within(card).getByRole('link', { name: "See the agents' week" });
    expect(link.getAttribute('href')).toBe('#/interns');
    await userEvent.click(link);
    expect(onOpenInterns).toHaveBeenCalled();

    // Past the cap of 6: said so.
    cleanup();
    const busy = Array.from({ length: 7 }, (_, i) => post(`Busy ${i}`, `${String(8 + i).padStart(2, '0')}:00`, 'Jan Dela Cruz'));
    renderTracker({ posts: busy });
    const jan = Array.from(screen.getByRole('region', { name: 'Progress' }).querySelectorAll('.progress-row')).find((r) => r.textContent!.includes('Jan'))!;
    // Past the cap of 6: its own colour, and said so.
    expect(jan.textContent).toBe('JDJan Dela Cruz7/4Over the cap');
    expect(jan.querySelector('.progress-row__dot--over')).not.toBeNull();
  });

  it("Completed's View lists who met today's goal, in an overlay that closes", async () => {
    renderTracker({ team: [...TEAM, { name: 'Lea Cruz', role: 'Intern' }] });
    await userEvent.click(screen.getByRole('button', { name: "View who completed today's goal" }));
    const dialog = screen.getByRole('dialog', { name: "Completed today's goal" });
    expect(dialog.querySelector('.tracker-dialog__lead')).toBeNull();
    // Jan (4) and Mika (6) met the goal of 4, most posts first; Lea, with none, didn't.
    expect(dialog.querySelector('.goal-done__total')!.textContent).toBe('2 of 3 agents');
    expect(Array.from(dialog.querySelectorAll('.goal-done__name')).map((n) => n.textContent)).toEqual(['Mika Reyes', 'Jan Dela Cruz']);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names those with a queue or a post today when the team is not known', () => {
    renderTracker({ team: undefined });
    const names = Array.from(screen.getByRole('region', { name: 'Progress' }).querySelectorAll('.progress-row__name')).map((n) => n.textContent);
    expect(names).toEqual(['Jan Dela Cruz', 'Mika Reyes']);
  });

  it('Files to fix opens the documents in an overlay: by issue, with dates, each doc or folder, and Settings', async () => {
    const dated = LIBRARY.map((l) => (l.id === 'b' ? { ...l, created: '2026-10-20' } : l.id === 'd' ? { ...l, created: '2026-11-01' } : l));
    const { onOpenLink, onOpenSettings } = renderTracker({ properties: dated });
    await userEvent.click(screen.getByRole('button', { name: 'View the files to fix' }));
    const dialog = screen.getByRole('dialog', { name: 'Files to fix' });
    expect(dialog.querySelector('.docs__note')!.textContent).toBe(
      'Fixed documents apply at once. Run Rebuild in Settings to refresh these counts. Newest listings first.',
    );

    // Only the kinds someone has, in order, with counts; the first is open.
    const toggles = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.docs-group__toggle'));
    expect(toggles.map((b) => b.textContent)).toEqual(['No separator· 2Shown to agents with a warning', 'No document· 1', 'No photos· 2']);
    expect(toggles.map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
    const separators = within(dialog).getByRole('list', { name: 'No separator' });
    // Newest first, each with when it was added.
    expect(within(separators).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Bulacan Warehouse 5Added Sun Nov 1, 2026Open folder',
      'Pampanga Logistics Hub 9Added Tue Oct 20, 2026Open doc',
    ]);
    await userEvent.click(within(separators).getByRole('button', { name: 'Open doc, Pampanga Logistics Hub 9' }));
    expect(onOpenLink).toHaveBeenLastCalledWith('https://docs.google.com/document/d/docPampanga/edit');
    await userEvent.click(within(separators).getByRole('button', { name: 'Open folder, Bulacan Warehouse 5' }));
    expect(onOpenLink).toHaveBeenLastCalledWith('https://drive.google.com/drive/folders/d');

    // Photos are fixed in the folder, even when the doc is known.
    await userEvent.click(toggles[2]!);
    const photos = within(dialog).getByRole('list', { name: 'No photos' });
    await userEvent.click(within(photos).getByRole('button', { name: 'Open folder, Taguig FTI Warehouse 12' }));
    expect(onOpenLink).toHaveBeenLastCalledWith('https://drive.google.com/drive/folders/c');

    // Settings goes to Settings → Listings, and the overlay closes.
    const settings = within(dialog).getByRole('link', { name: 'Settings' });
    expect(settings.getAttribute('href')).toBe('#/settings?tab=listings');
    await userEvent.click(settings);
    expect(onOpenSettings).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('counts the empty-above and unreadable kinds, and pages a long group ten at a time', async () => {
    const many = Array.from({ length: 14 }, (_, i) => listing(`s${i}`, `Separator ${String(i).padStart(2, '0')}`, NO_SEPARATOR, `doc${i}`));
    renderTracker({
      properties: [
        ...many,
        listing('x', 'Empty Lot', 'Document is empty above the separator', 'docEmpty'),
        listing('y', 'Word Lot', 'Could not read document: Word file — save it as a Google Doc'),
      ],
    });
    await userEvent.click(screen.getByRole('button', { name: 'View the files to fix' }));
    const dialog = screen.getByRole('dialog', { name: 'Files to fix' });
    const toggles = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.docs-group__toggle'));
    expect(toggles.map((b) => b.textContent)).toEqual(['No separator· 14Shown to agents with a warning', 'Empty above separator· 1', "Couldn't read· 1"]);
    const list = within(dialog).getByRole('list', { name: 'No separator' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    const pages = within(dialog).getByRole('navigation', { name: 'No separator, pages' });
    expect(pages.closest('.pagination')!.textContent).toContain('1–10 of 14');
    await userEvent.click(within(pages).getByRole('button', { name: 'Page 2' }));
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('.docs-item__name')!.textContent)).toEqual([
      'Separator 10',
      'Separator 11',
      'Separator 12',
      'Separator 13',
    ]);
    // A short group has no pages.
    await userEvent.click(toggles[1]!);
    expect(within(dialog).queryByRole('navigation', { name: 'Empty above separator, pages' })).toBeNull();
  });

  it('says so in one line when every document is OK', async () => {
    renderTracker({ properties: [listing('a', 'Calamba Warehouse 3'), { ...listing('z', 'Flag only'), hasIssues: true }] });
    expect(tile('Files to fix').querySelector('.tracker-tile__value')!.textContent).toBe('0');
    await userEvent.click(screen.getByRole('button', { name: 'View the files to fix' }));
    const dialog = screen.getByRole('dialog', { name: 'Files to fix' });
    expect(dialog.querySelector('.tracker-dialog__body')!.textContent).toBe('All documents OK');
  });
});
