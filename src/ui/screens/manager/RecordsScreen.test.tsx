// @vitest-environment jsdom
import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { customPeriod, presetPeriod, type Period } from '@/core/records';
import type { Assignment, PostLogEntry } from '@/core/types';
import { AppShell, routerFuture } from '../../App';
import { AppStateProvider } from '../../state/AppState';
import { admin, EXEC, fakeServer, intern, NOW, renderApp } from '../../state/testing';
import { postsCsv } from '@/core/records';
import { RecordsScreen, type RecordsScreenProps } from './RecordsScreen';

/** Wed Nov 4, 2026: the week of Nov 2–6, three weekdays in. */
const WED = '2026-11-04';
const THIS = '2026-11-02';
const LAST = '2026-10-26';

const post = (
  title: string,
  id: string,
  date: string,
  time: string,
  by: string,
  status: 'Posted' | 'Pending' = 'Posted',
  type = 'Commercial Space',
  fbAccount = 'APG Main',
): PostLogEntry => ({
  date,
  time,
  type,
  title,
  status,
  fbAccount,
  postLink: `https://www.facebook.com/groups/x/posts/${id}${time.replace(':', '')}/`,
  postedBy: by,
  propertyId: id,
});

const KAPITOLYO = 'Kapitolyo Ground Floor Retail, Pasig';

const POSTS: PostLogEntry[] = [
  post(KAPITOLYO, '1Kapitolyo', '2026-09-01', '09:00', 'Mika Reyes'),
  post('Old listing A', 'A', '2026-10-27', '10:00', 'Jan Dela Cruz'),
  post('Old listing D', 'D', '2026-10-27', '11:00', 'Mika Reyes'),
  post('Friday listing', 'F', '2026-10-30', '11:00', 'Jan Dela Cruz'),
  // This week: 6 posts, 1 pending, 3 interns, Tuesday the busiest with 3.
  post(KAPITOLYO, '1Kapitolyo', '2026-11-02', '10:15', 'Jan Dela Cruz'),
  post('Seaside Residences 2BR, Pasay', '1Seaside', '2026-11-02', '09:05', 'Mika Reyes', 'Posted', 'Condo / House and Lot', 'Mika Reyes APG'),
  post('BGC Uptown Office 18F, 240 sqm', '1BgcUptown', '2026-11-03', '08:40', 'Jan Dela Cruz', 'Pending', 'Office Space'),
  post('Valenzuela Warehouse 1,200 sqm', '1Valenzuela', '2026-11-03', '14:30', 'Jan Dela Cruz', 'Posted', 'Warehouse'),
  post('Verdant Hills Lot 12, Tagaytay', '1Verdant', '2026-11-03', '16:00', 'Bea Lim', 'Posted', 'Condo / House and Lot', 'Bea Lim Realty'),
  post('Meycauayan Warehouse 800 sqm', '1Meyc', '2026-11-04', '09:30', 'Mika Reyes', 'Posted', 'Warehouse', 'Mika Reyes APG'),
];

const queued = (who: string, week: string, name: string, id: string, status: Assignment['status'] = 'Not Shared'): Assignment => ({
  date: week,
  week,
  assignedTo: who,
  propertyName: name,
  propertyId: id,
  status,
});

const ASSIGNMENTS: Assignment[] = [
  // Last week: Jan got 1 of 3 done, so 2 missed; Mika 1 of 1.
  queued('Jan Dela Cruz', LAST, 'Old listing A', 'A', 'Posted'),
  queued('Jan Dela Cruz', LAST, 'Old listing B', 'B'),
  queued('Jan Dela Cruz', LAST, 'Old listing C', 'C'),
  queued('Mika Reyes', LAST, 'Old listing D', 'D', 'Posted'),
  // This week Kapitolyo is in Bea's queue.
  queued('Bea Lim', THIS, KAPITOLYO, '1Kapitolyo'),
];

/** The screen with its period kept in state, as the route keeps it in the link. */
function Harness(props: Partial<RecordsScreenProps> & { readonly start?: Period }) {
  const [period, setPeriod] = useState<Period>(props.start ?? presetPeriod('this-week', WED));
  return (
    <RecordsScreen
      posts={POSTS}
      assignments={ASSIGNMENTS}
      today={WED}
      interns={['Jan Dela Cruz', 'Mika Reyes', 'Bea Lim', 'Carlo Mendoza']}
      {...props}
      period={period}
      onPeriodChange={setPeriod}
    />
  );
}

