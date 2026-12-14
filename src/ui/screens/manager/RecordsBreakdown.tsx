import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Icon, Pagination, usePaged } from '../../components';
import type { CountRow, InternRow } from '@/core/records';
import { plural } from '@/core/summary';
import { RecordsCategoryChart, ToneDot, categoryTones } from './RecordsCategoryChart';
import { RouteLink } from './TrackerLink';
import './RecordsBreakdown.css';

export type BreakdownTab = 'intern' | 'category';

const TABS: readonly { readonly key: BreakdownTab; readonly label: string }[] = [
  // Without "By" (by request, 7 Dec).
  { key: 'intern', label: 'Agent' },
  { key: 'category', label: 'Category' },
];

export interface RecordsBreakdownProps {
  readonly tab: BreakdownTab;
  readonly onTabChange: (tab: BreakdownTab) => void;
  readonly interns: readonly InternRow[];
  readonly categories: readonly CountRow[];
  /** Where an intern's row links: Interns on the period's week. Without it, names are plain. */
  readonly internHref?: ((name: string) => string) | undefined;
  /** Follows that link through the app's router. */
  readonly onIntern?: ((name: string) => void) | undefined;
}

/**
 * The period two ways, as tabs: interns ranked (posts, pending, missed, how
 * much of their weekly queues got done, and a sparkline), and posts per
 * category as bars. An intern's name opens their week on Interns.
 */
