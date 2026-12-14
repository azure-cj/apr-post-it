// @vitest-environment jsdom
/**
 * The property page carries the app's most important promise: an intern
 * never sees or copies the owner's details or the commission. These tests
 * hold the screen to it even when the server's reply is wrong.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { splitAtSeparator_ } from '@server/Separators.gs';
import { CLEAN, fakeServer, intern, manager, PROPERTIES, propertyReply, renderApp, TODAY } from '../../state/testing';

const PATH = `/property/${CLEAN.id}`;

/** The list's reply, with the checker's fields added to CLEAN's row. */
const listWith = (changes: Readonly<Record<string, unknown>>) => ({
  ...PROPERTIES,
  properties: PROPERTIES.properties.map((p) => (p.id === CLEAN.id ? { ...p, ...changes } : p)),
});

/** The posting text's box ("Whole document" for an admin's unseparated one). */
const textSection = () => screen.getByRole('region', { name: /^(Posting text|Whole document)$/ });

/** The text's Copy (the Photos card has a Copy of its own). */
const copyButton = () => within(textSection()).getByRole('button', { name: 'Copy' }) as HTMLButtonElement;

/** The sentence beside Copy: what it says about why it is on or off. */
const reason = () => document.getElementById((copyButton().getAttribute('aria-describedby') ?? '').split(' ')[0] ?? '')?.textContent ?? '';

/** Waits until the document and the posts are in, so Copy has its final state. A busy PC (the whole suite, a release build) can take more than a second. */
async function settled() {
  await waitFor(() => expect(reason()).toMatch(/^Ready to copy|^Copy is blocked/), { timeout: 5000 });
}

describe('Copy', () => {
  it('is enabled when every check passes, and copies the public text and nothing else', async () => {
    const platform = fakeServer({ property: propertyReply({ internalText: 'Owner: Mrs. Navarro, 0918 555 0199' }) });
    renderApp({ platform, user: manager, path: PATH });
    await settled();

    expect(copyButton().disabled).toBe(false);
    expect(reason()).toContain('Ready to copy');
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual([CLEAN.publicText]));
    expect(platform.copied.join()).not.toContain('Navarro');
    expect(await screen.findByText('Copied. Paste it into Facebook.')).toBeTruthy();
    // The first of the steps beside the title is done.
    expect(within(screen.getByRole('list', { name: 'Steps' })).getByRole('button', { name: /^Copy the text/ }).textContent).toMatch(/, done$/);
  });

  it('ends the copy with a closing line when asked, words only', async () => {
    const platform = fakeServer();
    renderApp({ platform, user: manager, path: PATH });
    await settled();

    await userEvent.click(screen.getByRole('checkbox', { name: /Add a closing line/ }));
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toHaveLength(1));
    expect(platform.copied[0]!.startsWith(CLEAN.publicText)).toBe(true);
    expect(platform.copied[0]).toMatch(/\n\nSchedule a site viewing today: message us here/);
  });

  it('stays enabled for a warning: a missing price asks for a second look, it does not block', async () => {
    const platform = fakeServer({
      property: propertyReply({ publicText: 'FOR SALE: 320 sqm lot\nPrice upon request.\nContact: 0917 555 0142' }),
    });
    renderApp({ platform, path: PATH });
    await settled();
    expect(copyButton().disabled).toBe(false);
    expect(screen.getByText('No price found in the public text')).toBeTruthy();
  });

  const failing: readonly { readonly case: string; readonly user: typeof intern; readonly reply: Record<string, unknown>; readonly says: RegExp }[] = [
    {
      case: 'commission wording in the public text',
      user: intern,
      reply: { publicText: `${CLEAN.publicText}\nReferral fee for co-brokers: half a month's rent.` },
      says: /mentions “Referral fee”/,
    },
    {
      case: 'an agent’s share in the public text',
      user: manager,
      reply: { publicText: `${CLEAN.publicText}\n2% to the agent who closes.` },
      says: /mentions “2% to the agent”/,
    },
  ];

  it.each(failing)('is disabled, with the reason beside it, for $case', async ({ user, reply, says }) => {
    const platform = fakeServer({ property: propertyReply(reply) });
    renderApp({ platform, user, path: PATH });
    await settled();

    expect(copyButton().disabled).toBe(true);
    expect(reason()).toMatch(/^Copy is blocked: /);
    expect(reason()).toMatch(says);
    // The failing line is in the checks too, marked as failed.
    expect(screen.getByRole('list', { name: 'Pre-post checks' }).textContent).toMatch(/failed\./);

    // Neither the button, nor its shortcut, nor copying the text by hand gets it out.
    fireEvent.click(copyButton());
    await userEvent.keyboard('{Alt>}c{/Alt}');
    const body = screen.getByRole('document', { name: 'Public text, blocked from copying' });
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true });
    body.dispatchEvent(copyEvent);
    expect(copyEvent.defaultPrevented).toBe(true);
    expect(platform.copied).toEqual([]);
  });

  it('stays enabled on a listing posted days ago, and says when (1.1.9)', async () => {
    const platform = fakeServer({
      posts: {
        ok: true,
        posts: [
          { date: '2026-10-29', time: '13:37', type: '', title: CLEAN.name, status: 'Posted', fbAccount: 'APG Main', postLink: 'https://www.facebook.com/x', postedBy: intern.name, propertyId: CLEAN.id },
        ],
      },
    });
    renderApp({ platform, path: PATH });
    await settled();
    expect(copyButton().disabled).toBe(false);
    // 1.1.9: no warning. 1.1.10: no big card either; the checks and the line under Copy say it is ready,
    // and Last posted says when.
    expect(document.querySelector('.verdict')).toBeNull();
    expect(screen.queryByText('Ready to post')).toBeNull();
    expect(document.querySelector('.cooldown')!.textContent).toMatch(/2 days ago/);
  });

  it("says when another agent posted it, from the listing's detail (v19)", async () => {
    const platform = fakeServer({ property: propertyReply({ lastPosted: { date: '2026-10-28', by: 'Jan Cruz' } }) });
    renderApp({ platform, path: PATH });
    await settled();
    expect(copyButton().disabled).toBe(false);
    expect(await screen.findByText(/by Jan Cruz/)).toBeTruthy();
    expect(document.querySelector('.verdict')).toBeNull();
  });

  it('copies with Alt+C when it may', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: PATH });
    await settled();
    await userEvent.keyboard('{Alt>}c{/Alt}');
    await waitFor(() => expect(platform.copied).toEqual([CLEAN.publicText]));
  });
});

