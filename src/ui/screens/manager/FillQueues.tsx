import { useId, useMemo, useRef, useState } from 'react';
import { Button, Icon, Notice, TextInput } from '../../components';
import { planQueues, type Plan, type SkipReason } from '@/core/planner';
import { firstName, plural, samePerson, type DirectoryRow, type Rules } from '@/core/summary';
import { chooseQueue, periodLabel, withWeeks, type QueuePeriod } from '@/core/queues';
import { WEEKLY_CAP, WEEKLY_GOAL, weeklyQueueSize } from '@/core/goal';
import { weekLabel } from '@/core/week';
import { shortDate } from '@/core/summary';
import type { QueueInput } from '@/core/tracker';
import { UserFacingError, type Assignment, type PostLogEntry } from '@/core/types';
import { Dialog } from './Dialog';
import { ManagerIcon } from './ManagerIcon';
import './FillQueues.css';

export interface FillQueuesProps {
  /** The active interns, exactly as the Team tab spells them. All are ticked to start, unless `tickAgents` is false. */
  readonly interns: readonly string[];
  /** D31: the active admins, who may be given a queue too. Listed after the agents, and none ticked to start. */
  readonly admins?: readonly string[] | undefined;
  /** False: none of `interns` ticked to start either, as when the team hasn't been read and they may be admins (D31). */
  readonly tickAgents?: boolean | undefined;
  readonly properties: readonly DirectoryRow[];
  readonly posts: readonly PostLogEntry[];
  readonly assignments: readonly Assignment[];
  readonly rules: Rules;
  /** 1.1.6: the highlighted listings' ids: given out first, even in their cooldown. */
  readonly highlighted?: ReadonlySet<string> | undefined;
  /** Today, yyyy-MM-dd. */
  readonly today: string;
  /** The week to start on, as its Monday: the one Assign shows. */
  readonly week: string;
  /** Saves every planned queue at once (tracker.saveQueues), each with when it runs. Resolves with how many rows were saved. */
  readonly onSave: (week: string, queues: readonly QueueInput[]) => Promise<number>;
  /** Saved: closes, with what to say. */
  readonly onSaved: (note: string) => void;
  readonly onClose: () => void;
  /**
   * The agents ticked on Assign's cards (by request, 3 Dec): only they are filled,
   * this week, for the usual length. The dialog asks just how many posts each and
   * whether to keep existing queues, with the plan shown as it changes.
   */
  readonly only?: readonly string[] | undefined;
}

const NO_ADMINS: readonly string[] = [];

export const SKIP_WORDS: Record<SkipReason, string> = {
  sold: 'Sold or not available',
  noSeparator: 'No separator',
  noDocument: 'No document',
  wordFile: 'Word file',
  unreadable: "Can't read document",
  empty: 'Empty document',
  noPhotos: 'No photos',
  held: 'Held by someone else',
  cooldown: 'In cooldown',
};

/**
 * The queue each intern would get for `week` (v14, queues.chooseQueue): the
 * one they have running in it, else a new one of `weeks` weeks, shortened to
 * end before their next queue. Left out: a week gone by, or no room.
 */
export function fillPeriods(
  interns: readonly string[],
  week: string,
  assignments: readonly Assignment[],
  today: string,
  weeks: number,
): Map<string, QueuePeriod> {
  const out = new Map<string, QueuePeriod>();
  for (const name of interns) {
    const choice = chooseQueue(name, week, assignments, today, weeks);
    if (choice.past) continue;
    if (choice.saved) {
      out.set(name, choice.period);
      continue;
    }
    // A new queue: as long as asked, or as long as fits before the next one.
    for (let n = weeks; n >= 1; n--) {
      const period = withWeeks(choice.period, n);
      if (choice.latestDue === undefined || period.due <= choice.latestDue) {
        out.set(name, period);
        break;
      }
    }
  }
  return out;
}

/**
 * The plan's new listings shared out evenly (by request, 4 Dec). The planner deals them in turns,
 * so a queue that already held more stays ahead; here each new listing goes, in the planner's
 * order, to whoever has the fewest so far, up to their aim (posts each × the queue's weeks).
 * Kept rows (those with a status) stay where they are. A new listing is held by no one and its
 * cooldown is the listing's, not the agent's, so any agent may take it. Totals are unchanged.
 */
