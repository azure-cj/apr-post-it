import { beforeEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ANA, ask, giveJanAQueue, JAN, MARIA, pasteKey, signIn, signOut, startAgain } from './support/post-it.ts';

// What an agent does in a day. Jan has two FB accounts and, once given a queue, Casa Amara and River Park Warehouse.
const LINK = 'https://www.facebook.com/groups/apgmain/posts/1029384801/';

beforeEach(startAgain);

test('a post logged from the queue opens the next listing, counts for the agent, and shows on the admin’s Tracker', async ({ app, screen }) => {
  await giveJanAQueue(app);
  await signIn({ app, screen }, JAN);
  await screen.getByRole('region', 'Next up').getByRole('link', /Casa Amara/).tap();

  await screen.getByRole('textbox', 'Post link').fill(LINK);
  await screen.getByRole('combobox', 'FB account').selectOption('APG Rentals');
  await screen.getByRole('button', 'Posted').tap();

  await expect(screen.getByText('Saved as posted: Casa Amara.')).toBeVisible();
  await expect(screen.getByRole('heading', 'River Park Warehouse')).toBeVisible();
  await expect(screen.getByRole('textbox', 'Post link')).toHaveValue('');

  await screen.getByRole('navigation', 'Main').getByRole('link', /^My queue/).tap();
  await expect(screen.getByRole('list', "This week's counts")).toContainText('1 posted');
  await expect(screen.getByRole('region', 'Next up').getByRole('link', /River Park Warehouse/)).toBeVisible();

  await signOut(screen);
  await pasteKey(screen, MARIA);
  await screen.getByRole('dialog', 'Welcome to Post-It').getByRole('button', 'Skip tour').tap();
  await expect(screen.getByRole('progressbar', 'Jan Dela Cruz, 1 of 4')).toBeVisible();
  const posts = screen.getByRole('region', "Today's posts", { exact: true });
  await expect(posts.getByRole('row', /Casa Amara/)).toContainText('Jan Dela Cruz');
});

test('a post waiting for the group’s approval is pending, and is posted once it is approved', async ({ app, screen }) => {
  await giveJanAQueue(app);
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  await screen.getByRole('textbox', 'Post link').fill(LINK);
  await screen.getByRole('button', 'Pending approval').tap();
  await expect(screen.getByText('Saved as pending: Casa Amara.')).toBeVisible();

  await app.open('/#/queue');
  await expect(screen.getByRole('list', "This week's counts")).toContainText('1 pending');
  await screen.getByRole('button', 'Mark Casa Amara posted').tap();
  await expect(screen.getByRole('list', "This week's counts")).toContainText('1 posted');
  await expect(screen.getByRole('list', "This week's counts")).toContainText('0 pending');
});

test('only a link to a Facebook post can be logged', async ({ app, screen }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  const link = screen.getByRole('textbox', 'Post link');
  await expect(screen.getByRole('button', 'Posted')).toBeDisabled();

  await link.fill('https://www.example.com/post/1');
  await expect(screen.getByText("That isn't a Facebook link.")).toBeVisible();
  await expect(screen.getByRole('button', 'Posted')).toBeDisabled();
  await expect(screen.getByRole('button', 'Pending approval')).toBeDisabled();

  await link.fill(LINK);
  await expect(screen.getByRole('button', 'Posted')).toBeEnabled();
});

test('the same Facebook post cannot be logged twice', async ({ app, screen }) => {
  await ask(app, ANA, 'logPost', { property: 'Casa Amara', propertyId: 'F-casa', fbAccount: 'Ana Reyes', postLink: LINK, status: 'Posted' });
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-river');
  await screen.getByRole('textbox', 'Post link').fill(LINK);
  await screen.getByRole('button', 'Posted').tap();

  await expect(screen.getByText('That post is already logged, by Ana Reyes on Mon 9 Mar 2026.')).toBeVisible();
  await expect(screen.getByText(/waiting to save/)).toHaveCount(0);
  await expect(screen.getByRole('heading', 'River Park Warehouse')).toBeVisible();
});

test('a post logged while the server cannot be reached is kept, and saved by Retry now', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  await screen.getByRole('textbox', 'Post link').fill(LINK);
  await browser.route('**/exec', (route) => route.abort());
  await screen.getByRole('button', 'Posted').tap();
  await expect(screen.getByText('1 post waiting to save')).toBeVisible();

  await browser.unroute('**/exec');
  await screen.getByRole('button', 'Retry now').tap();
  await expect(screen.getByText('1 post waiting to save')).toHaveCount(0);

  await screen.getByRole('navigation', 'Main').getByRole('link', 'Tracker').tap();
  await expect(screen.getByRole('region', 'Your posts today', { exact: true }).getByRole('row', /Casa Amara/)).toBeVisible();
});

test('Copy takes the public text and none of the internal notes', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  const text = screen.getByRole('region', 'Posting text');
  await expect(text).toContainText('Price: PHP 8,500,000');
  await text.getByRole('button', 'Copy').tap();
  await expect(text.getByRole('status')).toHaveText(/^Copied at/);

  // Pasted where a person would see it.
  await app.open('/#/find');
  await screen.getByRole('searchbox', 'Search listings').tap();
  await browser.keyboard.press('Control+V');
  await expect(screen.getByRole('searchbox', 'Search listings')).toHaveValue(/FOR SALE: Casa Amara, Antipolo.*Call 0917 000 1111$/);
});

test('Properties finds a listing as it is typed, and an incomplete one cannot be copied or posted', async ({ app, screen }) => {
  await signIn({ app, screen }, JAN);
  await screen.getByRole('navigation', 'Main').getByRole('link', 'Properties').tap();
  const listings = screen.getByRole('list', 'Listings');
  await expect(listings.getByRole('listitem')).toHaveCount(4);
  await expect(listings.getByRole('button', 'Copy Verdant Hills Lot 9')).toBeDisabled();
  await expect(listings.getByRole('button', 'Copy 1201')).toBeDisabled();

  await screen.getByRole('searchbox', 'Search listings').fill('river');
  await expect(listings.getByRole('listitem')).toHaveCount(1);
  await listings.getByRole('link', /^River Park Warehouse/).tap();
  await expect(screen.getByRole('heading', 'River Park Warehouse')).toBeVisible();

  await app.open('/#/property/F-1201');
  await expect(screen.getByRole('heading', '1201')).toBeVisible();
  await expect(screen.getByRole('textbox', 'Post link')).toBeDisabled();
});

test('an agent changes their own FB name, and posts from it the next time the app opens', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await screen.getByRole('navigation', 'Main').getByRole('link', 'Settings').tap();
  const details = screen.getByRole('region', 'Details');
  await details.getByRole('textbox', 'FB broker name', { exact: true }).fill('APG Prime');
  await details.getByRole('button', 'Save').tap();
  await expect(details.getByRole('status')).toHaveText('Saved');

  await app.open('/#/property/F-casa');
  await browser.reload();
  await expect(screen.getByRole('combobox', 'FB account')).toHaveValue('APG Prime');
});

test('Marketing opens each kind of post', async ({ app, screen }) => {
  await signIn({ app, screen }, JAN);
  for (const [card, title] of [[/^Property showcase/, 'Property showcase'], [/^Hiring/, 'Hiring'], [/^Company/, 'Company']] as const) {
    await screen.getByRole('navigation', 'Main').getByRole('link', 'Marketing').tap();
    await screen.getByRole('main').getByRole('link', card).tap();
    await expect(screen.getByRole('heading', title, { level: 1 })).toBeVisible();
  }
});
