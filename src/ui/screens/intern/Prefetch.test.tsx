// @vitest-environment jsdom
/**
 * Listings read ahead (D45): My queue and Find read the listings most likely
 * opened next, a few at a time, and a listing already read opens at once,
 * then is read again quietly behind what is shown.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@/core/types';
import type { FakePlatform } from '@/platform/fake';
import { AppShell, routerFuture } from '../../App';
import { AppStateProvider, listingOf } from '../../state/AppState';
import { CLEAN, EXEC, fakeServer, intern, propertyReply } from '../../state/testing';

/** Thu 5 Nov 2026, 10:00 in Manila: inside the week of Mon 2 Nov. */
const THURSDAY = Date.parse('2026-11-05T02:00:00Z');
const WEEK = '2026-11-02';

const item = (property: string, propertyId: string, status: string) => ({ date: WEEK, assignedTo: intern.name, property, propertyId, status });

const QUEUE = {
  ok: true,
  assignments: [
    item('Kapitolyo Ground Floor Retail, Pasig', '1Kapitolyo', 'Posted'),
    item('Verdant Hills Lot 12, Tagaytay', CLEAN.id, 'Not Shared'),
    item('Seaside Residences 2BR, Pasay', '1Seaside', 'Pending'),
    item('Valenzuela Warehouse 1,200 sqm', '1Valenzuela', 'Not Shared'),
  ],
};

/** The window at `path` as Jan, with a clock the test moves. */
function renderAt(platform: FakePlatform, clock: { now: number }, path = '/queue', user: User = intern) {
  return render(
    <AppStateProvider platform={platform} initialUser={user} initialSettings={{ scriptUrl: EXEC }} now={() => clock.now}>
      <MemoryRouter initialEntries={[path]} future={routerFuture}>
        <AppShell />
      </MemoryRouter>
    </AppStateProvider>,
  );
}

/** The listings asked for, by id, oldest first. */
const reads = (platform: FakePlatform) =>
  platform.posts.filter((p) => p.action === 'property').map((p) => String((p.body as Record<string, unknown>)['id']));

/** A `property` reply that waits until the test answers it, by id. */
function heldReplies(changes: Readonly<Record<string, unknown>> = {}) {
  const held = new Map<string, () => void>();
  const reply = (body: Readonly<Record<string, unknown>>) =>
    new Promise((resolve) => {
      const id = String(body['id']);
      held.set(id, () => resolve(propertyReply({ id, ...changes })));
    });
  return {
    reply,
    held,
    answer(id: string) {
      held.get(id)!();
      held.delete(id);
    },
  };
}

const TEXT = /320 sqm lot in Verdant Hills/;

describe('My queue reads ahead', () => {
  it('Next up first, then the rest to post, then what waits for a link: two at a time', async () => {
    const replies = heldReplies();
    const platform = fakeServer({ assignments: QUEUE, property: replies.reply });
    renderAt(platform, { now: THURSDAY });

    await waitFor(() => expect(reads(platform)).toEqual([CLEAN.id, '1Valenzuela']));
    expect(replies.held.size).toBe(2);

    replies.answer(CLEAN.id);
    await waitFor(() => expect(reads(platform)).toEqual([CLEAN.id, '1Valenzuela', '1Seaside']));
    replies.answer('1Valenzuela');
    replies.answer('1Seaside');
    // Posted is not read ahead, and nothing is read twice.
    await new Promise((r) => setTimeout(r, 20));
    expect(reads(platform)).toEqual([CLEAN.id, '1Valenzuela', '1Seaside']);
  });

  it('only reads: nothing is written or posted', async () => {
    const platform = fakeServer({ assignments: QUEUE });
    renderAt(platform, { now: THURSDAY });

    await waitFor(() => expect(reads(platform)).toHaveLength(3));
    for (const { action } of platform.posts) {
      expect(['ping', 'properties', 'property', 'posts', 'assignments', 'highlights']).toContain(action);
    }
  });
});