export function evenOut(plan: Plan, per: number): Plan {
  const names = [...plan.queues.keys()];
  const kept = new Map<string, QueueInput['items'][number][]>();
  const pool: QueueInput['items'][number][] = [];
  // The new ones, taken a round at a time so the categories stay mixed.
  const fresh = names.map((name) => plan.queues.get(name)!.filter((item) => item.status === undefined));
  for (const name of names) kept.set(name, plan.queues.get(name)!.filter((item) => item.status !== undefined));
  for (let round = 0; fresh.some((list) => round < list.length); round++) {
    for (const list of fresh) if (round < list.length) pool.push(list[round]!);
  }
  const aim = (name: string) => per * (plan.periods.get(name)?.weeks ?? 1);
  const queues = new Map(names.map((name) => [name, [...kept.get(name)!]]));
  for (const item of pool) {
    let best: string | undefined;
    for (const name of names) {
      const n = queues.get(name)!.length;
      if (n >= aim(name)) continue;
      if (best === undefined || n < queues.get(best)!.length) best = name;
    }
    if (best === undefined) break;
    queues.get(best)!.push(item);
  }
  return { ...plan, queues };
}

/**
 * Fill several interns' queues at once: choose who and how many (20 to 30,
 * for this week only, 1.1.10), preview the plan, and save it in one
 * go. Someone with a queue running that week has it filled; anyone else gets
 * a new one. Nothing is written until Save all.
 */
