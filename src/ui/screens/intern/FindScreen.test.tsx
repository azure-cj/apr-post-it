// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CLEAN, fakeServer, intern, renderApp } from '../../state/testing';

const names = () => Array.from(document.querySelectorAll('.find-row__name')).map((n) => n.textContent);
/** A row's link: the whole row but its Copy button, which sits at its end. */
const row = (name: string) => screen.getByText(name, { selector: '.find-row__name' }).closest('a')!;
const item = (name: string) => row(name).closest('li')!;
const pages = () => screen.queryByRole('navigation', { name: 'Pages' });
const box = () => screen.getByRole('searchbox', { name: 'Search listings' });

/** The categories and the filters are in the Type menu: opened if it isn't. */
const typeButton = () => screen.getByRole('button', { name: /^Type/ });
const typeMenu = async () => {
  if (typeButton().getAttribute('aria-expanded') !== 'true') await userEvent.click(typeButton());
  return screen.getByRole('group', { name: 'Type' });
};
const closeMenu = async () => {
  if (typeButton().getAttribute('aria-expanded') === 'true') await userEvent.click(typeButton());
};
/** A category in the Type menu: its name, then how many it would show. */
const chip = async (name: RegExp) => within(await typeMenu()).getByRole('button', { name });
const chipCount = async (name: RegExp) => (await chip(name)).querySelector('.find__type-n')!.textContent;

