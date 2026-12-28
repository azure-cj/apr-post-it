/**
 * The team from Firebase (v13): signed in by account, Post-It's people are
 * Alpha Listing Hub's (its listPeople, asked with the admin's sign-in). Agent is
 * Intern, admin or owner is Admin; a scanner or no role is left out. The Team
 * tab only keeps FB accounts and profile links, by email.
 */

import { describe, expect, it } from 'vitest';
import { createWorld } from './world';

const LOOKUP = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyCO7e6rg1geJWrjN1K_0-wX2ZiJek3kENQ';
const LIST_PEOPLE = 'https://asia-southeast1-apr-listing-live.cloudfunctions.net/listPeople';

const KEYSTONE_LOOKUP = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyCZEfkAEwHei92MB5YcKlyzFrnUlgo_cgc';
const KEYSTONE_PEOPLE = 'https://asia-southeast1-apg-keystone.cloudfunctions.net/listPeople';

const ACCOUNTS: Record<string, { email: string; displayName: string; role: string }> = {
  'token-boss': { email: 'thealphapremiergroup@gmail.com', displayName: 'APG', role: 'admin' },
  'token-cj': { email: 'cj@aureo.com', displayName: 'cj', role: 'agent' },
};

const PEOPLE = [
  { uid: 'u1', name: 'APG Admin', email: 'thealphapremiergroup@gmail.com', role: 'admin', active: true },
  { uid: 'u2', name: 'CJ', email: 'CJ@aureo.com', role: 'agent', active: true },
  { uid: 'u3', name: 'Off Agent', email: 'off@apg.test', role: 'agent', active: false },
  { uid: 'u4', name: 'Scanner', email: 'scan@apg.test', role: 'scanner', active: true },
  { uid: 'u5', name: 'No Role', email: 'none@apg.test', role: null, active: true },
];

function world(listPeople: { code: number; body: string } = { code: 200, body: JSON.stringify({ result: { people: PEOPLE } }) }) {
  const w = createWorld();
  // A sheet-only person (Maria and the others in createWorld are too): not on Firebase, so not on the team.
  w.team.type(['Sheet Only', 'sheet@apg.test', 'Intern', 'key-sheet', '', 'TRUE']);
  w.team.type(['CJ Aureo', 'cj@aureo.com', 'Admin', '', 'Cyrus, Kevs', 'FALSE']);
  w.project.web.respondTo(LOOKUP, (payload) => {
    const a = ACCOUNTS[(JSON.parse(payload) as { idToken: string }).idToken];
    if (!a) return { code: 400, body: '{}' };
    return { code: 200, body: JSON.stringify({ users: [{ localId: 'u', email: a.email, displayName: a.displayName, customAttributes: JSON.stringify({ role: a.role }) }] }) };
  });
  const asked: string[] = [];
  w.project.web.respondTo(LIST_PEOPLE, (_payload, headers) => {
    asked.push(headers['Authorization'] ?? '');
    return listPeople;
  });
  return { w, asked };
}

