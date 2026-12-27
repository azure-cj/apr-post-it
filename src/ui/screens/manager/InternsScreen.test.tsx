// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@/core/types';
import type { FakePlatform } from '@/platform/fake';
import { AppShell, routerFuture } from '../../App';
import { AppStateProvider } from '../../state/AppState';
import { admin, EXEC, fakeServer, intern, manager, renderApp } from '../../state/testing';
import { InternsScreen } from './InternsScreen';

// No web app link built in: these tests sign in with the two-field form and
// must not depend on the real link in src/config.ts.
vi.mock('@/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config')>()),
  BUILT_IN_SCRIPT_URL: '',
}));

/** Thu 5 Nov 2026, 10:00 in Manila: the fourth day of the week of Mon 2 Nov. */
const THURSDAY = Date.parse('2026-11-05T02:00:00Z');
const WEEK = '2026-11-02';
const LAST_WEEK = '2026-10-26';

/** The whole window at `path`, signed in as `user`, on a given day. */
function renderAt(now: number, { platform, user = admin, path = '/interns' }: { platform: FakePlatform; user?: User; path?: string }) {
  return render(
    <AppStateProvider platform={platform} initialUser={user} initialSettings={{ scriptUrl: EXEC }} now={() => now}>
      <MemoryRouter initialEntries={[path]} future={routerFuture}>
        <AppShell />
      </MemoryRouter>
    </AppStateProvider>,
  );
}

/** The team as the web app sends it: out of order, an admin, and a revoked intern. */
const TEAM = {
  ok: true,
  team: [
    { name: 'Mika Reyes', role: 'Intern', email: '', fbAccounts: '', active: true },
    { name: manager.name, role: 'Admin', email: '', fbAccounts: '', active: true },
    { name: 'Paolo Reyes', role: 'Intern', email: '', fbAccounts: 'APG Rentals South', active: false },
    {
      name: intern.name,
      role: 'Intern',
      email: '',
      fbAccounts: 'APG Main, APG Rentals South',
      fbProfileLink: 'https://www.facebook.com/jan.delacruz',
      active: true,
    },
    { name: 'Bea Lim', role: 'Intern', email: '', fbAccounts: '', active: true },
    { name: 'Carlo Mendoza', role: 'Intern', email: '', fbAccounts: '', active: true },
  ],
};

const row = (who: string, property: string, status: string, date = WEEK, propertyId = '') => ({ date, assignedTo: who, property, status, propertyId });
const queue = (who: string, n: number, date = WEEK) => Array.from({ length: n }, (_, i) => row(who, `${who} listing ${i + 1}`, 'Not Shared', date));

/**
 * This week (2–6 Nov):
 * - Jan: 10, of which 2 posted and 1 pending: behind (8 expected by Thursday).
 * - Mika: 5, 4 posted: on track.
 * - Bea: 5, nothing posted: not started.
 * - Carlo: 2, both posted: done.
 * Last week (26–30 Oct): Jan 4 of 4; Mika 1 of 3, so 2 missed.
 */
const ASSIGNMENTS = {
  ok: true,
  assignments: [
    row(intern.name, 'Kapitolyo Ground Floor Retail, Pasig', 'Posted', WEEK, '1Kapitolyo'),
    row(intern.name, 'BGC Uptown Office 18F, 240 sqm', 'Posted', WEEK, '1BgcUptown'),
    row(intern.name, 'Seaside Residences 2BR, Pasay', 'Pending', WEEK, '1Seaside'),
    ...queue(intern.name, 7),
    ...Array.from({ length: 5 }, (_, i) => row('Mika Reyes', `Mika listing ${i + 1}`, i < 4 ? 'Posted' : 'Not Shared')),
    ...queue('Bea Lim', 5),
    row('Carlo Mendoza', 'Carlo listing 1', 'Posted'),
    row('Carlo Mendoza', 'Carlo listing 2', 'Posted'),
    ...Array.from({ length: 4 }, (_, i) => row(intern.name, `Old listing ${i + 1}`, 'Posted', LAST_WEEK)),
    row('Mika Reyes', 'Kapitolyo Ground Floor Retail, Pasig', 'Posted', LAST_WEEK, '1Kapitolyo'),
    ...queue('Mika Reyes', 2, LAST_WEEK),
  ],
};