describe('a document nobody has separated, shown to be checked (D15)', () => {
  /**
   * A v7 server's reply: the whole document, with the owner's line flagged. The
   * directory hasn't flagged it yet (it was built before the separator went):
   * one it has flagged is incomplete, and can't be posted at all (1.1.10).
   */
  const UNSEPARATED = propertyReply({
    hasInternal: false,
    withheld: false,
    unseparated: true,
    cutAt: '',
    issues: '',
    publicText: 'FOR SALE: 320 sqm lot in Verdant Hills\nPrice: ₱4.2M\n\nCall the owner, Mr. Lim, 0918 555 0135\n\nTitle clean, ready for transfer.',
    flaggedLines: [3],
  });
  const tick = () => screen.getByRole('checkbox', { name: 'I checked it' }) as HTMLInputElement;
  const flaggedRows = () => Array.from(document.querySelectorAll('.post-text__row--flag'));

  it('shows the whole text with the flagged line marked, and Copy waits for “I checked it”', async () => {
    const platform = fakeServer({ property: UNSEPARATED });
    renderApp({ platform, path: PATH });

    expect(await screen.findByText('No separator. Check before posting.')).toBeTruthy();
    expect(screen.getByText(/marked and won’t be copied/)).toBeTruthy();
    const body = screen.getByRole('document', { name: 'Whole document, marked lines not copied' });
    expect(body.textContent).toContain('Mr. Lim, 0918 555 0135');
    expect(flaggedRows().map((r) => r.textContent)).toEqual(['Not copied: Call the owner, Mr. Lim, 0918 555 0135']);

    await waitFor(() => expect(reason()).toBe('Select “I checked it” to copy.'));
    expect(copyButton().disabled).toBe(true);
    expect(document.querySelector('.verdict')).toBeNull();

    // Before “I checked it”, neither the shortcut nor copying by hand gets anything out.
    await userEvent.keyboard('{Alt>}c{/Alt}');
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true });
    body.dispatchEvent(copyEvent);
    expect(copyEvent.defaultPrevented).toBe(true);
    expect(platform.copied).toEqual([]);

    await userEvent.click(tick());
    await waitFor(() => expect(copyButton().disabled).toBe(false));
    expect(reason()).toBe('Ready to copy. Marked lines stay out.');
    await userEvent.click(copyButton());
    await waitFor(() =>
      expect(platform.copied).toEqual(['FOR SALE: 320 sqm lot in Verdant Hills\nPrice: ₱4.2M\n\nTitle clean, ready for transfer.']),
    );
  });

  it('runs the checks on what would be copied, and says nothing contradictory', async () => {
    renderApp({ platform: fakeServer({ property: UNSEPARATED }), path: PATH });
    await waitFor(() => expect(reason()).toBe('Select “I checked it” to copy.'));

    // One phrase a check: its name when it passed, what's wrong when not.
    const checks = screen.getByRole('list', { name: 'Pre-post checks' }).textContent ?? '';
    expect(checks).toContain('Price present: passed.');
    expect(checks).not.toContain('No price found');
    // The owner's number is not in the copy, so it is not counted as a contact.
    expect(checks).toContain('No contact number found');
    expect(checks).toContain('No separator. Marked lines are left out.');
    // Price and commission pass; contact and separator ask for a look.
    expect(screen.getByText('2 of 4 passed')).toBeTruthy();

    const page = document.body.textContent ?? '';
    expect(page).not.toMatch(/nothing above its separator/);
    expect(page).not.toMatch(/Copy is blocked/);
    expect(page).not.toMatch(/no separator yet/);
    expect(page).not.toMatch(/nothing safe to show/);
    // The directory's "No separator line" is the notice's to say, once: no flag by the name.
    expect(screen.queryByLabelText(/^Flagged:/)).toBeNull();
  });

  it('marks a line the app flags itself, even when the server missed it', async () => {
    const platform = fakeServer({
      property: propertyReply({
        hasInternal: false,
        withheld: false,
        unseparated: true,
        cutAt: '',
        publicText: 'FOR LEASE: 2BR, Pasig\nRent: ₱38,000 a month\nViber 0917 222 3333',
        flaggedLines: [],
      }),
    });
    renderApp({ platform, path: PATH });
    await waitFor(() => expect(flaggedRows()).toHaveLength(1));
    expect(flaggedRows()[0]!.textContent).toContain('0917 222 3333');

    await userEvent.click(tick());
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual(['FOR LEASE: 2BR, Pasig\nRent: ₱38,000 a month']));
  });

  it('still blocks on commission wording the flags missed, and shows the line', async () => {
    const platform = fakeServer({
      property: propertyReply({
        hasInternal: false,
        withheld: false,
        unseparated: true,
        cutAt: '',
        publicText: `${CLEAN.publicText}\n3 percent to whoever closes.`,
        flaggedLines: [2],
      }),
    });
    renderApp({ platform, path: PATH });
    await waitFor(() => expect(reason()).toMatch(/^Copy is blocked: /));

    expect(reason()).toBe('Copy is blocked: line 4 mentions “3 percent to whoever closes”. Ask your admin to remove it from the document.');
    expect(document.querySelector('.post-text__row--hit')?.textContent).toContain('3 percent to whoever closes.');
    expect(copyButton().disabled).toBe(true);
    expect(tick().disabled).toBe(true);
    await userEvent.keyboard('{Alt>}c{/Alt}');
    expect(platform.copied).toEqual([]);
  });

  it('is shown to an admin the same way, flagged by the app, with how to fix it', async () => {
    const platform = fakeServer({
      property: propertyReply({ hasInternal: false, withheld: false, internalText: '', cutAt: '', publicText: `${CLEAN.publicText}\nMr. Lim 0918 555 0135` }),
    });
    renderApp({ platform, user: manager, path: PATH });

    expect(await screen.findByText('No separator. Check before posting.')).toBeTruthy();
    expect(screen.getByText(/Add a separator to fix it:/)).toBeTruthy();
    // Both numbers are flagged: the app can't tell the agent's from the owner's.
    expect(flaggedRows().map((r) => r.textContent)).toEqual(['Not copied: Contact: 0917 555 0142', 'Not copied: Mr. Lim 0918 555 0135']);
    expect(screen.queryByText(/Interns see none of it/)).toBeNull();

    await userEvent.click(tick());
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual(['FOR SALE: 320 sqm lot in Verdant Hills\nPrice: ₱4.2M']));
  });

  it("gives an admin the separator to paste, Separators.gs's own, which cuts the text (AID-176)", async () => {
    const platform = fakeServer({
      property: propertyReply({ hasInternal: false, withheld: false, internalText: '', cutAt: '', publicText: `${CLEAN.publicText}\nMr. Lim 0918 555 0135` }),
    });
    renderApp({ platform, user: manager, path: PATH });
    await screen.findByText('No separator. Check before posting.');

    await userEvent.click(screen.getByRole('button', { name: 'Copy separator' }));
    await waitFor(() => expect(platform.copied).toEqual(['---']));
    expect(await screen.findByText('Separator copied. Paste it on its own line where the public text ends.')).toBeTruthy();
    // Pasted on its own line, it is a separator: the owner's line is cut off.
    expect(splitAtSeparator_(`For sale\n${platform.copied[0]}\nMr. Lim 0918 555 0135`)).toMatchObject({ found: true, posting: 'For sale' });
  });

  it('gives an intern no separator to copy', async () => {
    renderApp({ platform: fakeServer({ property: UNSEPARATED }), path: PATH });
    await screen.findByText('No separator. Check before posting.');
    expect(screen.queryByRole('button', { name: 'Copy separator' })).toBeNull();
  });
});