export function FillQueues({
  interns,
  admins: allAdmins = NO_ADMINS,
  tickAgents = true,
  properties,
  posts,
  assignments,
  rules,
  highlighted,
  today,
  week: startWeek,
  onSave,
  onSaved,
  onClose,
  only,
}: FillQueuesProps) {
  // 1.1.10: 20 to 30 a week (4 to 6 a day), 30 unless the rules ask for fewer.
  const [perText, setPerText] = useState(String(weeklyQueueSize(rules.perWeek ?? rules.perIntern)));
  // An admin who is also listed as an agent is ticked with the agents.
  const admins = useMemo(() => allAdmins.filter((name) => !interns.some((n) => samePerson(n, name))), [allAdmins, interns]);
  // Who is ticked follows the lists until a box is changed: the team may arrive after the dialog opens (D31).
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const chosen = useMemo<ReadonlySet<string>>(() => picked ?? new Set(tickAgents ? interns : []), [picked, tickAgents, interns]);
  // 1.1.10: this week's queues only, each one week long.
  const week = startWeek;
  const weeks = 1;
  const [keep, setKeep] = useState(true);
  const [shownPlan, setPlan] = useState<Plan | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const perRef = useRef<HTMLInputElement>(null);
  const stepId = useId();

  const per = Number(perText);
  const perOk = Number.isInteger(per) && per >= WEEKLY_GOAL && per <= WEEKLY_CAP;
  const who = useMemo(
    () => only ?? [...interns, ...admins].filter((n) => chosen.has(n)),
    [only, interns, admins, chosen],
  );
  // With the ticked agents, the plan follows the number and the box: no Preview step.
  const autoPlan = useMemo(() => {
    if (!only || !perOk) return null;
    const periods = fillPeriods(who, week, assignments, today, weeks);
    const planned = who.filter((name) => periods.has(name));
    return evenOut(planQueues({ properties, posts, assignments, interns: planned, perWeek: per, week, today, rules, keepExisting: keep, periods, highlighted }), per);
  }, [only, perOk, who, week, assignments, today, weeks, properties, posts, per, rules, keep, highlighted]);
  const plan = only ? autoPlan : shownPlan;
  const ticked = (names: readonly string[]) => names.filter((n) => chosen.has(n)).length;

  // Any change makes the preview stale: it is shown again on Preview.
  const changed = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPlan(null);
    setError(null);
  };

  const preview = () => {
    if (!perOk) {
      perRef.current?.focus();
      return;
    }
    const periods = fillPeriods(who, week, assignments, today, weeks);
    const planned = who.filter((name) => periods.has(name));
    setPlan(planQueues({ properties, posts, assignments, interns: planned, perWeek: per, week, today, rules, keepExisting: keep, periods, highlighted }));
  };

  const save = async () => {
    if (!plan) return;
    setSaving(true);
    setError(null);
    try {
      const queues: QueueInput[] = [...plan.queues].map(([assignedTo, items]) => {
        const period = plan.periods.get(assignedTo);
        return { assignedTo, items, ...(period ? { when: { start: period.start, due: period.due } } : {}) };
      });
      const saved = await onSave(plan.week, queues);
      onSaved(`Saved ${plural(plan.queues.size, 'queue', 'queues')}, ${plural(saved, 'listing', 'listings')}.`);
    } catch (err) {
      setError(err instanceof UserFacingError ? err.message : "Couldn't save the queues. Check your connection, then try again.");
      setSaving(false);
    }
  };

  const toggle = (name: string) =>
    changed<ReadonlySet<string>>(setPicked)(
      chosen.has(name) ? new Set([...chosen].filter((n) => n !== name)) : new Set([...chosen, name]),
    );

  const total = plan ? [...plan.queues.values()].reduce((sum, items) => sum + items.length, 0) : 0;

  if (only) {
    return (
      <Dialog
        title={`Fill ${plural(who.length, 'queue', 'queues')}`}
        size="wide"
        // One fixed size whatever the number ticked; the agents scroll inside (the user's Figma, 4 Dec).
        className="fill--only"
        onClose={onClose}
        busy={saving}
        initialFocus={perRef}
        actions={
          <>
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" busy={saving} disabled={!plan || total === 0} nudge onClick={() => void save()}>
              {saving ? 'Saving…' : `Fill ${plural(plan?.queues.size ?? 0, 'queue', 'queues')}`}
            </Button>
          </>
        }
      >
        <div className="fill__settings fill__settings--row">
          {/* Posts each as a small stepper, no box (by request, 4 Dec): − 30 +, the number still typed in. */}
          <div className="fill__stepper" role="group" aria-labelledby={`${stepId}-label`}>
            <span id={`${stepId}-label`} className="fill__stepper-label">
              Posts each
            </span>
            <button
              type="button"
              className="fill__step"
              aria-label="Fewer posts each"
              disabled={saving || !(per > WEEKLY_GOAL)}
              onClick={() => changed(setPerText)(String(perOk ? per - 1 : WEEKLY_GOAL))}
            >
              −
            </button>
            <input
              ref={perRef}
              id={stepId}
              className="fill__step-value tabular"
              type="number"
              inputMode="numeric"
              min={WEEKLY_GOAL}
              max={WEEKLY_CAP}
              value={perText}
              readOnly={saving}
              aria-labelledby={`${stepId}-label`}
              aria-invalid={perOk ? undefined : true}
              aria-describedby={perOk ? undefined : `${stepId}-error`}
              onChange={(e) => changed(setPerText)(e.target.value)}
            />
            <button
              type="button"
              className="fill__step"
              aria-label="More posts each"
              disabled={saving || !(per < WEEKLY_CAP)}
              onClick={() => changed(setPerText)(String(perOk ? per + 1 : WEEKLY_CAP))}
            >
              +
            </button>
          </div>
          <label className="fill__check fill__keep">
            <input type="checkbox" checked={keep} disabled={saving} onChange={(e) => changed(setKeep)(e.target.checked)} />
            Keep existing queues
          </label>
        </div>
        {perOk ? null : (
          <p id={`${stepId}-error`} className="fill__step-error" role="alert">
            A number from {WEEKLY_GOAL} to {WEEKLY_CAP}.
          </p>
        )}

        {plan ? <FillPreview plan={plan} per={per} total={total} /> : null}
        {plan && plan.queues.size < who.length ? (
          <Notice tone="warn" live>
            {plural(who.length - plan.queues.size, 'person has', 'people have')} no room for a queue that week.
          </Notice>
        ) : null}
        {error ? (
          <Notice tone="danger" live>
            {error}
          </Notice>
        ) : null}
      </Dialog>
    );
  }

  return (
    <Dialog
      title="Fill queues"
      size="wide"
      onClose={onClose}
      busy={saving}
      initialFocus={perRef}
      actions={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={preview} disabled={saving || who.length === 0}>
            Preview
          </Button>
          <Button variant="primary" busy={saving} disabled={!plan || total === 0} nudge onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save all'}
          </Button>
        </>
      }
    >
      <div className="fill__settings">
        <TextInput
          ref={perRef}
          className="fill__per"
          label="Per week"
          type="number"
          inputMode="numeric"
          min={WEEKLY_GOAL}
          max={WEEKLY_CAP}
          value={perText}
          readOnly={saving}
          error={perOk ? undefined : `A number from ${WEEKLY_GOAL} to ${WEEKLY_CAP}.`}
          onChange={(e) => changed(setPerText)(e.target.value)}
        />
        <p className="fill__when">This week: {weekLabel(week)}</p>
        <label className="fill__check fill__keep">
          <input type="checkbox" checked={keep} disabled={saving} onChange={(e) => changed(setKeep)(e.target.checked)} />
          Keep existing queues
        </label>
      </div>

      <fieldset className="fill__who" disabled={saving}>
        <legend className="fill__label">
          Agents <span className="fill__count tabular">{ticked(interns)} of {interns.length}</span>
        </legend>
        {interns.length === 0 ? (
          <p className="fill__muted">No active agents.</p>
        ) : (
          <div className="fill__interns">
            {interns.map((name) => (
              <label key={name} className="fill__check">
                <input type="checkbox" checked={chosen.has(name)} onChange={() => toggle(name)} />
                {name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {admins.length > 0 ? (
        <fieldset className="fill__who" disabled={saving}>
          <legend className="fill__label">
            Admins <span className="fill__count tabular">{ticked(admins)} of {admins.length}</span>
          </legend>
          <div className="fill__interns">
            {admins.map((name) => (
              <label key={name} className="fill__check">
                <input type="checkbox" checked={chosen.has(name)} onChange={() => toggle(name)} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {plan ? <PlanPreview plan={plan} per={per} total={total} /> : null}
      {plan && plan.queues.size < who.length ? (
        <Notice tone="warn" live>
          {plural(who.length - plan.queues.size, 'person has', 'people have')} no room for a queue that week.
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="danger" live>
          {error}
        </Notice>
      ) : null}
    </Dialog>
  );
}

/**
 * The preview for Fill from Assign's ticks (reworked 4 Dec): the week shown once in the head, not on
 * every row; the total against what was asked, with the shortfall's warning beside it; each agent's
 * queue as a bar toward the posts asked (gold while short, green when full) and "n / per", a row
 * opening to its listings.
 */
function FillPreview({ plan, per, total }: { readonly plan: Plan; readonly per: number; readonly total: number }) {
  // Most listings first (by request, 4 Dec); ties keep the ticked order.
  const queues = [...plan.queues].map((q, i) => ({ q, i })).sort((a, b) => b.q[1].length - a.q[1].length || a.i - b.i).map((x) => x.q);
  // The period most of them share, said once; a row whose queue differs says its own.
  const label = (period: QueuePeriod | undefined) => (period ? `${periodLabel(period)}, due ${shortDate(period.due)}` : '');
  const counts = new Map<string, number>();
  for (const [name] of queues) {
    const l = label(plan.periods.get(name));
    if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const asked = per * queues.length;
  const shortWords = `${plural(plan.shortBy, 'listing', 'listings')} short of ${per} a week each. Not enough are free.`;
  return (
    <section className="fill__plan fill__plan--compact" aria-label="Preview">
      <div className="fill__plan-head">
        <h3 className="fill__plan-title">
          Preview
          {common ? <span className="fill__week tabular">{common}</span> : null}
        </h3>
        <span className="fill__total tabular">
          {plan.shortBy > 0 ? (
            <span className="fill__short hover-tip" tabIndex={0} data-tip={shortWords}>
              <Icon name="warn" size={16} />
              <span className="visually-hidden" role="status">
                {shortWords}
              </span>
            </span>
          ) : null}
          <span className={plan.shortBy > 0 ? 'fill__total-n fill__total-n--short' : 'fill__total-n'}>{total}</span>
          <span className="fill__muted"> of {plural(asked, 'listing', 'listings')}</span>
        </span>
      </div>

      <ul className="fill__queues">
        {queues.map(([name, items]) => {
          const period = plan.periods.get(name);
          const own = label(period);
          const aim = per * (period?.weeks ?? 1);
          const full = items.length >= aim;
          return (
            <li key={name}>
              <details className="fill__queue">
                <summary>
                  <span className="fill__name">
                    <ManagerIcon name="chevronRight" size={14} className="fill__chevron" />
                    <span className="fill__who-name">
                      {name}
                      {own && own !== common ? <span className="fill__own"> · {own}</span> : null}
                    </span>
                  </span>
                  <span className={`fill__bar${full ? ' fill__bar--full' : ''}`} aria-hidden="true">
                    <span style={{ transform: `scaleX(${Math.min(1, items.length / Math.max(aim, 1))})` }} />
                  </span>
                  <span className="fill__n tabular">
                    {items.length}
                    <span className="fill__muted"> / {aim}</span>
                  </span>
                </summary>
                {items.length === 0 ? (
                  <p className="fill__muted fill__list">Nothing free for {firstName(name)}.</p>
                ) : (
                  <ol className="fill__list" aria-label={`${firstName(name)}'s queue`}>
                    {items.map((item, i) => (
                      <li key={`${i}-${item.propertyId ?? item.propertyName}`}>{item.propertyName}</li>
                    ))}
                  </ol>
                )}
              </details>
            </li>
          );
        })}
        {/* Empty slots under a short list, so the space reads as room for more, not as blank (by request, 4 Dec). */}
        {Array.from({ length: Math.max(0, EMPTY_SLOTS - queues.length) }, (_, i) => (
          <li key={`empty-${i}`} className="fill__empty" aria-hidden="true">
            <span className="fill__empty-name" />
            <span className="fill__empty-bar" />
            <span className="fill__empty-n" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many rows the fixed-size preview shows without scrolling: empty slots fill up to it. */
const EMPTY_SLOTS = 7;

function PlanPreview({ plan, per, total }: { readonly plan: Plan; readonly per: number; readonly total: number }) {
  const queues = [...plan.queues];
  return (
    <section className="fill__plan" aria-label="Preview">
      <div className="fill__plan-head">
        <h3 className="fill__plan-title">Preview</h3>
        <span className="fill__muted tabular">{plural(total, 'listing', 'listings')}</span>
      </div>

      {plan.shortBy > 0 ? (
        <Notice tone="warn" live>
          {plural(plan.shortBy, 'listing', 'listings')} short of {per} a week each. Not enough are free.
        </Notice>
      ) : null}

      <ul className="fill__queues">
        {queues.map(([name, items]) => {
          const period = plan.periods.get(name);
          const aim = per * (period?.weeks ?? 1);
          return (
          <li key={name}>
            <details className="fill__queue">
              <summary>
                <span className="fill__name">
                  {name}
                  {period ? (
                    <span className="fill__muted tabular">
                      {' '}
                      {periodLabel(period)} · due {shortDate(period.due)}
                    </span>
                  ) : null}
                </span>
                <span className="fill__bar" aria-hidden="true">
                  <span style={{ transform: `scaleX(${Math.min(1, items.length / Math.max(aim, 1))})` }} />
                </span>
                <span className="tabular">{items.length}</span>
              </summary>
              {items.length === 0 ? (
                <p className="fill__muted fill__list">Nothing free for {firstName(name)}.</p>
              ) : (
                <ol className="fill__list" aria-label={`${firstName(name)}'s queue`}>
                  {items.map((item, i) => (
                    <li key={`${i}-${item.propertyId ?? item.propertyName}`}>{item.propertyName}</li>
                  ))}
                </ol>
              )}
            </details>
          </li>
          );
        })}
      </ul>

      {plan.skipped.length > 0 ? (
        <div className="fill__skipped">
          <h4 className="fill__label">Skipped</h4>
          <ul>
            {plan.skipped.map((s) => (
              <li key={s.reason}>
                <span>{SKIP_WORDS[s.reason]}</span>
                <span className="tabular">{s.count.toLocaleString('en-PH')}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
