import { beforeEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { giveJanAQueue, JAN, MARIA, pasteKey, signIn, signOut, startAgain } from './support/post-it.ts';

beforeEach(startAgain);

test('a key that is not on the team is refused', async ({ app, screen }) => {
  await app.open('/');
  await pasteKey(screen, { name: 'Nobody', key: 'not-a-key', role: 'Agent' });

  await expect(screen.getByRole('alert')).toContainText('This copy of Post-It is not registered. Ask your admin for a key.');
  await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
});

test('someone turned off on the team cannot sign in', async ({ app, screen }) => {
  await app.open('/');
  await pasteKey(screen, { name: 'Former Intern', key: 'key-gone', role: 'Agent' });

  await expect(screen.getByRole('alert')).toBeVisible();
  await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
});

test("an agent's key does not sign in as an admin", async ({ app, screen }) => {
  await app.open('/');
  await pasteKey(screen, { ...JAN, role: 'Admin' });

  await expect(screen.getByRole('alert')).toBeVisible();
  await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
});

test("an agent lands on their queue, stays signed in after a reload, and is kept out of the admin's screens", async ({ app, screen, browser }) => {
  await giveJanAQueue(app);
  await signIn({ app, screen }, JAN);
  const menu = screen.getByRole('navigation', 'Main');

  await expect(screen.getByRole('heading', 'My queue')).toBeVisible();
  await expect(menu.getByRole('link')).toHaveCount(5);
  await expect(menu.getByRole('link', 'Assign')).toHaveCount(0);
  await expect(menu.getByRole('link', 'Records')).toHaveCount(0);

  await browser.reload();
  await expect(screen.getByRole('heading', 'My queue')).toBeVisible();

  await app.open('/#/assign');
  await expect(screen.getByRole('heading', 'My queue')).toBeVisible();
  await app.open('/#/records');
  await expect(screen.getByRole('heading', 'My queue')).toBeVisible();
});

test('signing out asks first, then forgets the key', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, MARIA);
  await expect(screen.getByRole('heading', 'Tracker')).toBeVisible();

  await screen.getByRole('button', 'Sign out').tap();
  await screen.getByRole('dialog', 'Sign out of Post-It?').getByRole('button', 'Stay signed in').tap();
  await expect(screen.getByRole('heading', 'Tracker')).toBeVisible();

  await signOut(screen);
  await browser.reload();
  await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
});

test('the welcome tour opens on a first sign-in, walks to the end, and does not come back', async ({ app, screen, browser }) => {
  await giveJanAQueue(app);
  await app.open('/');
  await pasteKey(screen, JAN);
  await screen.getByRole('dialog', 'Welcome to Post-It').getByRole('button', 'Show me around').tap();
  for (const step of ['My queue', 'Tracker', 'Open Next up']) {
    await screen.getByRole('dialog', step).getByRole('button', 'Next').tap();
  }
  await screen.getByRole('dialog', 'Help').getByRole('button', 'Done').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  await browser.reload();
  await expect(screen.getByRole('button', 'Sign out')).toBeVisible();
  await expect(screen.getByRole('dialog', 'Welcome to Post-It')).toHaveCount(0);
});
