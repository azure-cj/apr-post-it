import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button, CloseButton, Chip, EmptyState, Icon, Notice, PAGE_SIZE, Pagination, Pill, SearchBox, Spinner, TextInput, usePaged } from '../../components';
import { samePerson, type TeamMember } from '@/core/summary';
import type { AddPersonInput, UpdatePersonInput } from '@/core/tracker';
import type { FbProfile, PostLogEntry } from '@/core/types';
import { cleanProfiles, FbAccountsField, profilesOf, profilesProblem, sameProfiles, type ProfilesProblem } from './FbAccountsField';
import { PersonDialog } from './PersonDialog';
import { ConfirmAction, KeyOnce, sentence } from './SettingsShared';
import { roleWord } from '@/core/types';

export interface SettingsTeamProps {
  /** The Team tab without its keys, in its own order. Null: not read yet, or the web app doesn't send it. */
  readonly team: readonly TeamMember[] | null;
  /** Who is signed in: they can't turn themselves off or make themselves a new key. */
  readonly me?: string | undefined;
  /** Unused since 1.1.10 (the panel's This week went): kept so callers needn't change. */
  readonly posts?: readonly PostLogEntry[] | null | undefined;
  /** Today, yyyy-MM-dd (Manila). */
  readonly today: string;
  /**
   * An agent's view (1.1.10): the whole team to look at, only their own FB
   * details to change, and their own panel open on arrival. No access controls.
   */
  readonly ownOnly?: boolean | undefined;
  readonly loading?: boolean | undefined;
  /** Why the team couldn't be read, as a sentence. */
  readonly error?: string | null | undefined;
  readonly onAddPerson?: ((input: AddPersonInput) => Promise<{ readonly key: string; readonly warning?: string }>) | undefined;
  readonly onSetActive?: ((name: string, active: boolean) => Promise<unknown>) | undefined;
  readonly onUpdatePerson?: ((name: string, changes: UpdatePersonInput) => Promise<unknown>) | undefined;
  readonly onNewKey?: ((name: string) => Promise<string>) | undefined;
  readonly onOpenLink?: ((url: string) => void) | undefined;
  readonly onCopy?: ((text: string) => void) | undefined;
  /** Unused since 1.1.10: the panel no longer links to the agents' week. */
  readonly onOpenInterns?: (() => void) | undefined;
  /** The team is Alpha Listing Hub's people (v13): said above the list. */
  readonly managedInHub?: boolean | undefined;
}

/** Add person lives in the page header (the screen's one gold button); this tab runs its dialogs. */
interface AddingProps {
  readonly adding?: boolean | undefined;
  readonly onAddingChange?: ((adding: boolean) => void) | undefined;
}

type Filter = 'interns' | 'admins' | 'off';

/** What a dialog on this tab is doing. */
type Open =
  | { readonly kind: 'newKey'; readonly name: string }
  | { readonly kind: 'active'; readonly name: string; readonly active: boolean }
  | { readonly kind: 'key'; readonly name: string; readonly key: string; readonly added: boolean; readonly warning?: string };

const isOn = (m: TeamMember) => m.active !== false;

/**
 * The team as a slim table with a search and filters. Whoever is signed in is
 * first, marked, with a button to their own details (1.1.10). A row opens the
 * person in a side panel: their FB details (edited in place) and their access.
 */
