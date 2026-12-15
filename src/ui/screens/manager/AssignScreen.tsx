import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Button, CloseButton, Card, Chip, Icon, Notice, SearchBox, Spinner } from '../../components';
import { highlightedIds, type Highlight } from '@/core/highlights';
import { planForIntern } from '@/core/planner';
import { normalize } from '@/core/matcher';
import {
  assignRules,
  firstName,
  heldBy,
  heldListings,
  keyOf,
  matchPasted,
  moveEntry,
  plural,
  samePerson,
  sameQueue,
  searchProperties,
  shortDate,
  teamWeek,
  type AssignRules,
  type DirectoryRow,
  type HeldListing,
  type QueueEntry,
  type Rules,
} from '@/core/summary';
import type { QueueItemInput, QueueWhen } from '@/core/tracker';
import { initials, queueStatus, UserFacingError, type Assignment, type PostLogEntry, type Property } from '@/core/types';
import {
  chooseQueue,
  currentQueue,
  freeStart,
  isQueueOver,
  periodLabel,
  queuesOf,
  queueInWeek,
  rowsOf,
  unfinishedQueues,
  withWeeks,
} from '@/core/queues';
import { weekOf } from '@/core/week';
import { weeklyQueueSize } from '@/core/goal';
import { EmptySlots, FILL_MAX, LibraryPanel, QuickFill, tabLabel, type CategoryTab } from './AssignLibrary';
import { PastePanel, type Matched } from './AssignPaste';
import { AssignOverlay } from './AssignOverlay';
import { AssignPicker, NoInterns } from './AssignPicker';
import { heldWords, listingState, type ListingState } from './assignListing';
import { Dialog } from './Dialog';
import { FillQueues, type FillQueuesProps } from './FillQueues';
import { ManagerIcon } from './ManagerIcon';
import { DoneRow, QueueRow } from './QueueRow';
import { missedRows } from './RecordsMissed';
import { Segmented } from './Segmented';
import { weekSwitch } from './weekSwitch';
import { Highlighted } from '../intern/Highlighted';
import './AssignScreen.css';

const FROM_ASSIGN = { section: 'assign' } as const;

/** What Save hands over: `tracker.saveQueue(save.week, save.assignedTo, save.items, save.when)` fits. */
export interface QueueSave {
  /** The queue's week, as its Monday (yyyy-MM-dd): the week its start is in. */
  readonly week: string;
  /** v14: its first working day and its deadline. */
  readonly when: QueueWhen;
  /** Whose queue, exactly as the `intern` prop spelled it: the server matches names with ===. */
  readonly assignedTo: string;
  /** In posting order. An item already saved keeps its status; a new one is Not Shared. */
  readonly items: readonly QueueItemInput[];
}

export interface AssignScreenProps {
  /** Whose queues can be built: the team's interns, in the order to show them. */
  readonly interns: readonly string[];
  /** D31: the team's active admins, who may be given a queue too: after the agents, and unticked in Fill queues. */
  readonly admins?: readonly string[] | undefined;
  /** Who is signed in: their own card says You. */
  readonly me?: string | undefined;
  /**
   * The lists come from the team (the default). False while it hasn't been read:
   * `interns` is then everyone the tracker mentions, admins among them, so Fill
   * queues ticks no one (D31).
   */
  readonly teamKnown?: boolean | undefined;
  /** The team is Alpha Listing Hub's people (v13): with no agents, step one says to add them there. */
  readonly managedInHub?: boolean | undefined;
  /** Whose queue is shown, or null: then the screen asks whose. */
  readonly intern: string | null;
  /**
   * The week shown, as its Monday (yyyy-MM-dd). With an intern, it names their
   * queue (queues.chooseQueue): the one that starts in it, or runs in it, or a
   * new one.
   */
  readonly week: string;
  /** Today on the tracker's calendar, yyyy-MM-dd. */
  readonly today: string;
  /** Every listing in the directory. With its Issues text, a listing that can't be posted says so. */
  readonly properties: readonly DirectoryRow[];
  /** Every Posts row: the cooldown, and the links to what was posted. */
  readonly posts: readonly PostLogEntry[];
  /** Every Assignments row: this queue as saved, and who holds what. Read again after a save. */
  readonly assignments: readonly Assignment[];
  /** The cooldown, repost-due, per-week and queue-length rules. */
  readonly settings: Rules;
  /** Show another intern's queue, or (null) the list of interns. Only called once unsaved changes are saved or discarded. */
  readonly onInternChange: (intern: string | null) => void;
  /** Show another week or queue (a week key, its Monday). Only called once unsaved changes are saved or discarded. */
  readonly onWeekChange: (week: string) => void;
  /** Show one person's queue for a week in one step (the reminder's Review). Default: the week, then the person. */
  readonly onOpenQueue?: ((intern: string, week: string) => void) | undefined;
  /** Save the queue. Resolve once saved; reject with a UserFacingError to have its sentence shown. */
  readonly onSave: (save: QueueSave) => Promise<unknown>;
  /** Told when the draft gains or loses unsaved changes, so the shell can guard leaving the screen. */
  readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
  /** The rows are being read and haven't arrived yet. Save waits for them. */
  readonly loading?: boolean | undefined;
  /** Why the rows couldn't be read, as a sentence. */
  readonly error?: string | null | undefined;
  /** The directory's own search (Directory.search), so results match Find. Default: the same rule over `properties`. */
  readonly search?: ((query: string) => readonly Property[]) | undefined;
  /** Saves many queues at once (tracker.saveQueues). With it, step one offers Fill queues. */
  readonly onSaveQueues?: FillQueuesProps['onSave'] | undefined;
  /** Fill queues saved: what to say. */
  readonly onQueuesSaved?: ((note: string) => void) | undefined;
  /** Opens a post's link. Default: the link opens as links do. */
  readonly onOpenLink?: ((url: string) => void) | undefined;
  /** The library's page, when the URL keeps it (?page=). Without it, the library keeps its own. */
  readonly libraryPage?: number | undefined;
  /**
   * Requeue, from Records → Missed (by request, 7 Dec): the queue shown is over,
   * and once it has loaded, its missed listings go to the next queue as Copy
   * missed to next queue puts them; the queue then saves on its own.
   */
  /** Requeue from Records (by request, 7 Dec): the queue (its key) whose missed listings go in the week shown. */
  readonly requeueFrom?: string | null | undefined;
  /** Requeue from Records is under way: the link can forget it. */
  readonly onRequeueDone?: (() => void) | undefined;
  readonly onLibraryPageChange?: ((page: number) => void) | undefined;
  /** 1.1.6: the listings to advertise first. Fill queues and Add give them out first; step one lists them. */
  readonly highlights?: readonly Highlight[] | undefined;
  /** Takes one off the list (tracker.setHighlight, off). With it, step one's list offers Remove. */
  readonly onRemoveHighlight?: ((highlight: Highlight) => Promise<unknown>) | undefined;
}

type Mode = 'library' | 'paste';
type Group = 'pending' | 'open' | 'posted';

interface Draft {
  /** Whose queue and which week these entries are for. */
  readonly for: string;
  /** The saved queue they were last compared with. */
  readonly base: readonly QueueEntry[];
  readonly entries: readonly QueueEntry[];
}

interface Pending {
  readonly kind: 'intern' | 'week';
  /** For 'intern', '' means the list of interns. */
  readonly value: string;
}

interface FocusTarget {
  readonly key: string;
  readonly role: string;
}

/** Quick fill's (or Requeue's) last batch, until it's saved or undone. */
interface Fill {
  readonly for: string;
  readonly keys: readonly string[];
}

/** Missed listings on their way to another week's queue. */
interface Seed {
  readonly for: string;
  readonly from: string;
  readonly properties: readonly Property[];
}

/** One held listing the server refused, as `error.held` carries it. */
interface HeldRefusal {
  readonly propertyName: string;
  readonly propertyId: string;
  readonly heldBy: string;
  readonly date: string;
}

const COULD_NOT_SAVE = "Couldn't save the queue. Check your connection, then save again.";

const NO_ADMINS: readonly string[] = [];