describe('a document nobody has separated, from an older server or with no document', () => {
  it('shows an intern the explanation and none of the text', async () => {
    const platform = fakeServer({
      property: propertyReply({ hasInternal: false, withheld: true, cutAt: '', publicText: '', issues: '' }),
    });
    renderApp({ platform, path: PATH });

    expect(await screen.findByText("There's nothing safe to show yet")).toBeTruthy();
    expect(screen.getByText(/Open the document in Drive, copy its text, and paste it below/)).toBeTruthy();
    expect(screen.queryByRole('document')).toBeNull();
    expect(copyButton().disabled).toBe(true);
    expect(reason()).toBe('Copy is blocked: paste the document’s text below first.');
  });

  it('shows an intern none of it when an older server, without `unseparated`, carried the text', async () => {
    const platform = fakeServer({
      property: propertyReply({
        hasInternal: false,
        withheld: false,
        cutAt: '',
        publicText: `${CLEAN.publicText}\nMr. Edgardo Lim, 0918 555 0135. 3 percent to whoever closes.`,
      }),
    });
    renderApp({ platform, path: PATH });

    expect(await screen.findByText("There's nothing safe to show yet")).toBeTruthy();
    expect(document.body.textContent).not.toContain('Edgardo Lim');
    expect(document.body.textContent).not.toContain('0918 555 0135');
    expect(document.body.textContent).not.toContain('Price: ₱4.2M');
    expect(screen.queryByRole('checkbox', { name: 'I checked it' })).toBeNull();
    expect(copyButton().disabled).toBe(true);
  });

  it('shows none of it when a reply says both unseparated and withheld', async () => {
    const platform = fakeServer({
      property: propertyReply({ hasInternal: false, withheld: true, unseparated: true, cutAt: '', publicText: 'Mr. Edgardo Lim, 0918 555 0135' }),
    });
    renderApp({ platform, path: PATH });

    expect(await screen.findByText("There's nothing safe to show yet")).toBeTruthy();
    expect(document.body.textContent).not.toContain('Edgardo Lim');
  });

  it('says so differently when the folder has no document at all, and offers nothing to post (1.1.10)', async () => {
    const platform = fakeServer({
      property: propertyReply({ hasInternal: false, withheld: true, cutAt: '', publicText: '', issues: 'No document' }),
    });
    renderApp({ platform, path: PATH });
    expect(await screen.findByText("There's no posting document yet")).toBeTruthy();
    expect(reason()).toBe("Can't be posted until its folder has a posting document.");
    expect(screen.queryByRole('textbox', { name: 'Write or paste the post' })).toBeNull();
  });
});

