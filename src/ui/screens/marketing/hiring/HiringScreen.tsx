/**
 * Marketing › Hiring: the intern job posts for Marketing, IT and HR. Pick a
 * role, or two or more for one post (15 Dec: IT + Marketing, HR + Marketing),
 * copy the text, then the picture. Each field has its own posters, and the
 * Together designs show the roles picked. An admin edits a role once and
 * the caption and every poster follow; the edits are kept on this PC, as
 * Virtual office's offer is, and an agent always sees the posts as they ship.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Icon, TextInput } from '../../../components';
import { canManage } from '@/core/types';
import { useNotify, useUser } from '../../../state';
import { Area, BackToMarketing, PhotoPicker, Posters, PostingText, useFill, type Art } from '../parts';
import { DESIGNS, RoleIcon, together } from './designs';
import { captionFor, ORDER, ROLES, rolesTitle, SHARED, type Role, type RoleKey, type Shared } from './roles';
import '../marketing.css';

const KEY = 'postit.hiring';
/** Where Save PNG puts the posters: Downloads\APG Post-It\Hiring. */
export const HIRING_FOLDER = 'Hiring';

interface Kept {
  roles: Record<RoleKey, Role>;
  shared: Shared;
}
const SHIPPED: Kept = { roles: ROLES, shared: SHARED };

/** The posts as this PC's admin left them, over the shipped ones. */
export function loadHiring(): Kept {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Kept> | null;
    if (saved) {
      const roles = { ...ROLES };
      for (const k of ORDER) roles[k] = { ...ROLES[k], ...saved.roles?.[k], key: k };
      return { roles, shared: { ...SHARED, ...saved.shared } };
    }
  } catch {
    /* the shipped posts */
  }
  return SHIPPED;
}

