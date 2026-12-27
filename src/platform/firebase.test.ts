import { readFileSync } from 'node:fs';
import { inMemoryPersistence } from 'firebase/auth';
import { describe, expect, it } from 'vitest';
import { accountsFrom } from '@/config';
import { accountWords } from '@/core/account';
import { createFakePlatform } from './fake';
import { createFirebase, EMULATOR, firebaseTarget, KEYSTONE, LIVE, REGION } from './firebase';

describe('which Firebase project', () => {
  it('is the emulator in development and live in an installed app', () => {
    expect(firebaseTarget(true)).toBe(EMULATOR);
    expect(firebaseTarget(false, undefined, 'list-it')).toBe(LIVE);
  });

  it('is live in development only when asked for by name', () => {
    expect(firebaseTarget(true, 'live', 'list-it')).toBe(LIVE);
    expect(firebaseTarget(true, 'yes', 'list-it')).toBe(EMULATOR);
  });

  it("is Keystone's when this version uses Keystone's accounts, but still never in development unasked (D49)", () => {
    expect(firebaseTarget(false, undefined, 'keystone')).toBe(KEYSTONE);
    expect(firebaseTarget(true, 'live', 'keystone')).toBe(KEYSTONE);
    expect(firebaseTarget(true, undefined, 'keystone')).toBe(EMULATOR);
    expect(KEYSTONE.config.projectId).toBe('apg-keystone');
  });

  it("is Keystone's in this version, with nothing said in the build (D49)", () => {
    expect(accountsFrom(undefined)).toBe('keystone');
    expect(firebaseTarget(false, undefined)).toBe(KEYSTONE);
  });

  it('takes whose accounts from the build only when it names one of the two', () => {
    expect(accountsFrom('keystone')).toBe('keystone');
    expect(accountsFrom('list-it')).toBe('list-it');
    expect(accountsFrom('Keystone ')).toBe(accountsFrom(undefined));
  });

  it("says where to get an account in the words of the project it's in", () => {
    expect(Object.values(accountWords('keystone')).join(' ')).not.toMatch(/Listing Hub|People screen/);
    expect(accountWords('keystone').use).toBe('Use your Keystone account.');
    expect(accountWords('list-it').use).toBe('Use your Alpha Listing Hub account.');
  });

  it("may reach both projects' functions in the installed app", () => {
    const { security } = (JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as { app: { security: Record<'csp' | 'devCsp', Record<string, string>> } }).app;
    for (const target of [LIVE, KEYSTONE]) {
      const address = `https://${REGION}-${target.config.projectId}.cloudfunctions.net`;
      expect(security.csp['connect-src']?.split(' ')).toContain(address);
      expect(security.devCsp['connect-src']?.split(' ')).toContain(address);
    }
  });

  it('never points development at a real project', () => {
    expect(EMULATOR.config.projectId).toMatch(/^demo-/);
    expect(LIVE.emulator).toBeNull();
  });

  it('is none in the fake platform unless a test gives one', async () => {
    expect(await createFakePlatform().firebase()).toBeNull();
  });

  it('can send a reset link in the real one', () => {
    expect(typeof createFirebase(EMULATOR, [inMemoryPersistence]).resetPassword).toBe('function');
  });
});

// Against the emulator on this PC, with the hub's test accounts: in the hub's firebase/ folder run
// `npm run emulators`, then `FIREBASE_EMULATOR=1 npx vitest run src/platform/firebase.test.ts`.
describe.runIf(process.env['FIREBASE_EMULATOR'] === '1')('on the emulator', () => {
  const firebase = () => createFirebase(EMULATOR, [inMemoryPersistence]);

  it('signs an agent in, reads their role, and calls a posting function', async () => {
    const f = firebase();
    await f.signIn('agent@test', 'test-password');
    expect(await f.role(true)).toBe('agent');
    const start = await f.call<{ me: { role: string }; rules: { cooldownDays: number } }>('postingStart');
    expect(start.me.role).toBe('agent');
    expect(start.rules.cooldownDays).toBeGreaterThan(0);
    await f.signOut();
    expect(await f.role(false)).toBeNull();
  });

  it('gives an account with no role nothing', async () => {
    const f = firebase();
    await f.signIn('nobody@test', 'test-password');
    expect(await f.role(true)).toBeNull();
    await expect(f.call('postingStart')).rejects.toMatchObject({ code: 'functions/permission-denied' });
  });

  it('refuses a wrong password', async () => {
    await expect(firebase().signIn('agent@test', 'wrong-password')).rejects.toMatchObject({ code: 'auth/wrong-password' });
  });

  it('sends a reset link to an account, and refuses an email that is not one', async () => {
    const f = firebase();
    await expect(f.resetPassword!(' agent@test ')).resolves.toBeUndefined();
    await expect(f.resetPassword!('not-an-email')).rejects.toMatchObject({ code: 'auth/invalid-email' });
  });
});