describe('the team, from Firebase', () => {
  it("lists Firebase's people with Post-It roles, and the FB accounts kept for their email", () => {
    const { w, asked } = world();
    const reply = w.project.post({ action: 'team', idToken: 'token-boss' }) as { ok: boolean; team: { name: string }[] };
    expect(reply.ok).toBe(true);
    expect(reply.team).toEqual([
      { name: 'APG Admin', role: 'Admin', email: 'thealphapremiergroup@gmail.com', fbAccounts: [], fbProfiles: [], fbProfileLink: '', active: true },
      {
        name: 'CJ',
        role: 'Intern',
        email: 'cj@aureo.com',
        fbAccounts: ['Cyrus', 'Kevs'],
        fbProfiles: [{ account: 'Cyrus', link: '' }, { account: 'Kevs', link: '' }],
        fbProfileLink: '',
        active: true,
      },
      { name: 'Off Agent', role: 'Intern', email: 'off@apg.test', fbAccounts: [], fbProfiles: [], fbProfileLink: '', active: false },
    ]);
    expect(asked).toEqual(['Bearer token-boss']);
  });

  it("credits an intern's own calls under the People screen's name, once an admin has read the team", () => {
    const { w } = world();
    expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ name: 'cj' });
    w.project.post({ action: 'team', idToken: 'token-boss' });
    w.project.cache.clear();
    expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ name: 'CJ', role: 'Intern', fbAccounts: ['Cyrus', 'Kevs'] });
  });

  it('gives queues only to an active agent or admin on Firebase, not to one only on the sheet', () => {
    const { w } = world();
    const date = '2026-03-09';
    const ok = w.project.post({ action: 'saveQueues', idToken: 'token-boss', date, queues: [{ assignedTo: 'CJ', items: [] }] });
    expect(ok).toMatchObject({ ok: true });
    // An admin (or owner) may be given a queue too (D31).
    const admin = w.project.post({ action: 'saveQueues', idToken: 'token-boss', date, queues: [{ assignedTo: 'APG Admin', items: [] }] });
    expect(admin).toMatchObject({ ok: true });
    const sheetOnly = w.project.post({ action: 'saveQueues', idToken: 'token-boss', date, queues: [{ assignedTo: 'Sheet Only', items: [] }] });
    expect(sheetOnly).toMatchObject({ ok: false, error: 'bad-intern' });
    const off = w.project.post({ action: 'saveQueues', idToken: 'token-boss', date, queues: [{ assignedTo: 'Off Agent', items: [] }] });
    expect(off).toMatchObject({ ok: false, error: 'bad-intern' });
  });

  it("saves FB accounts on the Team tab by email, making the row when there is none", () => {
    const { w } = world();
    const reply = w.project.post({
      action: 'updatePerson',
      idToken: 'token-boss',
      name: 'APG Admin',
      fbProfiles: [{ account: 'APG Page', link: 'facebook.com/apg' }],
    });
    expect(reply).toMatchObject({ ok: true, person: { name: 'APG Admin', fbAccounts: ['APG Page'], fbProfiles: [{ account: 'APG Page', link: 'https://facebook.com/apg' }] } });
    const team = w.project.post({ action: 'team', idToken: 'token-boss' }) as { team: { name: string; fbAccounts: string[] }[] };
    expect(team.team.find((m) => m.name === 'APG Admin')?.fbAccounts).toEqual(['APG Page']);

    // An existing row keeps its place and takes the Firebase name.
    w.project.post({ action: 'updatePerson', idToken: 'token-boss', name: 'CJ', fbProfiles: [{ account: 'Cyrus' }] });
    const rows = w.team.show().filter((r) => String(r[1]).toLowerCase() === 'cj@aureo.com');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[0]).toBe('CJ');
  });

  it("refuses adding or turning off people: that's the People screen's job", () => {
    const { w } = world();
    expect(w.project.post({ action: 'addPerson', idToken: 'token-boss', name: 'X', role: 'Intern' })).toMatchObject({ ok: false, error: 'hub-people' });
    expect(w.project.post({ action: 'setActive', idToken: 'token-boss', name: 'CJ', active: false })).toMatchObject({ ok: false, error: 'hub-people' });
  });

  it("says so when Alpha Listing Hub can't be read", () => {
    const { w } = world({ code: 403, body: '{"error":{"status":"PERMISSION_DENIED"}}' });
    expect(w.project.post({ action: 'team', idToken: 'token-boss' })).toMatchObject({
      ok: false,
      error: "Couldn't read the people from Alpha Listing Hub. Try again.",
    });
  });

  describe("for an agent, when Hub lists its people only for an admin (2026-12-02.2)", () => {
    /** listPeople answers an admin's sign-in, and refuses anyone else's. */
    function hubForAdmins() {
      const { w, asked } = world();
      w.project.web.respondTo(LIST_PEOPLE, (_payload, headers) => {
        asked.push(headers['Authorization'] ?? '');
        return headers['Authorization'] === 'Bearer token-boss'
          ? { code: 200, body: JSON.stringify({ result: { people: PEOPLE } }) }
          : { code: 403, body: '{"error":{"status":"PERMISSION_DENIED"}}' };
      });
      return { w, asked };
    }

    it('shows the team as an admin last read it, without emails', () => {
      const { w } = hubForAdmins();
      w.project.post({ action: 'team', idToken: 'token-boss' });
      w.project.cache.clear();
      const reply = w.project.post({ action: 'team', idToken: 'token-cj' }) as { ok: boolean; team: { name: string; email: string; role: string }[] };
      expect(reply.ok).toBe(true);
      expect(reply.team.map((m) => `${m.name} ${m.role}`)).toEqual(['APG Admin Admin', 'CJ Intern', 'Off Agent Intern']);
      expect(reply.team.every((m) => m.email === '')).toBe(true);
    });

    it('shows the agent alone before any admin has read it, and lets them save their own FB details', () => {
      const { w } = hubForAdmins();
      const reply = w.project.post({ action: 'team', idToken: 'token-cj' }) as { ok: boolean; team: { name: string; fbAccounts: string[] }[] };
      expect(reply).toMatchObject({ ok: true, team: [{ name: 'cj', fbAccounts: ['Cyrus', 'Kevs'] }] });
      const saved = w.project.post({ action: 'updatePerson', idToken: 'token-cj', name: 'cj', fbProfiles: [{ account: 'CJ APG', link: '' }] });
      expect(saved).toMatchObject({ ok: true, person: { name: 'cj', fbAccounts: ['CJ APG'] } });
      expect(w.project.post({ action: 'updatePerson', idToken: 'token-cj', name: 'APG Admin', fbAccounts: ['X'] })).toMatchObject({ ok: false, error: 'forbidden' });
    });

    it('still tells an admin when Hub cannot be read', () => {
      const { w } = world({ code: 500, body: '{}' });
      expect(w.project.post({ action: 'team', idToken: 'token-boss' })).toMatchObject({ ok: false });
    });
  });

  describe("signed in from Keystone's project (D49)", () => {
    /** The CEO and an agent there. The old project knows neither, and Keystone lists its people for an admin only. */
    function keystone(code = 200, extra: readonly Record<string, unknown>[] = []) {
      const { w, asked } = world();
      const accounts: Record<string, { email: string; displayName: string; role: string }> = {
        'k-ceo': { email: 'ceo@alphapremiergroup.test', displayName: 'CEO', role: 'owner' },
        'k-cj': { email: 'cj@alphapremiergroup.test', displayName: 'cj k', role: 'agent' },
      };
      w.team.type(['CJ', 'cj@alphapremiergroup.test', 'Intern', '', 'Cyrus K', 'TRUE']);
      w.project.web.respondTo(KEYSTONE_LOOKUP, (payload) => {
        const a = accounts[(JSON.parse(payload) as { idToken: string }).idToken];
        if (!a) return { code: 400, body: '{}' };
        return { code: 200, body: JSON.stringify({ users: [{ email: a.email, displayName: a.displayName, customAttributes: JSON.stringify({ role: a.role }) }] }) };
      });
      const askedKeystone: string[] = [];
      w.project.web.respondTo(KEYSTONE_PEOPLE, (_payload, headers) => {
        askedKeystone.push(headers['Authorization'] ?? '');
        if (code !== 200 || headers['Authorization'] !== 'Bearer k-ceo') return { code: code === 200 ? 403 : code, body: '{}' };
        const people = [
          ...extra,
          { uid: 'k1', name: 'The CEO', email: 'ceo@alphapremiergroup.test', role: 'owner', active: true, keystoneRole: 'owner' },
          { uid: 'k2', name: 'CJ of Keystone', email: 'cj@alphapremiergroup.test', role: 'agent', active: true, keystoneRole: 'marketing-intern' },
          { uid: 'k3', name: 'Gone', email: 'gone@alphapremiergroup.test', role: 'agent', active: false, keystoneRole: null },
        ];
        return { code: 200, body: JSON.stringify({ result: { people, peopleFrom: 'keystone' } }) };
      });
      return { w, asked, askedKeystone };
    }

    it("has Keystone's people for its team, and never sends that sign-in to the old project's list", () => {
      const { w, asked, askedKeystone } = keystone();
      const reply = w.project.post({ action: 'team', idToken: 'k-ceo' }) as { team: { name: string; role: string; active: boolean; fbAccounts: string[] }[] };
      expect(reply.team.map((m) => `${m.name} ${m.role} ${m.active}`)).toEqual(['The CEO Admin true', 'CJ of Keystone Intern true', 'Gone Intern false']);
      expect(reply.team[1]?.fbAccounts).toEqual(['Cyrus K']);
      expect(askedKeystone).toEqual(['Bearer k-ceo']);
      expect(asked).toEqual([]);
    });

    describe('with the old email and the Keystone one on the same Team row', () => {
      /** One row for CJ, typed the way a person might, and no other row with either email. */
      function sharedRow(cell: string) {
        const { w } = keystone();
        const at = (email: string) => w.team.show().findIndex((r) => r[1] === email) + 1;
        w.team.typeAt(at('cj@alphapremiergroup.test'), 2, '');
        w.team.typeAt(at('cj@aureo.com'), 2, cell);
        w.project.cache.clear();
        return w;
      }
      const emailsOf = (w: ReturnType<typeof sharedRow>) => w.team.show().map((r) => String(r[1])).filter((e) => /cj@/i.test(e));

      it.each(['cj@aureo.com, cj@alphapremiergroup.test', 'CJ@alphapremiergroup.test cj@Aureo.com', 'cj@aureo.com\ncj@alphapremiergroup.test'])(
        'finds the FB accounts from either sign-in: %j',
        (cell) => {
          const w = sharedRow(cell);
          expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ fbAccounts: ['Cyrus', 'Kevs'] });
          expect(w.project.post({ action: 'ping', idToken: 'k-cj' })).toMatchObject({ fbAccounts: ['Cyrus', 'Kevs'] });
        },
      );

      it('keeps both emails when FB accounts are saved, from either side, and makes no second row', () => {
        const both = 'cj@aureo.com, cj@alphapremiergroup.test';
        const w = sharedRow(both);
        w.project.post({ action: 'updatePerson', idToken: 'k-ceo', name: 'CJ of Keystone', fbProfiles: [{ account: 'New Page' }] });
        expect(emailsOf(w)).toEqual([both]);
        expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ fbAccounts: ['New Page'] });

        w.project.post({ action: 'updatePerson', idToken: 'token-boss', name: 'CJ', fbProfiles: [{ account: 'Old Side' }] });
        expect(emailsOf(w)).toEqual([both]);
        expect(w.project.post({ action: 'ping', idToken: 'k-cj' })).toMatchObject({ fbAccounts: ['Old Side'] });
      });

      it('does not take an email that only contains theirs', () => {
        const w = sharedRow('xcj@aureo.com, cj@alphapremiergroup.test.ph');
        expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ fbAccounts: [] });
        expect(w.project.post({ action: 'ping', idToken: 'k-cj' })).toMatchObject({ fbAccounts: [] });
      });
    });

    it("marks Keystone's interns, whatever they may open, and nobody else", () => {
      const { w } = keystone(200, [
        { uid: 'k4', name: 'IT', email: 'it@apg.test', role: 'admin', active: true, keystoneRole: 'it-intern' },
        { uid: 'k5', name: 'HR', email: 'hr@apg.test', role: 'admin', active: true, keystoneRole: 'hr-intern' },
        { uid: 'k6', name: 'Staff', email: 'staff@apg.test', role: 'admin', active: true, keystoneRole: 'staff' },
        { uid: 'k7', name: 'Odd', email: 'odd@apg.test', role: 'admin', active: true, keystoneRole: 'internal' },
      ]);
      type Team = { team: { name: string; role: string; intern?: boolean }[] };
      const marks = (idToken: string) =>
        (w.project.post({ action: 'team', idToken }) as Team).team.map((m) => `${m.name} ${m.role}${m.intern === undefined ? '' : ` intern:${m.intern}`}`);
      const expected = ['IT Admin intern:true', 'HR Admin intern:true', 'Staff Admin', 'Odd Admin', 'The CEO Admin', 'CJ of Keystone Intern intern:true', 'Gone Intern'];
      expect(marks('k-ceo')).toEqual(expected);
      // An agent gets the team as an admin last read it.
      expect(marks('k-cj')).toEqual(expected);
      // The old project sends no Keystone role: nobody is marked.
      expect(marks('token-boss').some((m) => m.includes('intern:'))).toBe(false);
    });

    it('saves a queue and FB accounts for an IT intern, who is an admin here', () => {
      const { w } = keystone(200, [{ uid: 'k4', name: 'IT', email: 'it@apg.test', role: 'admin', active: true, keystoneRole: 'it-intern' }]);
      const queue = w.project.post({ action: 'saveQueues', idToken: 'k-ceo', date: '2026-03-09', queues: [{ assignedTo: 'IT', items: [] }] });
      expect(queue).toMatchObject({ ok: true });
      const reply = w.project.post({ action: 'updatePerson', idToken: 'k-ceo', name: 'IT', fbProfiles: [{ account: 'IT Page' }] });
      expect(reply).toMatchObject({ ok: true, person: { name: 'IT', role: 'Admin', intern: true, fbAccounts: ['IT Page'] } });
    });

    describe("with a person's old record, turned off, beside their Keystone account", () => {
      // List-It keeps both, and may list the old one first.
      const OLD = { uid: 'old', name: ' cj of keystone ', email: 'cj@aureo.com', role: 'agent', active: false, keystoneRole: null };
      type Team = { team: { name: string; email: string; active: boolean; fbAccounts: string[] }[] };
      const teamOf = (w: ReturnType<typeof keystone>['w'], idToken: string) => (w.project.post({ action: 'team', idToken }) as Team).team;

      it('shows them once, as the active one, to an admin and to an agent', () => {
        const { w } = keystone(200, [OLD]);
        const team = teamOf(w, 'k-ceo');
        expect(team.map((m) => `${m.name} ${m.active}`)).toEqual(['The CEO true', 'CJ of Keystone true', 'Gone false']);
        expect(team[1]).toMatchObject({ email: 'cj@alphapremiergroup.test', fbAccounts: ['Cyrus K'] });
        expect(teamOf(w, 'k-cj').map((m) => m.name)).toEqual(['The CEO', 'CJ of Keystone', 'Gone']);
      });

      it("saves FB accounts for the active one, and leaves the old email's row alone", () => {
        const { w } = keystone(200, [OLD]);
        const reply = w.project.post({ action: 'updatePerson', idToken: 'k-ceo', name: 'CJ of Keystone', fbProfiles: [{ account: 'New Page' }] });
        expect(reply).toMatchObject({ ok: true, person: { email: 'cj@alphapremiergroup.test', active: true } });
        expect(w.project.post({ action: 'ping', idToken: 'k-cj' })).toMatchObject({ fbAccounts: ['New Page'] });
        expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ fbAccounts: ['Cyrus', 'Kevs'] });
      });

      it('still shows two active people of one name, and two who are both off', () => {
        const active = keystone(200, [{ ...OLD, active: true }]).w;
        expect(teamOf(active, 'k-ceo').filter((m) => /cj of keystone/i.test(m.name))).toHaveLength(2);
        const off = keystone(200, [{ ...OLD, name: 'Gone' }]).w;
        expect(teamOf(off, 'k-ceo').filter((m) => m.name === 'Gone')).toHaveLength(2);
      });
    });

    it("keeps each project's names and people apart", () => {
      const { w } = keystone();
      w.project.post({ action: 'team', idToken: 'k-ceo' });
      // Reading the old project's team after must not lose Keystone's.
      w.project.post({ action: 'team', idToken: 'token-boss' });
      w.project.cache.clear();
      expect(w.project.post({ action: 'ping', idToken: 'k-cj' })).toMatchObject({ name: 'CJ of Keystone', fbAccounts: ['Cyrus K'] });
      expect(w.project.post({ action: 'ping', idToken: 'token-cj' })).toMatchObject({ name: 'CJ' });
      const mine = w.project.post({ action: 'team', idToken: 'k-cj' }) as { team: { name: string }[] };
      expect(mine.team.map((m) => m.name)).toEqual(['The CEO', 'CJ of Keystone', 'Gone']);
    });

    it('names Keystone when people are added here or cannot be read', () => {
      expect(keystone().w.project.post({ action: 'addPerson', idToken: 'k-ceo', name: 'X', role: 'Intern' })).toMatchObject({
        error: 'hub-people',
        message: "People are added and turned off in Keystone's User Accounts.",
      });
      expect(keystone(500).w.project.post({ action: 'team', idToken: 'k-ceo' })).toMatchObject({ ok: false, error: "Couldn't read the people from Keystone. Try again." });
    });
  });

  it('keeps the Team tab for a copy still on keys', () => {
    const { w } = world();
    const team = w.call('maria', 'team') as { team: { name: string }[] };
    expect(team.team.map((m) => m.name)).toContain('Sheet Only');
  });
});
