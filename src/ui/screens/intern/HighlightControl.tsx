import { useState, type FormEvent } from 'react';
import { HIGHLIGHT_NOTE_MAX } from '@/core/highlights';
import { Button, MenuButton, Notice } from '../../components';
import { sentenceOf, useApp, useHighlights, useNotify } from '../../state';
import { useOnboarding } from '../../onboarding';

export interface HighlightControlProps {
  readonly propertyId: string;
  readonly property: string;
  /** An admin: may highlight it, change the note, or remove it. */
  readonly manager: boolean;
  /** A virtual office post (D35): an agent posts it only once an admin highlights it. */
  readonly onRequest?: boolean;
}

/**
 * A listing's highlight (1.1.6). An agent sees it when it is highlighted, with
 * the admin's note. An admin highlights it, changes the note, or removes it:
 * a highlighted listing tops every agent's My queue and is given out first.
 */
export function HighlightControl({ propertyId, property, manager, onRequest = false }: HighlightControlProps) {
  const app = useApp();
  const notify = useNotify();
  const { complete } = useOnboarding();
  const highlights = useHighlights({ maxAgeMs: 60_000 });
  const current = (highlights.data ?? []).find((h) => h.propertyId === propertyId) ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!manager) {
    if (!current) {
      // Nothing to say until the list is read: "not asked" then would be a guess.
      if (!onRequest || highlights.data === null) return null;
      return (
        <Notice tone="info" title="Only when asked" className="highlight-control">
          Post this only when an admin highlights it.
        </Notice>
      );
    }
    return (
      <Notice tone="info" title="Highlighted" className="highlight-control">
        {current.note || 'Advertise this one first.'}
      </Notice>
    );
  }
  // An admin's control waits for the list, so it never offers Highlight on one already highlighted.
  if (highlights.data === null) return null;

  /** Saves, and says whether it worked, so the menu closes only then. */
  const save = async (on: boolean, text = ''): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await app.tracker.setHighlight({ propertyId, property, on, note: text.trim() });
      if (on) complete('highlight');
      notify(on ? (current ? 'Note saved.' : `Highlighted: ${property}.`) : `No longer highlighted: ${property}.`, 'ok');
      return true;
    } catch (err) {
      setError(sentenceOf(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // A small dropdown under its button (by request, 9 Dec): the note and the actions open over
  // the page, so the header never grows. On, the button is gold and says so.
  return (
    <div className="highlight-control" data-tour="listing-highlight">
      <MenuButton
        label="Highlight"
        text={current ? 'Highlighted' : 'Highlight'}
        className={`highlight-menu${current ? ' highlight-menu--on' : ''}`}
      >
        {(close) => (
          <HighlightForm
            current={current}
            busy={busy}
            error={error}
            onSave={async (text) => {
              if (await save(true, text)) close();
            }}
            onRemove={async () => {
              if (await save(false)) close();
            }}
          />
        )}
      </MenuButton>
    </div>
  );
}

/** The dropdown's inside: who highlighted it, the note, and Highlight / Save, or Remove. Starts from the saved note. */
function HighlightForm({
  current,
  busy,
  error,
  onSave,
  onRemove,
}: {
  readonly current: { readonly note?: string; readonly by?: string } | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSave: (text: string) => void;
  readonly onRemove: () => void;
}) {
  const [note, setNote] = useState(current?.note ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(note);
  };
  return (
    <form className="highlight-menu__form" onSubmit={submit}>
      <p className="highlight-menu__lead">
        {current ? `Highlighted${current.by ? ` by ${current.by}` : ''}.` : 'Tops every agent’s queue and goes out first.'}
      </p>
      <input
        className="highlight-menu__input"
        aria-label="Note for the agents (optional)"
        placeholder="Note for the agents (optional)"
        value={note}
        maxLength={HIGHLIGHT_NOTE_MAX}
        onChange={(e) => setNote(e.target.value)}
        autoFocus
      />
      <div className="highlight-menu__actions">
        <Button type="submit" variant="primary" size="small" busy={busy}>
          {current ? 'Save note' : 'Highlight'}
        </Button>
        {current ? (
          <Button size="small" variant="quiet" onClick={onRemove} disabled={busy}>
            Remove
          </Button>
        ) : null}
      </div>
      {error ? (
        <Notice tone="danger" live>
          {error}
        </Notice>
      ) : null}
    </form>
  );
}
