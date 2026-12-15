// @vitest-environment jsdom
/**
 * Marketing (1.1.10): Property showcase, Hiring and Company under one sidebar
 * item. Hiring's posts follow its roles and are edited by an admin only;
 * Company's quotes and captions are written by Claude through `marketingWords`,
 * and come from the written list when Claude can't. jsdom can't draw a poster,
 * so the picture-making is stood in for by a tiny PNG.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePlatform } from '@/platform/fake';
import type { FirebaseAccess } from '@/platform/firebase';
import { fakeServer, intern, manager, renderApp, TEAM } from '../../state/testing';
import { paths } from '../../state';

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
const stage = () => document.querySelector<HTMLElement>('.mk-stage')!;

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
  const platform = createFakePlatform({ key: 'test-key', firebase, replies: { posts: { ok: true, posts: [] }, assignments: { ok: true, assignments: [] }, team: TEAM } });
  return { firebase, platform };
};
/** A function's refusal, as Firebase's SDK throws it. */
const refused = (code: string, message: string) => Object.assign(new Error(message), { code: `functions/${code}` });

/** The option shown in a page's dropdown: "Post", "Caption". Its label is hidden, but still names it. */
const chosen = (label: string) => {
  const select = screen.getByRole('combobox', { name: label }) as HTMLSelectElement;
  return select.selectedOptions[0]?.textContent;
};

/** Hiring's role tiles, under the posting text: a button for each role, titled with the role's name. */
const roleTiles = () => within(screen.getByRole('region', { name: 'Role' })).getAllByRole('button');
const roleTile = (title: string) => within(screen.getByRole('region', { name: 'Role' })).getByTitle(title);
const chosenRole = () => roleTiles().find((b) => b.getAttribute('aria-pressed') === 'true')?.title;
const chosenRoles = () => roleTiles().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.title);

/** Make it new: its buttons only (a design is called "Quote" too). */
const mix = () => within(screen.getByRole('region', { name: 'Make it new' }));

describe('Marketing', () => {
  it('is one sidebar item with three places to make posts', async () => {
    renderApp({ platform: fakeServer(), path: paths.marketing });
    expect(await screen.findByRole('heading', { name: 'Marketing', level: 1 })).toBeTruthy();
    const marketing = screen.getAllByRole('link', { name: 'Marketing' });
    expect(marketing.some((l) => l.getAttribute('aria-current') === 'page')).toBe(true);
    await userEvent.click(screen.getByRole('link', { name: /Hiring/ }));
    expect(await screen.findByRole('heading', { name: 'Hiring', level: 1 })).toBeTruthy();
    await userEvent.click(document.querySelector<HTMLAnchorElement>('.back-link')!);
    await userEvent.click(await screen.findByRole('link', { name: /Company/ }));
    expect(await screen.findByRole('heading', { name: 'Company', level: 1 })).toBeTruthy();
    await userEvent.click(document.querySelector<HTMLAnchorElement>('.back-link')!);
    await userEvent.click(await screen.findByRole('link', { name: /Property showcase/ }));
    expect(await screen.findByRole('heading', { name: 'Property showcase', level: 1 })).toBeTruthy();
  });
});

