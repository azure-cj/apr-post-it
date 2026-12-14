// @vitest-environment jsdom
/**
 * Marketing › Property showcase: a post for each kind of property, filled
 * from a real listing of that kind (its photo on the posters, and where, how
 * big and sale or lease in the text when ticked). Claude writes new words for
 * the kind, and the written list stands in when it can't. Virtual office is
 * one of the kinds, and leads to the offer's own page. jsdom can't draw a
 * poster, so the picture-making is stood in for by a tiny PNG.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePlatform } from '@/platform/fake';
import type { FirebaseAccess } from '@/platform/firebase';
import { fakeServer, intern, PROPERTIES, propertyReply, renderApp, TEAM } from '../../../state/testing';
import { paths } from '../../../state';
import { areaOf, BIG_WAREHOUSE_SQM, bigWarehouses, posterPhotoUrl } from './ShowcaseScreen';
import type { Property } from '@/core/types';

vi.mock('html-to-image', () => ({
  toBlob: async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], { type: 'image/png' }),
}));

/** This PC's storage, fresh for each test (the test window has none of its own). */
function memoryStorage(): Storage {
  const kept = new Map<string, string>();
  return {
    get length() {
      return kept.size;
    },
    key: (i) => [...kept.keys()][i] ?? null,
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, String(v)),
    removeItem: (k) => void kept.delete(k),
    clear: () => kept.clear(),
  };
}
beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

const text = () => screen.getByRole('group', { name: 'The posting text' }).textContent!;
const OFFICE = 'BGC Uptown Office 18F, 240 sqm';
/** Make it new: its buttons only (a design is called "Quote" too). */
const mix = () => within(screen.getByRole('region', { name: 'Make it new' }));

/** The listings, with the office's city and size from the checker. */
const LISTINGS = {
  ...PROPERTIES,
  properties: PROPERTIES.properties.map((p) => (p.id === '1BgcUptown' ? { ...p, city: 'Taguig', size: '240' } : p)),
};

type Words = (data: Record<string, unknown>) => Promise<unknown>;

/** Firebase with one account signed in, whose `marketingWords` answers with `words`. Records what it was sent. */
function fakeFirebase(words: Words): FirebaseAccess & { readonly sent: Record<string, unknown>[] } {
  const sent: Record<string, unknown>[] = [];
  return {
    target: 'emulator',
    sent,
    watch(changed) {
      queueMicrotask(() => changed({ uid: 'uid-jan', email: 'jan@example.com', name: intern.name }));
      return () => undefined;
    },
    role: async () => 'agent',
    signIn: async () => undefined,
    signOut: async () => undefined,
    changePassword: async () => undefined,
    token: async () => ({ uid: 'uid-jan', token: 'token-for-jan' }),
    async call<T>(name: string, data: object = {}) {
      if (name !== 'marketingWords') throw new Error(`not used: ${name}`);
      sent.push(data as Record<string, unknown>);
      return (await words(data as Record<string, unknown>)) as T;
    },
  };
}
const withClaude = (words: Words) => {
  const firebase = fakeFirebase(words);
  const platform = createFakePlatform({
    key: 'test-key',
    firebase,
    replies: { properties: LISTINGS, property: propertyReply(), posts: { ok: true, posts: [] }, assignments: { ok: true, assignments: [] }, team: TEAM },
  });
  return { firebase, platform };
};
/** A function's refusal, as Firebase's SDK throws it. */
const refused = (code: string, message: string) => Object.assign(new Error(message), { code: `functions/${code}` });

/** Open the showcase on a kind of property (the header's dropdown, its label hidden but still naming it). */
async function openOn(kind: string) {
  expect(await screen.findByRole('heading', { name: 'Property showcase', level: 1 })).toBeTruthy();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), kind);
}