/** The draft's own copy after a save, until the rows are read again. */
interface Saved {
  readonly for: string;
  readonly entries: readonly QueueEntry[];
  readonly assignments: readonly Assignment[];
  /** The length saved with them. */
  readonly weeks: number;
}

/** The `held` refusal's list, when the error is one. */
function heldOf(error: unknown): readonly HeldRefusal[] | null {
  if (!error || typeof error !== 'object') return null;
  const list = (error as { held?: unknown }).held;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
    .map((row) => ({
      propertyName: String(row['propertyName'] ?? ''),
      propertyId: String(row['propertyId'] ?? ''),
      heldBy: String(row['heldBy'] ?? ''),
      date: String(row['date'] ?? ''),
    }));
}

/** The rules, plus the held rule: a listing held by another intern, or in this intern's queue for another week, can't go in. */
function withHeld(rules: AssignRules, held: ReadonlyMap<string, HeldListing>, intern: string, week: string): AssignRules {
  return {
    ...rules,
    check(property) {
      const verdict = rules.check(property);
      if (!verdict.canAdd) return verdict;
      const hold = heldBy(held, property);
      if (!hold || (samePerson(hold.heldBy, intern) && hold.week === week)) return verdict;
      return { ...verdict, canAdd: false, block: 'otherQueue', holder: hold.heldBy, reason: `${heldWords(hold, intern)}.` };
    },
  };
}

/** Where a saved status puts a row: Pending, then Not shared, then Posted. */
const RANK: Record<Group, number> = { pending: 0, open: 1, posted: 2 };

/**
 * Assign, in two steps, a week at a time. First, whose queue: a card per
 * intern with the week's progress. Then their queue for the week: the library
 * by category on the left, the queue on the right, grouped Not shared,
 * Pending, Posted. A week that is over is read only, with what was missed.
 * Nothing is written until Save.
 */
