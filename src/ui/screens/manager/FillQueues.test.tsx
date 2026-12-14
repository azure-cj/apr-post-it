// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { admin, fakeServer, intern, manager, renderApp } from '../../state/testing';

const TEAM = {
  ok: true,
  team: [
    { name: admin.name, role: 'Admin', email: '', fbAccounts: '', active: true },
    { name: intern.name, role: 'Intern', email: '', fbAccounts: '', active: true },
    { name: 'Mika Reyes', role: 'Intern', email: '', fbAccounts: '', active: true },
    { name: 'Carlo Mendoza', role: 'Intern', email: '', fbAccounts: '', active: false },
  ],
};

/** Kapitolyo was posted yesterday: in its cooldown tomorrow. */
const POSTS = {
  ok: true,
  posts: [
    {
      date: '2026-10-30',
      time: '10:00',
      type: 'Group post',
      title: 'Kapitolyo Ground Floor Retail, Pasig',
      status: 'Posted',
      fbAccount: 'APG Main',
      postLink: 'https://www.facebook.com/groups/x/posts/1/',
      postedBy: intern.name,
      propertyId: '1Kapitolyo',
    },
  ],
};

/** The box on an agent's card, shown once Select is pressed (by request, 3 Dec). */
const box = (name: string) => screen.queryByRole('checkbox', { name: `Select ${name} for Fill queues` }) as HTMLInputElement | null;

/** Select, then tick these agents' cards, then Fill queues: the dialog it opens. */
async function fillFor(names: readonly string[]): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
  for (const name of names) await userEvent.click(box(name)!);
  await userEvent.click(screen.getByRole('button', { name: 'Fill queues' }));
  return screen.getByRole('dialog', { name: `Fill ${names.length} queue${names.length === 1 ? '' : 's'}` });
}