export function RecordsBreakdown(props: RecordsBreakdownProps) {
  const { tab, onTabChange } = props;
  const base = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // The check beside the tabs, as on Tracker (by request, 7 Dec): only the agents who finished
  // their queue, the most done first, then the most posts.
  const [doneOnly, setDoneOnly] = useState(false);
  const done = useMemo(
    () =>
      props.interns
        .filter((r) => r.target > 0 && r.done >= r.target)
        .sort((a, b) => b.done - a.done || b.posts - a.posts || a.name.localeCompare(b.name)),
    [props.interns],
  );
  const showDone = doneOnly && done.length > 0;

  const onKey = (event: KeyboardEvent, i: number) => {
    let to: number | undefined;
    if (event.key === 'ArrowRight') to = (i + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') to = (i - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = TABS.length - 1;
    else return;
    event.preventDefault();
    onTabChange(TABS[to]!.key);
    tabRefs.current[to]?.focus();
  };

  return (
    <section className="card card--tight breakdown" aria-label="Breakdown">
      <div className="breakdown__top">
        <div className="breakdown__tabs" role="tablist" aria-label="Breakdown">
          {TABS.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`${base}-panel`}
              tabIndex={tab === t.key ? 0 : -1}
              className={`breakdown__tab${tab === t.key ? ' breakdown__tab--on' : ''}`}
              onClick={() => onTabChange(t.key)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'intern' && done.length > 0 ? (
          <button
            type="button"
            className={`tracker__done-only hover-tip${showDone ? ' is-on' : ''}`}
            data-tip={showDone ? 'Show everyone' : 'Queue done'}
            aria-label="Agents who finished their queue: show only them"
            aria-pressed={showDone}
            onClick={() => setDoneOnly((on) => !on)}
          >
            <Icon name="check" size={16} />
          </button>
        ) : null}
      </div>
      <div className="breakdown__panel" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${tab}`}>
        {/* Both tabs drawn in one place, the other one hidden but holding its room, so the box
            is the taller of the two and doesn't resize on a switch (by request, 7 Dec). */}
        <div className={`breakdown__pane${tab === 'intern' && !showDone ? '' : ' breakdown__pane--off'}`}>
          {/* Drawn afresh when shown, so the bars fill again in view. */}
          <InternTable
            key={tab === 'intern' ? 'shown' : 'hidden'}
            rows={props.interns}
            href={props.internHref}
            onOpen={props.onIntern}
          />
        </div>
        {/* The check's list: drawn afresh each time it is turned on, over the full list's room. */}
        {showDone ? (
          <div className={`breakdown__pane${tab === 'intern' ? '' : ' breakdown__pane--off'}`}>
            <InternTable rows={done} href={props.internHref} onOpen={props.onIntern} />
          </div>
        ) : null}
        <div className={`breakdown__pane${tab === 'category' ? '' : ' breakdown__pane--off'}`}>
          {/* Drawn afresh when shown, so the ring comes in where it can be seen. */}
          <CountBars key={tab === 'category' ? 'shown' : 'hidden'} rows={props.categories} label="Category" />
        </div>
      </div>
    </section>
  );
}

function InternTable({
  rows,
  href,
  onOpen,
}: {
  readonly rows: readonly InternRow[];
  readonly href?: ((name: string) => string) | undefined;
  readonly onOpen?: ((name: string) => void) | undefined;
}) {
  // A long team pages ten at a time; the bars keep one scale across every page.
  const paged = usePaged(rows);
  if (rows.length === 0) return <p className="breakdown__quiet">No posts</p>;
  const most = Math.max(1, ...rows.map((r) => r.posts));
  return (
    <>
      <table className="breakdown-table">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col" className="breakdown-table__posts">
              Posts
            </th>
            <th scope="col" className="breakdown-table__num breakdown-table__pending">
              Pending
            </th>
            <th scope="col" className="breakdown-table__num breakdown-table__missed-col">
              Missed
            </th>
            {/* Queue, not Done (by request, 7 Dec): "done" is Tracker's daily goal. */}
            <th scope="col" className="breakdown-table__num breakdown-table__queue" title="Their weekly queues: listings posted or pending, of all assigned">
              Queue
            </th>
          </tr>
        </thead>
        <tbody ref={paged.topRef}>
          {paged.items.map((r, i) => {
            return (
              <tr key={r.name} style={{ '--i': i } as CSSProperties} className={`breakdown-row${href ? ' breakdown-row--link' : ''}${r.posts === 0 && r.target === 0 ? ' breakdown-row--idle' : ''}`}>
                <th scope="row">
                  {href ? (
                    <RouteLink href={href(r.name)} onNavigate={onOpen ? () => onOpen(r.name) : undefined} className="breakdown-row__pick">
                      <span className="breakdown-row__name">{r.name}</span>
                    </RouteLink>
                  ) : (
                    <span className="breakdown-row__name">{r.name}</span>
                  )}
                </th>
                <td className="breakdown-table__posts">
                  <span className="breakdown-posts">
                    <span className="breakdown-posts__track" aria-hidden="true">
                      <span className="breakdown-posts__fill" style={{ width: `${(r.posts / most) * 100}%` }} />
                    </span>
                    <span className={`breakdown-posts__count tabular${r.posts === 0 ? ' breakdown-table__zero' : ''}`}>{r.posts}</span>
                  </span>
                </td>
                <td className={`breakdown-table__num tabular${r.pending === 0 ? ' breakdown-table__zero' : ''}`}>{r.pending}</td>
                <td className={`breakdown-table__num tabular${r.missed === 0 ? ' breakdown-table__zero' : ' breakdown-table__missed'}`}>
                  {r.missed}
                </td>
                <td className={`breakdown-table__num tabular${r.target ? '' : ' breakdown-table__zero'}`}>
                  {r.target ? (
                    <>
                      {r.done}
                      <span className="breakdown-table__of"> / {r.target}</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="visually-hidden">No queue</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination {...paged.pagination} className="breakdown__pages" />
    </>
  );
}

function CountBars({ rows, label }: { readonly rows: readonly CountRow[]; readonly label: string }) {
  if (rows.length === 0) return <p className="breakdown__quiet">No posts</p>;
  const max = Math.max(1, ...rows.map((r) => r.count));
  const tones = categoryTones(rows);
  return (
    <div className="count-view">
    <ul className="count-bars" aria-label={label}>
      {rows.map((r, i) => (
        <li key={r.key} className="count-bar" style={{ '--i': i } as CSSProperties}>
          <span className="count-bar__name">
            <ToneDot tone={tones.get(r.key)} />
            <span className="count-bar__label">{r.label}</span>
          </span>
          <span className="count-bar__track" aria-hidden="true">
            <span className="count-bar__fill" style={{ width: `${(r.count / max) * 100}%`, background: tones.get(r.key) }} />
          </span>
          <span className="count-bar__value tabular">
            {r.count.toLocaleString('en-PH')}
            <span className="visually-hidden">
              {` ${r.count === 1 ? 'post' : 'posts'}, ${plural(r.pending, 'pending', 'pending')}`}
            </span>
          </span>
        </li>
      ))}
    </ul>
    {/* The room under the bars holds each category's share (by request, 7 Dec). */}
    <RecordsCategoryChart rows={rows} />
    </div>
  );
}