const post = (who: string, title: string, status: string, date: string, time: string, link = '', propertyId = '') => ({
  date,
  time,
  type: '',
  title,
  status,
  fbAccount: who === intern.name ? 'APG Main' : 'Mika Reyes APG',
  postLink: link,
  postedBy: who,
  propertyId,
});

const JAN_KAPITOLYO = 'https://www.facebook.com/groups/apgmain/posts/111/';
const MIKA_KAPITOLYO = 'https://www.facebook.com/groups/apgmain/posts/99/';

const POSTS = {
  ok: true,
  posts: [
    post(intern.name, 'Kapitolyo Ground Floor Retail, Pasig', 'Posted', '2026-11-02', '09:41', JAN_KAPITOLYO, '1Kapitolyo'),
    post(intern.name, 'BGC Uptown Office 18F, 240 sqm', 'Posted', '2026-11-02', '10:15', 'https://www.facebook.com/groups/apgmain/posts/112/', '1BgcUptown'),
    post(intern.name, 'Seaside Residences 2BR, Pasay', 'Pending', '2026-11-03', '11:02', 'https://www.facebook.com/groups/apgmain/posts/113/', '1Seaside'),
    ...[2, 3, 4, 5].map((d, i) => post('Mika Reyes', `Mika listing ${i + 1}`, 'Posted', `2026-11-0${d}`, '09:00', `https://www.facebook.com/groups/x/posts/${d}/`)),
    post('Carlo Mendoza', 'Carlo listing 1', 'Posted', '2026-11-04', '13:00', 'https://www.facebook.com/groups/x/posts/c1/'),
    post('Carlo Mendoza', 'Carlo listing 2', 'Posted', '2026-11-04', '14:00', 'https://www.facebook.com/groups/x/posts/c2/'),
    ...Array.from({ length: 4 }, (_, i) => post(intern.name, `Old listing ${i + 1}`, 'Posted', '2026-10-27', '10:00', `https://www.facebook.com/groups/x/posts/o${i}/`)),
    post('Mika Reyes', 'Kapitolyo Ground Floor Retail, Pasig', 'Posted', '2026-10-28', '15:20', MIKA_KAPITOLYO, '1Kapitolyo'),
  ],
};

const server = (replies = {}) => fakeServer({ team: TEAM, assignments: ASSIGNMENTS, posts: POSTS, ...replies });
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
// A row is its agent and two facts: no button any more, the panel a row opened is gone (7 Dec).
const rowOf = async (name: string) => (await screen.findByRole('rowheader', { name: new RegExp(name) })).closest('tr')!;
const names = () => Array.from(document.querySelectorAll('.week-table__name')).map((n) => n.textContent);
const countOf = (row: Element) => row.querySelector('.week-bar__count')?.textContent;
const views = () => screen.getByRole('navigation', { name: 'Records' });