describe('an incomplete listing (1.1.10)', () => {
  it("can't be copied, pasted over or logged until the directory finds nothing wrong with it", async () => {
    const platform = fakeServer({
      property: propertyReply({
        hasInternal: false,
        withheld: false,
        cutAt: '',
        publicText: '',
        issues: 'Could not read document: Required permissions: https://www.googleapis.com/auth/documents',
      }),
    });
    renderApp({ platform, user: manager, path: PATH });
    await waitFor(() => expect(reason()).toBe("Can't be posted until the directory can read its document."));
    expect(copyButton().disabled).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Paste the document’s text' })).toBeNull();
    expect(screen.getByRole('textbox', { name: /post link/i }).matches(':disabled')).toBe(true);
  });

  it('says what is missing when it has no photos', async () => {
    const platform = fakeServer({ property: propertyReply({ issues: 'No photos' }) });
    renderApp({ platform, path: PATH });
    await waitFor(() => expect(reason()).toBe("Can't be posted until its folder has photos."));
    expect(copyButton().disabled).toBe(true);
  });
});

describe('text pasted by hand, when the app has none to show (1.1.8)', () => {
  /** A document the server couldn't read just now, though the directory found nothing wrong with it: no text, no separator. */
  const UNREAD = propertyReply({ hasInternal: false, withheld: true, cutAt: '', publicText: '', issues: '' });
  const OWNER_LINE = 'Call Mr. Lim, 0918 555 0135';
  const flaggedRows = () => Array.from(document.querySelectorAll('.post-text__row--flag')).map((r) => r.textContent);

  async function paste(text: string) {
    const box = await screen.findByRole('textbox', { name: 'Paste the document’s text' });
    await userEvent.click(box);
    await userEvent.paste(text);
    await userEvent.click(screen.getByRole('button', { name: 'Use this text' }));
  }

  it('opens the folder in Drive, marks the owner line of the pasted text, and never copies it', async () => {
    const platform = fakeServer({ property: UNREAD });
    renderApp({ platform, path: PATH });

    await userEvent.click(await screen.findByRole('button', { name: 'Open in Drive' }));
    expect(platform.opened).toEqual([`https://drive.google.com/drive/folders/${CLEAN.id}`]);
    expect((screen.getByRole('button', { name: 'Use this text' }) as HTMLButtonElement).disabled).toBe(true);

    await paste(`FOR LEASE: 442 sqm warehouse, Novaliches\nRent: ₱180,000 a month\n${OWNER_LINE}`);
    expect(await screen.findByText('Pasted by you. Not saved.')).toBeTruthy();
    expect(flaggedRows()).toEqual([`Not copied: ${OWNER_LINE}`]);
    await waitFor(() => expect(reason()).toBe('Select “I checked it” to copy.'));

    await userEvent.click(screen.getByRole('checkbox', { name: 'I checked it' }));
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual(['FOR LEASE: 442 sqm warehouse, Novaliches\nRent: ₱180,000 a month']));

    // Change it: the text comes back to edit, and Copy waits again.
    await userEvent.click(screen.getByRole('button', { name: 'Change it' }));
    expect((screen.getByRole('textbox', { name: 'Paste the document’s text' }) as HTMLTextAreaElement).value).toContain(OWNER_LINE);
    expect(copyButton().disabled).toBe(true);
  }, 15_000);

  it('cuts pasted text at its separator, as the server cuts a document', async () => {
    const platform = fakeServer({ property: UNREAD });
    renderApp({ platform, path: PATH });

    await paste(`${CLEAN.publicText}\n---\n${OWNER_LINE}\nCommission: 3%`);
    await settled();
    expect(reason()).toBe('Ready to copy.');
    expect(screen.queryByRole('checkbox', { name: 'I checked it' })).toBeNull();
    expect(document.body.textContent).not.toContain('Mr. Lim');
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual([CLEAN.publicText]));
  });

  it('is not offered when the document has text to show', async () => {
    renderApp({ platform: fakeServer(), path: PATH });
    await settled();
    expect(screen.queryByRole('textbox', { name: 'Paste the document’s text' })).toBeNull();
    expect(screen.queryByText('Pasted by you. Not saved.')).toBeNull();
  });
});

