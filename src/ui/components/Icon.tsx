import type { ReactElement } from 'react';

/**
 * The few line icons the components need, drawn on a 24px grid with a 1.75
 * stroke in `currentColor`. Always decorative: whatever the icon sits beside
 * names the thing. Status icons differ in shape as well as colour (a circle
 * with a tick, a triangle, a circle with a cross), so status never rests on
 * colour alone.
 */
export type IconName =
  | 'search'
  | 'close'
  | 'check'
  | 'pass'
  | 'warn'
  | 'fail'
  | 'info'
  | 'signOut'
  | 'inbox'
  | 'tracker'
  | 'assign'
  | 'interns'
  | 'settings'
  | 'sidebar'
  | 'refresh'
  | 'records'
  | 'office'
  | 'megaphone'
  | 'help'
  | 'download'
  | 'requeue'
  | 'link'
  | 'copy'
  | 'edit'
  | 'undo';

const paths: Record<IconName, ReactElement> = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.35-4.35" />
    </>
  ),
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  pass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.25 12.25 2.5 2.5 5-5.25" />
    </>
  ),
  warn: (
    <>
      <path d="M10.29 4.21 2.82 17.14A2 2 0 0 0 4.55 20.14h14.9a2 2 0 0 0 1.73-3L13.71 4.21a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9.5v4" />
      <path d="M12 17h.01" />
    </>
  ),
  fail: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9.25 9.25 5.5 5.5M14.75 9.25l-5.5 5.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </>
  ),
  signOut: (
    <>
      <path d="M9.5 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.5" />
      <path d="m15.5 16.5 4.5-4.5-4.5-4.5" />
      <path d="M20 12H9.5" />
    </>
  ),
  inbox: (
    <>
      <path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5" />
      <path d="M5.6 5.6 3.5 13.5V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4.5l-2.1-7.9A2 2 0 0 0 16.47 4H7.53a2 2 0 0 0-1.93 1.6Z" />
    </>
  ),
  tracker: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16v-5" />
      <path d="M12 16V6" />
      <path d="M17 16v-3" />
    </>
  ),
  assign: (
    <>
      <path d="M4 6h11" />
      <path d="M4 12h11" />
      <path d="M4 18h7" />
      <path d="M18 14.5v7" />
      <path d="M14.5 18h7" />
    </>
  ),
  interns: (
    <>
      <circle cx="9" cy="8.5" r="3.25" />
      <path d="M3.5 19.5v-.75A4.75 4.75 0 0 1 8.25 14h1.5a4.75 4.75 0 0 1 4.75 4.75v.75" />
      <path d="M15.75 5.6a3.25 3.25 0 0 1 0 5.8" />
      <path d="M17.75 14.25a4.75 4.75 0 0 1 2.75 4.5v.75" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h8.5" />
      <path d="M17.5 7H20" />
      <circle cx="15" cy="7" r="2.5" />
      <path d="M4 17h2.5" />
      <path d="M11.5 17H20" />
      <circle cx="9" cy="17" r="2.5" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.4a2.5 2.5 0 0 1 4.85.85c0 1.65-2.45 2.2-2.45 3.75" />
      <path d="M12 17h.01" />
    </>
  ),
  records: (
    <>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2" />
      <path d="M8 8h8" />
      <path d="M8 12h8" />
      <path d="M8 16h5" />
    </>
  ),
  office: (
    <>
      <path d="M4.5 20.5h15" />
      <path d="M6.5 20.5v-15a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v15" />
      <path d="M10 7.5h1M13 7.5h1M10 11h1M13 11h1M10 14.5h1M13 14.5h1" />
      <path d="M11 20.5v-2.5h2v2.5" />
    </>
  ),
  megaphone: (
    <>
      <path d="M3.5 10v4a1 1 0 0 0 1 1h2l5 4V5l-5 4h-2a1 1 0 0 0-1 1Z" />
      <path d="M15 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </>
  ),
  download: (
    <>
      <path d="M12 4.5v10.5M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 16.5v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2" />
    </>
  ),
  // Two arrows round a circle: missed listings back into a queue (Records → Missed, by request, 7 Dec).
  requeue: (
    <>
      <path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3L19.5 9" />
      <path d="M19.5 4.5V9H15" />
      <path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3L4.5 15" />
      <path d="M4.5 19.5V15H9" />
    </>
  ),
  link: (
    <>
      <path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l2.9-2.9a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.6" />
      <path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-2.9 2.9a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  edit: (
    <>
      <path d="M14.5 5.5l4 4" />
      <path d="M4.5 19.5l1-4.5L15.8 4.7a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9 18.5z" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14.5L4.5 10 9 5.5" />
      <path d="M4.5 10h9.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
};

export interface IconProps {
  readonly name: IconName;
  /** Square size in px. 20 by default; 16 beside small text, 24 in an empty state. */
  readonly size?: number | undefined;
  readonly className?: string | undefined;
}

export function Icon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
