import { useId, type CSSProperties } from 'react';
import type { InternRow } from '@/core/records';
import { initials } from '@/core/types';
import './RecordsLeaderboard.css';

export interface RecordsLeaderboardProps {
  /** The period by agent, most posts first (byIntern's order). */
  readonly rows: readonly InternRow[];
  /** Opens the full breakdown (by agent and by category) over the page. */
  readonly onOpen: () => void;
}

/** Under the podium: the next few places, one short line each. */
const REST = 3;

type Place = 1 | 2 | 3;

/**
 * The period's top agents as a podium (by request, 7 Dec): first in the middle on the tallest
 * step, second on the left, third on the right, then the next three in a short list. The
 * steps rise in from the floor, third first and first last, and the names follow. A click
 * anywhere, or See all, opens the full breakdown that used to sit here.
 */
export function RecordsLeaderboard({ rows, onOpen }: RecordsLeaderboardProps) {
  const titleId = useId();
  const ranked = rows.filter((r) => r.posts > 0);
  const top = ranked.slice(0, 3);
  const rest = ranked.slice(3, 3 + REST);
  const most = Math.max(1, top[0]?.posts ?? 1);

  return (
    <section className="card card--tight leaderboard" aria-labelledby={titleId}>
      <div className="leaderboard__head">
        <h2 id={titleId} className="leaderboard__title">
          Leaderboard
        </h2>
        <button type="button" className="leaderboard__see" onClick={onOpen}>
          See all
          <span className="visually-hidden">: posts by agent and by category</span>
        </button>
      </div>

      {/* The whole board opens the breakdown too; See all is its keyboard way in. */}
      <div className="leaderboard__body" onClick={onOpen}>
        {ranked.length === 0 ? <p className="leaderboard__quiet">No posts yet</p> : null}
        <ol className="leaderboard__podium" aria-label="Top three">
          {([1, 2, 3] as const).map((place) => (
            <Step key={place} place={place} row={top[place - 1]} />
          ))}
        </ol>
        {rest.length > 0 ? (
          <ol className="leaderboard__rest" start={4} aria-label="Next places">
            {rest.map((r, k) => (
              <li key={r.name} className="leaderboard__row" style={{ '--k': k } as CSSProperties}>
                <span className="leaderboard__rank tabular" aria-hidden="true">
                  {k + 4}
                </span>
                <span className="leaderboard__name" title={r.name}>
                  {r.name}
                </span>
                <QueueWords row={r} className="leaderboard__queue" />
                <span className="leaderboard__track" aria-hidden="true">
                  <span className="leaderboard__fill" style={{ transform: `scaleX(${r.posts / most})` }} />
                </span>
                <span className="leaderboard__n tabular">
                  {r.posts}
                  <span className="visually-hidden"> {r.posts === 1 ? 'post' : 'posts'}</span>
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  );
}

function Step({ place, row }: { readonly place: Place; readonly row: InternRow | undefined }) {
  if (!row) {
    // Nobody in this place yet: an empty step, so the podium keeps its shape.
    return (
      <li className={`podium podium--${place} podium--empty`} aria-hidden="true">
        <span className="podium__who">
          <span className="podium__avatar" />
        </span>
        <span className="podium__step">
          <span className="podium__place">{place}</span>
        </span>
      </li>
    );
  }
  return (
    <li className={`podium podium--${place}`}>
      <span className="podium__who">
        {/* The name over the avatar, as drawn in Figma (by request, 7 Dec). */}
        <span className="visually-hidden">{ordinal(place)}: </span>
        <span className="podium__name" title={row.name}>
          {row.name}
        </span>
        <span className="podium__avatar" aria-hidden="true">
          {initials(row.name)}
          <span className="podium__medal">{place}</span>
        </span>
        <span className="podium__posts tabular">
          {row.posts}
          <span className="podium__unit"> {row.posts === 1 ? 'post' : 'posts'}</span>
        </span>
        <QueueWords row={row} className="podium__queue" />
      </span>
      <span className="podium__step" aria-hidden="true">
        <span className="podium__place">{place}</span>
      </span>
    </li>
  );
}

function ordinal(place: Place): string {
  return place === 1 ? 'First' : place === 2 ? 'Second' : 'Third';
}

/** Beside the posts, the week's queue (by request, 7 Dec): "Queue 2 / 4", or "Queue –" with none (by request, 7 Dec). */
function QueueWords({ row, className }: { readonly row: InternRow; readonly className: string }) {
  return (
    <span className={`${className} tabular`}>
      {row.target ? (
        `Queue ${row.done} / ${row.target}`
      ) : (
        <>
          Queue <span aria-hidden="true">–</span>
          <span className="visually-hidden">none</span>
        </>
      )}
    </span>
  );
}
