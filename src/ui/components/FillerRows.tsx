import type { CSSProperties } from 'react';
import './FillerRows.css';

export interface FillerRowsProps {
  /** Most rows drawn; the ones that don't fit are cut off by the panel. */
  readonly rows?: number | undefined;
  /** Each row's height in px, to match the real rows above it. */
  readonly rowHeight?: number | undefined;
  readonly className?: string | undefined;
}

/**
 * Faint dashed placeholder rows that take whatever room a short list leaves
 * in its panel, fading out, so a page never ends in a bare box (by request,
 * 15 Dec, for every page). Decorative only: hidden from screen readers. Put it
 * last in a column-flex panel; it takes the leftover height and never adds a
 * scroll bar.
 */
export function FillerRows({ rows = 12, rowHeight = 56, className }: FillerRowsProps) {
  return (
    <div
      className={['filler-rows', className].filter(Boolean).join(' ')}
      style={{ '--filler-row-h': `${rowHeight}px` } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="filler-rows__row">
          <span className="filler-rows__a" />
          <span className="filler-rows__b" />
        </span>
      ))}
    </div>
  );
}