export function SettingsTeam({
  team,
  me,
  ownOnly = false,
  loading = false,
  error,
  onAddPerson,
  onSetActive,
  onUpdatePerson,
  onNewKey,
  onOpenLink,
  onCopy,
  adding = false,
  onAddingChange,
  managedInHub = false,
}: SettingsTeamProps & AddingProps) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set());
  // An agent comes here for their own details: those are open on arrival.
  const [picked, setPicked] = useState<string | null>(ownOnly && me ? me : null);
  const [open, setOpen] = useState<Open | null>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const close = () => setOpen(null);

  const people = team ?? [];
  const counts = useMemo(
    () => ({
      interns: people.filter((m) => m.role === 'Intern').length,
      admins: people.filter((m) => m.role === 'Admin').length,
      off: people.filter((m) => !isOn(m)).length,
    }),
    [people],
  );

  const isMe = (m: TeamMember) => me !== undefined && samePerson(m.name, me);
  const mine = people.find(isMe) ?? null;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const roles = filters.has('interns') || filters.has('admins');
    const found = people.filter((m) => {
      if (roles && !((filters.has('interns') && m.role === 'Intern') || (filters.has('admins') && m.role === 'Admin'))) return false;
      if (filters.has('off') && isOn(m)) return false;
      if (!q) return true;
      return [m.name, ...(m.fbAccounts ?? [])].some((text) => text.toLowerCase().includes(q));
    });
    // You first, wherever the Team tab has you.
    return [...found.filter(isMe), ...found.filter((m) => !isMe(m))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, query, filters, me]);

  const member = picked ? people.find((m) => samePerson(m.name, picked)) ?? null : null;
  const paged = usePaged(shown, PAGE_SIZE, [query.trim().toLowerCase(), ...[...filters].sort()].join('|'));

  const toggle = (filter: Filter, on: boolean) =>
    setFilters((now) => {
      const next = new Set(now);
      if (on) next.add(filter);
      else next.delete(filter);
      return next;
    });

  const closePanel = () => {
    const name = picked;
    setPicked(null);
    if (name) rows.current.get(name)?.focus();
  };

  const body = error ? (
    <Notice tone="danger" live>
      {error}
    </Notice>
  ) : loading && !team ? (
    <div className="settings__waiting">
      <Spinner label="Reading the team" />
      <span>Reading the team…</span>
    </div>
  ) : team === null ? (
    <EmptyState headingLevel={3} title="Team not loaded">
      The web app didn&rsquo;t send it.
    </EmptyState>
  ) : team.length === 0 ? (
    <EmptyState headingLevel={3} title="No one yet">
      Add your first agent.
    </EmptyState>
  ) : shown.length === 0 ? (
    <EmptyState
      headingLevel={3}
      title="No one matches"
      action={
        <Button
          size="small"
          onClick={() => {
            setQuery('');
            setFilters(new Set());
          }}
        >
          Clear filters
        </Button>
      }
    />
  ) : (
    <>
      <table className="team-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">FB broker name</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody ref={paged.topRef}>
          {paged.items.map((m, index) => {
            const self = me !== undefined && samePerson(m.name, me);
            const selected = member !== null && samePerson(m.name, member.name);
            const accounts = m.fbAccounts ?? [];
            return (
              <tr
                key={`${index}-${m.name}`}
                className={['team-table__row', self ? 'team-table__row--you' : null, selected ? 'team-table__row--on' : null, isOn(m) ? null : 'team-table__row--off']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setPicked(m.name)}
              >
                <td className="team-table__name">
                  <button
                    type="button"
                    className="team-table__open"
                    aria-expanded={selected}
                    ref={(el) => {
                      if (el) rows.current.set(m.name, el);
                      else rows.current.delete(m.name);
                    }}
                  >
                    {m.name}
                  </button>
                  {self ? <span className="settings__you">You</span> : null}
                  {m.role === 'Admin' ? <span className="team-table__role">Admin</span> : null}
                </td>
                <td>{accounts.length === 0 ? <span className="settings__muted">—</span> : accounts.join(', ')}</td>
                <td>
                  {isOn(m) ? (
                    <Pill tone="ok" dot>
                      Active
                    </Pill>
                  ) : (
                    <Pill tone="neutral">Inactive</Pill>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination {...paged.pagination} className="team__pages" />
    </>
  );

  return (
    <div className={['team', member ? 'team--panel' : null].filter(Boolean).join(' ')}>
      <div className="team__main">
        {ownOnly ? (
          <p className="team__own-note">You can change your own FB broker name and profile link. Ask an admin for anything else.</p>
        ) : managedInHub ? (
          <Notice tone="info" className="team__hub">
            People, their roles and who is turned off come from Alpha Listing Hub&apos;s People screen. Here you set each
            person&apos;s FB accounts.
          </Notice>
        ) : null}
        <div className="team__bar">
          <SearchBox
            className="team__search"
            label="Search the team"
            placeholder="Search the team"
            value={query}
            onValueChange={setQuery}
          />
          {/* My FB details first, Agents last (by request, 15 Dec). */}
          {mine && (member === null || !samePerson(member.name, mine.name)) ? (
            <Button size="small" className="team__mine" onClick={() => setPicked(mine.name)}>
              My FB details
            </Button>
          ) : null}
          <div className="team__chips" role="group" aria-label="Show only">
            <Chip selected={filters.has('admins')} onSelectedChange={(on) => toggle('admins', on)} count={counts.admins}>
              Admins
            </Chip>
            <Chip selected={filters.has('off')} onSelectedChange={(on) => toggle('off', on)} count={counts.off}>
              Inactive
            </Chip>
            <Chip selected={filters.has('interns')} onSelectedChange={(on) => toggle('interns', on)} count={counts.interns}>
              Agents
            </Chip>
          </div>
        </div>
        <div className="card team__card">{body}</div>
      </div>

      {member ? (
        <PersonPanel
          key={member.name}
          member={member}
          self={isMe(member)}
          ownOnly={ownOnly}
          onClose={closePanel}
          // An agent saves only their own; anyone else's they only look at.
          onUpdatePerson={ownOnly && !isMe(member) ? undefined : onUpdatePerson}
          onOpenLink={onOpenLink}
          onNewKey={!ownOnly && onNewKey && isOn(member) ? () => setOpen({ kind: 'newKey', name: member.name }) : undefined}
          onSetActive={!ownOnly && onSetActive ? (active) => setOpen({ kind: 'active', name: member.name, active }) : undefined}
        />
      ) : null}

      {adding && onAddPerson ? (
        <PersonDialog
          mode="add"
          team={people}
          onClose={() => onAddingChange?.(false)}
          onAdd={async (input) => {
            const { key, warning } = await onAddPerson(input);
            onAddingChange?.(false);
            setOpen({ kind: 'key', name: input.name, key, added: true, ...(warning ? { warning } : {}) });
          }}
        />
      ) : null}

      {open?.kind === 'newKey' && onNewKey ? (
        <ConfirmAction
          title={`New key for ${open.name}?`}
          body="Their current key stops working at once."
          confirmLabel="Make new key"
          busyLabel="Making…"
          onClose={close}
          onConfirm={async () => {
            const key = await onNewKey(open.name);
            setOpen({ kind: 'key', name: open.name, key, added: false });
          }}
        />
      ) : null}

      {open?.kind === 'active' && onSetActive ? (
        <ConfirmAction
          title={open.active ? `Turn on ${open.name}?` : `Turn off ${open.name}?`}
          body={open.active ? 'Their key works again.' : 'Their key stops working. Their posts stay.'}
          confirmLabel={open.active ? 'Turn on' : 'Turn off'}
          busyLabel={open.active ? 'Turning on…' : 'Turning off…'}
          onClose={close}
          onConfirm={async () => {
            await onSetActive(open.name, open.active);
            close();
          }}
        />
      ) : null}

      {open?.kind === 'key' ? (
        <KeyOnce name={open.name} keyText={open.key} added={open.added} warning={open.warning} onCopy={onCopy} onClose={close} />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ side panel

function PersonPanel({
  member,
  self,
  ownOnly,
  onClose,
  onUpdatePerson,
  onOpenLink,
  onNewKey,
  onSetActive,
}: {
  readonly member: TeamMember;
  readonly self: boolean;
  readonly ownOnly: boolean;
  readonly onClose: () => void;
  readonly onUpdatePerson?: ((name: string, changes: UpdatePersonInput) => Promise<unknown>) | undefined;
  readonly onOpenLink?: ((url: string) => void) | undefined;
  readonly onNewKey?: (() => void) | undefined;
  readonly onSetActive?: ((active: boolean) => void) | undefined;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const active = isOn(member);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // An agent's own details stay open (15 Dec): nothing to close.
    if (event.key === 'Escape' && !event.defaultPrevented && !ownOnly) {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <aside className={ownOnly ? 'person-panel person-panel--own' : 'person-panel'} aria-labelledby={headingId} onKeyDown={onKeyDown}>
      <header className="person-panel__head">
        <div className="person-panel__who">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="person-panel__name">
            {member.name}
            {self ? <span className="settings__you">You</span> : null}
          </h2>
          <p className="person-panel__role">
            {roleWord(member.role)}
            {active ? '' : ' · Inactive'}
          </p>
        </div>
        {ownOnly ? null : <CloseButton className="person-panel__close" label="Close" onClick={onClose} />}
      </header>

      {/* The name sits above the box as its header; only what's in the box scrolls (15 Dec). */}
      <div className="person-panel__card">
      <div className="person-panel__body">
      <section className="person-panel__section" aria-label="Details">
        <h3 className="person-panel__title">{self ? 'Your FB details' : 'FB details'}</h3>
        <Details member={member} onUpdatePerson={onUpdatePerson} onOpenLink={onOpenLink} />
      </section>

      {ownOnly ? null : (
        <section className="person-panel__section person-panel__access" aria-label="Access">
          <h3 className="person-panel__title">Access</h3>
          {self ? (
            <p className="settings__muted">This is you. Another admin can change your access.</p>
          ) : (
            <>
              {active ? null : <p className="settings__muted">Their key doesn&rsquo;t work.</p>}
              <div className="person-panel__actions">
                {onNewKey ? (
                  <Button size="small" onClick={onNewKey}>
                    New key
                  </Button>
                ) : null}
                {onSetActive ? (
                  <Button size="small" onClick={() => onSetActive(!active)}>
                    {active ? 'Turn off' : 'Turn on'}
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </section>
      )}
      </div>
      </div>
    </aside>
  );
}

/** Their FB accounts, each with its profile link, edited in place. */
function Details({
  member,
  onUpdatePerson,
  onOpenLink,
}: {
  readonly member: TeamMember;
  readonly onUpdatePerson?: ((name: string, changes: UpdatePersonInput) => Promise<unknown>) | undefined;
  readonly onOpenLink?: ((url: string) => void) | undefined;
}) {
  const fromTeam = cleanProfiles(profilesOf(member));
  const teamKey = JSON.stringify(fromTeam);
  /** What the web app holds: the team's row, then what each Save sent. */
  const [base, setBase] = useState(fromTeam);
  const [rows, setRows] = useState(() => profilesOf(member));
  // The team read again with different values (changed elsewhere): show them, unless edits are under way.
  useEffect(() => {
    setBase((b) => (sameProfiles(b, fromTeam) ? b : fromTeam));
  }, [teamKey]);
  const [problem, setProblem] = useState<ProfilesProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const formId = useId();

  const editable = Boolean(onUpdatePerson);
  const dirty = !sameProfiles(cleanProfiles(rows), base);
  const required = member.role === 'Intern';
  const reset = (to: readonly FbProfile[]) => setRows(to.length > 0 ? to.map((p) => ({ ...p })) : [{ account: '', link: '' }]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !onUpdatePerson || !dirty) return;
    const found = profilesProblem(rows, required);
    setProblem(found);
    if (found) {
      const row = document.getElementById(formId)?.querySelectorAll('.fb-accounts__row')[found.index];
      row?.querySelectorAll('input')[found.field === 'account' ? 0 : 1]?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const fbProfiles = cleanProfiles(rows);
      await onUpdatePerson(member.name, { fbProfiles });
      // As the team will read once it is fetched again.
      setBase(fbProfiles);
      reset(fbProfiles);
      setSaved(true);
    } catch (err) {
      setError(sentence(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id={formId} className="person-details" onSubmit={(e) => void submit(e)} noValidate>
      <FbAccountsField
        rows={rows}
        onChange={(next) => {
          setRows(next);
          setProblem(null);
          setSaved(false);
        }}
        required={required}
        readOnly={!editable || busy}
        problem={problem}
        firstRef={firstRef}
        onOpenLink={dirty ? undefined : onOpenLink}
      />
      {error ? (
        <Notice tone="danger" live>
          {error}
        </Notice>
      ) : null}
      {editable ? (
        <div className="person-details__save">
          <Button type="submit" size="small" busy={busy} disabled={!dirty && !busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          {dirty && !busy ? (
            <Button
              size="small"
              variant="quiet"
              onClick={() => {
                reset(base);
                setProblem(null);
              }}
            >
              Undo
            </Button>
          ) : null}
          <span className="person-details__saved" role="status">
            {saved && !dirty ? 'Saved' : ''}
          </span>
        </div>
      ) : null}
    </form>
  );
}
