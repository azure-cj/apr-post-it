import type { CSSProperties } from 'react';
import { categoryKind, categoryLabel } from '../../components';
import type { CountRow } from '@/core/records';

/** The ring's radius and thickness, in the SVG's own units (a 200 × 200 box). */
const R = 74;
const STROKE = 26;
/** A hair of the ring between two slices, in percent of the whole. */
const GAP = 0.8;

const EXTRA = ['var(--type-extra-1)', 'var(--type-extra-2)', 'var(--type-extra-3)', 'var(--type-extra-4)'];

/**
 * Each row's colour (by request, 7 Dec: more colours): a listing type's own
 * hue, and for any other category the next of the extra hues, so no two read
 * as the same grey.
 */
export function categoryTones(rows: readonly CountRow[]): Map<string, string> {
  const tones = new Map<string, string>();
  let extra = 0;
  for (const r of rows) {
    const kind = categoryKind(r.label);
    tones.set(r.key, kind === 'unsorted' ? EXTRA[extra++ % EXTRA.length]! : `var(--type-${kind})`);
  }
  return tones;
}

/** A category's dot in its row's colour. */
export function ToneDot({ tone }: { readonly tone: string | undefined }) {
  return <span className="category-dot" style={tone ? { background: tone } : undefined} aria-hidden="true" />;
}

/**
 * Under By category's bars (by request, 7 Dec): each category's share of the
 * period's posts as a ring, the total in its middle, and beside it the shares
 * in words, with posted and pending. Each slice is its listing type's colour,
 * as the dots are. The slices come in one after another.
 */
export function RecordsCategoryChart({ rows }: { readonly rows: readonly CountRow[] }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total === 0) return null;

  let at = 0;
  const slices = rows.map((r, i) => {
    const share = (r.count / total) * 100;
    const slice = { row: r, share, start: at, i };
    at += share;
    return slice;
  });
  const gap = rows.length > 1 ? GAP : 0;
  const tones = categoryTones(rows);

  return (
    <figure className="category-chart">
      <div className="category-chart__ring" aria-hidden="true">
        <svg viewBox="0 0 200 200" className="category-chart__svg">
          <circle className="category-chart__track" cx="100" cy="100" r={R} strokeWidth={STROKE} />
          {slices.map(({ row, share, start, i }) => (
            <circle
              key={row.key}
              className="category-chart__slice"
              style={{ '--i': i, stroke: tones.get(row.key) } as CSSProperties}
              cx="100"
              cy="100"
              r={R}
              strokeWidth={STROKE}
              pathLength={100}
              strokeDasharray={`${Math.max(0.01, share - gap)} ${100 - Math.max(0.01, share - gap)}`}
              strokeDashoffset={-start}
            />
          ))}
        </svg>
        <span className="category-chart__total">
          <span className="category-chart__n tabular">{total.toLocaleString('en-PH')}</span>
          <span className="category-chart__unit">{total === 1 ? 'post' : 'posts'}</span>
        </span>
      </div>

      <figcaption className="category-chart__legend">
        <span className="visually-hidden">Share of posts by category, of {total} posts:</span>
        <ul className="category-chart__list">
          {slices.map(({ row, share, i }) => (
            <li key={row.key} className="category-chart__item" style={{ '--i': i } as CSSProperties}>
              <ToneDot tone={tones.get(row.key)} />
              <span className="category-chart__name" title={categoryLabel(row.label)}>
                {categoryLabel(row.label)}
              </span>
              <span className="category-chart__share tabular">{Math.round(share)}%</span>
              <span className="category-chart__split tabular">
                {row.posted} posted · {row.pending} pending
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
