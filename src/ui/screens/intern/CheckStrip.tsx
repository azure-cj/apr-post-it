import { useEffect, useId, useState, type ReactNode } from 'react';
import type { CheckResult, CheckStatus } from '@/core/types';
import { Icon, type IconName } from '../../components';
import './CheckStrip.css';

const icon: Record<CheckStatus, IconName> = { pass: 'pass', warn: 'warn', fail: 'fail' };
/** Said to screen readers after the check's name, in place of the icon. */
const statusWord: Record<CheckStatus, string> = { pass: 'passed', warn: 'look again', fail: 'failed' };

export interface CheckStripProps {
  readonly checks: readonly CheckResult[];
  /** In place of the checks while there are none to run: "Waiting for the document…". */
  readonly waiting?: ReactNode;
  /** After the count, when the checks ran on something other than the original. */
  readonly note?: string | undefined;
}

/**
 * The pre-post checks, small enough to sit beside a listing's title: how
 * many passed and a bar with a step per check, as a button that opens each
 * check's line under the header. A check that failed or needs a look opens
 * the lines by itself, so it is never behind a click. Order kept; each status
 * has its own icon shape and word, never colour alone.
 */
export function CheckStrip({ checks, waiting, note }: CheckStripProps) {
  const listId = useId();
  const passed = checks.filter((c) => c.status === 'pass').length;
  const worst: CheckStatus = checks.some((c) => c.status === 'fail') ? 'fail' : checks.some((c) => c.status === 'warn') ? 'warn' : 'pass';
  const [open, setOpen] = useState(false);
  // Something to look at: the lines show without being asked for.
  useEffect(() => {
    if (worst !== 'pass') setOpen(true);
  }, [worst]);

  if (waiting) {
    return (
      <div data-tour="listing-checks" className="check-strip check-strip--waiting" role="group" aria-label="Pre-post checks">
        <span className="check-strip__title">Checks</span>
        <span className="check-strip__waiting">{waiting}</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        data-tour="listing-checks"
        className={`check-strip check-strip--${worst}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="check-strip__title">
          <span className="visually-hidden">Pre-post </span>
          <span aria-hidden="true">Checks</span>
          <span className="visually-hidden">checks</span>
        </span>
        <span className="check-strip__count tabular">
          {passed} of {checks.length} passed
        </span>
        <span className="check-strip__bar" aria-hidden="true">
          {checks.map((c, i) => (
            <span key={i} className={`check-strip__step check-strip__step--${c.status}`} />
          ))}
        </span>
        {note ? <span className="check-strip__note">{note}</span> : null}
        <svg className="check-strip__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
        </svg>
      </button>
      <ul id={listId} className={`check-strip__list${open ? '' : ' visually-hidden'}`} aria-label="Pre-post checks">
        {checks.map((check, index) => (
          <li key={`${index}-${check.name}`} className={`check-strip__item check-strip__item--${check.status}`}>
            <Icon name={icon[check.status]} size={18} className="check-strip__icon" />
            {/* One phrase a check (by request, 9 Dec): its name when it passed, what's wrong when not. */}
            <span className="check-strip__name">
              {check.status === 'pass' || !check.detail ? check.name : check.detail}
              <span className="visually-hidden">: {statusWord[check.status]}.</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