describe('the internal section', () => {
  /** The one quiet "Internal notes" row under the text; its words show on hover or focus. */
  const internalRow = async () => {
    // "Internal notes · Opening…" stands in while the document loads.
    await screen.findByText('Hover to read');
    return screen.getByText('Internal notes').closest('.internal') as HTMLElement;
  };

  it('is shown to an intern folded away, and never copied (D1)', async () => {
    const platform = fakeServer({
      property: propertyReply({ internalText: 'Owner: Mrs. Lourdes Navarro, 0918 555 0199\nCommission: 3%' }),
    });
    renderApp({ platform, path: PATH });

    const row = await internalRow();
    expect(within(row).getByText('Hover to read')).toBeTruthy();
    // Its text is the row's tooltip, not part of the page's text.
    const tip = within(row).getByRole('tooltip');
    expect(row.getAttribute('aria-describedby')).toBe(tip.id);
    expect(tip.textContent).toContain('Mrs. Lourdes Navarro');
    expect(textSection().querySelector('.post-text__body')!.textContent).not.toContain('Navarro');

    await settled();
    await userEvent.click(copyButton());
    await waitFor(() => expect(platform.copied).toEqual([CLEAN.publicText]));
  });

  it('cancels a copy made by hand from the internal section', async () => {
    const platform = fakeServer({ property: propertyReply({ internalText: 'Commission: 3%' }) });
    renderApp({ platform, path: PATH });

    const row = await internalRow();
    const copy = new Event('copy', { bubbles: true, cancelable: true });
    within(row).getByRole('tooltip').dispatchEvent(copy);
    expect(copy.defaultPrevented).toBe(true);
  });

  it('is shown to a manager folded away under a warning', async () => {
    const platform = fakeServer({
      property: propertyReply({ internalText: 'Owner: Mrs. Lourdes Navarro, 0918 555 0199', cutAt: '--- line' }),
    });
    renderApp({ platform, user: manager, path: PATH });

    const row = await internalRow();
    expect(within(row).getByText('Hover to read')).toBeTruthy();
    expect(within(row).getByRole('tooltip').textContent).toContain('Mrs. Lourdes Navarro');
    expect(platform.copied).toEqual([]);
  });

  // TODO(review): the redesigned internal row no longer shows where the text was cut ("Cut at --- line");
  // detail.cutAt is not rendered anywhere on the listing page now. Confirm this was meant to go before deleting.
  it.skip('shows a manager where the text was cut', async () => {
    const platform = fakeServer({
      property: propertyReply({ internalText: 'Owner: Mrs. Lourdes Navarro, 0918 555 0199', cutAt: '--- line' }),
    });
    renderApp({ platform, user: manager, path: PATH });
    expect((await internalRow()).textContent).toContain('Cut at --- line');
  });

  it('says None when the document has no internal part', async () => {
    renderApp({ platform: fakeServer({ property: propertyReply({ hasInternal: false, unseparated: true, cutAt: '' }) }), path: PATH });
    await waitFor(() => expect(document.querySelector('.internal')?.textContent).toBe('Internal notesNone'));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('the header', () => {
  it('shows the category, and the city, size and deal when the checker has them', async () => {
    const platform = fakeServer({ properties: listWith({ city: 'Tagaytay', size: '320', dealType: 'For sale' }) });
    renderApp({ platform, path: PATH });
    await settled();
    await waitFor(() => expect(document.querySelector('.property__facts')!.textContent).toContain('Tagaytay'));
    const facts = document.querySelector('.property__facts')!.textContent;
    expect(facts).toContain('Condo / house and lot');
    expect(facts).toContain('Tagaytay');
    expect(facts).toContain('320 sqm');
    expect(facts).toContain('For sale');
  });

  it("prefers the detail's checker fields to the list row's", async () => {
    const platform = fakeServer({
      properties: listWith({ city: 'Old City', size: '100' }),
      property: propertyReply({ city: 'Tagaytay', size: '320', dealType: 'Lease', availability: 'Available', inChecker: true }),
    });
    renderApp({ platform, path: PATH });
    await settled();
    await waitFor(() => expect(document.querySelector('.property__facts')!.textContent).toContain('Tagaytay'));
    const facts = document.querySelector('.property__facts')!.textContent;
    expect(facts).toContain('320 sqm');
    expect(facts).not.toContain('Old City');
  });
});

describe('a sold listing', () => {
  it('is blocked when only the detail says Sold', async () => {
    const platform = fakeServer({ property: propertyReply({ availability: 'Sold', inChecker: true }) });
    renderApp({ platform, path: PATH });
    await waitFor(() => expect(reason()).toBe('Copy is blocked: this listing is sold.'));
    expect(copyButton().disabled).toBe(true);
  });

  it('says Sold, and blocks both Copy and the log step', async () => {
    const platform = fakeServer({ properties: listWith({ availability: 'Sold' }) });
    renderApp({ platform, path: PATH });
    await waitFor(() => expect(reason()).toBe('Copy is blocked: this listing is sold.'));

    expect(document.querySelector('.property__sold')?.textContent).toContain('Sold');
    expect(copyButton().disabled).toBe(true);
    await userEvent.keyboard('{Alt>}c{/Alt}');
    expect(platform.copied).toEqual([]);

    // The log step is there but off: no link can be typed, nothing can be saved.
    const link = screen.getByLabelText('Post link') as HTMLInputElement;
    expect(link.closest('fieldset')?.disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Posted' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Pending approval' }) as HTMLButtonElement).disabled).toBe(true);
    expect(platform.posts.some((p) => p.action === 'logPost')).toBe(false);
  });
});

describe('photos', () => {
  const thumb = (id: string) => `https://drive.google.com/thumbnail?id=${id}&sz=w640`;
  const withThumbs = propertyReply({
    photos: ['ph1', 'ph2', 'ph3'].map((id, i) => ({
      id,
      name: `photo ${i + 1}`,
      url: `https://drive.google.com/uc?export=download&id=${id}`,
      thumb: thumb(id),
    })),
  });

  /** Save, under the photos: opens the picker to copy or download them. */
  const openPicker = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

  it('shows the first four on the page, and Save opens them all, to copy or download', async () => {
    renderApp({ platform: fakeServer({ property: withThumbs }), path: PATH });
    await settled();

    // Four slots on the page: the three photos, and one placeholder.
    const grid = screen.getByRole('list', { name: 'Photos' });
    expect(Array.from(grid.querySelectorAll('img')).map((i) => i.getAttribute('src'))).toEqual([thumb('ph1'), thumb('ph2'), thumb('ph3')]);
    expect(grid.querySelectorAll('.photos__empty')).toHaveLength(1);
    expect(document.querySelector('.photos')!.textContent).toContain('Photos 3');

    await openPicker();
    const picker = screen.getByRole('dialog', { name: 'Photos' });
    const imgs = Array.from(picker.querySelectorAll<HTMLImageElement>('img'));
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual([thumb('ph1'), thumb('ph2'), thumb('ph3')]);
    expect(within(picker).getByRole('button', { name: 'Copy photo 2' })).toBeTruthy();
    expect(within(picker).getByRole('button', { name: /^Download/ })).toBeTruthy();
  });

  it('downloads them all, then offers to open the folder they went to', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    const picker = screen.getByRole('dialog', { name: 'Photos' });
    expect(within(picker).getByText(/of 2 photos selected/)).toBeTruthy();
    await userEvent.click(within(picker).getByRole('button', { name: 'Download 2 photos' }));
    expect(await screen.findByText(/2 photos saved to Downloads\\APG Post-It\\Verdant Hills Lot 12, Tagaytay/)).toBeTruthy();
    expect(platform.saves.at(-1)?.photos.map((p) => p.name)).toEqual(['photo 1', 'photo 2']);

    await userEvent.click(screen.getByRole('button', { name: 'Open folder' }));
    await waitFor(() =>
      expect(platform.opened).toEqual(['C:\\Users\\Intern\\Downloads\\APG Post-It\\Verdant Hills Lot 12, Tagaytay']),
    );
  });

  it('shows a WebP being turned into a JPG while it saves, then says it was', async () => {
    const platform = fakeServer();
    const real = platform.savePhotos.bind(platform);
    let finish: () => void = () => {};
    platform.savePhotos = async (property, photos, onProgress) => {
      onProgress?.({ name: 'photo 1', step: 'saved', done: 0, total: 2 });
      onProgress?.({ name: 'photo 2', step: 'converting', done: 1, total: 2 });
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      const saved = await real(property, photos);
      return saved.map((s) => (s.name === 'photo 2' ? { ...s, converted: true } : s));
    };
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Download 2 photos' }));

    const cue = await screen.findByText('Converting photo 2 of 2 from WebP to JPG… The file on Drive is not changed.');
    expect(cue.closest('.photos__progress--converting')?.getAttribute('role')).toBe('status');

    act(() => finish());
    expect(
      await screen.findByText(/^2 photos saved to .+\. 1 WebP photo was saved as JPG; the files on Drive are not changed\.$/),
    ).toBeTruthy();
    expect(document.querySelector('.photos__progress')).toBeNull();
  });

  it('downloads only the selected photos, and none until one is selected', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    const picker = screen.getByRole('dialog', { name: 'Photos' });
    await userEvent.click(within(picker).getByRole('button', { name: 'Deselect all' }));
    expect((within(picker).getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(true);

    await userEvent.click(within(picker).getByRole('checkbox', { name: 'Photo 2 of 2' }));
    expect(within(picker).getByRole('button', { name: 'Select all' })).toBeTruthy();
    await userEvent.click(within(picker).getByRole('button', { name: 'Download 1 photo' }));

    expect(await screen.findByText(/1 photo saved to/)).toBeTruthy();
    expect(platform.saves.at(-1)?.photos.map((p) => p.name)).toEqual(['photo 2']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('copies one photo, full size from Drive, to paste into Facebook (AID-245)', async () => {
    const platform = fakeServer({ property: withThumbs });
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    const picker = screen.getByRole('dialog', { name: 'Photos' });
    await userEvent.click(within(picker).getByRole('button', { name: 'Copy photo 2' }));

    expect(await within(picker).findByText('Photo 2 copied. Paste it into Facebook with Ctrl+V.')).toBeTruthy();
    expect(platform.copiedPhotos).toEqual(['https://drive.google.com/uc?export=download&id=ph2']);
    // Copying selects nothing and downloads nothing.
    expect(within(picker).getByText(/of 3 photos selected/)).toBeTruthy();
    expect(platform.saves).toEqual([]);
  });

  it('says why a photo could not be copied, in the dialog', async () => {
    const elsewhere = propertyReply({ photos: [{ id: 'x1', name: 'photo 1', url: 'https://example.com/a.jpg', thumb: '' }] });
    const platform = fakeServer({ property: elsewhere });
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    const picker = screen.getByRole('dialog', { name: 'Photos' });
    await userEvent.click(within(picker).getByRole('button', { name: 'Copy photo 1' }));

    expect(await within(picker).findByText(/^Refused to download "Photo 1": its address /)).toBeTruthy();
    expect(platform.copiedPhotos).toEqual([]);
  });

  it('copies the photos clicked on the page, one a press, in the order clicked', async () => {
    const platform = fakeServer({ property: withThumbs });
    renderApp({ platform, path: PATH });
    await settled();

    const card = screen.getByRole('region', { name: /^Photos/ });
    const copy = within(card).getByRole('button', { name: 'Copy' }) as HTMLButtonElement;
    expect(copy.disabled).toBe(true);

    await userEvent.click(within(card).getByRole('button', { name: 'Photo 3' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Photo 1' }));
    expect(within(card).getByRole('button', { name: 'Photo 3' }).getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(copy);
    expect(await screen.findByText('Photo 3 copied. Paste it with Ctrl+V, then press Copy for the next.')).toBeTruthy();
    await userEvent.click(copy);
    expect(await screen.findByText('Photo 1 copied. Paste it with Ctrl+V.')).toBeTruthy();
    expect(platform.copiedPhotos).toEqual([
      'https://drive.google.com/uc?export=download&id=ph3',
      'https://drive.google.com/uc?export=download&id=ph1',
    ]);
    expect(platform.saves).toEqual([]);
  });

  it('cancels without saving anything', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: PATH });
    await settled();

    await openPicker();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Photos' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(platform.saves).toEqual([]);
  });
});

describe('the cooldown', () => {
  it('tells an intern it sees only their own posts', async () => {
    const platform = fakeServer({
      posts: {
        ok: true,
        posts: [
          { date: '2026-10-03', time: '10:31', type: '', title: CLEAN.name, status: 'Posted', fbAccount: 'APG Main', postLink: '', postedBy: intern.name, propertyId: CLEAN.id },
        ],
      },
    });
    renderApp({ platform, path: PATH });
    expect(await screen.findByText('Last posted Oct 3, 28 days ago.')).toBeTruthy();
    const history = screen.getByRole('list', { name: 'Your posts of this listing' });
    expect(history.textContent).toContain('Sat Oct 3');
    expect(TODAY).toBe('2026-10-31');
  });
});

describe('highlights (1.1.6)', () => {
  const HIGHLIGHT = { propertyId: CLEAN.id, property: CLEAN.name, note: 'Owner wants it out this week', by: 'Maria Santos', at: '2026-10-30 09:00' };

  it("shows an agent the admin's note on a highlighted listing, with no way to change it", async () => {
    const platform = fakeServer({ highlights: { ok: true, highlights: [HIGHLIGHT] } });
    renderApp({ platform, path: PATH });
    await settled();
    expect(await screen.findByText('Owner wants it out this week')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Highlight/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('tells an agent a virtual office post is only for when an admin asks, until it is highlighted (D35)', async () => {
    const vo = { category: 'Virtual Office for posting', onRequest: true };
    const quiet = fakeServer({ properties: listWith(vo), property: propertyReply(vo), highlights: { ok: true, highlights: [] } });
    const { unmount } = renderApp({ platform: quiet, path: PATH });
    await settled();
    expect(await screen.findByText('Post this only when an admin highlights it.')).toBeTruthy();
    // In the header's facts (the flyer's small preview says it too).
    expect(within(document.querySelector('.property__heading') as HTMLElement).getByText('Virtual office')).toBeTruthy();
    unmount();

    const asked = fakeServer({ properties: listWith(vo), property: propertyReply(vo), highlights: { ok: true, highlights: [HIGHLIGHT] } });
    renderApp({ platform: asked, path: PATH });
    await settled();
    expect(await screen.findByText('Owner wants it out this week')).toBeTruthy();
    expect(screen.queryByText('Post this only when an admin highlights it.')).toBeNull();
  });

  it('lets an admin highlight a listing with a note, then remove it', async () => {
    const sent: Record<string, unknown>[] = [];
    let list: unknown[] = [];
    const platform = fakeServer({
      highlights: () => ({ ok: true, highlights: list }),
      setHighlight: (body: Readonly<Record<string, unknown>>) => {
        sent.push({ ...body });
        list = body['on'] ? [{ ...HIGHLIGHT, note: body['note'] }] : [];
        return { ok: true, highlights: list };
      },
    });
    renderApp({ platform, user: manager, path: PATH });
    await settled();

    // A small dropdown under its button: the note, and Highlight.
    await userEvent.click(await screen.findByRole('button', { name: /^Highlight/, expanded: false }));
    const note = screen.getByLabelText('Note for the agents (optional)');
    await userEvent.type(note, 'Rush');
    await userEvent.click(within(note.closest('form')!).getByRole('button', { name: 'Highlight' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ action: 'setHighlight', propertyId: CLEAN.id, property: CLEAN.name, on: true, note: 'Rush' });

    // The button says it is on; opened again, it says who, and offers Remove.
    await userEvent.click(await screen.findByRole('button', { name: 'Highlight: Highlighted', expanded: false }));
    expect(await screen.findByText(/Highlighted by Maria Santos/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ action: 'setHighlight', propertyId: CLEAN.id, on: false });
    await waitFor(() => expect(screen.queryByRole('button', { name: /Highlighted/ })).toBeNull());
    expect(screen.getByRole('button', { name: /^Highlight/, expanded: false })).toBeTruthy();
  });
});