describe('a listing read ahead', () => {
  it('opens at once, with no second read while it is fresh', async () => {
    const platform = fakeServer({ assignments: QUEUE });
    const clock = { now: THURSDAY };
    renderAt(platform, clock);
    await waitFor(() => expect(reads(platform)).toHaveLength(3));
    await new Promise((r) => setTimeout(r, 0));

    await userEvent.click(screen.getByRole('link', { name: /Next up/ }));

    // In the same render as the click: no "Reading the document…" first.
    expect(screen.getAllByText(TEXT)[0]).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(reads(platform).filter((id) => id === CLEAN.id)).toHaveLength(1);
  });

  it('opens at once when stale, and is read again quietly behind it', async () => {
    const platform = fakeServer({ assignments: QUEUE });
    const clock = { now: THURSDAY };
    renderAt(platform, clock);
    await waitFor(() => expect(reads(platform)).toHaveLength(3));
    await new Promise((r) => setTimeout(r, 0));

    clock.now += 60_000; // a minute on: older than the page trusts
    const behind = heldReplies({ publicText: 'FOR SALE: 320 sqm lot, price cut\nPrice: ₱3.9M\nContact: 0917 555 0142' });
    platform.reply('property', behind.reply);
    await userEvent.click(screen.getByRole('link', { name: /Next up/ }));

    expect(screen.getAllByText(TEXT)[0]).toBeTruthy(); // what was kept, at once, while the server is asked
    await waitFor(() => expect(behind.held.has(CLEAN.id)).toBe(true));
    behind.answer(CLEAN.id);
    expect((await screen.findAllByText(/price cut/))[0]).toBeTruthy(); // then the fresh copy
    expect(reads(platform).filter((id) => id === CLEAN.id)).toHaveLength(2);
  });

  it('keeps what it showed when the read behind it fails', async () => {
    const platform = fakeServer({ assignments: QUEUE });
    const clock = { now: THURSDAY };
    renderAt(platform, clock);
    await waitFor(() => expect(reads(platform)).toHaveLength(3));
    await new Promise((r) => setTimeout(r, 0));

    clock.now += 60_000;
    platform.reply('property', new Error('offline'));
    await userEvent.click(screen.getByRole('link', { name: /Next up/ }));

    await waitFor(() => expect(reads(platform).filter((id) => id === CLEAN.id)).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getAllByText(TEXT)[0]).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says so when the read behind it finds the listing gone', async () => {
    const platform = fakeServer({ assignments: QUEUE });
    const clock = { now: THURSDAY };
    renderAt(platform, clock);
    await waitFor(() => expect(reads(platform)).toHaveLength(3));
    await new Promise((r) => setTimeout(r, 0));

    clock.now += 60_000;
    platform.reply('property', { ok: false, error: `property not found: ${CLEAN.id}` });
    await userEvent.click(screen.getByRole('link', { name: /Next up/ }));

    expect(await screen.findByText(/no longer in the directory/)).toBeTruthy();
  });
});

describe('Find reads ahead', () => {
  it('its top rows, in the order shown, once typing has stopped', async () => {
    const platform = fakeServer();
    renderAt(platform, { now: THURSDAY }, '/find');
    await screen.findByRole('link', { name: /Valenzuela Warehouse/ });
    expect(reads(platform)).toEqual([]); // not while the person may still be typing

    await waitFor(() => expect(reads(platform)).toHaveLength(5), { timeout: 3000 });
    expect(reads(platform)[0]).toBe('1BgcUptown'); // the first row, by name
  });

  it('a row pointed at before the rest', async () => {
    const platform = fakeServer();
    renderAt(platform, { now: THURSDAY }, '/find');
    fireEvent.pointerOver(await screen.findByRole('link', { name: /Valenzuela Warehouse/ }));

    await waitFor(() => expect(reads(platform)[0]).toBe('1Valenzuela'));
  });
});

describe('listingOf', () => {
  it("reads a listing's id from a link to its page, and nothing else", () => {
    expect(listingOf('/property/1AbC')).toBe('1AbC');
    expect(listingOf('#/property/1%20AbC')).toBe('1 AbC');
    expect(listingOf('/property/1AbC?x=1')).toBe('1AbC');
    expect(listingOf('/property/1AbC/log')).toBeNull();
    expect(listingOf('/find')).toBeNull();
    expect(listingOf('/property/%E0%A4%A')).toBeNull();
  });
});