describe('Property showcase', () => {
  it('is on Marketing in place of Virtual office, with a kind for each type of property', async () => {
    renderApp({ platform: fakeServer({ properties: LISTINGS }), path: paths.marketing });
    await userEvent.click(await screen.findByRole('link', { name: /Property showcase/ }));
    expect(await screen.findByRole('heading', { name: 'Property showcase', level: 1 })).toBeTruthy();
    const kinds = within(screen.getByRole('combobox', { name: 'Kind' })).getAllByRole('option').map((o) => o.textContent);
    expect(kinds).toEqual(['Warehouse', 'Office space', 'Commercial space', 'Condo / house and lot', 'Virtual office']);
    // The one warehouse has no photos yet: the posters use an office photo for now.
    expect(await screen.findByText(/No warehouse listing with photos yet\. An office photo stands in\./)).toBeTruthy();
  });

  it("fills a kind from its listing: the photos to pick from, and where, how big and lease in the text, never the name", async () => {
    const platform = fakeServer({ properties: LISTINGS });
    renderApp({ platform, path: paths.showcase });
    await openOn('Office space');
    const listing = screen.getByRole('combobox', { name: /Listing/ }) as HTMLSelectElement;
    expect([...listing.options].map((o) => o.textContent)).toEqual([OFFICE]);
    expect(await screen.findByRole('button', { name: 'Photo 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Photo 1' }).getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('📍 Taguig\n📐 240 sqm\n🏷️ For lease');
    expect(text()).not.toContain('BGC Uptown');
    expect(document.querySelector('.mk-stage')!.textContent).toContain('Office space · For lease');

    await userEvent.click(screen.getByRole('button', { name: 'Photo 2' }));
    expect(screen.getByRole('button', { name: 'Photo 2' }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(platform.photosRead.at(-1)).toContain('id=ph2'));
    expect(JSON.parse(localStorage.getItem('postit.showcase')!).photo.office).toBe('ph2');

    await userEvent.click(screen.getByRole('checkbox', { name: 'Add the details' }));
    expect(text()).not.toContain('📍');
    expect(screen.getByRole('link', { name: 'Open the listing' }).getAttribute('href')).toBe(paths.property('1BgcUptown'));
  });

  it("saves the poster in its own folder once the listing's photo is in", async () => {
    const platform = fakeServer({ properties: LISTINGS });
    renderApp({ platform, path: paths.showcase });
    await openOn('Office space');
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.title).toMatch(/PNG/);
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(platform.photosRead[0]).toContain('id=ph1');
    await userEvent.click(save);
    await waitFor(() => expect(platform.imageSaves).toHaveLength(1));
    expect(platform.imageSaves[0]!.property).toBe('Property showcase');
    expect(platform.imageSaves[0]!.images[0]!.name).toMatch(/^Office space – .+\.png$/);
  });

  it('asks Claude for a quote and a caption about the kind shown', async () => {
    const quote = { topic: 'Corner office', headline: 'A *corner office* for your team.', sub: 'Ready units in the city.', emoji: '🏢' };
    const { firebase, platform } = withClaude(async (d) => (d['kind'] === 'quote' ? quote : { text: 'A corner office for your team. 🏢 Come and see.\n\n#OfficeSpace' }));
    renderApp({ platform, path: paths.showcase });
    await openOn('Office space');
    await userEvent.click(mix().getByRole('button', { name: 'Quote' }));
    expect(await screen.findByText('New quote. The posters and captions use it now.')).toBeTruthy();
    expect(firebase.sent[0]).toMatchObject({ kind: 'quote', about: 'office' });
    expect(firebase.sent[0]!['avoid']).toEqual(['A place where your team works best.']);
    expect(text().startsWith('A corner office for your team. 🏢')).toBe(true);

    await userEvent.click(mix().getByRole('button', { name: 'Caption' }));
    expect(await screen.findByText('New Story caption.')).toBeTruthy();
    expect(firebase.sent[1]).toMatchObject({ kind: 'caption', style: 'story', headline: 'A corner office for your team.', about: 'office' });
    // The listing's facts still go in, before the hashtags.
    await waitFor(() => expect(text()).toContain('🏷️ For lease\n\n#OfficeSpace'));
  });

  it("takes the kind's words from the written list when Claude can't, and says why", async () => {
    const { platform } = withClaude(async () => {
      throw refused('resource-exhausted', "This month's Claude budget is used up.");
    });
    renderApp({ platform, path: paths.showcase });
    await openOn('Commercial space');
    const before = text();
    await userEvent.click(mix().getByRole('button', { name: 'Quote' }));
    expect(await screen.findByText("This month's Claude budget is used up. These words are from the list instead.")).toBeTruthy();
    expect(text()).not.toBe(before);
    await userEvent.click(mix().getByRole('button', { name: 'Undo' }));
    expect(text()).toBe(before);
  });

  it("has Virtual office among the kinds, with the office's photos and the way to the full offer", async () => {
    renderApp({ platform: fakeServer({ properties: LISTINGS }), path: paths.showcase });
    await openOn('Virtual office');
    expect(screen.getByRole('heading', { name: 'The office' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /Listing/ })).toBeNull();
    expect(document.querySelector('.mk-stage')!.textContent).toContain('Virtual office · Ortigas');
    await userEvent.click(screen.getByRole('link', { name: 'Open the Virtual office offer' }));
    expect(await screen.findByRole('heading', { name: 'Virtual office', level: 1 })).toBeTruthy();
    expect(document.querySelector('.back-link')?.textContent).toBe('Property showcase');
  });

  it('picks a big warehouse at random, one of its photos, and another on asking, from Drive’s quick copy', async () => {
    const wh = (id: string, size: string) => ({ id, name: `Warehouse ${id}`, category: 'WAREHOUSE', listingType: 'FOR LEASE/ FOR RENT', subCategory: '', photoCount: 2, hasIssues: false, size });
    const properties = {
      ...PROPERTIES,
      properties: [...PROPERTIES.properties, wh('1Small', '400 sqm'), wh('1Mid', '1,200 sqm'), wh('1Big', '5,000 sqm'), wh('1Huge', '2 hectares')],
    };
    const shot = (id: string, n: number) => ({ id: `${id}-${n}`, name: `photo ${n}`, url: `https://drive.google.com/uc?export=download&id=${id}-${n}`, thumb: `https://drive.google.com/thumbnail?id=${id}-${n}&sz=w640` });
    const platform = fakeServer({
      properties,
      property: (body) => propertyReply({ id: body['id'], name: `Warehouse ${String(body['id'])}`, category: 'WAREHOUSE', photos: [shot(String(body['id']), 1), shot(String(body['id']), 2)] }),
    });
    renderApp({ platform, path: paths.showcase });
    await openOn('Warehouse');
    const listing = screen.getByRole('combobox', { name: /Listing/ }) as HTMLSelectElement;
    // Only the big ones, biggest first; the 400 sqm one is left out.
    expect([...listing.options].map((o) => o.value)).toEqual(['1Huge', '1Big', '1Mid']);
    // How many there are to pick from is in the dropdown's tooltip.
    expect(listing.title).toMatch(/^3 with photos\./);
    const first = listing.value;
    // The photo comes from Drive's 1600 px copy, not the upload.
    await waitFor(() => expect(platform.photosRead.some((u) => u.includes(`id=${first}-`) && u.includes('sz=w1600'))).toBe(true));
    expect(platform.photosRead.some((u) => u.includes('uc?export=download'))).toBe(false);

    const another = screen.getByRole('button', { name: 'Another' });
    expect(another.title).toBe('Another warehouse, picked at random');
    await userEvent.click(another);
    expect(listing.value).not.toBe(first);
    expect(['1Huge', '1Big', '1Mid']).toContain(listing.value);
  });
});

describe('big warehouses', () => {
  const p = (id: string, size?: string): Property => ({ id, name: id, category: 'WAREHOUSE', listingType: '', subCategory: '', photoCount: 1, hasIssues: false, ...(size ? { size } : {}) }) as Property;

  it('reads sizes in sqm and hectares', () => {
    expect(areaOf('1,200 sqm')).toBe(1200);
    expect(areaOf('2.5 hectares')).toBe(25_000);
    expect(areaOf('3 ha')).toBe(30_000);
    expect(areaOf('800')).toBe(800);
    expect(areaOf('Ask')).toBeNull();
    expect(areaOf(undefined)).toBeNull();
  });

  it(`keeps ${BIG_WAREHOUSE_SQM} sqm and up, else the five biggest, else all`, () => {
    expect(bigWarehouses([p('a', '900'), p('b', '1,000'), p('c', '4000'), p('d', '1 hectare')]).map((x) => x.id)).toEqual(['d', 'c', 'b']);
    expect(bigWarehouses([p('a', '100'), p('b', '300'), p('c')]).map((x) => x.id)).toEqual(['b', 'a']);
    expect(bigWarehouses([p('a'), p('b')]).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('asks Drive for a 1600 px copy of a photo, and the upload when there is no thumbnail', () => {
    expect(posterPhotoUrl({ id: 'x', name: 'x', url: 'https://drive.google.com/uc?export=download&id=x', thumb: 'https://drive.google.com/thumbnail?id=x&sz=w640' })).toBe(
      'https://drive.google.com/thumbnail?id=x&sz=w1600',
    );
    expect(posterPhotoUrl({ id: 'x', name: 'x', url: 'https://drive.google.com/uc?export=download&id=x', thumb: '' })).toBe('https://drive.google.com/uc?export=download&id=x');
  });
});
