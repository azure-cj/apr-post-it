import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, CategoryDot, Chip, Icon, MenuButton, PAGE_SIZE, Pagination, SearchBox, categoryLabel, usePaged, type CategoryKind } from '../../components';
import { WEEKLY_CAP } from '@/core/goal';
import { plural } from '@/core/summary';
import type { Property } from '@/core/types';
import { byPriority, lastPostedWords, placeWords, type ListingState } from './assignListing';

/** Rows a page. */
export const RESULT_LIMIT = PAGE_SIZE;
/** Faint dashed rows under the listings, filling what room the panel has left (by request, 4 Dec). */
const LIB_SLOTS = 8;

/** Placeholder rows, dashed and fading, so a short list doesn't leave a bare panel. */
export function EmptySlots({ count, kind }: { readonly count: number; readonly kind: 'queue' | 'lib' }) {
  if (count <= 0) return null;
  return (
    <ul className={`empty-slots empty-slots--${kind}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="empty-slots__slot">
          <span className="empty-slots__a" />
          <span className="empty-slots__b" />
        </li>
      ))}
    </ul>
  );
}

export type CategoryTab = 'all' | CategoryKind;

export interface LibraryPanelProps {
  /** Every listing's state for this queue. */
  readonly states: readonly ListingState[];
  /** Keys of what's in the queue now. */
  readonly inQueue: ReadonlySet<string>;
  readonly keyOf: (property: Property) => string;
  readonly today: string;
  /** Which listings match a search, by the directory's own rule. */
  readonly search: (query: string) => ReadonlySet<string> | null;
  /** The search's words, when the box is kept outside (the page's header). */
  readonly query?: string | undefined;
  readonly onQuery?: ((query: string) => void) | undefined;
  /** Where to put the Type menu (beside the card's title); without it, it sits above the list. */
  readonly menuSlot?: HTMLElement | null | undefined;
  readonly onAdd: (property: Property) => void;
  /** The queue holds 30: nothing more may go in (1.1.10). */
  readonly full?: boolean | undefined;
  readonly tab: CategoryTab;
  readonly onTab: (tab: CategoryTab) => void;
  /** The page shown, when it is kept outside (the URL's ?page=). */
  readonly page?: number | undefined;
  readonly onPageChange?: ((page: number) => void) | undefined;
}

const KIND_ORDER: readonly CategoryKind[] = ['warehouse', 'commercial', 'office', 'condo', 'unsorted'];

/** The tab's name: "Warehouse", "Commercial space", "Other". */
export function tabLabel(tab: CategoryTab, states: readonly ListingState[]): string {
  if (tab === 'all') return 'All';
  if (tab === 'unsorted') return 'Other';
  const row = states.find((s) => s.kind === tab);
  return row ? categoryLabel(row.property.category) : tab;
}

/**
 * The library for one queue: category chips with what's free in each (they
 * wrap, so every one shows), a search, and the filters as chips of their own
 * (Never posted, Due for repost, Unavailable), each with its count. What can't
 * be added is hidden unless asked for.
 */
export function LibraryPanel({
  states,
  inQueue,
  keyOf,
  today,
  search,
  query: outerQuery,
  onQuery,
  menuSlot,
  onAdd,
  full = false,
  tab,
  onTab,
  page,
  onPageChange,
}: LibraryPanelProps) {
  const [ownQuery, setOwnQuery] = useState('');
  const query = outerQuery ?? ownQuery;
  const setQuery = onQuery ?? setOwnQuery;
  const [fresh, setFresh] = useState(false);
  const [due, setDue] = useState(false);
  const listRef = useRef<HTMLUListElement | null>(null);

  const counts = useMemo(() => {
    const map = new Map<CategoryKind, number>();
    let all = 0;
    for (const s of states) {
      if (s.unavailable) continue;
      all++;
      map.set(s.kind, (map.get(s.kind) ?? 0) + 1);
    }
    const present = new Set(states.map((s) => s.kind));
    const kinds = KIND_ORDER.filter((k) => present.has(k)).sort((a, b) => {
      if (a === 'unsorted') return 1;
      if (b === 'unsorted') return -1;
      return (map.get(b) ?? 0) - (map.get(a) ?? 0);
    });
    return { all, map, kinds };
  }, [states]);

  // What each filter would show in the category picked.
  const filterCounts = useMemo(() => {
    let nFresh = 0;
    let nDue = 0;
    let nOff = 0;
    for (const s of states) {
      if (tab !== 'all' && s.kind !== tab) continue;
      if (s.unavailable) {
        if (!inQueue.has(keyOf(s.property))) nOff++;
        continue;
      }
      if (s.fresh) nFresh++;
      if (s.due) nDue++;
    }
    return { fresh: nFresh, due: nDue, off: nOff };
  }, [states, tab, inQueue, keyOf]);
  const filtersOn = fresh || due;
  const clearFilters = () => {
    setFresh(false);
    setDue(false);
  };

  const matched = useMemo(() => search(query), [search, query]);

  const rows = useMemo(() => {
    const off = (s: ListingState) => Boolean(s.unavailable) && !inQueue.has(keyOf(s.property));
    const out = states.filter((s) => {
      if (tab !== 'all' && s.kind !== tab) return false;
      // Unavailable ones show only for a search, greyed with why (by request, 4 Dec): no filter for them.
      if (off(s) && !matched) return false;
      if ((fresh || due) && !((fresh && s.fresh) || (due && s.due))) return false;
      if (matched && !matched.has(s.property.id || s.property.name)) return false;
      return true;
    });
    // In posting priority, the order quick fill takes them in; what can't go in sits where it would be.
    return out.sort(byPriority);
  }, [states, tab, fresh, due, matched, inQueue, keyOf]);

  // A new tab, search or filter starts at its first page.
  const resetKey = [tab, query.trim(), fresh, due].join('|');
  const paged = usePaged(rows, RESULT_LIMIT, resetKey, page !== undefined && onPageChange ? { page, onPageChange } : undefined);
  const shown = paged.items;
  const scope = tabLabel(tab, states);
  const attachList = (el: HTMLUListElement | null) => {
    listRef.current = el;
    paged.topRef(el);
  };

  // Up and Down move between the rows' buttons.
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('.lib-row__button') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const next = buttons[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  /**
   * Type (by request, 4 Dec): one button beside the title. It opens the categories, each with
   * its dot and count (picking one closes it), and under them the "Show only" filters as
   * checkboxes. The button shows the category picked; ticking a filter leaves it as it is.
   */
  const typeMenu = (
    <MenuButton
      label="Type"
      text={tab === 'all' ? undefined : tabLabel(tab, states)}
      leading={tab === 'all' ? undefined : <CategoryDot kind={tab} />}
      className={`lib__type${tab === 'all' ? '' : ' lib__type--on'}`}
    >
      {(close) => (
        <>
          <div className="lib__type-list" role="group" aria-label="Type">
            {(['all', ...counts.kinds] as const).map((kind) => {
              const n = kind === 'all' ? counts.all : (counts.map.get(kind) ?? 0);
              const on = tab === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  className={`menu__item lib__type-item${on ? ' lib__type-item--on' : ''}${n === 0 ? ' lib__type-item--none' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    onTab(kind);
                    close();
                  }}
                >
                  <span className="lib__type-dot" aria-hidden="true">
                    {kind === 'all' ? null : <CategoryDot kind={kind} />}
                  </span>
                  <span className="lib__type-name">{tabLabel(kind, states)}</span>
                  <span className="lib__type-n tabular">{n}</span>
                  <span className="lib__type-check" aria-hidden="true">
                    {on ? <Icon name="check" size={16} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <fieldset className="menu__group lib__show">
            <legend className="lib__show-head">Show only</legend>
            {(
              [
                ['Never posted', fresh, setFresh, filterCounts.fresh],
                ['Due for repost', due, setDue, filterCounts.due],
              ] as const
            ).map(([words, on, set, n]) => (
              <label key={words} className="menu__check lib__show-item">
                <input type="checkbox" checked={on} onChange={(event) => set(event.target.checked)} />
                <span className="lib__type-name">{words}</span>
                <span className="lib__type-n tabular">{n}</span>
              </label>
            ))}
            {filtersOn ? (
              <button type="button" className="menu__item lib__show-clear" onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}
          </fieldset>
        </>
      )}
    </MenuButton>
  );

  return (
    <div className="lib">

      {outerQuery === undefined ? (
        <div className="lib__find">
          <SearchBox
            label="Search listings"
            placeholder="Search name, city or building"
            value={query}
            onValueChange={setQuery}
          />
        </div>
      ) : null}

      {menuSlot ? createPortal(typeMenu, menuSlot) : menuSlot === undefined ? <div className="lib__bar">{typeMenu}</div> : null}

      <p className="visually-hidden" role="status">
        {plural(rows.length, 'listing', 'listings')}
      </p>

      <div className="lib__scroll">
      {rows.length === 0 ? (
        <p className="assign__quiet lib__none">
          {query.trim() !== ''
            ? `No match for “${query.trim()}”${tab === 'all' ? '' : ` in ${scope}`}.`
            : fresh || due
              ? 'Nothing matches the filter.'
              : `Nothing free in ${scope}.`}
        </p>
      ) : (
        <ul className="lib__list" ref={attachList} onKeyDown={onListKey} aria-label={`${scope} listings`}>
          {shown.map((state) => (
            <LibraryRow
              key={state.property.id || state.property.name}
              state={state}
              added={inQueue.has(keyOf(state.property))}
              today={today}
              showCategory={tab === 'all'}
              full={full}
              onAdd={() => onAdd(state.property)}
            />
          ))}
        </ul>
      )}

      <EmptySlots count={LIB_SLOTS} kind="lib" />
      </div>

      {rows.length > RESULT_LIMIT ? (
        <Pagination {...paged.pagination} className="lib__pages" />
      ) : rows.length > 0 ? (
        <p className="lib__count assign__quiet tabular">{plural(rows.length, 'listing', 'listings')}</p>
      ) : null}
    </div>
  );
}