describe('Hiring', () => {
  it("shows an agent each role's post as it ships, with no Edit", async () => {
    renderApp({ platform: fakeServer(), path: paths.hiring });
    expect(await screen.findByRole('heading', { name: 'Hiring', level: 1 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(chosenRole()).toBe('Marketing Interns');
    expect(text().startsWith('LAUNCH YOUR MARKETING CAREER WITH US!')).toBe(true);
    expect(text()).toContain('Send your resume to hrjheane@gmail.com');

    // A tile turns its role on or off: IT on, then Marketing off, leaves IT alone.
    await userEvent.click(roleTile('IT Interns'));
    await userEvent.click(roleTile('Marketing Interns'));
    expect(chosenRole()).toBe('IT Interns');
    expect(text().startsWith('LEVEL UP YOUR TECH CAREER WITH US!')).toBe(true);
    // IT's own posters, and the ones with all three roles.
    const designs = within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button');
    expect(designs.length).toBeGreaterThan(1);
    expect(stage().textContent).toContain('IT');
  });

  it('makes one post for two roles picked together, and keeps one role on', async () => {
    renderApp({ platform: fakeServer(), path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    await userEvent.click(roleTile('IT Interns'));
    expect(chosenRoles()).toEqual(['Marketing Interns', 'IT Interns']);
    const said = text();
    expect(said.startsWith("WE'RE HIRING INTERNS!")).toBe(true);
    expect(said).toContain('Alpha Premier Realty is looking for Marketing and IT interns!');
    expect(said).toContain('📣 Marketing: social media and content, graphic design and video and ads for real property listings.');
    expect(said).toContain('💻 IT: web and app development, IT support and systems and data and automation.');
    expect(said).toContain('Send your resume to hrjheane@gmail.com');
    // The Together posters come first and show the two roles, not HR.
    expect(stage().textContent).toContain('Marketing Interns');
    expect(stage().textContent).toContain('ITInterns');
    expect(stage().textContent).not.toContain('HR Interns');
    const designs = within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button');
    expect(designs.length).toBe(2 + 3 + 3);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Add hashtags' }));
    expect(text()).toContain('#WeAreHiring #Internship #MarketingIntern #ITIntern');

    // HR + Marketing, the other way round: still in the switch's order.
    await userEvent.click(roleTile('IT Interns'));
    await userEvent.click(roleTile('HR Interns'));
    expect(chosenRoles()).toEqual(['Marketing Interns', 'HR Interns']);
    expect(text()).toContain('looking for Marketing and HR interns!');

    // The last role picked stays on.
    await userEvent.click(roleTile('Marketing Interns'));
    await userEvent.click(roleTile('HR Interns'));
    expect(chosenRoles()).toEqual(['HR Interns']);
    expect(roleTile('HR Interns').getAttribute('aria-disabled')).toBe('true');
    expect(roleTile('IT Interns').getAttribute('aria-disabled')).toBeNull();
    expect(text().startsWith('START YOUR CAREER JOURNEY WITH US!')).toBe(true);
  });

  it('shows all sizes when a second role brings a Together poster the size filter hides, and names saves after the roles drawn', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    const show = () => screen.getByRole('combobox', { name: 'Show' }) as HTMLSelectElement;
    const dots = () => within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button');
    const pressed = () => dots().find((d) => d.getAttribute('aria-pressed') === 'true')?.getAttribute('aria-label');
    await userEvent.selectOptions(show(), 'Square');
    // There's no square Together poster: the feed one is chosen, and all sizes are shown.
    await userEvent.click(roleTile('IT Interns'));
    expect(show().value).toBe('all');
    expect(pressed()).toMatch(/^Together/);

    // Back to Marketing alone, the Together poster still shows all three roles, and is saved as such.
    await userEvent.click(roleTile('IT Interns'));
    await userEvent.click(dots().find((d) => /^Together/.test(d.getAttribute('aria-label') ?? ''))!);
    expect(pressed()).toMatch(/^Together/);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(platform.imageSaves).toHaveLength(1));
    expect(platform.imageSaves[0]!.images[0]!.name).toBe('Hiring – Marketing, IT and HR Interns – Together.png');
  });

  it('lets an admin edit the post for roles together, and saves it under both names', async () => {
    const platform = fakeServer();
    renderApp({ platform, user: manager, path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    await userEvent.click(roleTile('HR Interns'));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('region', { name: 'Edit the post' });
    expect(within(editor).getByRole('heading', { name: 'Marketing Interns' })).toBeTruthy();
    expect(within(editor).getByRole('heading', { name: 'HR Interns' })).toBeTruthy();
    const together = within(editor).getAllByLabelText('Headline').at(-1)!;
    fireEvent.change(together, { target: { value: 'Join our team!' } });
    expect(text().startsWith('JOIN OUR TEAM!')).toBe(true);
    expect(JSON.parse(localStorage.getItem('postit.hiring')!).shared.togetherHeadline).toBe('Join our team!');
    // A role with no tasks keeps its name, without an empty list.
    fireEvent.change(within(editor).getAllByLabelText(/^What they.ll do/)[1]!, { target: { value: '' } });
    expect(text()).toContain('\n✨ HR\n\n🎁 ');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(platform.imageSaves).toHaveLength(1));
    expect(platform.imageSaves[0]!.images[0]!.name).toMatch(/^Hiring – Marketing and HR Interns – .+\.png$/);
  });

  it('copies the text as shown, and ends it with hashtags when asked', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    const said = text();
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(platform.copied).toEqual([said]));
    expect(await screen.findByText('Copied. Paste it into your post, then copy the picture.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Add hashtags' }));
    expect(text()).toContain('#WeAreHiring #Internship #MarketingIntern');
    // The hashtags show in gold; the text to copy is the same.
    expect(document.querySelector('.mk-text__body .mk-tag')?.textContent).toMatch(/^#/);
    // A changed text has not been copied yet.
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('lets an admin edit a role once: the text and the posters follow, and this PC keeps it', async () => {
    renderApp({ platform: fakeServer(), user: manager, path: paths.hiring });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Done' }).getAttribute('aria-expanded')).toBe('true');
    const editor = screen.getByRole('region', { name: 'Edit the post' });
    fireEvent.change(within(editor).getByLabelText('Role on the posters'), { target: { value: 'Design Interns' } });
    fireEvent.change(within(editor).getByLabelText('Headline'), { target: { value: 'Design with us!' } });
    expect(text().startsWith('DESIGN WITH US!')).toBe(true);
    expect(roleTile('Design Interns').getAttribute('aria-pressed')).toBe('true');
    expect(stage().textContent).toMatch(/Design/);
    expect(JSON.parse(localStorage.getItem('postit.hiring')!).roles.marketing.title).toBe('Design Interns');

    await userEvent.click(within(editor).getByRole('button', { name: 'Back to the original' }));
    expect(text().startsWith('LAUNCH YOUR MARKETING CAREER WITH US!')).toBe(true);
  });

  it("never shows an agent what an admin changed on this PC", async () => {
    localStorage.setItem('postit.hiring', JSON.stringify({ roles: { marketing: { title: 'Changed', headline: 'Changed' } } }));
    renderApp({ platform: fakeServer(), path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    expect(roleTile('Marketing Interns')).toBeTruthy();
    expect(text().startsWith('LAUNCH YOUR MARKETING CAREER WITH US!')).toBe(true);
  });

  it('copies the chosen poster, and saves it in its own folder', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: paths.hiring });
    await screen.findByRole('heading', { name: 'Hiring', level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Copy image' }));
    await waitFor(() => expect(platform.copiedImages).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(platform.imageSaves).toHaveLength(1));
    expect(platform.imageSaves[0]!.property).toBe('Hiring');
    expect(platform.imageSaves[0]!.images[0]!.name).toMatch(/^Hiring – Marketing Interns – .+\.png$/);
    expect(await screen.findByText(/saved\./)).toBeTruthy();
  });
});

describe('Company', () => {
  const QUOTE = { topic: 'Fresh start', headline: 'Your *fresh start* is here.', sub: 'A place that fits the life you want.', emoji: '🌿' };

  it('has three captions per post to copy, and four posters', async () => {
    const platform = fakeServer();
    renderApp({ platform, path: paths.company });
    expect(await screen.findByRole('heading', { name: 'Company', level: 1 })).toBeTruthy();
    expect(text().startsWith('Every listing is someone’s next address. 🏡')).toBe(true);
    expect(chosen('Caption')).toBe('Story');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Caption' }), 'Short');
    expect(text()).toContain('Yours could be one message away.');
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(platform.copied).toEqual([text()]));
    expect(within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button')).toHaveLength(4);
    expect(stage().textContent).toContain('next address');
  });

  it('goes through the designs as a carousel: the arrows, the Left and Right keys, and a dot for each', async () => {
    renderApp({ platform: fakeServer(), path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    const dots = () => within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button');
    const chosen = () => dots().findIndex((d) => d.getAttribute('aria-pressed') === 'true');
    const count = () => document.querySelector('.mk-nav__count')!.textContent;
    expect(chosen()).toBe(0);
    expect(count()).toBe('1 / 4');
    const name = (i: number) => dots()[i]!.getAttribute('aria-label')!;

    await userEvent.click(screen.getByRole('button', { name: 'Next design' }));
    expect(chosen()).toBe(1);
    expect(document.querySelector('.mk-bar b')!.textContent).toBe(name(1));
    await userEvent.keyboard('{ArrowRight}');
    expect(count()).toBe('3 / 4');
    await userEvent.keyboard('{ArrowLeft}');
    expect(chosen()).toBe(1);
    await userEvent.click(dots()[0]!);
    // It goes round: before the first is the last.
    await userEvent.click(screen.getByRole('button', { name: 'Previous design' }));
    expect(count()).toBe('4 / 4');

    // The post dropdown keeps its own arrow keys.
    screen.getByRole('combobox', { name: 'Post' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(count()).toBe('4 / 4');
  });

  it('keeps the carousel to the size picked, on a design of that size', async () => {
    renderApp({ platform: fakeServer(), path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'Story');
    const dots = within(screen.getByRole('group', { name: 'Choose a design' })).getAllByRole('button');
    expect(dots.length).toBeLessThan(4);
    expect(dots[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.mk-bar p')!.textContent).toContain('Story');
  });

  it("asks Claude for a new quote that isn't in use, and the posters and captions take it; Undo puts it back", async () => {
    const { firebase, platform } = withClaude(async () => QUOTE);
    renderApp({ platform, path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    await userEvent.click(mix().getByRole('button', { name: 'Quote' }));
    expect(await screen.findByText('New quote. The posters and captions use it now.')).toBeTruthy();
    expect(firebase.sent[0]!.kind).toBe('quote');
    expect(firebase.sent[0]!.avoid).toContain('Every listing is someone’s next address.');
    expect(text().startsWith('Your fresh start is here. 🌿')).toBe(true);
    expect(stage().textContent).toContain('fresh start');
    expect(chosen('Post')).toBe('Fresh start');

    await userEvent.click(mix().getByRole('button', { name: 'Undo' }));
    expect(text().startsWith('Every listing is someone’s next address. 🏡')).toBe(true);
    expect((mix().getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks Claude for a new caption in the style shown, for the post's quote", async () => {
    const written = 'Every listing is someone’s next address. 🏡 Come and see.\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #RealEstatePH #Home';
    const { firebase, platform } = withClaude(async () => ({ text: written }));
    renderApp({ platform, path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Caption' }), 'Short');
    await userEvent.click(mix().getByRole('button', { name: 'Caption' }));
    expect(await screen.findByText('New Short caption.')).toBeTruthy();
    expect(firebase.sent).toEqual([{ kind: 'caption', style: 'short', headline: 'Every listing is someone’s next address.', sub: 'Post it like it matters. To someone, it does.', emoji: '🏡' }]);
    expect(text()).toBe(written);
  });

  it("takes one from the written list when Claude can't, and says why", async () => {
    const { platform } = withClaude(async () => {
      throw refused('resource-exhausted', "This month's Claude budget is used up.");
    });
    renderApp({ platform, path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    const before = text();
    await userEvent.click(mix().getByRole('button', { name: 'Quote' }));
    expect(await screen.findByText("This month's Claude budget is used up. These words are from the list instead.")).toBeTruthy();
    expect(text()).not.toBe(before);
    expect(text().startsWith('Every listing is someone’s next address.')).toBe(false);
  });

  it('keeps what anyone made new on this PC, and leaves Edit to an admin', async () => {
    const { platform } = withClaude(async () => QUOTE);
    const first = renderApp({ platform, path: paths.company });
    await screen.findByRole('heading', { name: 'Company', level: 1 });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await userEvent.click(mix().getByRole('button', { name: 'Photo' }));
    const photo = JSON.parse(localStorage.getItem('postit.company')!).posts[0].photo as string;
    expect(photo).not.toBe('coworking-wide');
    first.unmount();

    renderApp({ platform: fakeServer(), user: manager, path: paths.company });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('region', { name: 'Edit the post' });
    expect(within(editor).getByRole('button', { name: photo.replace(/-/g, ' ') }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(within(editor).getByLabelText('Line under it'), { target: { value: 'A new line.' } });
    expect(stage().textContent).toContain('A new line.');
  });
});