describe('Assign → Fill queues', () => {
  it('previews a plan for the agents ticked on their cards, then saves all of it at once', async () => {
    const platform = fakeServer({ team: TEAM, posts: POSTS, saveQueues: (body) => ({ ok: true, saved: 4, echo: body }) });
    renderApp({ platform, user: admin, path: '/assign' });
    // Step one, choosing an agent, is still there.
    expect(await screen.findByRole('list', { name: 'Agents' })).toBeTruthy();
    // No boxes, and no Fill queues, until Select is pressed.
    expect(box(intern.name)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fill queues' })).toBeNull();

    await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
    // Every active agent has a box, none ticked to start; the inactive and the admins have none.
    await waitFor(() => expect(box(intern.name)).not.toBeNull());
    expect(box(intern.name)!.checked).toBe(false);
    expect(box('Mika Reyes')!.checked).toBe(false);
    expect(box('Carlo Mendoza')).toBeNull();
    expect(box(admin.name)).toBeNull();
    // Fill queues waits for someone to be ticked.
    expect(screen.queryByRole('button', { name: 'Fill queues' })).toBeNull();
    await userEvent.click(box(intern.name)!);
    await userEvent.click(box('Mika Reyes')!);
    expect(screen.getByText('2 selected')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Fill queues' }));
    const dialog = screen.getByRole('dialog', { name: 'Fill 2 queues' });
    // The rules say 40: a week holds 30 at most, and 20 at least.
    const per = within(dialog).getByRole('spinbutton') as HTMLInputElement;
    expect(per.value).toBe('30');
    expect((within(dialog).getByRole('checkbox', { name: 'Keep existing queues' }) as HTMLInputElement).checked).toBe(true);
    // Saturday: the week is the coming one, said once in the preview's head (1.1.10).
    const preview = () => within(dialog).getByRole('region', { name: 'Preview' });
    expect(preview().querySelector('.fill__week')!.textContent).toBe('Nov 2–6, due Fri Nov 6');

    // Out of range: said, and no plan.
    await userEvent.clear(per);
    await userEvent.type(per, '2');
    expect(within(dialog).getByRole('alert').textContent).toBe('A number from 20 to 30.');
    expect(within(dialog).queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Fill 0 queues' }).hasAttribute('disabled')).toBe(true);
    await userEvent.clear(per);
    await userEvent.type(per, '20');
    // The stepper moves it one at a time, within 20 to 30.
    expect(within(dialog).getByRole('button', { name: 'Fewer posts each' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(within(dialog).getByRole('button', { name: 'More posts each' }));
    expect(per.value).toBe('21');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fewer posts each' }));
    expect(per.value).toBe('20');

    // Every free listing, shared out evenly: fewer than the 20 asked for each.
    expect(preview().querySelector('.fill__total')!.textContent).toMatch(/5 of 40 listings$/);
    expect(within(preview()).getByRole('status').textContent).toBe('35 listings short of 20 a week each. Not enough are free.');
    expect(Array.from(preview().querySelectorAll('.fill__n')).map((n) => n.textContent)).toEqual(['3 / 20', '2 / 20']);
    // 1.1.9: nothing is left out for a recent post.
    expect(within(preview()).queryByText('In cooldown')).toBeNull();
    // Open one agent's list.
    await userEvent.click(within(preview()).getByText('Mika Reyes'));
    expect(within(within(preview()).getByRole('list', { name: "Mika's queue" })).getAllByRole('listitem').length).toBeGreaterThan(0);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Fill 2 queues' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const sent = platform.posts.find((p) => p.action === 'saveQueues')!.body as {
      week: string;
      queues: { assignedTo: string; start: string; due: string; items: { propertyName: string }[] }[];
    };
    expect(sent.week).toBe('2026-11-02');
    // Saturday: each new queue starts on Monday, and runs the week.
    expect(sent.queues.every((q) => q.start === '2026-11-02' && q.due === '2026-11-06')).toBe(true);
    expect(sent.queues.map((q) => q.assignedTo).sort()).toEqual([intern.name, 'Mika Reyes']);
    expect(sent.queues.every((q) => q.items.length > 0 && q.items.length <= 20)).toBe(true);
    // All five listings, shared out: the one posted yesterday too (1.1.9), with nothing else left to give.
    expect(sent.queues.flatMap((q) => q.items.map((i) => i.propertyName))).toHaveLength(5);
    expect(await screen.findByText(/Saved 2 queues, 4 listings/)).toBeTruthy();
    // Saved, the boxes go.
    expect(box(intern.name)).toBeNull();
    // The assignments are read again.
    await waitFor(() => {
      const actions = platform.posts.map((p) => p.action);
      expect(actions.lastIndexOf('assignments')).toBeGreaterThan(actions.indexOf('saveQueues'));
    });
  });

  it('says how short the plan fell', async () => {
    const platform = fakeServer({ team: TEAM });
    renderApp({ platform, user: admin, path: '/assign' });
    const dialog = await fillFor([intern.name, 'Mika Reyes']);
    // 5 listings for 2 agents at 30 a week, for one week each.
    const preview = within(dialog).getByRole('region', { name: 'Preview' });
    expect(preview.querySelector('.fill__total')!.textContent).toMatch(/5 of 60 listings$/);
    expect(within(preview).getByRole('status').textContent).toBe('55 listings short of 30 a week each. Not enough are free.');
  });

  it("ticks no one by itself while the team can't be read: the tracker's names may be admins (D31)", async () => {
    const assignments = {
      ok: true,
      assignments: [{ date: '2026-10-26', assignedTo: manager.name, property: 'Verdant Hills Lot 12, Tagaytay', status: 'Posted', propertyId: '' }],
    };
    const team = { ok: false, error: 'unavailable', message: "The web app didn't answer. Try again in a minute." };
    renderApp({ platform: fakeServer({ team, posts: POSTS, assignments }), user: admin, path: '/assign' });
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
    // Everyone the tracker mentions, less you: an agent and an admin, neither ticked.
    await waitFor(() => expect(box(manager.name)).not.toBeNull());
    expect(box(manager.name)!.checked).toBe(false);
    expect(box(intern.name)!.checked).toBe(false);
    expect(box(admin.name)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fill queues' })).toBeNull();
  });

  it('offers the team’s active agents once it arrives, still unticked, and no admins (D31)', async () => {
    let arrive!: () => void;
    const late = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const assignments = {
      ok: true,
      assignments: [{ date: '2026-10-26', assignedTo: intern.name, property: 'Verdant Hills Lot 12, Tagaytay', status: 'Posted', propertyId: '' }],
    };
    const team = async () => {
      await late;
      return TEAM;
    };
    renderApp({ platform: fakeServer({ team, posts: POSTS, assignments }), user: admin, path: '/assign' });
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
    // The tracker's names while the team is on its way: nobody ticked.
    await waitFor(() => expect(box(intern.name)).not.toBeNull());
    expect(box(intern.name)!.checked).toBe(false);
    expect(box('Mika Reyes')).toBeNull();

    arrive();
    // The team's active agents, unticked; its admins not on Assign's cards at all (by request, 3 Dec).
    await waitFor(() => expect(box('Mika Reyes')).not.toBeNull());
    expect(box('Mika Reyes')!.checked).toBe(false);
    expect(box(intern.name)!.checked).toBe(false);
    expect(box('Carlo Mendoza')).toBeNull();
    expect(box(admin.name)).toBeNull();
    // Ticked, Fill queues opens for them alone.
    await userEvent.click(box('Mika Reyes')!);
    await userEvent.click(screen.getByRole('button', { name: 'Fill queues' }));
    const dialog = screen.getByRole('dialog', { name: 'Fill 1 queue' });
    expect(within(dialog).getByRole('region', { name: 'Preview' }).textContent).toContain('Mika Reyes');
  });
});