describe('Find, over the test library', () => {
  it('searches on every keystroke, from a box that has the focus on arrival', async () => {
    renderApp({ platform: fakeServer(), path: '/find' });
    await screen.findByText('Verdant Hills Lot 12, Tagaytay');
    expect(names()).toHaveLength(5);
    expect(screen.getByRole('heading', { level: 1, name: 'Properties' })).toBeTruthy();
    expect(document.activeElement).toBe(box());
    expect(box().getAttribute('aria-keyshortcuts')).toBe('/');

    // A-Z while searching too (9 Dec: no Best match).
    await userEvent.type(box(), 'w');
    await waitFor(() => expect(names()).toEqual(['BGC Uptown Office 18F, 240 sqm', 'Valenzuela Warehouse 1,200 sqm']));
    await userEvent.type(box(), 'are');
    await waitFor(() => expect(names()).toEqual(['Valenzuela Warehouse 1,200 sqm']));
    // All, in the Type menu, counts what the search found; nine or fewer have no pages.
    expect(await chipCount(/^All/)).toBe('1');
    expect(pages()).toBeNull();
  });

  it('opens the first result on Enter, and moves through them with the arrow keys', async () => {
    renderApp({ platform: fakeServer(), path: '/find' });
    await screen.findByText('Verdant Hills Lot 12, Tagaytay');

    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toContain('BGC Uptown Office 18F');
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toContain('Kapitolyo');
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(box());

    await userEvent.type(box(), 'verdant{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'Verdant Hills Lot 12, Tagaytay' })).toBeTruthy();
  });

  it('goes back to the search with "/" from anywhere on the screen, but not while typing elsewhere', async () => {
    renderApp({ platform: fakeServer(), path: '/find' });
    await screen.findByText('Verdant Hills Lot 12, Tagaytay');
    await userEvent.type(box(), 'pasig');
    typeButton().focus();
    await userEvent.keyboard('/');
    expect(document.activeElement).toBe(box());
    // Selected, so typing replaces it; the slash itself is not typed.
    expect((box() as HTMLInputElement).value).toBe('pasig');
    expect([(box() as HTMLInputElement).selectionStart, (box() as HTMLInputElement).selectionEnd]).toEqual([0, 5]);
  });

  it("shows the server's sentence when the list can't be loaded, with a way to try again", async () => {
    renderApp({
      platform: fakeServer({ properties: { ok: false, error: 'No "Directory" tab. Run BuildDirectory.gs first.' } }),
      path: '/find',
    });
    expect(await screen.findByText(/Google could not load the property list: No "Directory" tab/)).toBeTruthy();
    expect(screen.getByText("Listings didn't load")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows a page of placeholder rows (nine) while the list loads', async () => {
    renderApp({ platform: fakeServer({ properties: () => new Promise(() => undefined) }), path: '/find' });
    await waitFor(() => expect(document.querySelectorAll('.find-list--loading .find-row--skeleton')).toHaveLength(9));
    expect(document.querySelector('.find-list--loading')!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Loading the listings…')).toBeTruthy();
    expect(names()).toHaveLength(0);
  });
});

// ------------------------------------------------------------------ a larger library

const TODAY_WEEK = '2026-11-02'; // Sat 31 Oct belongs to the coming week.

function listing(id: string, name: string, extra: Readonly<Record<string, unknown>> = {}) {
  return {
    id,
    name,
    category: 'CONDO / HOUSE AND LOT',
    listingType: 'FOR SALE',
    subCategory: '',
    photoCount: 4,
    hasIssues: false,
    issues: '',
    ...extra,
  };
}

/** Five named listings, one of each status, and twenty more to page through: 25 in all. */
const LIBRARY = [
  listing('pReady', 'Alabang Loft 2BR', { city: 'Muntinlupa', size: '78', dealType: 'Sale', availability: 'Available', created: '2026-01-10' }),
  listing('pCool', 'Bonifacio Tower 12F', {
    category: 'OFFICE SPACE',
    listingType: 'FOR LEASE/ FOR RENT',
    city: 'Taguig',
    size: '240',
    dealType: 'Lease',
    created: '2026-06-01',
  }),
  listing('pSold', 'Cubao Corner Lot', { category: 'COMMERCIAL SPACE', city: 'Quezon City', availability: 'Sold', created: '2025-12-01' }),
  listing('pNoSep', 'Dasma Warehouse 1', {
    category: 'WAREHOUSE',
    listingType: 'FOR LEASE/ FOR RENT',
    city: 'Dasmarinas',
    hasIssues: true,
    issues: 'No separator line',
    photoCount: 0,
    created: '2026-09-01',
  }),
  listing('pNoDoc', 'Ermita Studio', { city: 'Manila', hasIssues: true, issues: 'No document · No photos', photoCount: 0 }),
  ...Array.from({ length: 20 }, (_, i) =>
    listing(`f${i}`, `Filler Unit ${String(i + 1).padStart(2, '0')}`, {
      city: 'Pasig',
      size: String(30 + i),
      dealType: i % 2 ? 'Lease' : 'Sale',
      listingType: i % 2 ? 'FOR LEASE/ FOR RENT' : 'FOR SALE',
    }),
  ),
];

function post(propertyId: string, title: string, date: string, postedBy = intern.name) {
  return { date, time: '10:00', type: 'Condo / House and Lot', title, status: 'Posted', fbAccount: 'APG Main', postLink: 'https://www.facebook.com/p/1', postedBy, propertyId };
}

const POSTS = [post('pCool', 'Bonifacio Tower 12F', '2026-10-30'), post('pReady', 'Alabang Loft 2BR', '2026-10-10')];
const QUEUE = [{ date: TODAY_WEEK, week: TODAY_WEEK, assignedTo: intern.name, property: 'Alabang Loft 2BR', propertyId: 'pReady', status: 'Not Shared' }];

function library(replies: Readonly<Record<string, unknown>> = {}) {
  return fakeServer({
    properties: { ok: true, properties: LIBRARY },
    posts: { ok: true, posts: POSTS },
    assignments: { ok: true, assignments: QUEUE },
    ...(replies as Record<string, never>),
  });
}

/** The filters are checkboxes under Show only, in the Type menu, each with its count. */
const filterBox = async (label: string) => {
  await typeMenu();
  return within(screen.getByRole('group', { name: 'Show only' })).getByRole('checkbox', { name: new RegExp(`^${label}`) }) as HTMLInputElement;
};
const filter = async (label: string) => {
  await userEvent.click(await filterBox(label));
};
const filterN = async (label: string) => (await filterBox(label)).closest('label')!.querySelector('.find__type-n')!.textContent;

/** A-Z or Newest, a small switch beside the Type menu. */
const sortBy = async (label: string) => {
  await userEvent.click(within(screen.getByRole('group', { name: 'Order' })).getByRole('radio', { name: label }));
};

async function openFind(user = intern) {
  const platform = library();
  renderApp({ platform, user, path: '/find' });
  await screen.findByText('Alabang Loft 2BR');
  // The posts arrive after the list: Never posted waits for them (two of the 25 were posted).
  await waitFor(async () => expect(await filterN('Never posted')).toBe('23'));
  await closeMenu();
  return platform;
}

describe('Find, a page at a time', () => {
  it('shows nine a page with the range and the pages, and goes to the next', async () => {
    await openFind();
    expect(names()).toHaveLength(9);
    expect(names()[0]).toBe('Alabang Loft 2BR');
    const nav = pages()!;
    expect(nav.closest('.pagination')!.textContent).toContain('1–9 of 25');
    expect(within(nav).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');

    await userEvent.click(within(nav).getByRole('button', { name: 'Next page' }));
    expect(names()).toHaveLength(9);
    expect(names()[0]).toBe('Filler Unit 05');
    expect(document.activeElement).toBe(screen.getByRole('list', { name: 'Listings, page 2 of 3' }));
    // From the list's top, Down is the first row.
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(row('Filler Unit 05'));

    await userEvent.click(within(pages()!).getByRole('button', { name: 'Page 3' }));
    expect(names()).toHaveLength(7);
    expect(pages()!.closest('.pagination')!.textContent).toContain('19–25 of 25');
  });

  it('starts again at page 1 when the search, the category or the filters change', async () => {
    await openFind();
    await userEvent.click(within(pages()!).getByRole('button', { name: 'Page 3' }));
    await userEvent.type(box(), 'filler');
    await waitFor(() => expect(names()[0]).toBe('Filler Unit 01'));
    expect(within(pages()!).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');

    await userEvent.click(within(pages()!).getByRole('button', { name: 'Page 2' }));
    await filter('For lease');
    // Ten for lease: back on page 1, nine of them.
    expect(names()).toEqual(['Filler Unit 02', 'Filler Unit 04', 'Filler Unit 06', 'Filler Unit 08', 'Filler Unit 10', 'Filler Unit 12', 'Filler Unit 14', 'Filler Unit 16', 'Filler Unit 18']);
    expect(within(pages()!).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');

    await userEvent.click(within(pages()!).getByRole('button', { name: 'Page 2' }));
    await userEvent.click(await chip(/^Condo/));
    expect(within(pages()!).getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');
  });
});

describe('Find, each row', () => {
  it('says the category, the place, the deal and when it was added; its status and who has it are on its page', async () => {
    await openFind();
    const text = (name: string) => row(name).textContent;
    expect(text('Alabang Loft 2BR')).toContain('Condo / house and lot');
    expect(text('Alabang Loft 2BR')).toContain('Muntinlupa · 78 sqm');
    expect(text('Alabang Loft 2BR')).toContain('For sale');
    expect(row('Alabang Loft 2BR').querySelector('.category-dot--condo')).toBeTruthy();
    expect(text('Bonifacio Tower 12F')).toContain('For lease');
    // When it was added, month first; another year says so; none known, a dash.
    expect(text('Alabang Loft 2BR')).toContain('Added Jan 10');
    expect(text('Cubao Corner Lot')).toContain('Added Dec 1, 2025');
    expect(text('Ermita Studio')).toContain('Added –');
    // No status, queue or photos on the row any more (9 Dec).
    expect(row('Alabang Loft 2BR').querySelector('.pill')).toBeNull();
    expect(text('Alabang Loft 2BR')).not.toContain('In your queue');
    expect(text('Alabang Loft 2BR')).not.toContain('photos');
  });

  it("ends with Copy, which copies the text and drops down the rest of the post; one that can't be posted can't be copied", async () => {
    const platform = await openFind();
    // The Copy button is beside the row's link, not in it.
    const copy = within(item('Alabang Loft 2BR')).getByRole('button', { name: 'Copy Alabang Loft 2BR' });
    expect(row('Alabang Loft 2BR').contains(copy)).toBe(false);
    // Sold, or no separator: nothing to copy.
    expect((within(item('Cubao Corner Lot')).getByRole('button', { name: 'Copy Cubao Corner Lot' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(item('Dasma Warehouse 1')).getByRole('button', { name: 'Copy Dasma Warehouse 1' }) as HTMLButtonElement).disabled).toBe(true);

    await userEvent.click(copy);
    const panel = await screen.findByRole('group', { name: 'Post Alabang Loft 2BR' });
    expect(await within(panel).findByText('Text copied. Paste it into Facebook.')).toBeTruthy();
    expect(platform.copied).toHaveLength(1);
    expect(copy.getAttribute('aria-expanded')).toBe('true');
    // Then a flyer, and logging the post, from the same panel.
    expect(within(panel).getByRole('button', { name: 'Make a flyer' })).toBeTruthy();
    expect(panel.querySelector('.quick__log')).not.toBeNull();

    // Escape closes it, back on Copy.
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Post Alabang Loft 2BR' })).toBeNull();
    expect(document.activeElement).toBe(copy);
  });
});

describe('Find, the virtual office (D35)', () => {
  it('leaves the virtual office out: it has a page of its own, so no chip and no row (1.1.10)', async () => {
    const vo = { id: 'vo1', name: '2026 NEW VIRTUAL OFFICE', category: 'Virtual Office for posting', listingType: '', subCategory: '', photoCount: 3, hasIssues: false, onRequest: true };
    renderApp({ platform: fakeServer({ properties: { ok: true, properties: [{ id: CLEAN.id, name: CLEAN.name, category: CLEAN.category, listingType: '', subCategory: '', photoCount: 1, hasIssues: false }, vo] } }), path: '/find' });
    await screen.findByText(CLEAN.name);
    const chips = within(await typeMenu()).getAllByRole('button');
    expect(chips.map((b) => b.querySelector('.find__type-name')!.textContent)).toEqual(['All', 'Condo / house and lot']);
    expect(chips[0]!.querySelector('.find__type-n')!.textContent).toBe('1');
    expect(screen.queryByText('2026 NEW VIRTUAL OFFICE')).toBeNull();
  });
});

describe('Find, narrowing and ordering', () => {
  it('narrows by category, counting what each would show with the search', async () => {
    await openFind();
    expect(await chipCount(/^All/)).toBe('25');
    expect(await chipCount(/^Office space/)).toBe('1');
    // The categories keep their places, most listings first.
    expect(within(await typeMenu()).getAllByRole('button').map((b) => b.querySelector('.find__type-name')!.textContent)).toEqual([
      'All',
      'Condo / house and lot',
      'Warehouse',
      'Commercial space',
      'Office space',
    ]);

    // Picking one closes the menu, which then says it.
    await userEvent.click(await chip(/^Warehouse/));
    expect(typeButton().getAttribute('aria-expanded')).toBe('false');
    expect(typeButton().getAttribute('aria-label')).toBe('Type: Warehouse');
    expect(names()).toEqual(['Dasma Warehouse 1']);
    expect((await chip(/^Warehouse/)).getAttribute('aria-pressed')).toBe('true');
    // In one category the row doesn't repeat its name; the dot stays.
    expect(row('Dasma Warehouse 1').querySelector('.find-row__cat--dot')).toBeTruthy();

    await userEvent.click(await chip(/^All/));
    await userEvent.type(box(), 'pasig');
    await waitFor(async () => expect(await chipCount(/^All/)).toBe('20'));
    expect(await chipCount(/^Warehouse/)).toBe('0');
  });

  it('filters: for sale or lease, ready to post, never posted, has photos', async () => {
    await openFind();
    await filter('Ready to post');
    expect((await filterBox('Ready to post')).checked).toBe(true);
    expect(typeButton().getAttribute('aria-label')).toBe('Type, 1 on');
    // Not sold, and complete (1.1.10): one with no separator is not ready; one posted yesterday is (1.1.9).
    expect(names().slice(0, 2)).toEqual(['Alabang Loft 2BR', 'Bonifacio Tower 12F']);
    expect(names()).not.toContain('Dasma Warehouse 1');
    expect(names()).not.toContain('Cubao Corner Lot');
    expect(names()).not.toContain('Ermita Studio');

    await filter('Has photos');
    expect(names()).not.toContain('Dasma Warehouse 1');
    await filter('Never posted');
    expect(names()).not.toContain('Alabang Loft 2BR');
    expect(await chipCount(/^All/)).toBe('20');
    await filter('For sale');
    expect(await chipCount(/^All/)).toBe('10');
    await filter('For lease');
    expect(await chipCount(/^All/)).toBe('20');
  });

  it('orders A–Z, searching or not, or by newest added', async () => {
    await openFind();
    const order = screen.getByRole('group', { name: 'Order' });
    expect((within(order).getByRole('radio', { name: 'A–Z' }) as HTMLInputElement).checked).toBe(true);

    await userEvent.type(box(), 'taguig');
    await waitFor(() => expect(names()).toEqual(['Bonifacio Tower 12F']));
    // No Best match (9 Dec): a name with the word and one matched only by its category (condo / house and LOT) are A–Z.
    await userEvent.clear(box());
    await userEvent.type(box(), 'lot');
    await waitFor(() => expect(names().slice(0, 3)).toEqual(['Alabang Loft 2BR', 'Cubao Corner Lot', 'Ermita Studio']));
    await userEvent.clear(box());

    await sortBy('Newest');
    await waitFor(() => expect(names().slice(0, 4)).toEqual(['Dasma Warehouse 1', 'Bonifacio Tower 12F', 'Alabang Loft 2BR', 'Cubao Corner Lot']));
    expect(row('Dasma Warehouse 1').textContent).toContain('Added Sep 1');
    await sortBy('A–Z');
    expect(names()[0]).toBe('Alabang Loft 2BR');
  });

  it('says so in one line when nothing matches, with a way to clear the filters', async () => {
    await openFind();
    await filter('Never posted');
    await userEvent.type(box(), 'zzz');
    expect(await screen.findByText('Nothing matches “zzz”.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(names()).toHaveLength(9));
    expect((box() as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(box());
    expect((await filterBox('Never posted')).checked).toBe(false);
  });
});

describe('Find, coming back', () => {
  it('keeps the search, category, filters and page while a listing is open, and lands on its row', async () => {
    await openFind();
    await userEvent.type(box(), 'unit');
    await userEvent.click(await chip(/^Condo/));
    await filter('Has photos');
    await sortBy('A–Z');
    await userEvent.click(within(pages()!).getByRole('button', { name: 'Page 2' }));
    expect(names()[0]).toBe('Filler Unit 10');

    await userEvent.click(row('Filler Unit 13'));
    expect(await screen.findByRole('heading', { level: 1, name: CLEAN.name })).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: 'Results' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Properties' })).toBeTruthy();
    expect(document.activeElement).toBe(row('Filler Unit 13'));
    expect((box() as HTMLInputElement).value).toBe('unit');
    expect(within(pages()!).getByRole('button', { name: 'Page 2' }).getAttribute('aria-current')).toBe('page');
    expect(names()[0]).toBe('Filler Unit 10');
    expect((await chip(/^Condo/)).getAttribute('aria-pressed')).toBe('true');
    expect((await filterBox('Has photos')).checked).toBe(true);
  });
});

describe('Find, the list’s age', () => {
  it('says when the list was read, small, with Refresh', async () => {
    await openFind();
    const header = screen.getByRole('heading', { level: 1, name: 'Properties' }).closest('header')!;
    expect(header.textContent).toMatch(/Updated \d{1,2}:\d{2}/);
    expect(within(header).getByRole('button', { name: 'Refresh the listings' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