const tile = (label: string) => screen.getByText(label, { selector: 'dt' }).closest('.records-tile')!;
/** The Posts tile's number, without the "n from queue" beside it. */
const posts = () => tile('Posts').querySelector('.records-tile__value')!.childNodes[0]!.textContent;
/** The full breakdown, by agent and by category: in an overlay, from the leaderboard's See all (by request, 7 Dec). */
async function openBreakdown(): Promise<HTMLElement> {
  await userEvent.click(within(screen.getByRole('region', { name: 'Leaderboard' })).getByRole('button', { name: /^See all/ }));
  return screen.getByRole('region', { name: 'Breakdown' });
}

describe('RecordsScreen', () => {
  it('sums up the period in four tiles, each against the same days of the period before', async () => {
    render(<Harness />);
    expect(Array.from(document.querySelectorAll('.records-tile dt')).map((dt) => dt.textContent)).toEqual(['Posts', 'Pending', 'Missed', 'Active agents']);
    // What it is compared with, said once under the header; each change says it too, to a screen reader.
    expect(document.querySelector('.records__versus')!.textContent).toBe('Compared with Oct 26–28');
    // Read out as label, number, change; the arrow is drawn, "Up" is said. Beside the posts, how many were from the poster's own queue.
    expect(tile('Posts').textContent).toBe('Posts6 0 from queue↑Up 4 vs Oct 26–28');
    expect(tile('Pending').textContent).toBe('Pending1↑Up 1 vs Oct 26–28');
    // No week of the period has ended yet: nothing can be missed, until its Friday.
    expect(tile('Missed').textContent).toBe('Missed–Nov 6');
    expect(tile('Active agents').textContent).toBe('Active agents3↑Up 1 vs Oct 26–28');
    expect(tile('Posts').querySelector('.records-tile__change--good')).toBeTruthy();
    // More pending is neither better nor worse.
    expect(tile('Pending').querySelector('.records-tile__change--same')).toBeTruthy();

    // Last week: what was missed, with nothing ended the week before to compare with; See all lists it.
    await userEvent.click(within(screen.getByRole('group', { name: 'Period' })).getByRole('button', { name: 'Week before' }));
    expect(tile('Missed').querySelector('.records-tile__value')!.childNodes[0]!.textContent).toBe('2');
    expect(tile('Missed').querySelector('.records-tile__change')!.textContent!.trim()).toBe('');
    expect(tile('Posts').textContent).toBe('Posts3 2 from queue↑Up 3 vs Oct 19–23');
    await userEvent.click(within(tile('Missed') as HTMLElement).getByRole('button', { name: 'See all' }));
    const missed = screen.getByRole('dialog', { name: 'Missed, Oct 26–30' });
    expect(missed.querySelector('.missed-list__meta')!.textContent).toBe('Queue Oct 26–30 · 2 missed of 3');
    expect(Array.from(missed.querySelectorAll('.missed-list__item')).map((li) => li.textContent)).toEqual(['Old listing B', 'Old listing C']);
  });

  it('steps the period with ‹ ›, and won’t step past today', async () => {
    render(<Harness />);
    const period = screen.getByRole('group', { name: 'Period' });
    const presets = screen.getByRole('group', { name: 'Period presets' });
    // This week and This month only (by request, 7 Dec): Last week is one step back.
    expect(within(presets).getAllByRole('button').map((b) => b.textContent)).toEqual(['This week', 'This month']);
    expect(within(period).getByText('Nov 2–6')).toBeTruthy();
    expect(within(period).getByRole('button', { name: 'Week after' }).hasAttribute('disabled')).toBe(true);
    expect(within(presets).getByRole('button', { name: 'This week' }).getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(within(period).getByRole('button', { name: 'Week before' }));
    expect(within(period).getByText('Oct 26–30')).toBeTruthy();
    expect(within(presets).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    await userEvent.click(within(period).getByRole('button', { name: 'Week before' }));
    expect(within(period).getByText('Oct 19–23')).toBeTruthy();
    await userEvent.click(within(period).getByRole('button', { name: 'Week after' }));
    await userEvent.click(within(period).getByRole('button', { name: 'Week after' }));
    expect(within(period).getByText('Nov 2–6')).toBeTruthy();

    await userEvent.click(within(presets).getByRole('button', { name: 'This month' }));
    expect(within(period).getByText('Nov 2026')).toBeTruthy();
    expect(within(period).getByRole('button', { name: 'Month after' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(within(period).getByRole('button', { name: 'Month before' }));
    expect(within(period).getByText('Oct 2026')).toBeTruthy();
    expect(posts()).toBe('3');
  });

  it('keeps a custom period’s two dates, in either order', () => {
    render(<Harness start={customPeriod('2026-11-02', '2026-11-04')} />);
    const period = screen.getByRole('group', { name: 'Period' });
    const presets = screen.getByRole('group', { name: 'Period presets' });
    expect(within(period).getByText('Nov 2–4')).toBeTruthy();
    expect(within(presets).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    fireEvent.change(within(presets).getByLabelText('From'), { target: { value: '2026-11-03' } });
    expect(within(period).getByText('Nov 3–4')).toBeTruthy();
    expect(posts()).toBe('4');
  });

  it('has no list of posts, no FB account tab and no history panel: the overview only', async () => {
    render(<Harness />);
    expect(screen.queryByRole('region', { name: 'Posts' })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'By FB account' })).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('button', { name: KAPITOLYO })).toBeNull();
    // The leaderboard in place of the breakdown, which opens over the page (by request, 7 Dec).
    expect(screen.queryByRole('region', { name: 'Breakdown' })).toBeNull();
    const board = screen.getByRole('region', { name: 'Leaderboard' });
    expect(Array.from(within(board).getByRole('list', { name: 'Top three' }).querySelectorAll('.podium__name')).map((n) => n.textContent)).toEqual([
      'Jan Dela Cruz',
      'Mika Reyes',
      'Bea Lim',
    ]);
    const breakdown = await openBreakdown();
    expect(screen.getByRole('dialog', { name: 'Breakdown, Nov 2–6' })).toBeTruthy();
    expect(within(breakdown).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Agent', 'Category']);
  });

  it('shows a bar’s numbers on hover or focus, and a bar does nothing else', async () => {
    render(<Harness />);
    const chart = screen.getByRole('group', { name: 'Posts by day' });
    // Days still to come have no bar.
    const bars = within(chart).getAllByRole('img');
    expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Mon Nov 2: 2 posted, 0 pending',
      'Tue Nov 3: 2 posted, 1 pending',
      'Wed Nov 4: 1 posted, 0 pending',
    ]);
    expect(within(chart).queryAllByRole('button')).toHaveLength(0);
    // One tab stop, the latest day.
    expect(bars.map((b) => b.tabIndex)).toEqual([-1, -1, 0]);

    await userEvent.hover(bars[1]!);
    expect(document.querySelector('.rchart__tip')!.textContent).toBe('Tue Nov 32 Posted1 Pending');
    await userEvent.click(bars[1]!);
    expect(posts()).toBe('6');
    await userEvent.unhover(bars[1]!);
    expect(document.querySelector('.rchart__tip')).toBeNull();

    // The arrow keys move along the bars.
    bars[2]!.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(bars[1]);
    expect(document.querySelector('.rchart__tip')!.textContent).toContain('Tue Nov 3');
  });

  it('breaks the period down by agent and by category; an agent opens their week on Agents', async () => {
    const onOpenIntern = vi.fn();
    render(<Harness internsHref={(week) => `#/interns?week=${week}`} onOpenIntern={onOpenIntern} />);
    const breakdown = await openBreakdown();
    expect(within(breakdown).getByRole('tab', { name: 'Agent' }).getAttribute('aria-selected')).toBe('true');
    const internRows = within(breakdown)
      .getAllByRole('row')
      .slice(1)
      .map((r) => Array.from(r.querySelectorAll('th, td')).map((c) => c.textContent));
    // Most posts first; an active agent who posted nothing still has a row. Queue: done of the queue's size.
    expect(internRows.map((r) => r.slice(0, 5))).toEqual([
      ['Jan Dela Cruz', '3', '1', '0', '–No queue'],
      ['Mika Reyes', '2', '0', '0', '–No queue'],
      ['Bea Lim', '1', '0', '0', '0 / 1'],
      ['Carlo Mendoza', '0', '0', '0', '–No queue'],
    ]);

    const jan = within(breakdown).getByRole('link', { name: 'Jan Dela Cruz' });
    expect(jan.getAttribute('href')).toBe('#/interns?week=2026-11-02');
    await userEvent.click(jan);
    expect(onOpenIntern).toHaveBeenCalledWith('Jan Dela Cruz', '2026-11-02');

    // Categories are read, not picked: no buttons, no links.
    await userEvent.click(within(breakdown).getByRole('tab', { name: 'Category' }));
    const categories = within(breakdown).getByRole('list', { name: 'Category' });
    expect(within(categories).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Condo / House and Lot2 posts, 0 pending',
      'Warehouse2 posts, 0 pending',
      'Commercial Space1 post, 0 pending',
      'Office Space1 post, 1 pending',
    ]);
    expect(within(breakdown).queryAllByRole('button')).toHaveLength(0);
    expect(within(categories).queryAllByRole('link')).toHaveLength(0);

    // The arrow keys move between the two tabs.
    within(breakdown).getByRole('tab', { name: 'Category' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(within(breakdown).getByRole('tab', { name: 'Agent' }).getAttribute('aria-selected')).toBe('true');

    // Last week's period opens Agents on last week.
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Breakdown, Nov 2–6' })).getByRole('button', { name: 'Close' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Period' })).getByRole('button', { name: 'Week before' }));
    await openBreakdown();
    expect(screen.getByRole('link', { name: 'Jan Dela Cruz' }).getAttribute('href')).toBe('#/interns?week=2026-10-26');
  });

  it('saves the period as a CSV: a row per agent, then the totals', async () => {
    const onDownloadCsv = vi.fn();
    render(<Harness onDownloadCsv={onDownloadCsv} start={presetPeriod('last-week', WED)} />);
    expect(screen.queryByRole('button', { name: 'Copy summary' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    const [name, csv] = onDownloadCsv.mock.calls[0]! as [string, string];
    expect(name).toMatch(/^APG Post-It records .+\.csv$/);
    const lines = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe('Agent,Posts,Posted,Pending,From queue,Queue done,Queue size,Queue done %,Missed');
    expect(lines.some((l) => l.startsWith('Jan Dela Cruz,2,'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Mika Reyes,1,'))).toBe(true);
    expect(lines.at(-1)!.startsWith('All agents,3,3,0,')).toBe(true);
  });

  it('writes the interns’ date and time formats in the CSV, and defuses formulas', () => {
    const csv = postsCsv([
      { ...POSTS[0]!, date: '2026-01-05', time: '00:07' },
      { ...POSTS[0]!, date: '2026-12-25', time: '12:00', title: 'Say "hi", =SUM(1)', fbAccount: '=cmd' },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[1]!.startsWith('1/5/26,')).toBe(true);
    expect(lines[1]).toContain(',12:07 AM,');
    expect(lines[2]).toContain(`"Say ""hi"", =SUM(1)"`);
    expect(lines[2]).toContain(`,'=cmd,`);
  });
});

// ------------------------------------------------------------------ the route

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.search}</output>;
}

function renderRecords(path: string, platform = fakeServer({ posts: { ok: true, posts: POSTS.map((p) => ({ ...p })) } })) {
  render(
    <AppStateProvider platform={platform} initialUser={admin} initialSettings={{ scriptUrl: EXEC }} now={() => NOW}>
      <MemoryRouter initialEntries={[path]} future={routerFuture}>
        <AppShell />
        <Where />
      </MemoryRouter>
    </AppStateProvider>,
  );
  return platform;
}

describe('the Records route', () => {
  // Today is Sat Oct 31, 2026 (testing.ts): this week is the one that just ended, Oct 26–30.
  const where = () => screen.getByTestId('where').textContent;

  it('keeps the period in the link, this week being the default', async () => {
    renderRecords('/records');
    expect(await screen.findByRole('heading', { level: 1, name: 'Records' })).toBeTruthy();
    const period = screen.getByRole('group', { name: 'Period' });
    const presets = screen.getByRole('group', { name: 'Period presets' });
    expect(within(period).getByText('Oct 26–30')).toBeTruthy();
    expect(where()).toBe('');

    await userEvent.click(within(period).getByRole('button', { name: 'Week before' }));
    expect(where()).toBe('?period=week&from=2026-10-19');
    await userEvent.click(within(period).getByRole('button', { name: 'Week before' }));
    expect(where()).toBe('?period=week&from=2026-10-12');
    await userEvent.click(within(presets).getByRole('button', { name: 'This month' }));
    expect(where()).toBe('?period=month&from=2026-10-01');
    await userEvent.click(within(period).getByRole('button', { name: 'Month before' }));
    expect(where()).toBe('?period=month&from=2026-09-01');
    await userEvent.click(within(presets).getByRole('button', { name: 'This week' }));
    expect(where()).toBe('');
  });

  it('opens on the period a link names', async () => {
    renderRecords('/records?period=custom&from=2026-09-01&to=2026-10-31');
    const period = await screen.findByRole('group', { name: 'Period' });
    // Custom is gone from the header (by request, 7 Dec), but a link to it still opens, with its two dates.
    expect(within(screen.getByRole('group', { name: 'Period presets' })).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('2026-09-01');
    expect(within(period).getByText('Sep 1 – Oct 31')).toBeTruthy();
    // 61 days: a bar a day, and the four posts of those days.
    await waitFor(() => expect(posts()).toBe('4'));
  });

  it('opens a link to the last 30 days, and the arrows step it 30 days at a time', async () => {
    renderRecords('/records?period=30d&to=2026-10-31');
    const period = await screen.findByRole('group', { name: 'Period' });
    expect(within(period).getByText('Oct 2–31')).toBeTruthy();
    await userEvent.click(within(period).getByRole('button', { name: '30 days before' }));
    expect(where()).toBe('?period=30d&to=2026-10-01');
  });

  it('is in an admin’s nav, between Interns and Find, and saves the period as a CSV', async () => {
    const platform = renderRecords('/records?period=30d&to=2026-10-31');
    expect(await screen.findByRole('link', { name: 'Records' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Records' }).getAttribute('aria-current')).toBe('page');
    await waitFor(() => expect(posts()).toBe('3'));
    expect(screen.queryByRole('button', { name: 'Copy summary' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => expect(platform.recordSaves).toHaveLength(1));
    expect(platform.recordSaves[0]!.name).toMatch(/^APG Post-It records .+\.csv$/);
    expect(platform.recordSaves[0]!.csv).toContain('Agent,Posts,Posted,Pending,From queue');
    expect(await screen.findByText(/in Downloads\\APG Post-It\\Records\./)).toBeTruthy();
  });

  it('opens Agents on the period’s week from an agent’s row', async () => {
    renderRecords('/records');
    // This week, the one that just ended, is the week Agents opens on anyway: no ?week=.
    await waitFor(() => expect(posts()).toBe('3'));
    await openBreakdown();
    expect(screen.getByRole('link', { name: 'Mika Reyes' }).getAttribute('href')).toBe('#/interns');
    await userEvent.click(within(screen.getByRole('dialog', { name: /^Breakdown, / })).getByRole('button', { name: 'Close' }));

    // September: its last week.
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Month before' }));
    await waitFor(() => expect(posts()).toBe('1'));
    await openBreakdown();
    const mika = screen.getByRole('link', { name: 'Mika Reyes' });
    expect(mika.getAttribute('href')).toBe('#/interns?week=2026-09-28');
    await userEvent.click(mika);
    expect(await screen.findByRole('group', { name: 'Week' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Records');
    expect(where()).toBe('?week=2026-09-28');
  });

  it('is out of an intern’s reach', async () => {
    renderApp({ platform: fakeServer(), user: intern, path: '/records?period=month&from=2026-10-01' });
    expect(await screen.findByRole('heading', { level: 1, name: 'My queue' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Records' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 1, name: 'Records' })).toBeNull();
  });
});
