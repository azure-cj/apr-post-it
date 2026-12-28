import type { App, Screen } from 'e2e';
import type { Browser } from '@e2e-dev/web';

/** The made-up people of src/server-tests/world.ts, by the key each signs in with. */
export const JAN = { name: 'Jan Dela Cruz', key: 'key-jan', role: 'Agent' } as const;
export const ANA = { name: 'Ana Reyes', key: 'key-ana', role: 'Agent' } as const;
export const MARIA = { name: 'Maria Santos', key: 'key-maria', role: 'Admin' } as const;

export interface Person {
  readonly name: string;
  readonly key: string;
  /** The word the sign-in screen has for the role: an intern is an Agent there. */
  readonly role: 'Agent' | 'Admin';
}

/** Monday of the week every test runs in (support/fixed-clock.js). */
export const WEEK = '2026-03-09';

const CASA = { property: 'Casa Amara', propertyId: 'F-casa' };
const RIVER = { property: 'River Park Warehouse', propertyId: 'F-river' };

interface Fixtures {
  readonly app: App;
  readonly screen: Screen;
  readonly browser: Browser;
}

/** New spreadsheets, and a browser that reaches nothing but this computer: no Drive photos, no maps. */
export async function startAgain({ app, browser }: Pick<Fixtures, 'app' | 'browser'>): Promise<void> {
  const reply = await fetch(`${app.baseUrl}/reset`, { method: 'POST' });
  if (!reply.ok) throw new Error(`The server did not start again: ${await reply.text()}`);
  await browser.route(/^https:/, (route) => route.abort());
}

/** One request to the server as `person`, to set up what a test starts from. The screens are what a test checks. */
export async function ask(app: App, person: Person, action: string, fields: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const reply = await fetch(`${app.baseUrl}/exec`, { method: 'POST', body: JSON.stringify({ ...fields, action, key: person.key }) });
  const answer = (await reply.json()) as Record<string, unknown>;
  if (answer.ok !== true) throw new Error(`${action} was refused: ${JSON.stringify(answer)}`);
  return answer;
}

/** Jan's queue this week: Casa Amara, then River Park Warehouse. */
export function giveJanAQueue(app: App): Promise<Record<string, unknown>> {
  return ask(app, MARIA, 'saveQueue', { assignedTo: JAN.name, week: WEEK, items: [CASA, RIVER] });
}

/** Pastes `key` on the sign-in screen, which must be the one showing. */
export async function pasteKey(screen: Screen, person: Person): Promise<void> {
  // The startup screen lies over sign-in at first, and a tap waits for it to go.
  await screen.getByRole('radio', person.role).tap();
  await screen.getByLabel('Your key').fill(person.key);
  await screen.getByRole('button', 'Sign in').tap();
}

/** Signs in as someone new to this computer, and closes the welcome tour, which stops the other tours too. */
export async function signIn({ app, screen }: Pick<Fixtures, 'app' | 'screen'>, person: Person): Promise<void> {
  await app.open('/');
  await pasteKey(screen, person);
  await screen.getByRole('dialog', 'Welcome to Post-It').getByRole('button', 'Skip tour').tap();
  await screen.getByRole('button', 'Sign out').waitFor();
}

/** Signs out, for someone else to sign in on the same computer. */
export async function signOut(screen: Screen): Promise<void> {
  await screen.getByRole('button', 'Sign out').tap();
  await screen.getByRole('dialog', 'Sign out of Post-It?').getByRole('button', 'Sign out').tap();
  await screen.getByRole('heading', 'Sign in').waitFor();
}
