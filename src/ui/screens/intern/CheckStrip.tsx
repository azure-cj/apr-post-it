import type { ReactNode } from 'react';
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
  /** After the title, when the checks ran on something other than the original: "On the reword". */
  readonly note?: string | undefined;
}

/**
 * The pre-post checks as one strip across the top of a listing: how many
 * passed, a bar with a step per check, then each check on the line, its
 * result beside its name. Order kept, so a check is always in the same
 * place; each status has its own icon shape and word, never colour alone.
 */
export function CheckStrip({ checks, waiting, note }: CheckStripProps) {
  const passed = checks.filter((c) => c.status === 'pass').length;
  const worst: CheckStatus = checks.some((c) => c.status === 'fail') ? 'fail' : checks.some((c) => c.status === 'warn') ? 'warn' : 'pass';
  return (
    <section className={`check-strip check-strip--${waiting ? 'waiting' : worst}`} aria-label="Pre-post checks">
      <div className="check-strip__head">
        <h2 className="check-strip__title">Pre-post checks</h2>
        {waiting ? null : (
          <>
            <span className="check-strip__count tabular">
              {passed} of {checks.length} passed
            </span>
            <span className="check-strip__bar" aria-hidden="true">
              {checks.map((c, i) => (
                <span key={i} className={`check-strip__step check-strip__step--${c.status}`} />
              ))}
            </span>
            {note ? <span className="check-strip__note">{note}</span> : null}
          </>
        )}
      </div>
      {waiting ? (
        <div className="check-strip__waiting">{waiting}</div>
      ) : (
        <ul className="check-strip__list" aria-label="Pre-post checks">
          {checks.map((check, index) => (
            <li key={`${index}-${check.name}`} className={`check-strip__item check-strip__item--${check.status}`}>
              <Icon name={icon[check.status]} size={18} className="check-strip__icon" />
              <span className="check-strip__name">
                {check.name}
                <span className="visually-hidden">: {statusWord[check.status]}.</span>
              </span>
              {check.detail ? <span className="check-strip__detail">{check.detail}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