export function HiringScreen() {
  const notify = useNotify();
  const canEdit = canManage(useUser());
  const [{ roles, shared }, setData] = useState<Kept>(() => (canEdit ? loadHiring() : SHIPPED));
  // The roles the post is for, in the switch's order: one, or two or more together (15 Dec).
  const [picked, setPicked] = useState<readonly RoleKey[]>(['marketing']);
  const [designId, setDesignId] = useState(DESIGNS[0]!.id);
  const [editing, setEditing] = useState(false);
  const editBtn = useRef<HTMLButtonElement>(null);
  const body = useFill<HTMLDivElement>();

  useEffect(() => {
    if (!canEdit) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ roles, shared }));
    } catch {
      /* not kept */
    }
  }, [roles, shared, canEdit]);

  // Closing the editor puts focus back on Edit.
  const opened = useRef(false);
  useEffect(() => {
    if (!editing && opened.current) editBtn.current?.focus();
    opened.current = editing;
  }, [editing]);

  const many = picked.length > 1;
  const role = roles[picked[0]!];
  const title = rolesTitle(picked.map((k) => roles[k]));
  const text = captionFor(picked.map((k) => roles[k]), shared);
  const design = DESIGNS.find((d) => d.id === designId)!;
  /** The roles on the chosen poster, for its file name. */
  const drawn = design.for === 'all' ? rolesTitle(together(picked).map((k) => roles[k])) : roles[design.for].title;
  /** The posters for the roles picked: the Together ones first when there are two or more. */
  const shown = DESIGNS.filter((d) => d.for === 'all' || picked.includes(d.for)).sort((a, b) =>
    many ? Number(b.for === 'all') - Number(a.for === 'all') : Number(a.for === 'all') - Number(b.for === 'all'),
  );
  const arts: Art[] = shown.map((d) => ({
    id: d.id,
    name: d.name,
    size: d.size,
    ...(d.for === 'all' ? { badge: many ? title.replace(/\s*Interns$/, '') : 'All three roles' } : many ? { badge: roles[d.for].title } : {}),
    draw: () => d.draw({ role: d.for === 'all' ? role : roles[d.for], shared, roles, picked }),
  }));
  /**
   * A tile turns its role on or off; one stays on. Each field has its own posters: with one
   * role, show its poster of the same size; with two or more, the Together one of that size.
   */
  const pickRole = (key: RoleKey) => {
    const next = picked.includes(key) ? picked.filter((k) => k !== key) : ORDER.filter((k) => k === key || picked.includes(k));
    if (next.length === 0) return;
    setPicked(next);
    const fits = (d: (typeof DESIGNS)[number]) => (next.length > 1 ? d.for === 'all' : d.for === next[0]);
    if (!fits(design)) {
      const mine = DESIGNS.filter(fits);
      setDesignId((mine.find((d) => d.size === design.size) ?? mine[0]!).id);
    }
  };
  const setRole = (key: RoleKey) => <K extends keyof Role>(k: K, v: Role[K]) =>
    setData((d) => ({ ...d, roles: { ...d.roles, [key]: { ...d.roles[key], [k]: v } } }));
  const setShared = <K extends keyof Shared>(k: K, v: Shared[K]) => setData((d) => ({ ...d, shared: { ...d.shared, [k]: v } }));

  return (
    <div className="page mk">
      <BackToMarketing />
      <header className="page-header mk__header">
        <h1 className="page-header__title" tabIndex={-1}>
          Hiring
        </h1>
        <span className="mk__tools">
          {canEdit ? (
            <Button ref={editBtn} size="small" icon={<Icon name={editing ? 'check' : 'edit'} size={16} />} aria-expanded={editing} aria-controls="mk-editor" onClick={() => setEditing(!editing)}>
              {editing ? 'Done' : 'Edit'}
            </Button>
          ) : null}
        </span>
      </header>

      <div className="mk__body" ref={body}>
        <div className="mk__main">
          {editing && canEdit ? (
            <section
              className="card card--tight mk-editor"
              id="mk-editor"
              aria-label="Edit the post"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
            >
              {picked.map((key) => {
                const r = roles[key];
                const set = setRole(key);
                return (
                  <div key={key} className="mk-editor__role">
                    <h2 className="section-title">{r.title}</h2>
                    <div className="mk-fields">
                      <TextInput label="Role on the posters" value={r.title} onChange={(e) => set('title', e.target.value)} />
                      <TextInput
                        label="Headline"
                        value={r.headline}
                        onChange={(e) => set('headline', e.target.value)}
                        hint={many ? "Its own post's first line, in capitals." : "The caption's first line, in capitals."}
                      />
                      {many ? null : <Area label="Who you're looking for" rows={3} value={r.intro} onChange={(v) => set('intro', v)} />}
                      <div className="mk-row">
                        <TextInput label="Emoji" value={r.emoji} onChange={(e) => set('emoji', e.target.value)} />
                        {many ? null : <Area label="What they get" rows={3} value={r.highlight} onChange={(v) => set('highlight', v)} />}
                      </div>
                      <Area label="What they'll do, one per line" rows={3} value={r.tasks} onChange={(v) => set('tasks', v)} hint="The first 3 show on the posters." />
                    </div>
                  </div>
                );
              })}
              {many ? (
                <>
                  <h2 className="section-title">Roles together</h2>
                  <div className="mk-fields">
                    <TextInput label="Headline" value={shared.togetherHeadline} onChange={(e) => setShared('togetherHeadline', e.target.value)} hint="The caption's first line, in capitals." />
                    <Area label="What they get" rows={3} value={shared.togetherHighlight} onChange={(v) => setShared('togetherHighlight', v)} />
                  </div>
                </>
              ) : null}
              <h2 className="section-title">Every role</h2>
              <div className="mk-fields">
                <TextInput label="Send resumes to" value={shared.email} onChange={(e) => setShared('email', e.target.value)} />
                <TextInput label="Office location" value={shared.location} onChange={(e) => setShared('location', e.target.value)} />
                <TextInput label="Work schedule" value={shared.schedule} onChange={(e) => setShared('schedule', e.target.value)} />
                <TextInput label="Closing line" value={shared.closing} onChange={(e) => setShared('closing', e.target.value)} />
                <Area label="Perks, one per line" rows={3} value={shared.perks} onChange={(v) => setShared('perks', v)} hint="The first 3 show on the posters." />
                <PhotoPicker value={shared.photo} onChange={(id) => setShared('photo', id)} />
              </div>
              <Button
                variant="link"
                onClick={() => {
                  setData(SHIPPED);
                  notify('Back to the original posts.');
                }}
              >
                Back to the original
              </Button>
            </section>
          ) : null}

          <PostingText
            text={text}
            ready={`For ${title}. Ready to copy.`}
            tour="mk-text"
            tools={
              <label className="mk-check">
                <input type="checkbox" checked={shared.hashtags} onChange={(e) => setShared('hashtags', e.target.checked)} />
                Add hashtags
              </label>
            }
          />

          {/* The roles as tiles under the text, in place of the header's dropdown (by request, 9 Dec: the lower part looked empty). */}
          <section className="card card--tight mk-roles" aria-labelledby="mk-roles-title">
            <h2 id="mk-roles-title" className="visually-hidden">
              Role
            </h2>
            <p className="mk-roles__hint" id="mk-roles-hint">
              Pick one or more.
            </p>
            <div className="mk-roles__grid">
              {ORDER.map((k) => {
                const designs = DESIGNS.filter((d) => d.for === k || d.for === 'all').length;
                const on = picked.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    className="mk-role"
                    aria-pressed={on}
                    // One role stays on: the last one picked can't be turned off.
                    aria-disabled={on && picked.length === 1 ? true : undefined}
                    aria-describedby="mk-roles-hint"
                    title={roles[k].title}
                    onClick={() => pickRole(k)}
                  >
                    {on ? <Icon name="check" size={14} className="mk-role__tick" /> : null}
                    <RoleIcon role={k} className="mk-role__icon" />
                    <span className="mk-role__name">{roles[k].title.replace(/\s*interns?$/i, '')}</span>
                    <span className="mk-role__meta">{designs} designs</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <Posters arts={arts} chosen={designId} onChoose={setDesignId} folder={HIRING_FOLDER} fileName={`Hiring – ${drawn} – ${design.name}`} tour="mk-design" />
      </div>
    </div>
  );
}
