/**
 * An agent's own FB details (2026-12-02.1): an agent reads the team, with no
 * one's email, and changes their own FB accounts and links, never anyone else's.
 */

import { describe, expect, it } from 'vitest';
import { createWorld } from './world';

type Member = { name: string; email: string; fbAccounts: string[]; fbProfileLink: string };
const teamOf = (reply: Record<string, unknown>) => reply['team'] as Member[];

describe("an agent's own FB details", () => {
  it('lets an agent read the team, with every email left out', () => {
    const w = createWorld();
    w.team.type(['Lia Gomez', 'lia@example.com', 'Admin', 'key-lia', '', 'TRUE']);
    const reply = w.call('jan', 'team');
    expect(reply).toMatchObject({ ok: true });
    const team = teamOf(reply);
    expect(team.map((m) => m.name)).toContain('Lia Gomez');
    expect(team.every((m) => m.email === '')).toBe(true);
    // An admin still gets them.
    expect(teamOf(w.call('maria', 'team')).find((m) => m.name === 'Lia Gomez')?.email).toBe('lia@example.com');
  });

  it("lets an agent change their own FB accounts and link, whatever the name's case", () => {
    const w = createWorld();
    const reply = w.call('jan', 'updatePerson', {
      name: 'jan dela cruz',
      fbProfiles: [{ account: 'JAN DELA CRUZ', link: 'https://www.facebook.com/jan.delacruz' }],
    });
    expect(reply).toMatchObject({ ok: true, person: { name: 'Jan Dela Cruz', fbAccounts: ['JAN DELA CRUZ'] } });
    expect(teamOf(w.call('maria', 'team')).find((m) => m.name === 'Jan Dela Cruz')).toMatchObject({
      fbAccounts: ['JAN DELA CRUZ'],
      fbProfileLink: 'https://www.facebook.com/jan.delacruz',
    });
  });

  it("refuses an agent changing anyone else's, and leaves theirs as it was", () => {
    const w = createWorld();
    const before = teamOf(w.call('maria', 'team')).find((m) => m.name === 'Ana Reyes');
    expect(w.call('jan', 'updatePerson', { name: 'Ana Reyes', fbAccounts: ['NOT ANA'] })).toEqual({
      ok: false,
      error: 'forbidden',
      message: 'You can change only your own FB accounts.',
    });
    expect(teamOf(w.call('maria', 'team')).find((m) => m.name === 'Ana Reyes')).toEqual(before);
  });

  it('still refuses an agent adding people, turning them off or making keys', () => {
    const w = createWorld();
    for (const [action, fields] of [
      ['addPerson', { name: 'X', role: 'Admin' }],
      ['setActive', { name: 'Ana Reyes', active: false }],
      ['newKey', { name: 'Jan Dela Cruz' }],
    ] as const) {
      expect(w.call('jan', action, fields)).toMatchObject({ ok: false, error: 'forbidden' });
    }
  });
});
