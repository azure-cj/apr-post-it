/**
 * Marketing › Hiring: the intern job posts for Marketing, IT and HR. Pick a
 * role, copy the text, then the picture. Each field has its own posters, and
 * one design shows all three roles at once. An admin edits a role once and
 * the caption and every poster follow; the edits are kept on this PC, as
 * Virtual office's offer is, and an agent always sees the posts as they ship.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Icon, TextInput } from '../../../components';
import { canManage } from '@/core/types';
import { useNotify, useUser } from '../../../state';
import { Area, BackToMarketing, PhotoPicker, Posters, PostingText, useFill, type Art } from '../parts';
import { DESIGNS, RoleIcon } from './designs';
import { caption, ORDER, ROLES, SHARED, type Role, type RoleKey, type Shared } from './roles';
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
  const [pick, setPick] = useState<RoleKey>('marketing');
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

  const role = roles[pick];
  const text = caption(role, shared);
  const design = DESIGNS.find((d) => d.id === designId)!;
  const arts: Art[] = DESIGNS.filter((d) => d.for === pick || d.for === 'all').map((d) => ({
    id: d.id,
    name: d.name,
    size: d.size,
    ...(d.for === 'all' ? { badge: 'All three roles' } : {}),
    draw: () => d.draw({ role, shared, roles }),
  }));
  /** Each field has its own posters: on a switch, show the new field's poster of the same size. */
  const pickRole = (k: string) => {
    const key = k as RoleKey;
    setPick(key);
    if (design.for !== 'all' && design.for !== key) {
      const mine = DESIGNS.filter((d) => d.for === key);
      setDesignId((mine.find((d) => d.size === design.size) ?? mine[0]!).id);
    }
  };
  const setRole = <K extends keyof Role>(k: K, v: Role[K]) => setData((d) => ({ ...d, roles: { ...d.roles, [pick]: { ...d.roles[pick], [k]: v } } }));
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
              <h2 className="section-title">{role.title}</h2>
              <div className="mk-fields">
                <TextInput label="Role on the posters" value={role.title} onChange={(e) => setRole('title', e.target.value)} />
                <TextInput label="Headline" value={role.headline} onChange={(e) => setRole('headline', e.target.value)} hint="The caption's first line, in capitals." />
                <Area label="Who you're looking for" rows={3} value={role.intro} onChange={(v) => setRole('intro', v)} />
                <div className="mk-row">
                  <TextInput label="Emoji" value={role.emoji} onChange={(e) => setRole('emoji', e.target.value)} />
                  <Area label="What they get" rows={3} value={role.highlight} onChange={(v) => setRole('highlight', v)} />
                </div>
                <Area label="What they'll do, one per line" rows={3} value={role.tasks} onChange={(v) => setRole('tasks', v)} hint="The first 3 show on the posters." />
              </div>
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
            ready={`For ${role.title}. Ready to copy.`}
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
            <div className="mk-roles__grid">
              {ORDER.map((k) => {
                const designs = DESIGNS.filter((d) => d.for === k || d.for === 'all').length;
                return (
                  <button key={k} type="button" className="mk-role" aria-pressed={pick === k} title={roles[k].title} onClick={() => pickRole(k)}>
                    <RoleIcon role={k} className="mk-role__icon" />
                    <span className="mk-role__name">{roles[k].title.replace(/\s*interns?$/i, '')}</span>
                    <span className="mk-role__meta">{designs} designs</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <Posters arts={arts} chosen={designId} onChoose={setDesignId} folder={HIRING_FOLDER} fileName={`Hiring – ${role.title} – ${design.name}`} tour="mk-design" />
      </div>
    </div>
  );
}