interface LibraryRowProps {
  readonly state: ListingState;
  readonly added: boolean;
  readonly today: string;
  readonly showCategory: boolean;
  readonly full: boolean;
  readonly onAdd: () => void;
}

function LibraryRow({ state, added, today, showCategory, full, onAdd }: LibraryRowProps) {
  const metaId = useId();
  const { property } = state;
  // Already in the queue (an earlier day's own item, moved here): it reads as added.
  const unavailable = added ? undefined : state.unavailable;
  const place = placeWords(property);
  const meta = (
    <span className="lib-row__meta" id={metaId}>
      {showCategory ? (
        <span className="lib-row__cat">
          <CategoryDot kind={state.kind} />
          {categoryLabel(property.category)}
        </span>
      ) : null}
      {place ? <span>{place}</span> : null}
      {unavailable?.holder ? null : unavailable ? (
        <span className="lib-row__reason">{unavailable.reason}</span>
      ) : (
        <span className={state.fresh ? 'lib-row__fresh' : state.due ? 'lib-row__due' : undefined}>
          {lastPostedWords(state, today)}
          {state.due ? ' · due' : ''}
        </span>
      )}
    </span>
  );

  if (unavailable) {
    return (
      <li className="lib-row lib-row--off">
        <span className="lib-row__body">
          <span className="lib-row__name">
            <span className="visually-hidden">Can't add: </span>
            {property.name}
            {/* Held by another agent: their name after the listing's (by request, 4 Dec), no dates. */}
            {unavailable.holder ? (
              <span className="lib-row__holder">
                <span aria-hidden="true"> – </span>
                <span className="visually-hidden">, with </span>
                {unavailable.holder}
              </span>
            ) : null}
          </span>
          {meta}
        </span>
        <Icon name="fail" size={18} className="lib-row__off-icon" />
      </li>
    );
  }

  return (
    <li className={`lib-row${added ? ' lib-row--added' : full ? ' lib-row--full' : ''}`}>
      <button
        type="button"
        className="lib-row__button"
        aria-label={added ? `${property.name}, in the queue` : full ? `${property.name}, the queue is full` : `Add ${property.name}`}
        aria-describedby={metaId}
        aria-disabled={added || full || undefined}
        onClick={() => {
          if (!added && !full) onAdd();
        }}
      >
        <span className="lib-row__body">
          <span className="lib-row__name">{property.name}</span>
          {meta}
        </span>
        <span className="lib-row__act" aria-hidden="true">
          {added ? (
            <>
              <Icon name="check" size={16} /> Added
            </>
          ) : (
            'Add'
          )}
        </span>
      </button>
    </li>
  );
}

/** 1.1.10: a queue is one week, and holds 30 at most. */
export const FILL_MAX = WEEKLY_CAP;

export interface QuickFillProps {
  /** Room left in the queue: what Add puts in. */
  readonly count: number;
  /** The tab's name, for the button's accessible name: "Warehouse", "All". */
  readonly scope: string;
  readonly onFill: (count: number) => void;
  readonly disabled: boolean;
}

/** "Add 30": fills the queue up to 30 from the tab shown. Full, it says so. */
export function QuickFill({ count, scope, onFill, disabled }: QuickFillProps) {
  const full = count <= 0;
  return (
    <div className="quick-fill" role="group" aria-label="Quick fill">
      <Button
        size="small"
        className="quick-fill__add tabular"
        disabled={disabled || full}
        aria-label={full ? `Queue full, ${FILL_MAX}` : scope === 'All' ? `Add ${count}` : `Add ${count} from ${scope}`}
        onClick={() => onFill(count)}
      >
        {/* Just "Add" (by request, 4 Dec): the Queue's "n / 30" already says how much room is left. */}
        {full ? 'Full' : 'Add'}
      </Button>
    </div>
  );
}
