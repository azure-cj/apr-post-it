import type { InternRow, Span } from '@/core/records';

const HEADER = ['Agent', 'Posts', 'Posted', 'Pending', 'From queue', 'Queue done', 'Queue size', 'Queue done %', 'Missed'] as const;

/** One cell: quoted when it holds a comma, quote or line break; a leading = + - @ is kept as text, so a spreadsheet never runs it. */
function cell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function percent(done: number, target: number): string {
  return target > 0 ? String(Math.round((done / target) * 100)) : '';
}

/**
 * The period's records as a CSV (by request, 7 Dec, in place of Copy summary):
 * a row per agent, most posts first, then the totals. Posts counts every post;
 * From queue, those of listings from the agent's own queues (`fromQueue`). Starts with a byte-order
 * mark so Excel reads names with ñ and the like.
 */
export function recordsCsv(rows: readonly InternRow[], fromQueue: (name: string) => number): string {
  const total = rows.reduce(
    (t, r) => ({
      posts: t.posts + r.posts,
      posted: t.posted + r.posted,
      pending: t.pending + r.pending,
      missed: t.missed + r.missed,
      queued: t.queued + fromQueue(r.name),
      done: t.done + r.done,
      target: t.target + r.target,
    }),
    { posts: 0, posted: 0, pending: 0, missed: 0, queued: 0, done: 0, target: 0 },
  );
  const lines = [
    HEADER.map(cell),
    ...rows.map((r) =>
      [r.name, r.posts, r.posted, r.pending, fromQueue(r.name), r.done, r.target, percent(r.done, r.target), r.missed].map(cell),
    ),
    ['All agents', total.posts, total.posted, total.pending, total.queued, total.done, total.target, percent(total.done, total.target), total.missed].map(cell),
  ];
  return `﻿${lines.map((l) => l.join(',')).join('\r\n')}\r\n`;
}

/** "APG Post-It records 7–11 Dec 2026.csv": the dates as the screen shows them, with the year. */
export function recordsCsvName(label: string, span: Span): string {
  const from = span.from.slice(0, 4);
  const to = span.to.slice(0, 4);
  const year = from === to ? to : `${from}–${to}`;
  // A month's label already has its year: "Dec 2026".
  return label.includes(to) ? `APG Post-It records ${label}.csv` : `APG Post-It records ${label} ${year}.csv`;
}