describe('the Interns screen: the week', () => {
  it('lists the active interns worst first, with the week so far, whether they are posting, and the last post', async () => {
    renderAt(THURSDAY, { platform: server() });
    // Records' second view (1.1.10: was the Agents page), with no stat boxes.
    expect(heading()).toBe('Records');
    expect(within(views()).getByRole('button', { name: 'Agents' }).getAttribute('aria-current')).toBe('page');
    expect(document.querySelector('.tracker-stats')).toBeNull();
    // The week sits beside Posts | Agents, month first.
    expect(within(views()).getByRole('group', { name: 'Week' }).textContent).toContain('Nov 2–6');
    await waitFor(() => expect(names()).toEqual(['Bea Lim', intern.name, 'Mika Reyes', 'Carlo Mendoza']));

    const jan = await rowOf(intern.name);
    expect(countOf(jan)).toBe('3 / 10');
    // Three columns: Pace and Needs a look are gone (7 Dec).
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Agent', 'Activity', 'Queue']);
    expect(within(jan).getByText('Not posting')).toBeTruthy();
    expect(jan.textContent).toContain('Last post Tue Nov 3, 11:02');
    expect((jan.querySelector('.week-bar__posted') as HTMLElement).style.width).toBe('20%');
    expect((jan.querySelector('.week-bar__pending') as HTMLElement).style.width).toBe('10%');
    // The days are not in the table.
    expect(jan.querySelectorAll('.week-days__day')).toHaveLength(0);

    const bea = await rowOf('Bea Lim');
    expect(countOf(bea)).toBe('0 / 5');
    expect(within(bea).getByText('Never posted')).toBeTruthy();
    const mika = await rowOf('Mika Reyes');
    expect(countOf(mika)).toBe('4 / 5');
    expect(within(mika).getByText('Active today')).toBeTruthy();
    const carlo = await rowOf('Carlo Mendoza');
    expect(countOf(carlo)).toBe('2 / 2');
    expect(within(carlo).getByText('Nothing to post')).toBeTruthy();

    // Admins and revoked interns are not in the table.
    const table = screen.getByRole('table');
    expect(table.textContent).not.toContain(manager.name);
    expect(table.textContent).not.toContain('Paolo Reyes');

    // Thursday: those behind are named for Friday, with what is left and how many a day.
    const friday = screen.getByText('2 agents behind schedule').closest('.notice')!;
    expect(friday.querySelectorAll('li')).toHaveLength(2);
    expect(friday.textContent).toMatch(/left, 2 days to go: about \d+ a day\./);
  });

  it('shows a week that is over, and opens on it at the weekend', async () => {
    // Saturday 31 Oct: the week of Oct 26–30 has just ended.
    renderApp({ platform: server(), user: admin, path: '/interns' });
    expect((await screen.findByRole('group', { name: 'Week' })).textContent).toContain('Oct 26–30');
    const mika = await rowOf('Mika Reyes');
    expect(countOf(mika)).toBe('1 / 3');
    // Worst first: Mika missed 2.
    expect(names()[0]).toBe('Mika Reyes');
    expect(countOf(await rowOf(intern.name))).toBe('4 / 4');
    // No queue that week: nothing to count.
    const bea = await rowOf('Bea Lim');
    expect(countOf(bea)).toBeUndefined();
    expect(within(bea).getByText('Nothing assigned')).toBeTruthy();
    // Another week than today's: the second column says when each last posted.
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Agent', 'Last post', 'Queue']);
  });

  it('lists an admin with a queue that week, marked Admin, and not in a week without one (D31)', async () => {
    const assignments = { ok: true, assignments: [...ASSIGNMENTS.assignments, ...queue(manager.name, 3)] };
    renderAt(THURSDAY, { platform: server({ assignments }) });
    const maria = await rowOf(manager.name);
    expect(maria.querySelector('.week-table__role')?.textContent).toBe('Admin');
    expect(countOf(maria)).toBe('0 / 3');
    // An agent's row says no role.
    expect((await rowOf(intern.name)).querySelector('.week-table__role')).toBeNull();

    // Last week Maria had no queue: not listed.
    await userEvent.click(screen.getByRole('button', { name: 'Week before' }));
    await waitFor(async () => expect(countOf(await rowOf('Mika Reyes'))).toBe('1 / 3'));
    expect(screen.getByRole('table').textContent).not.toContain(manager.name);
  });

  it('follows the week picker', async () => {
    renderAt(THURSDAY, { platform: server() });
    await rowOf('Bea Lim');
    await userEvent.click(screen.getByRole('button', { name: 'Week before' }));
    expect(screen.getByRole('group', { name: 'Week' }).textContent).toContain('Oct 26–30');
    await waitFor(async () => expect(countOf(await rowOf('Mika Reyes'))).toBe('1 / 3'));
    await userEvent.click(screen.getByRole('button', { name: 'This week' }));
    await waitFor(() => expect(names()[0]).toBe('Bea Lim'));
  });

  it("leaves what a week that is over missed to Records → Missed, whose Requeue opens the agent's next queue in Assign", async () => {
    // The panel a row opened is gone (7 Dec): a week's Missed listings are on Records, with Requeue.
    renderAt(THURSDAY, { platform: server(), path: `/records?period=week&from=${LAST_WEEK}` });
    const tile = (await screen.findByText('Missed', { selector: 'dt' })).closest('.records-tile')!;
    await userEvent.click(within(tile as HTMLElement).getByRole('button', { name: 'See all' }));
    const dialog = screen.getByRole('dialog', { name: /^Missed/ });
    const queues = Array.from(dialog.querySelectorAll('.missed-list__queue'));
    expect(queues.map((q) => q.querySelector('.missed-list__name')!.textContent)).toEqual(['Mika Reyes']);
    expect(queues[0]!.textContent).toContain('2 missed of 3');
    expect(Array.from(queues[0]!.querySelectorAll('.missed-list__item'), (i) => i.textContent)).toEqual([
      'Mika Reyes listing 1',
      'Mika Reyes listing 2',
    ]);
    await userEvent.click(within(dialog).getByRole('button', { name: "Requeue Mika Reyes's 2 missed listings" }));
    // Assign, on Mika's queue.
    expect(await screen.findByRole('heading', { level: 1, name: 'Mika Reyes' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Assign' })).toBeTruthy();
  });
});

describe('the Interns screen: who posted?', () => {
  const search = () => screen.getByRole('searchbox', { name: /Who posted\?/ });

  it('finds every post of a listing by name, newest first, with who, when, the FB account and status', async () => {
    renderAt(THURSDAY, { platform: server() });
    await rowOf('Bea Lim');
    await userEvent.type(search(), 'kapitolyo');
    const results = screen.getByRole('region', { name: 'Who posted?' });
    expect(within(results).getByRole('status').textContent).toBe('2 posts');
    const answers = Array.from(results.querySelectorAll('.who-answer'));
    expect(answers.map((a) => a.querySelector('.who-answer__name')!.textContent)).toEqual([intern.name, 'Mika Reyes']);
    expect(answers[0]!.textContent).toContain('Mon Nov 2, 09:41');
    expect(answers[0]!.textContent).toContain('APG Main');
    expect(answers[0]!.textContent).toContain('Posted');
    expect(answers[1]!.textContent).toContain('Mika Reyes APG');
  });

  it('finds the post by its pasted link, and opens it', async () => {
    const platform = server();
    renderAt(THURSDAY, { platform });
    await rowOf('Bea Lim');
    await userEvent.click(search());
    await userEvent.paste('facebook.com/groups/apgmain/posts/99');
    const results = screen.getByRole('region', { name: 'Who posted?' });
    expect(within(results).getByRole('status').textContent).toBe('1 post');
    expect(results.querySelector('.who-answer__name')!.textContent).toBe('Mika Reyes');
    await userEvent.click(within(results).getByRole('button', { name: /Open the post of Kapitolyo Ground Floor Retail, Pasig by Mika Reyes/ }));
    await waitFor(() => expect(platform.opened).toEqual([MIKA_KAPITOLYO]));
  });

  it('says when nothing matches, and Escape clears it and closes the answers', async () => {
    renderAt(THURSDAY, { platform: server() });
    await rowOf('Bea Lim');
    await userEvent.type(search(), 'zzz');
    expect(screen.getByRole('status').textContent).toBe('No post matches “zzz”');
    await userEvent.keyboard('{Escape}');
    expect((search() as HTMLInputElement).value).toBe('');
    expect(document.querySelector('.who-posted__results')).toBeNull();

    // From an answer too: back in the box, empty.
    await userEvent.type(search(), 'kapitolyo');
    within(screen.getByRole('region', { name: 'Who posted?' })).getAllByRole('button', { name: /Open the post/ })[0]!.focus();
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(search());
    expect(document.querySelector('.who-posted__results')).toBeNull();
  });
});

describe('the Interns screen: long answers', () => {
  it('pages twelve posts of a listing ten at a time', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      post(intern.name, 'Kapitolyo Ground Floor Retail, Pasig', 'Posted', `2026-10-${String(10 + i).padStart(2, '0')}`, '09:00'),
    );
    renderAt(THURSDAY, {
      platform: server({ posts: { ok: true, posts: many } }),
    });
    await rowOf('Bea Lim');
    await userEvent.type(screen.getByRole('searchbox', { name: /Who posted\?/ }), 'kapitolyo');
    const results = screen.getByRole('region', { name: 'Who posted?' });
    expect(results.querySelectorAll('.who-answer')).toHaveLength(10);
    const nav = within(results).getByRole('navigation', { name: 'Posts, pages' });
    expect(results.textContent).toContain('1–10 of 12');
    await userEvent.click(within(nav).getByRole('button', { name: 'Next page' }));
    expect(results.querySelectorAll('.who-answer')).toHaveLength(2);
    expect(results.querySelector('.who-answer')!.textContent).toContain('Oct 11');
    // A new search starts again at the top.
    await userEvent.type(screen.getByRole('searchbox', { name: /Who posted\?/ }), ' pasig');
    await waitFor(() => expect(results.querySelectorAll('.who-answer')).toHaveLength(10));
  });
});

describe('the Interns screen', () => {
  it('keeps revoked people folded away at the bottom', async () => {
    renderAt(THURSDAY, { platform: server() });
    const revoked = await screen.findByRole('region', { name: 'Revoked' });
    expect(revoked.textContent).not.toContain('Paolo Reyes');

    const show = within(revoked).getByRole('button', { name: 'Show (1)' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(show);
    expect(within(revoked).getByRole('button', { name: 'Hide' }).getAttribute('aria-expanded')).toBe('true');
    expect(revoked.textContent).toContain('Paolo Reyes');
    expect(revoked.textContent).toContain('APG Rentals South');
    const table = screen.getByRole('table');
    expect(table.compareDocumentPosition(revoked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has no Revoked section when nobody is revoked', async () => {
    renderAt(THURSDAY, { platform: server({ team: { ok: true, team: TEAM.team.filter((m) => m.active) } }) });
    await rowOf('Mika Reyes');
    expect(screen.queryByRole('region', { name: 'Revoked' })).toBeNull();
  });

  it("says when the team couldn't be read, and tries again", async () => {
    const platform = server({ team: { ok: false, error: 'unavailable', message: "The web app didn't answer. Try again in a minute." } });
    renderAt(THURSDAY, { platform });
    expect((await screen.findByRole('alert')).textContent).toContain("The web app didn't answer.");
    expect(screen.queryByRole('table')).toBeNull();

    platform.reply('team', TEAM);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await rowOf('Mika Reyes')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('says how to add the first intern when the team has none', async () => {
    renderAt(THURSDAY, { platform: server({ team: { ok: true, team: [TEAM.team[1]] } }) });
    expect(await screen.findByRole('heading', { name: 'No agents yet' })).toBeTruthy();
    expect(screen.getByText('Add them in Settings → Team.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it("signed in by account, says the CEO adds them in Keystone (D49)", () => {
    render(<InternsScreen week={WEEK} today="2026-11-05" team={[]} posts={[]} assignments={[]} onWeekChange={() => undefined} managedInHub />);
    expect(screen.getByRole('heading', { name: 'No agents yet' })).toBeTruthy();
    expect(screen.getByText("The CEO adds them in Keystone's User Accounts.")).toBeTruthy();
    expect(screen.queryByText(/Settings → Team/)).toBeNull();
  });

  it('says it is reading the team until it arrives', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    const platform = server({ team: () => new Promise((resolve) => (answer = resolve)) });
    renderAt(THURSDAY, { platform });
    expect(screen.getAllByRole('status').some((s) => s.textContent?.includes('Reading the team'))).toBe(true);
    await waitFor(() => expect(platform.posts.map((p) => p.action)).toContain('team'));
    answer(TEAM);
    expect(await rowOf('Mika Reyes')).toBeTruthy();
  });

  it("is an admin's screen: an intern who asks for it is sent to their queue", async () => {
    const platform = server();
    renderAt(THURSDAY, { platform, user: intern });
    expect(heading()).toBe('My queue');
    expect(platform.posts.map((p) => p.action)).not.toContain('team');
    expect(screen.queryByRole('searchbox', { name: /Who posted\?/ })).toBeNull();
  });

  it("is linked from the Tracker, whose Progress card shows each agent's day", async () => {
    renderAt(THURSDAY, { platform: server(), path: '/tracker' });
    const card = await screen.findByRole('region', { name: 'Progress' });
    await waitFor(() => expect(card.querySelectorAll('.progress-row').length).toBeGreaterThan(0));
    expect(Array.from(card.querySelectorAll('.progress-row__name')).map((n) => n.textContent)).toContain(intern.name);

    await userEvent.click(within(card).getByRole('link', { name: "See the agents' week" }));
    expect(heading()).toBe('Records');
    await userEvent.click(within(views()).getByRole('button', { name: 'Posts' }));
    expect(heading()).toBe('Records');
    expect(within(views()).getByRole('button', { name: 'Posts' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Records' }).getAttribute('aria-current')).toBe('page');
  });
});

describe('the Agents screen: refused posts (v18)', () => {
  const REFUSED_LINK = 'https://www.facebook.com/groups/apgmain/posts/700/';
  const refused = (link: string, handledBy = '') => ({
    postKey: link.replace('https://www.facebook.com/', '').replace(/\/$/, ''),
    link,
    agent: intern.name,
    loggedAt: '2026-11-04T14:10:00+08:00',
    property: 'Kapitolyo Ground Floor Retail, Pasig',
    propertyId: '1Kapitolyo',
    fbAccount: 'APG Main',
    lastPosted: '2026-11-03',
    lastPostedBy: 'Mika Reyes',
    nextAllowed: '2026-11-10',
    handledBy,
    handledAt: handledBy ? '2026-11-05T09:00:00+08:00' : '',
  });

  it('lists the open ones, to open on Facebook and mark handled', async () => {
    const user = userEvent.setup();
    const handled: unknown[] = [];
    let rows = [refused(REFUSED_LINK), refused('https://www.facebook.com/groups/apgmain/posts/701/', manager.name)];
    const platform = server({
      refusedPosts: () => ({ ok: true, refused: rows }),
      handleRefused: (body: Readonly<Record<string, unknown>>) => {
        handled.push(body['postLink']);
        rows = rows.map((r) => (r.link === body['postLink'] ? refused(r.link, admin.name) : r));
        return { ok: true, refused: refused(String(body['postLink']), admin.name) };
      },
    });
    renderAt(THURSDAY, { platform });

    // Only the open one: the handled one is left out.
    const notice = (await screen.findByText('1 post refused for the cooldown')).closest('.refused') as HTMLElement;
    expect(notice.querySelectorAll('.refused__item')).toHaveLength(1);
    expect(notice.textContent).toContain(
      `${intern.name}: Kapitolyo Ground Floor Retail, Pasig, logged Wed Nov 4, 2:10 PM. Mika Reyes had posted it on Tue Nov 3; it could be posted again from Tue Nov 10.`,
    );

    await user.click(within(notice).getByRole('button', { name: 'Open the post of Kapitolyo Ground Floor Retail, Pasig' }));
    expect(platform.opened).toContain(REFUSED_LINK);

    await user.click(within(notice).getByRole('button', { name: `Mark handled: ${intern.name}'s post of Kapitolyo Ground Floor Retail, Pasig` }));
    expect(handled).toEqual([REFUSED_LINK]);
    expect(await screen.findByText(`Handled: ${intern.name}'s post of Kapitolyo Ground Floor Retail, Pasig.`)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/refused for the cooldown/)).toBeNull());
  });

  it('shows nothing when none are open, or on a web app before v18', async () => {
    renderAt(THURSDAY, { platform: server() });
    await rowOf(intern.name);
    expect(screen.queryByText(/refused for the cooldown/)).toBeNull();
  });
});
