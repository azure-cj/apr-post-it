import { beforeEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ANA, ask, giveJanAQueue, JAN, MARIA, pasteKey, signIn, signOut, startAgain } from './support/post-it.ts';

// What an admin does: hand out the queues, watch the posts, fix the files, look after the team.
const LINK = 'https://www.facebook.com/groups/apgmain/posts/1029384801/';

beforeEach(startAgain);

test("a listing added to an agent's queue saves itself and is on their My queue", async ({ app, screen }) => {
  await signIn({ app, screen }, MARIA);
  await screen.getByRole('navigation', 'Main').getByRole('link', 'Assign').tap();
  await screen.getByRole('list', 'Agents').getByRole('button', /^Ana Reyes/).tap();
  const queue = screen.getByRole('dialog', "Ana Reyes's queue");
  await queue.getByRole('searchbox', 'Search listings').fill('River');
  await queue.getByRole('button', /^Add River Park Warehouse/).tap();
  await expect(queue.getByText('Saved. 1 listing, due Fri Mar 13.')).toBeVisible();
  await queue.getByRole('button', "Close Ana Reyes's queue").tap();
  await expect(queue).toHaveCount(0);

  await signOut(screen);
  await pasteKey(screen, ANA);
  await screen.getByRole('dialog', 'Welcome to Post-It').getByRole('button', 'Skip tour').tap();
  await expect(screen.getByRole('region', 'Next up').getByRole('link', /River Park Warehouse/)).toBeVisible();
});

test("clearing an agent's queue asks first, and leaves them nothing to post", async ({ app, screen, browser }) => {
  await giveJanAQueue(app);
  await signIn({ app, screen }, MARIA);
  await app.open('/#/assign');
  await screen.getByRole('button', "Clear Jan Dela Cruz's queue").tap();
  await screen.getByRole('dialog').getByRole('button', /^Clear/).tap();
  await expect(screen.getByRole('button', /^Jan Dela Cruz No queue/)).toBeVisible();

  await browser.reload();
  await expect(screen.getByRole('button', /^Jan Dela Cruz No queue/)).toBeVisible();
});

test('Tracker names the files to fix, and what each is missing', async ({ app, screen }) => {
  await signIn({ app, screen }, MARIA);
  await screen.getByRole('button', 'View the files to fix').tap();
  const files = screen.getByRole('dialog');

  await expect(files.getByRole('list', 'No separator')).toContainText('Verdant Hills Lot 9');
  await files.getByRole('button', /^No photos/).tap();
  await expect(files.getByRole('list', 'No photos')).toContainText('1201');
});

test("Records counts the week's posts by agent", async ({ app, screen }) => {
  await ask(app, JAN, 'logPost', { property: 'Casa Amara', propertyId: 'F-casa', fbAccount: 'APG Main', postLink: LINK, status: 'Posted' });
  await signIn({ app, screen }, MARIA);
  await screen.getByRole('navigation', 'Main').getByRole('link', 'Records').tap();

  await expect(screen.getByText(/^Mon Mar 9: 1 posts?, 1 posted, 0 pending\./)).toBeVisible();
  await expect(screen.getByRole('list', 'Top three')).toContainText('Jan Dela Cruz');
});

test('a person added to the team signs in with the key shown once', async ({ app, screen }) => {
  await signIn({ app, screen }, MARIA);
  await app.open('/#/settings');
  await screen.getByRole('button', 'Add person').tap();
  const add = screen.getByRole('dialog', 'Add person');
  await add.getByRole('textbox', 'Agent name').fill('Liza Ramos');
  await add.getByRole('textbox', 'FB broker name').fill('APG Liza');
  await add.getByRole('button', 'Add person').tap();
  const shown = screen.getByRole('dialog', 'Liza Ramos added');
  const key = (await shown.getByText(/^[0-9a-f]{32}$/).textContent()) ?? '';
  await shown.getByRole('button', 'Done').tap();
  await expect(screen.getByRole('button', 'Liza Ramos')).toBeVisible();

  await signOut(screen);
  await pasteKey(screen, { name: 'Liza Ramos', key, role: 'Agent' });
  await screen.getByRole('dialog', 'Welcome to Post-It').getByRole('button', 'Skip tour').tap();
  await expect(screen.getByText('Nothing in your queue')).toBeVisible();
});

test('a person turned off can no longer sign in', async ({ app, screen }) => {
  await signIn({ app, screen }, MARIA);
  await app.open('/#/settings');
  await screen.getByRole('button', ANA.name).tap();
  await screen.getByRole('complementary', /^Ana Reyes/).getByRole('button', 'Turn off').tap();
  await screen.getByRole('dialog', 'Turn off Ana Reyes?').getByRole('button', 'Turn off').tap();
  await expect(screen.getByRole('row', /^Ana Reyes/)).toContainText('Inactive');

  await signOut(screen);
  await pasteKey(screen, ANA);
  await expect(screen.getByRole('alert')).toBeVisible();
  await expect(screen.getByRole('heading', 'Sign in')).toBeVisible();
});

test('a rule changed in Settings is kept, and one out of range is not saved', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, MARIA);
  await app.open('/#/settings');
  await screen.getByRole('tab', 'Rules').tap();
  const rules = screen.getByRole('tabpanel', 'Rules');
  const perWeek = rules.getByRole('textbox', /^Listings per week/);
  await perWeek.fill('500');
  await rules.getByRole('button', 'Save').tap();
  await expect(rules.getByText(/^Use a whole number from/)).toBeVisible();

  await perWeek.fill('25');
  await rules.getByRole('button', 'Save').tap();
  await expect(rules.getByText(/^Saved/)).toBeVisible();

  await browser.reload();
  await screen.getByRole('tab', 'Rules').tap();
  await expect(perWeek).toHaveValue('25');
});
