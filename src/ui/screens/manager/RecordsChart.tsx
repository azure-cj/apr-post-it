import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { spanLabel, type ChartBucket, type Span } from '@/core/records';
import { plural, shortDate } from '@/core/summary';
import { MONTHS, WEEKDAYS } from '@/core/dates';
import './RecordsChart.css';

export interface RecordsChartProps {
  readonly buckets: readonly ChartBucket[];
  /** Read out before the bars: the period's numbers in a sentence. */
  readonly summary: string;
  /** Today, yyyy-MM-dd: its column is picked out in gold. */
  readonly today?: string | undefined;
}

function parts(date: string): { readonly weekday: string; readonly day: number; readonly month: string } {
  const d = new Date(`${date}T00:00:00Z`);
  return { weekday: WEEKDAYS[d.getUTCDay()] ?? '', day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] ?? '' };
}

/** The bar's name in full: "Tue 3 Nov", or "Week of 2 Nov" for a week's bar. */
export function bucketName(bucket: Span & { readonly unit: 'day' | 'week' }): string {
  return bucket.unit === 'day' ? shortDate(bucket.from) : spanLabel(bucket.from, bucket.to);
}

/**
 * Under each bar: the day alone for a week, "Mon" (by request, 7 Dec); Mondays as "2 Nov"
 * for a month (the first day too, when there's room); every few weeks for a long period.
 */
function tickLabels(buckets: readonly ChartBucket[]): (string | null)[] {
  if (buckets.length <= 7) return buckets.map((b) => (b.unit === 'day' ? parts(b.from).weekday : `${parts(b.from).month} ${parts(b.from).day}`));
  if (buckets[0]?.unit === 'week') {
    const every = Math.ceil(buckets.length / 8);
    return buckets.map((b, i) => (i % every === 0 ? `${parts(b.from).month} ${parts(b.from).day}` : null));
  }
  const firstMonday = buckets.findIndex((b) => parts(b.from).weekday === 'Mon');
  return buckets.map((b, i) => {
    const p = parts(b.from);
    if (p.weekday === 'Mon') return `${p.month} ${p.day}`;
    if (i === 0 && (firstMonday === -1 || firstMonday >= 3)) return `${p.month} ${p.day}`;
    return null;
  });
}

/**
 * Posts per day (by request, 7 Dec: no number axis, a cleaner look): each day a faint
 * rounded column with its bar inside, posted (green) at the foot and pending (amber) above,
 * the day's total over the bar and the day under it; today in gold. The bars grow up one
 * after another when the chart first shows. Hover or focus shows a column's numbers; one
 * tab stop, and the arrow keys move along the bars. Days still to come are empty columns.
 */
export function RecordsChart({ buckets, summary, today }: RecordsChartProps) {
  const summaryId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const top = Math.max(1, ...buckets.map((b) => b.posted + b.pending));
  const labels = tickLabels(buckets);
  const pickable = buckets.map((b, i) => (b.later ? -1 : i)).filter((i) => i !== -1);
  // One tab stop: the latest bar that has happened, or the one last focused.
  const [stop, setStop] = useState<number | null>(null);
  const tabStop = stop ?? pickable.at(-1) ?? -1;
  const dense = buckets.length > 14;

  const move = (event: KeyboardEvent, from: number) => {
    const at = pickable.indexOf(from);
    let to: number | undefined;
    if (event.key === 'ArrowRight') to = pickable[at + 1];
    else if (event.key === 'ArrowLeft') to = pickable[at - 1];
    else if (event.key === 'Home') to = pickable[0];
    else if (event.key === 'End') to = pickable.at(-1);
    else return;
    event.preventDefault();
    if (to !== undefined) refs.current[to]?.focus();
  };

  const tip = hover !== null ? buckets[hover] : undefined;
  const tipEdge = hover === null ? '' : hover < 2 ? ' rchart__tip--start' : hover > buckets.length - 3 ? ' rchart__tip--end' : '';
  const isToday = (b: ChartBucket) => b.unit === 'day' && b.from === today;

  return (
    <div className={`rchart${dense ? ' rchart--dense' : ''}`}>
      <p id={summaryId} className="visually-hidden">
        {summary}
      </p>
      <div className="rchart__plot">
        <div className="rchart__bars" role="group" aria-label={`Posts by ${buckets[0]?.unit === 'week' ? 'week' : 'day'}`} aria-describedby={summaryId}>
          {buckets.map((b, i) => {
            const total = b.posted + b.pending;
            const name = bucketName(b);
            // Where each column joins the rise: one after another.
            const order = { '--i': i } as CSSProperties;
            if (b.later) {
              return (
                <span key={b.from} className="rchart__slot rchart__slot--later" style={order} aria-hidden="true">
                  <span className="rchart__track" />
                </span>
              );
            }
            const height = `${(total / top) * 100}%`;
            return (
              <span
                key={b.from}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                role="img"
                className={`rchart__slot${isToday(b) ? ' rchart__slot--today' : ''}`}
                style={order}
                tabIndex={i === tabStop ? 0 : -1}
                aria-label={`${name}: ${plural(b.posted, 'posted', 'posted')}, ${plural(b.pending, 'pending', 'pending')}`}
                onKeyDown={(e) => move(e, i)}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover((h) => (h === i ? null : h))}
                onFocus={() => {
                  setHover(i);
                  setStop(i);
                }}
                onBlur={() => setHover((h) => (h === i ? null : h))}
              >
                <span className="rchart__track" aria-hidden="true" />
                {total > 0 ? (
                  <>
                    <span className="rchart__stack" style={{ height }} aria-hidden="true">
                      {b.pending > 0 ? <span className="rchart__pending" style={{ flexGrow: b.pending }} /> : null}
                      {b.posted > 0 ? <span className="rchart__posted" style={{ flexGrow: b.posted }} /> : null}
                    </span>
                    {dense ? null : (
                      <span className="rchart__value tabular" style={{ bottom: height }} aria-hidden="true">
                        {total.toLocaleString('en-PH')}
                      </span>
                    )}
                  </>
                ) : null}
              </span>
            );
          })}
          {tip ? (
            <div
              className={`rchart__tip${tipEdge}`}
              style={{
                left: `${((hover! + 0.5) / buckets.length) * 100}%`,
                bottom: `calc(${((tip.posted + tip.pending) / top) * 100}% + ${dense ? 10 : 34}px)`,
              }}
              aria-hidden="true"
            >
              <span className="rchart__tip-day">{bucketName(tip)}</span>
              <span className="rchart__tip-row">
                <span className="rchart__key rchart__key--posted" />
                <strong className="tabular">{tip.posted.toLocaleString('en-PH')}</strong> Posted
              </span>
              <span className="rchart__tip-row">
                <span className="rchart__key rchart__key--pending" />
                <strong className="tabular">{tip.pending.toLocaleString('en-PH')}</strong> Pending
              </span>
            </div>
          ) : null}
        </div>
      </div>
      <div className="rchart__labels" aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={b.from} className={`rchart__label${isToday(b) ? ' rchart__label--today' : ''}`}>
            {labels[i] ?? ''}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Posted and pending, as the bars draw them. */
export function ChartLegend() {
  return (
    <span className="rchart-legend" aria-hidden="true">
      <span className="rchart-legend__item">
        <span className="rchart__swatch rchart__swatch--posted" />
        Posted
      </span>
      <span className="rchart-legend__item">
        <span className="rchart__swatch rchart__swatch--pending" />
        Pending
      </span>
    </span>
  );
}