export function AssignScreen({
  interns,
  admins = NO_ADMINS,
  me,
  teamKnown = true,
  managedInHub = false,
  intern,
  week,
  today,
  properties,
  posts,
  assignments,
  settings,
  onInternChange,
  onWeekChange,
  onOpenQueue,
  onSave,
  onDirtyChange,
  loading = false,
  error,
  search,
  onSaveQueues,
  onQueuesSaved,
  onOpenLink,
  libraryPage,
  requeueFrom = null,
  onRequeueDone,
  onLibraryPageChange,
  highlights,
  onRemoveHighlight,
}: AssignScreenProps) {
  const [filling, setFilling] = useState(false);
  // The agents ticked on their cards for Fill queues (by request, 3 Dec); anyone no longer listed drops out.
  const [tickedRaw, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  // The boxes show only after Select is pressed (by request, 3 Dec); leaving clears them.
  const [selecting, setSelectingRaw] = useState(false);
  const setSelecting = (on: boolean) => {
    setSelectingRaw(on);
    if (!on) setTicked(new Set());
  };
  const ticked = useMemo<ReadonlySet<string>>(() => new Set(interns.filter((n) => tickedRaw.has(n))), [interns, tickedRaw]);
  // The week's due date, once in the header instead of on every card (by request, 3 Dec): the most common.
  const weekDue = useMemo(() => {
    const count = new Map<string, number>();
    // This week's, whatever week an open queue shows (the cards stay on this week).
    for (const row of teamWeek(interns, weekOf(today), assignments, posts, today)) {
      if (row.period) count.set(row.period.due, (count.get(row.period.due) ?? 0) + 1);
    }
    return [...count].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]?.[0] ?? null;
  }, [interns, assignments, posts, today]);
  // Step one's search, in the header (by request, 3 Dec).
  const [peopleQuery, setPeopleQuery] = useState('');
  // Clear queue, from a card: whose, asked first, then saved.
  const [clearing, setClearing] = useState<{ readonly name: string; readonly busy: boolean; readonly error: string | null } | null>(null);
  const cancelClearRef = useRef<HTMLButtonElement>(null);
  // The cards under an open queue: out of reach (no focus, no clicks) until it closes.
  const gridRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    gridRef.current?.toggleAttribute('inert', intern !== null);
  }, [intern]);
  const highlighted = useMemo(() => highlightedIds(highlights), [highlights]);
  const { cooldownDays, repostDueDays } = settings;
  // 1.1.10: a queue is one week, of 20 to 30 listings (4 to 6 a day), whatever the old rules say.
  const perWeek = weeklyQueueSize(settings.perWeek ?? settings.perIntern);
  const defaultWeeks = 1;
  // Everyone's cards are always this week's (the coming week's at the weekend): back from
  // reviewing a past queue, the week returns to it.
  useEffect(() => {
    if (intern === null && week !== weekOf(today)) onWeekChange(weekOf(today));
  }, [intern, week, today, onWeekChange]);

  // v14: whose queue, and which: a saved one, a new one, or none (a week gone by).
  const choice = useMemo(
    () => (intern === null ? null : chooseQueue(intern, week, assignments, today, defaultWeeks)),
    [intern, week, assignments, today, defaultWeeks],
  );
  const queueFor = `${intern ?? ''}|${choice?.period.key ?? week}`;
  // The length chosen for this queue; until one is, the saved length or the default.
  const [length, setLength] = useState<{ readonly for: string; readonly weeks: number } | null>(null);
  // Just saved, and the rows not read again yet: the length saved is the saved length.
  const [saved, setSaved] = useState<Saved | null>(null);
  const justSaved = saved && saved.for === queueFor && saved.assignments === assignments ? saved : null;
  const savedWeeks = justSaved?.weeks ?? choice?.period.weeks ?? defaultWeeks;
  const weeks = length && length.for === queueFor ? length.weeks : savedWeeks;
  const period = choice ? (weeks === choice.period.weeks ? choice.period : withWeeks(choice.period, weeks)) : null;
  const lengthChanged = Boolean(choice?.saved || justSaved) && weeks !== savedWeeks;

  const over = intern === null ? false : choice === null || choice.past || (choice.saved && isQueueOver(choice.period, today));
  const held = useMemo(() => heldListings(assignments, today), [assignments, today]);
  const rules = useMemo<AssignRules | null>(() => {
    if (intern === null || !period) return null;
    const base = assignRules({
      intern,
      week: period.key,
      period,
      today,
      posts,
      assignments,
      properties,
      settings: { cooldownDays, repostDueDays },
    });
    return withHeld(base, held, intern, period.key);
  }, [intern, period, today, posts, assignments, properties, cooldownDays, repostDueDays, held]);

  const first = intern === null ? '' : firstName(intern);

  // ---- every listing's state for this queue ------------------------------

  const states = useMemo<readonly ListingState[]>(() => {
    if (!rules || intern === null) return [];
    const input = { rules, held, intern, week, today, highlighted };
    return properties.map((p) => listingState(p, input));
  }, [rules, held, intern, week, today, properties, highlighted]);
  const stateByKey = useMemo(() => new Map(states.map((s) => [keyOf(s.property), s])), [states]);

  const byId = useMemo(() => {
    const map = new Map<string, DirectoryRow>();
    for (const p of properties) if (p.id && !map.has(p.id)) map.set(p.id, p);
    return map;
  }, [properties]);

  const groupOf = useCallback(
    (key: string): Group => {
      const status = rules?.statusOf(key);
      return status === 'Pending' ? 'pending' : status === 'Posted' ? 'posted' : 'open';
    },
    [rules],
  );
  /** Pending first, then Not shared in its order, then Posted, as the rules keep a saved queue. */
  const ordered = useCallback(
    (list: readonly QueueEntry[]): QueueEntry[] => [...list].sort((a, b) => RANK[groupOf(a.key)] - RANK[groupOf(b.key)]),
    [groupOf],
  );

  // ---- the draft, and what it is compared with --------------------------

  const baseline: readonly QueueEntry[] = justSaved ? justSaved.entries : (rules?.saved ?? []);

  const [draftState, setDraftState] = useState<Draft>(() => ({ for: queueFor, base: baseline, entries: baseline }));
  let draft = draftState;
  if (draft.for !== queueFor) {
    // Another intern or week: start from what is saved there.
    draft = { for: queueFor, base: baseline, entries: baseline };
    setDraftState(draft);
  } else if (!sameQueue(draft.base, baseline)) {
    // The rows were read again. Untouched, the draft follows them; edited, it is kept.
    const untouched = sameQueue(draft.entries, draft.base);
    draft = { for: queueFor, base: baseline, entries: untouched ? baseline : draft.entries };
    setDraftState(draft);
  }
  const entries = draft.entries;
  // A saved queue with a new length is a change too, even with the same listings.
  const dirty = intern !== null && !over && (!sameQueue(entries, baseline) || (lengthChanged && entries.length > 0));
  const inQueue = useMemo(() => new Set(entries.map((e) => e.key)), [entries]);
  const open = useMemo(() => entries.filter((e) => groupOf(e.key) === 'open'), [entries, groupOf]);

  const setEntries = useCallback(
    (change: (entries: readonly QueueEntry[]) => readonly QueueEntry[]) => {
      setDraftState((d) => ({ ...d, entries: ordered(change(d.entries)) }));
    },
    [ordered],
  );

  // ---- what the screen says ---------------------------------------------

  const [announcement, setAnnouncement] = useState('');
  const announce = useCallback((text: string) => {
    // A repeat of the same words is still news.
    setAnnouncement((now) => (now === text ? `${text} ` : text));
  }, []);

  // Which queue is saving: the guards wait for any save, the turning circle shows on that queue only.
  const [savingFor, setSavingFor] = useState<string | null>(null);
  const saving = savingFor !== null;
  const savingHere = savingFor === queueFor;
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [refused, setRefused] = useState<ReadonlyMap<string, string>>(new Map());
  const [savedNote, setSavedNote] = useState(false);
  const [addedNote, setAddedNote] = useState<string | null>(null);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [fill, setFill] = useState<Fill | null>(null);
  // Clear all's last sweep, until it's saved, undone or added to.
  const [cleared, setCleared] = useState<{ readonly for: string; readonly entries: readonly QueueEntry[] } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [mode, setMode] = useState<Mode>('library');
  const [tab, setTab] = useState<CategoryTab>('all');
  // The listings search, in the page's header now (by request, 4 Dec).
  const [libQuery, setLibQuery] = useState('');
  // Where the library puts its Type menu: beside the Listings title (by request, 4 Dec).
  const [typeSlot, setTypeSlot] = useState<HTMLSpanElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [matched, setMatched] = useState<Matched | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);

  // A different queue starts clean: its own notes, no matches from the last one.
  const lastQueue = useRef(queueFor);
  useEffect(() => {
    if (lastQueue.current === queueFor) return;
    lastQueue.current = queueFor;
    setProblems([]);
    setRefused(new Map());
    setSavedNote(false);
    setAddedNote(null);
    setFillNote(null);
    setFill(null);
    setCleared(null);
    setPending(null);
    setMatched(null);
  }, [queueFor]);

  useEffect(() => {
    if (dirty) setSavedNote(false);
  }, [dirty]);

  // "Added 26." / "Cleared 7 listings." and their Undo go away on their own a few seconds
  // later (by request, 4 Dec); the queue is saved by then. Sooner, and softly (by request,
  // 7 Dec): it fades and folds away, then is gone.
  const [noteLeaving, setNoteLeaving] = useState(false);
  const dropNote = useCallback(() => {
    setNoteLeaving(false);
    setFillNote(null);
    setCleared(null);
    setFill(null);
  }, []);
  useEffect(() => {
    setNoteLeaving(false);
    if (!fillNote) return;
    const leave = window.setTimeout(() => setNoteLeaving(true), NOTE_MS);
    // Gone even if the fold never reports its end (animation effects off).
    const gone = window.setTimeout(dropNote, NOTE_MS + NOTE_LEAVE_MS + 120);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(gone);
    };
  }, [fillNote, dropNote]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The shell guards leaving the screen with this.
  const dirtyListener = useRef(onDirtyChange);
  dirtyListener.current = onDirtyChange;
  useEffect(() => {
    dirtyListener.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => dirtyListener.current?.(false), []);

  // ---- adding -------------------------------------------------------------

  // 1.1.10: a week's queue holds 30, no more.
  const room = Math.max(0, FILL_MAX - entries.length);

  /** What of `picked` may go in now, as entries, in order, up to the room left. */
  const addable = useCallback(
    (picked: readonly Property[]): QueueEntry[] => {
      if (!rules || over) return [];
      const fresh: QueueEntry[] = [];
      for (const property of picked) {
        if (fresh.length >= room) break;
        const entry = rules.entryFor(property);
        if (inQueue.has(entry.key) || fresh.some((e) => e.key === entry.key)) continue;
        const state = stateByKey.get(entry.key);
        if (state?.unavailable) continue;
        if (!state && !rules.check(property).canAdd) continue;
        fresh.push(entry);
      }
      return fresh;
    },
    [rules, over, inQueue, stateByKey, room],
  );

  const add = useCallback(
    (picked: readonly Property[]): number => {
      const fresh = addable(picked);
      if (fresh.length === 0) return 0;
      setEntries((now) => [...now, ...fresh.filter((e) => !now.some((n) => n.key === e.key))]);
      setProblems([]);
      if (cleared) {
        // Added to since: Undo would no longer put back what was there.
        setCleared(null);
        setFillNote(null);
      }
      const total = entries.length + fresh.length;
      announce(
        fresh.length === 1
          ? `Added ${fresh[0]?.propertyName}. ${plural(total, 'listing', 'listings')} queued.`
          : `Added ${fresh.length}. ${total} queued.`,
      );
      return fresh.length;
    },
    [addable, setEntries, entries.length, announce, cleared],
  );

  // ---- quick fill -----------------------------------------------------------

  const quickFill = (count: number, scope: CategoryTab) => {
    if (!rules || intern === null || count <= 0 || over) return;
    const inScope = scope === 'all' ? states : states.filter((s) => s.kind === scope);
    const names = [...new Set(inScope.map((s) => s.property.category))];
    // One folder name: the planner narrows to it. Several (the unsorted ones): ask wide, then narrow here.
    const category = scope !== 'all' && names.length === 1 ? names[0] : undefined;
    const wide = scope !== 'all' && names.length !== 1;
    const items = planForIntern({
      properties,
      posts,
      assignments,
      week: period?.key ?? week,
      ...(period ? { period } : {}),
      today,
      rules: { cooldownDays, repostDueDays },
      intern,
      count: wide ? properties.length : count,
      ...(category ? { category } : {}),
      exclude: entries.map((e) => ({ propertyName: e.propertyName, propertyId: e.propertyId })),
      highlighted,
    });
    const picked: Property[] = [];
    for (const item of items) {
      const property = (item.propertyId ? byId.get(item.propertyId) : undefined) ?? rules.entryNamed(item.propertyName).property;
      if (!property) continue;
      const state = stateByKey.get(keyOf(property));
      if (!state || state.unavailable || (scope !== 'all' && state.kind !== scope)) continue;
      picked.push(property);
      if (picked.length >= count) break;
    }
    const fresh = addable(picked);
    const where = scope === 'all' ? '' : ` from ${tabLabel(scope, states)}`;
    if (fresh.length === 0) {
      setFill(null);
      setFillNote(`Nothing${where} is free.`);
      announce(`Nothing${where} is free.`);
      return;
    }
    setEntries((now) => [...now, ...fresh.filter((e) => !now.some((n) => n.key === e.key))]);
    setProblems([]);
    setCleared(null);
    setFill({ for: queueFor, keys: fresh.map((e) => e.key) });
    const note = fresh.length < count ? `Added ${fresh.length}${where}. That's all that's free.` : `Added ${fresh.length}${where}.`;
    setFillNote(note);
    announce(`${note} ${entries.length + fresh.length} queued.`);
  };

  const fillKeys = fill && fill.for === queueFor ? new Set(fill.keys.filter((k) => inQueue.has(k))) : null;

  const undoFill = () => {
    if (!fillKeys) return;
    const n = fillKeys.size;
    setEntries((now) => now.filter((e) => !fillKeys.has(e.key)));
    setFill(null);
    setFillNote(null);
    announce(`Removed the ${plural(n, 'listing', 'listings')} just added.`);
  };

  // ---- missed, copied to the next queue -----------------------------------------

  // Where a new queue would start now: the first working day from today that no queue of theirs covers.
  const nextOpen = intern === null ? weekOf(today) : weekOf(freeStart(queuesOf(intern, assignments), today));
  // This week and next week for the agent shown: Requeue goes to next week (by request, 7 Dec).
  const weeksOf = useMemo(() => (intern === null ? null : weekSwitch(intern, assignments, today)), [intern, assignments, today]);
  const nextWeek = weeksOf?.nextKey ?? nextOpen;

  // Each Requeue opens the queue afresh, with Assign's opening motion (by request, 7 Dec):
  // the overlay starts over in the same render that shows next week, never on the old week
  // first (that played the review's opening, then popped the queue in over it).
  const [replay, setReplay] = useState(0);
  const [replayFor, setReplayFor] = useState<string | null>(null);
  if (replayFor !== null && replayFor === week) {
    setReplayFor(null);
    setReplay((n) => n + 1);
  }
  // A queue opened afresh from the cards is not a reopening.
  if (intern === null && replay !== 0) setReplay(0);

  const copyMissed = (missed: readonly QueueEntry[]) => {
    if (intern === null || !period) return;
    setReplayFor(nextWeek);
    const props = missed.flatMap((e) => (e.property ? [e.property] : []));
    setSeed({ for: `${intern}|${nextWeek}`, from: periodLabel(period), properties: props });
    onWeekChange(nextWeek);
  };

  // Once the next week's queue is showing, the copied listings go in, tinted, with Undo.
  useEffect(() => {
    if (!seed || seed.for !== `${intern ?? ''}|${week}` || !rules || loading) return;
    setSeed(null);
    const fresh = addable(seed.properties);
    if (fresh.length > 0) {
      setEntries((now) => [...now, ...fresh.filter((e) => !now.some((n) => n.key === e.key))]);
      setFill({ for: queueFor, keys: fresh.map((e) => e.key) });
    }
    // Already in this queue (a Requeue done before): said so, not "aren't free".
    const here = seed.properties.filter((p) => entries.some((e) => e.key === keyOf(p))).length;
    const total = seed.properties.length;
    const note =
      fresh.length === 0 && here === total
        ? `Already queued: the ${plural(total, 'listing', 'listings')} missed in ${seed.from}.`
        : fresh.length + here === total
          ? `Requeued ${fresh.length} from ${seed.from}.${here > 0 ? ` ${here} were already here.` : ''}`
          : `Requeued ${fresh.length} of ${total} from ${seed.from}. The rest aren't free.`;
    setFillNote(note);
    announce(note);
  }, [seed, intern, week, queueFor, rules, loading, addable, setEntries, announce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Requeue from Records: Assign opens on next week's queue straight away (by request, 7 Dec),
  // and the listings missed in the queue named go in, once.
  const requeued = useRef<string | null>(null);
  useEffect(() => {
    if (!requeueFrom || intern === null || loading || assignments.length === 0 || properties.length === 0) return;
    const tag = `${intern}|${requeueFrom}`;
    if (requeued.current === tag) return;
    requeued.current = tag;
    onRequeueDone?.();
    const past = queuesOf(intern, assignments).find((q) => q.key === requeueFrom) ??
      queuesOf(intern, assignments).find((q) => weekOf(q.start) === weekOf(requeueFrom));
    if (!past) return;
    // Only what Records counts as missed: a listing posted while the queue ran stays behind.
    const props = missedRows(intern, past, assignments, posts).flatMap((r) => {
      const id = r.propertyId.trim();
      const found = (id ? byId.get(id) : undefined) ?? properties.find((p) => normalize(p.name) === normalize(r.propertyName));
      return found ? [found] : [];
    });
    if (props.length > 0) setSeed({ for: `${intern}|${week}`, from: periodLabel(past), properties: props });
  }, [requeueFrom, intern, loading, assignments, properties, posts, byId, week, onRequeueDone]);

  // ---- moving and removing ------------------------------------------------

  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const focusAfter = useRef<FocusTarget | null>(null);
  const emptyRef = useRef<HTMLParagraphElement>(null);

  /** The queue with its Not shared rows in a new order. */
  const reorder = useCallback(
    (key: string, to: (at: number) => number) => {
      setEntries((now) => {
        const rows = now.filter((e) => groupOf(e.key) === 'open');
        const at = rows.findIndex((e) => e.key === key);
        if (at < 0) return now;
        const moved = moveEntry(rows, at, to(at));
        return [...now.filter((e) => groupOf(e.key) === 'pending'), ...moved, ...now.filter((e) => groupOf(e.key) === 'posted')];
      });
    },
    [setEntries, groupOf],
  );

  const move = useCallback(
    (key: string, by: number, role: string) => {
      const from = open.findIndex((e) => e.key === key);
      const to = from + by;
      const entry = open[from];
      if (!entry) return;
      if (to < 0 || to >= open.length) {
        announce(`${entry.propertyName} is already ${to < 0 ? 'first' : 'last'}.`);
        return;
      }
      reorder(key, (at) => at + by);
      focusAfter.current = { key, role };
      announce(`${entry.propertyName} moved to ${to + 1} of ${open.length}.`);
    },
    [open, reorder, announce],
  );

  const moveTo = useCallback(
    (key: string, to: number) => {
      const from = open.findIndex((e) => e.key === key);
      const entry = open[from];
      if (!entry || from === to || to < 0 || to >= open.length) return;
      reorder(key, () => to);
      announce(`${entry.propertyName} moved to ${to + 1} of ${open.length}.`);
    },
    [open, reorder, announce],
  );

  const remove = useCallback(
    (key: string) => {
      if (!rules || rules.isStarted(key)) return;
      const index = open.findIndex((e) => e.key === key);
      const entry = open[index];
      if (!entry) return;
      setEntries((now) => now.filter((e) => e.key !== key));
      setRefused((now) => {
        if (!now.has(key)) return now;
        const next = new Map(now);
        next.delete(key);
        return next;
      });
      const next = open[index + 1] ?? open[index - 1];
      focusAfter.current = next ? { key: next.key, role: 'remove' } : { key: '', role: 'empty' };
      announce(`Removed ${entry.propertyName}.`);
    },
    [rules, open, setEntries, announce],
  );

  // Keep focus on the control that moved, or on the row that took a removed one's place.
  useLayoutEffect(() => {
    const want = focusAfter.current;
    if (!want) return;
    focusAfter.current = null;
    if (want.role === 'empty') {
      emptyRef.current?.focus();
      return;
    }
    const row = rowRefs.current.get(want.key);
    const target =
      row?.querySelector<HTMLElement>(`[data-role="${want.role}"]`) ??
      row?.querySelector<HTMLElement>('[data-role="up"]') ??
      null;
    if (target && document.activeElement !== target) target.focus();
  });

  // Rows that change place glide there (FLIP), at --dur-move: 0 with reduced motion.
  const positions = useRef(new Map<string, number>());
  // Set by a drop: the rows already slid into place while dragging.
  const skipGlide = useRef(false);
  const slidRows = useRef<HTMLElement[] | null>(null);
  const positionsFor = useRef(queueFor);
  useLayoutEffect(() => {
    const sameQueueShown = positionsFor.current === queueFor;
    positionsFor.current = queueFor;
    const next = new Map<string, number>();
    for (const entry of open) {
      const row = rowRefs.current.get(entry.key);
      if (!row) continue;
      const top = row.offsetTop;
      next.set(entry.key, top);
      const before = positions.current.get(entry.key);
      if (skipGlide.current || !sameQueueShown || before === undefined || before === top || typeof row.animate !== 'function') continue;
      const ms = parseFloat(getComputedStyle(row).getPropertyValue('--dur-move')) || 0;
      if (ms > 0) {
        row.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'translateY(0)' }], {
          duration: ms,
          easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
        });
      }
    }
    positions.current = next;
    skipGlide.current = false;
    if (slidRows.current) {
      for (const el of slidRows.current) el.style.translate = '';
      slidRows.current = null;
    }
  }, [open, queueFor]);

  // ---- dragging -----------------------------------------------------------

  const [drag, setDrag] = useState<{ readonly key: string; readonly over: number | null } | null>(null);

  // A drag the app draws itself (by request, 4 Dec), not the browser's: the row lifts and follows
  // the pointer, solid; its place shows dashed; a gold line shows where it will land. With no
  // browser drag there is no "can't drop" sign to flicker. Escape puts it back.
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);

  const startDrag = (entry: QueueEntry, event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary || dragCleanup.current) return;
    // Its ✕ stays a button.
    if ((event.target as Element).closest('button, a, input, textarea')) return;
    const row = rowRefs.current.get(entry.key);
    const list = row?.parentElement;
    const keys = open.map((e) => e.key);
    const from = keys.indexOf(entry.key);
    if (!row || !list || from < 0) return;
    const pointer = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const box = row.getBoundingClientRect();
    const grabY = startY - box.top;
    const body = row.closest<HTMLElement>('.assign-queue__body');
    let ghost: HTMLElement | null = null;
    let to = from;
    let lastY = startY;
    let frame = 0;
    // Where every row sits in the list before anything moves.
    let slots: { readonly el: HTMLElement; readonly top: number; readonly height: number }[] = [];
    let gap = 0;

    const layout = () => {
      // Others make room: the ones between its old place and the new one slide over by its height;
      // its own dashed place slides to where it will land.
      const step = box.height + gap;
      let own = 0;
      slots.forEach((slot, i) => {
        if (i === from) return;
        let by = 0;
        if (to > from && i > from && i <= to) {
          by = -step;
          own += slot.height + gap;
        } else if (to < from && i >= to && i < from) {
          by = step;
          own -= slot.height + gap;
        }
        slot.el.style.translate = by ? `0 ${by}px` : '';
      });
      const mine = slots[from];
      if (mine) mine.el.style.translate = own ? `0 ${own}px` : '';
    };
    const place = () => {
      if (!ghost) return;
      ghost.style.transform = `translate3d(0, ${Math.round(lastY - grabY)}px, 0)`;
      // Its new place: after every other row whose middle is above the pointer.
      const y = lastY - list.getBoundingClientRect().top;
      let at = 0;
      slots.forEach((slot, i) => {
        if (i !== from && y > slot.top + slot.height / 2) at++;
      });
      if (at !== to) {
        to = at;
        layout();
      }
    };
    // Near the top or foot of the queue, it scrolls.
    const edgeScroll = () => {
      if (body) {
        const r = body.getBoundingClientRect();
        const edge = 48;
        const by =
          lastY < r.top + edge ? -Math.ceil((r.top + edge - lastY) / 4) : lastY > r.bottom - edge ? Math.ceil((lastY - r.bottom + edge) / 4) : 0;
        if (by !== 0) {
          body.scrollTop += by;
          place();
        }
      }
      frame = window.requestAnimationFrame(edgeScroll);
    };
    const begin = () => {
      const listTop = list.getBoundingClientRect().top;
      slots = keys.flatMap((key) => {
        const el = rowRefs.current.get(key);
        if (!el) return [];
        const r = el.getBoundingClientRect();
        return [{ el, top: r.top - listTop, height: r.height }];
      });
      const second = slots[1];
      const first = slots[0];
      gap = first && second ? Math.max(0, second.top - first.top - first.height) : 8;
      const lifted = row.cloneNode(true) as HTMLElement;
      lifted.classList.add('queue-row--ghost');
      lifted.setAttribute('aria-hidden', 'true');
      lifted.style.left = `${box.left}px`;
      lifted.style.width = `${box.width}px`;
      lifted.style.height = `${box.height}px`;
      document.body.appendChild(lifted);
      ghost = lifted;
      list.classList.add('assign-queue--sorting');
      document.documentElement.classList.add('is-dragging-row');
      setDrag({ key: entry.key, over: from });
      frame = window.requestAnimationFrame(edgeScroll);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      lastY = e.clientY;
      if (!ghost) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 4) return;
        begin();
      }
      e.preventDefault();
      place();
    };
    const finish = (drop: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.cancelAnimationFrame(frame);
      dragCleanup.current = null;
      if (!ghost) return;
      ghost.remove();
      ghost = null;
      list.classList.remove('assign-queue--sorting');
      document.documentElement.classList.remove('is-dragging-row');
      setDrag(null);
      if (drop && to !== from) {
        // The rows keep their slid places until the list is redrawn in its new order, then let go.
        skipGlide.current = true;
        slidRows.current = slots.map((slot) => slot.el);
        moveTo(entry.key, to);
      } else {
        for (const slot of slots) slot.el.style.translate = '';
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === pointer) finish(true);
    };
    const onCancel = () => finish(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ghost) return;
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    dragCleanup.current = () => finish(false);
  };

  // ---- switching intern or week ---------------------------------------------

  const returnFocus = useRef<HTMLElement | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const ask = (next: Pending) => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPending(next);
  };

  const goIntern = (name: string) => onInternChange(name === '' ? null : name);

  const requestIntern = (name: string) => {
    if (intern !== null && name !== '' && samePerson(name, intern)) return;
    if (dirty) ask({ kind: 'intern', value: name });
    else goIntern(name);
  };

  const requestWeek = (next: string) => {
    if (next === week) return;
    if (dirty) ask({ kind: 'week', value: next });
    else onWeekChange(next);
  };

  useEffect(() => {
    if (pending) keepRef.current?.focus();
  }, [pending]);

  const keepEditing = () => {
    setPending(null);
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back?.isConnected) back.focus();
  };

  const resetDraft = () => {
    setDraftState((d) => ({ ...d, entries: baseline }));
    setLength(null);
    setProblems([]);
    setRefused(new Map());
    setAddedNote(null);
    setFill(null);
    setCleared(null);
    setFillNote(null);
  };

  const discard = () => {
    const next = pending;
    setPending(null);
    resetDraft();
    if (next?.kind === 'intern') goIntern(next.value);
    else if (next) onWeekChange(next.value);
  };

  // ---- saving ---------------------------------------------------------------

  const save = async () => {
    if (!rules || intern === null || !period || saving || loading || over) return;
    const result = rules.validate(entries);
    if (!result.ok) {
      setProblems(result.problems);
      return;
    }
    const snapshot = entries;
    const forQueue = queueFor;
    const rowsWhenSaved = assignments;
    setSavingFor(forQueue);
    setProblems([]);
    setRefused(new Map());
    try {
      await onSave({ week: period.key, when: { start: period.start, due: period.due }, assignedTo: intern, items: result.items });
      if (!mounted.current) return;
      setSaved({ for: forQueue, entries: snapshot, assignments: rowsWhenSaved, weeks: period.weeks });
      // Saved on its own now (no Save button): Undo of a fill or a clear stays offered until the next change.
      setAddedNote(null);
      setSavedNote(true);
      announce(`Saved. ${plural(snapshot.length, 'listing', 'listings')}, due ${shortDate(period.due)}.`);
    } catch (e) {
      if (!mounted.current) return;
      const refusals = heldOf(e);
      if (refusals) {
        const marks = new Map<string, string>();
        for (const h of refusals) {
          const entry = entries.find(
            (en) => (h.propertyId !== '' && en.propertyId === h.propertyId) || normalize(en.propertyName) === normalize(h.propertyName),
          );
          if (entry) marks.set(entry.key, heldWords(h, intern));
        }
        setRefused(marks);
        const n = marks.size || refusals.length;
        setProblems([
          n === 1
            ? 'One listing is held by someone else. Remove it, then save again.'
            : `${n} listings are held by others. Remove them, then save again.`,
        ]);
      } else {
        setProblems([e instanceof UserFacingError ? e.message : COULD_NOT_SAVE]);
      }
    } finally {
      if (mounted.current) setSavingFor(null);
    }
  };

  // No Save button (by request, 4 Dec): a change saves itself shortly after, once. A refused or
  // invalid queue isn't tried again until it changes.
  const tried = useRef<readonly QueueEntry[] | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty || saving || loading || rules === null || pending) return;
    if (tried.current === entries) return;
    const timer = window.setTimeout(() => {
      tried.current = entries;
      void saveRef.current();
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [dirty, saving, loading, rules, pending, entries]);

  const removeRefused = () => {
    const keys = new Set(refused.keys());
    setEntries((now) => now.filter((e) => !keys.has(e.key) || (rules?.isStarted(e.key) ?? false)));
    setRefused(new Map());
    setProblems([]);
    announce(`Removed ${plural(keys.size, 'held listing', 'held listings')}.`);
  };

  // ---- clear all -------------------------------------------------------------

  /** What Clear all takes out: everything not shared yet. Pending and Posted stay. */
  const clearable = open.filter((e) => !(rules?.isStarted(e.key) ?? true));
  const clearedNow = cleared && cleared.for === queueFor ? cleared : null;

  const clearAll = () => {
    if (clearable.length === 0 || saving) return;
    const gone = new Set(clearable.map((e) => e.key));
    const before = entries;
    setEntries((now) => now.filter((e) => !gone.has(e.key)));
    setCleared({ for: queueFor, entries: before });
    setFill(null);
    setRefused(new Map());
    setProblems([]);
    const kept = entries.length - gone.size;
    const note = `Cleared ${plural(gone.size, 'listing', 'listings')}.${kept > 0 ? ` ${kept} already shared ${kept === 1 ? 'stays' : 'stay'}.` : ''}`;
    setFillNote(note);
    announce(note);
  };

  const undoClear = () => {
    if (!clearedNow) return;
    setDraftState((d) => ({ ...d, entries: clearedNow.entries }));
    setCleared(null);
    setFillNote(null);
    announce(`Put back ${plural(clearedNow.entries.length, 'listing', 'listings')}.`);
  };

  // ---- search and paste -----------------------------------------------------

  const searchKeys = useCallback(
    (query: string): ReadonlySet<string> | null => {
      if (query.trim() === '') return null;
      const found = search ? search(query) : searchProperties(properties, query);
      return new Set(found.map((p) => p.id || p.name));
    },
    [search, properties],
  );

  const shownMatches = matched && matched.for === queueFor ? matched : null;

  const runMatch = () => {
    setMatched({ for: queueFor, matches: matchPasted(pasteText, properties), accepted: new Set() });
    setAddedNote(null);
  };

  const accept = (index: number, property: Property) => {
    if (add([property]) === 0 && !inQueue.has(rules?.entryFor(property).key ?? '')) return;
    setMatched((m) => (m ? { ...m, accepted: new Set([...m.accepted, index]) } : m));
  };

  // ---- links to what was posted ---------------------------------------------

  const from = period?.start ?? week;
  const to = period?.due ?? week;
  const linkOf = useMemo(() => {
    if (intern === null) return () => undefined;
    // Their posts while the queue ran.
    const theirs = posts
      .filter((p) => p.postLink && samePerson(p.postedBy, intern) && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date >= from && p.date <= to)
      .sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
    return (entry: QueueEntry): string | undefined => {
      const name = normalize(entry.propertyName);
      return theirs.find((p) => (entry.propertyId !== '' && p.propertyId === entry.propertyId) || normalize(p.title) === name)?.postLink;
    };
  }, [posts, intern, from, to]);

  // ---- the page -----------------------------------------------------------

  const waiting = loading && properties.length === 0;

  const announcer = (
    <p className="visually-hidden" aria-live="polite">
      {announcement}
    </p>
  );

  const errorNotice = error ? (
    <Notice tone="danger" live className="assign__notice">
      {error}
    </Notice>
  ) : null;

  // Step one: whose queue. Always drawn: an agent's queue opens over it (by request, 7 Dec).
  const gridPage = (() => {
    // The cards are always this week's (by request, 3 Dec), even under a queue opened on
    // another week: Review (a past week) and Requeue (next week) no longer reshuffle them
    // behind the panel, which shook the screen and threw off the opening motion (7 Dec).
    // eslint-disable-next-line @typescript-eslint/no-shadow
    const week = weekOf(today);
    const unfinished = unfinishedQueues([...interns, ...admins], assignments, today);
    // What Clear queue would do for the person asked about: their queue running that week, less what isn't shared yet.
    const clearPlan = (() => {
      if (!clearing) return null;
      const period = queueInWeek(clearing.name, week, assignments, today);
      if (!period) return null;
      const rows = rowsOf(clearing.name, period.key, assignments);
      const keep = rows.filter((r) => queueStatus(r.status) !== 'Not Shared');
      return { period, keep, remove: rows.length - keep.length };
    })();
    const confirmClear = async () => {
      if (!clearing || !clearPlan || clearing.busy) return;
      const { name } = clearing;
      setClearing({ name, busy: true, error: null });
      try {
        await onSave({
          week: clearPlan.period.key,
          when: { start: clearPlan.period.start, due: clearPlan.period.due },
          assignedTo: name,
          items: clearPlan.keep.map((r) => ({ propertyName: r.propertyName, ...(r.propertyId ? { propertyId: r.propertyId } : {}), status: queueStatus(r.status) })),
        });
        if (!mounted.current) return;
        setClearing(null);
        const note = `Cleared ${plural(clearPlan.remove, 'listing', 'listings')} from ${firstName(name)}'s queue.`;
        announce(note);
        onQueuesSaved?.(note);
      } catch (e) {
        if (mounted.current) setClearing({ name, busy: false, error: e instanceof UserFacingError ? e.message : "Couldn't clear the queue. Check your connection, then try again." });
      }
    };
    const review = (name: string, key: string) => {
      if (onOpenQueue) onOpenQueue(name, key);
      else {
        onWeekChange(key);
        onInternChange(name);
      }
    };
    return (
      <div className="page assign" ref={gridRef}>
        <header className="page-header assign__header">
          <h1 className="page-header__title" tabIndex={-1}>
            Assign
          </h1>
          <div className="assign__header-end">
            {weekDue ? <span className="assign__due">Due {shortDate(weekDue)}</span> : null}
            {interns.length > 0 ? (
              <SearchBox
                label="Search agents"
                placeholder="Search"
                value={peopleQuery}
                onValueChange={setPeopleQuery}
                className="assign__search"
              />
            ) : null}
            {/* Only This week (by request, 3 Dec): the week arrows, dates and Next week are gone from step one. */}
            <Chip
              selected={week === weekOf(today)}
              onSelectedChange={() => {
                if (week !== weekOf(today)) onWeekChange(weekOf(today));
              }}
            >
              This week
            </Chip>
          </div>
        </header>
        {filling && onSaveQueues && ticked.size > 0 ? (
          <FillQueues
            only={interns.filter((n) => ticked.has(n))}
            interns={interns}
            admins={admins}
            tickAgents={teamKnown}
            properties={properties}
            posts={posts}
            assignments={assignments}
            rules={{ cooldownDays, repostDueDays, perWeek, queueWeeks: defaultWeeks }}
            highlighted={highlighted}
            today={today}
            week={week < weekOf(today) ? weekOf(today) : week}
            onSave={onSaveQueues}
            onSaved={(note) => {
              setFilling(false);
              setSelecting(false);
              onQueuesSaved?.(note);
            }}
            onClose={() => setFilling(false)}
          />
        ) : null}
        {errorNotice}
        {unfinished.length > 0 ? (
          <Notice
            tone="warn"
            className="assign__notice assign-unfinished"
            title={unfinished.length === 1 ? "A queue wasn't finished" : `${unfinished.length} queues weren't finished`}
            aria-description="What was missed was cleared from each queue and can be assigned again."
          >
            <ul className="assign-unfinished__list">
              {unfinished.map((u) => (
                <li key={u.name} className="assign-unfinished__item">
                  {/* Plain and quiet (by request, 7 Dec): no bold, the name in the text colour. */}
                  <span className="assign-unfinished__text">
                    <span className="assign-unfinished__name">{u.name}</span> missed {u.missed} of {u.total}, due {shortDate(u.period.due)}
                  </span>
                  <Button variant="link" size="small" onClick={() => review(u.name, u.period.key)} aria-label={`Review ${u.name}'s missed listings`}>
                    Review
                  </Button>
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <Highlighted highlights={highlights ?? []} from={FROM_ASSIGN} onRemove={onRemoveHighlight} />
        {interns.length === 0 && admins.length === 0 ? (
          <NoInterns managedInHub={managedInHub} />
        ) : (
          <AssignPicker
            interns={interns}
            admins={admins}
            me={me}
            managedInHub={managedInHub}
            week={week}
            assignments={assignments}
            posts={posts}
            today={today}
            query={peopleQuery}
            agentsOnly
            selected={onSaveQueues && selecting ? ticked : undefined}
            onSelectedChange={onSaveQueues && selecting ? setTicked : undefined}
            onFill={onSaveQueues && !waiting ? () => setFilling(true) : undefined}
            onSelectingChange={onSaveQueues ? setSelecting : undefined}
            onPick={(name) => onInternChange(name)}
            onClear={(row) => setClearing({ name: row.name, busy: false, error: null })}
          />
        )}
        {clearing && clearPlan ? (
          <Dialog
            title={`Clear ${firstName(clearing.name)}'s queue?`}
            onClose={() => setClearing(null)}
            busy={clearing.busy}
            initialFocus={cancelClearRef}
            actions={
              <>
                <Button ref={cancelClearRef} onClick={() => setClearing(null)} disabled={clearing.busy}>
                  Cancel
                </Button>
                <Button busy={clearing.busy} onClick={() => void confirmClear()}>
                  {clearing.busy ? 'Clearing…' : `Clear ${clearPlan.remove}`}
                </Button>
              </>
            }
          >
            <p>
              {plural(clearPlan.remove, 'listing', 'listings')} not shared yet will be taken out of {clearing.name}'s queue ({periodLabel(clearPlan.period)}) and can be given
              to someone else.
            </p>
            <p>
              {clearPlan.keep.length > 0
                ? `${plural(clearPlan.keep.length, 'listing', 'listings')} already posted or pending ${clearPlan.keep.length === 1 ? 'stays' : 'stay'}.`
                : 'Nothing is posted or pending yet, so the queue will be empty.'}{' '}
              This can't be undone.
            </p>
            {clearing.error ? (
              <Notice tone="danger" live>
                {clearing.error}
              </Notice>
            ) : null}
          </Dialog>
        ) : null}
        {intern === null ? announcer : null}
      </div>
    );
  })();

  if (intern === null) {
    return (
      <>
        {gridPage}
        {null}
      </>
    );
  }

  // Step two, over the cards: the queue in an overlay that grows out of the agent's card.
  const withOverlay = (page: (close: () => void) => ReactNode) => (
    <>
      {gridPage}
      <AssignOverlay key={`${intern}|${replay}`} name={intern} reopened={replay > 0} onClose={() => requestIntern('')} animateClose={!dirty}>
        {page}
      </AssignOverlay>
    </>
  );

  const pendingRows = entries.filter((e) => groupOf(e.key) === 'pending');
  const postedRows = entries.filter((e) => groupOf(e.key) === 'posted');
  const due = period ? shortDate(period.due) : '';
  const now = currentQueue(intern, assignments, today);
  const currentKey = now && now.start <= today ? now.key : nextOpen;
  // Next week (by request, 7 Dec): the queue after this one, where Requeue puts what was missed.
  // Selected while it shows, so a Requeue in progress is seen going there.
  const nextQueue = weeksOf?.nextQueue;
  const nextKey = nextWeek;
  const onNext = week === nextKey && period?.key !== currentKey;
  const nextCount = onNext ? entries.length : nextQueue ? rowsOf(intern ?? '', nextQueue.key, assignments).length : 0;
  // Two panels over the cards (by request, 7 Dec): Listings, and the agent's Queue. Who it is,
  // This week and the close head the Queue panel; the search sits in the Listings header.
  const agentBar = (close: () => void) => (
    <div className="assign-pane__agent">
      <span className="assign__avatar" aria-hidden="true">
        {initials(intern)}
      </span>
      <h1 className="assign__agent" tabIndex={-1}>
        {intern}
      </h1>
      {/* One small switch under the name (by request, 7 Dec). A past week from Review picks neither. */}
      <Segmented<'this' | 'next' | 'past'>
        label="Which week"
        className="assign__weeks"
        options={['this', 'next']}
        value={period?.key === currentKey ? 'this' : onNext ? 'next' : 'past'}
        labelOf={(o) => (o === 'this' ? 'This week' : nextCount > 0 ? `Next week · ${nextCount}` : 'Next week')}
        onChange={(o) => requestWeek(o === 'this' ? currentKey : nextKey)}
      />
      <CloseButton className="assign__close" label={`Close ${intern}'s queue`} onClick={close} />
    </div>
  );

  // Step two, a week that is over: what happened, read only.
  if (over) {
    const missed = open;
    return withOverlay((close) => (
      <div className="page assign">
        <div className="assign-pane assign-pane--review">
        {agentBar(close)}
        {errorNotice}
        <Card className="assign__review" padding="tight">
          {loading && entries.length === 0 ? (
            <div className="assign__waiting">
              <Spinner label="Loading the queue" />
              <span>Loading…</span>
            </div>
          ) : entries.length === 0 ? (
            <p className="assign__quiet assign__empty">No queue then.</p>
          ) : (
            <>
              <div className="assign-review__head">
                <p className="assign-review__sum tabular" role="status">
                  {postedRows.length} posted
                  {pendingRows.length > 0 ? ` · ${pendingRows.length} pending` : ''}
                  {' · '}
                  <span className={missed.length > 0 ? 'assign-review__missed' : undefined}>{missed.length} missed</span>
                </p>
                {/* No description (by request, 7 Dec): the count, and Requeue at the far edge, over the post links. */}
                {missed.some((e) => e.property) ? (
                  // Requeue, as on Records → Missed (by request, 7 Dec; was Copy missed to next queue).
                  <Button
                    size="small"
                    icon={<Icon name="requeue" size={18} />}
                    onClick={() => copyMissed(missed)}
                    aria-label={`Requeue ${intern}'s ${plural(missed.length, 'missed listing', 'missed listings')}`}
                  >
                    Requeue
                  </Button>
                ) : null}
              </div>
              <QueueGroup title="Missed" tone="danger" rows={missed} linkOf={() => undefined} onOpenLink={onOpenLink} />
              <QueueGroup title="Pending" tone="warn" rows={pendingRows} linkOf={linkOf} onOpenLink={onOpenLink} />
              <QueueGroup title="Posted" tone="ok" rows={postedRows} linkOf={linkOf} onOpenLink={onOpenLink} />
            </>
          )}
        </Card>
        </div>
        {announcer}
      </div>
    ));
  }

  // Step two: their queue for a week.
  const scope = tabLabel(tab, states);
  return withOverlay((close) => (
    <div className="page assign assign--fit">
      {errorNotice}

      {pending ? (
        <Notice
          tone="warn"
          live
          className="assign__notice"
          title="Unsaved changes"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              keepEditing();
            }
          }}
          action={
            <div className="assign__notice-actions">
              <Button ref={keepRef} size="small" onClick={keepEditing}>
                Keep editing
              </Button>
              <Button size="small" onClick={discard}>
                Discard
              </Button>
            </div>
          }
        >
          Save them first, or discard them.
        </Notice>
      ) : null}

      <div className="assign__panes">
        <Card
          className="assign__add assign-pane"
          padding="tight"
          title={
            mode === 'library' ? (
              <span className="lib-head">
                Listings
                <span className="lib-head__type" ref={setTypeSlot} />
              </span>
            ) : (
              'Paste a list'
            )
          }
          actions={
            mode === 'library' ? (
              <div className="assign__add-actions">
                <SearchBox
                  label="Search listings"
                  placeholder="Search listings"
                  value={libQuery}
                  onValueChange={setLibQuery}
                  className="assign__search"
                />
                <QuickFill
                  count={room}
                  scope={scope}
                  onFill={(n) => quickFill(n, tab)}
                  disabled={rules === null || loading}
                />
              </div>
            ) : (
              <Button
                variant="quiet"
                size="small"
                icon={<ManagerIcon name="chevronLeft" size={18} />}
                onClick={() => setMode('library')}
              >
                Back to listings
              </Button>
            )
          }
        >
          {waiting ? (
            <div className="assign__waiting">
              <Spinner label="Loading the library" />
              <span>Loading…</span>
            </div>
          ) : mode === 'library' ? (
            <LibraryPanel
              states={states}
              inQueue={inQueue}
              keyOf={keyOf}
              today={today}
              search={searchKeys}
              query={libQuery}
              onQuery={setLibQuery}
              menuSlot={typeSlot}
              onAdd={(p) => add([p])}
              full={room === 0}
              tab={tab}
              onTab={(next) => setTab(next)}
              page={libraryPage}
              onPageChange={onLibraryPageChange}
            />
          ) : (
            <PastePanel
              text={pasteText}
              onText={setPasteText}
              onMatch={runMatch}
              matched={shownMatches}
              rules={rules}
              inQueue={inQueue}
              today={today}
              intern={intern}
              onAccept={accept}
              onAddAll={(picked) => {
                const n = add(picked);
                if (n > 0) setAddedNote(`Added ${n}.`);
              }}
              addedNote={addedNote}
            />
          )}
        </Card>

        <div className="assign-pane assign-pane--queue">
        {agentBar(close)}
        <Card
          className="assign__queue"
          padding="tight"
          title={
            // No "Saving…" words (by request, 4 Dec): a check beside the title while all is saved,
            // and a turning circle in its place while it saves (15 Dec). The status line below
            // says "Saving…" to a screen reader.
            <span className="assign-queue__title">
              Queue
              {savingHere ? (
                <span className="assign-queue__saving" title="Saving">
                  <Spinner size="small" />
                </span>
              ) : !dirty && !loading && entries.length > 0 ? (
                <span className="assign-queue__saved" title="Saved">
                  <Icon name="check" size={18} />
                  <span className="visually-hidden">, saved</span>
                </span>
              ) : null}
            </span>
          }
          actions={
            <div className="assign-queue__actions" data-tour="assign-save">
              <QueueMeter n={entries.length} aim={perWeek} />
              <Button size="small" disabled={clearable.length === 0 || saving} onClick={clearAll}>
                Clear all
              </Button>
            </div>
          }
        >
          <p className="visually-hidden" role="status">
            {savingHere ? 'Saving…' : savedNote && !dirty ? 'Saved' : ''}
          </p>
          {problems.length > 0 ? (
            <Notice
              tone="danger"
              live
              className="assign__notice"
              title="The queue wasn't saved"
              action={
                refused.size > 0 ? (
                  <Button size="small" onClick={removeRefused}>
                    {refused.size === 1 ? 'Remove it' : `Remove ${refused.size}`}
                  </Button>
                ) : undefined
              }
            >
              {problems.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </Notice>
          ) : null}
          <div className="assign-queue__body">
          {fillNote ? (
            <div
              className={`assign-fill${noteLeaving ? ' assign-fill--leaving' : ''}`}
              role="status"
              onAnimationEnd={(event) => {
                if (noteLeaving && event.target === event.currentTarget) dropNote();
              }}
            >
              <span>{fillNote}</span>
              {clearedNow ? (
                <Button size="small" variant="quiet" onClick={undoClear}>
                  Undo
                </Button>
              ) : fillKeys && fillKeys.size > 0 ? (
                <Button size="small" variant="quiet" onClick={undoFill}>
                  Undo
                </Button>
              ) : null}
            </div>
          ) : null}

          {loading && entries.length === 0 ? (
            <div className="assign__waiting">
              <Spinner label="Loading the queue" />
              <span>Loading…</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="assign__empty">
              <p className="assign__quiet" ref={emptyRef} tabIndex={-1}>
                Nothing queued.
              </p>
            </div>
          ) : (
            <>
              {open.length > 0 ? (
                <section className="qgroup" aria-label="Not shared">
                  <h3 className="qgroup__title">
                    <span className="qgroup__dot qgroup__dot--neutral" aria-hidden="true" />
                    Not shared <span className="qgroup__count tabular">{open.length}</span>
                  </h3>
                  <ol className="assign-queue" aria-label="Not shared, in posting order">
                    {open.map((entry, index) => {
                      return (
                        <QueueRow
                          key={entry.key}
                          ref={(el) => {
                            if (el) rowRefs.current.set(entry.key, el);
                            else rowRefs.current.delete(entry.key);
                          }}
                          entry={entry}
                          index={index}
                          count={open.length}
                          rules={rules}
                          preview={fillKeys?.has(entry.key) ?? false}
                          refusal={refused.get(entry.key)}
                          dragging={drag?.key === entry.key}
                          dropMark={null}
                          onMove={(by, role) => move(entry.key, by, role)}
                          onRemove={() => remove(entry.key)}
                          onGrab={(event) => startDrag(entry, event)}
                        />
                      );
                    })}
                  </ol>
                </section>
              ) : (
                <p className="assign__quiet assign__all-out" ref={emptyRef} tabIndex={-1}>
                  All shared.
                </p>
              )}
              <QueueGroup title="Pending" tone="warn" rows={pendingRows} linkOf={linkOf} onOpenLink={onOpenLink} />
              <QueueGroup title="Posted" tone="ok" rows={postedRows} linkOf={linkOf} onOpenLink={onOpenLink} />
            </>
          )}
          {loading && entries.length === 0 ? null : <EmptySlots count={QUEUE_SLOTS} kind="queue" />}
          </div>

        </Card>
        </div>
      </div>
      {announcer}
    </div>
  ));
}

/** How long "Added …" / "Cleared …" and its Undo stay. */
const NOTE_MS = 3500;

/** How long it takes to fade and fold away (AssignScreen.css, .assign-fill--leaving). */
const NOTE_LEAVE_MS = 320;

/** How long after a change the queue saves itself. */
const AUTOSAVE_MS = 800;

/** Faint dashed rows under the queue, filling what room the panel has left (by request, 4 Dec). */
const QUEUE_SLOTS = 8;

/**
 * The queue's size against the week's aim, like the Fill dialog's rows: "2 / 20" and a bar,
 * gold while short and green once it reaches the aim.
 */
function QueueMeter({ n, aim }: { readonly n: number; readonly aim: number }) {
  const full = aim > 0 && n >= aim;
  return (
    <span className={`assign-meter${full ? ' assign-meter--full' : ''}`}>
      <span className="assign-meter__bar" aria-hidden="true">
        <span style={{ width: `${aim > 0 ? Math.min(100, (n / aim) * 100) : 0}%` }} />
      </span>
      <span className="assign-meter__n tabular">
        {n}
        <span className="assign-meter__aim"> / {aim}</span>
        <span className="visually-hidden"> {plural(n, 'listing', 'listings')} queued</span>
      </span>
    </span>
  );
}

interface QueueGroupProps {
  readonly title: 'Pending' | 'Posted' | 'Missed';
  readonly tone: 'warn' | 'ok' | 'danger';
  readonly rows: readonly QueueEntry[];
  readonly linkOf: (entry: QueueEntry) => string | undefined;
  readonly onOpenLink?: ((url: string) => void) | undefined;
}

/** Pending, Posted or Missed: a heading with its count, then the listings. Nothing in it: not shown. */
function QueueGroup({ title, tone, rows, linkOf, onOpenLink }: QueueGroupProps) {
  if (rows.length === 0) return null;
  return (
    <section className="qgroup" aria-label={title}>
      <h3 className="qgroup__title">
        <span className={`qgroup__dot qgroup__dot--${tone}`} aria-hidden="true" />
        {title} <span className="qgroup__count tabular">{rows.length}</span>
      </h3>
      <ul className="done-list">
        {rows.map((entry) => (
          <DoneRow key={entry.key} entry={entry} link={title === 'Missed' ? undefined : linkOf(entry)} onOpenLink={onOpenLink} />
        ))}
      </ul>
    </section>
  );
}
