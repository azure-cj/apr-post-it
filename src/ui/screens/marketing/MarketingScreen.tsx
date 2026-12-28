/**
 * Marketing: ready-made posts for Facebook, in three places. Property
 * showcase (a post for each kind of property, from a real listing, with
 * Virtual office among them), Hiring (intern job posts) and Company (posts
 * about Alpha Premier Realty itself). Each card shows a few of its posters.
 *
 * Redesigned 9 Dec (by request): the three cards fill the page, each a big fan of its
 * posters under a header (its name, what it holds, Open), then one short line about it and small chips.
 * The cards rise in one after another; each fan turns now and then, and spreads on hover.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../state/routes';
import { canManage } from '@/core/types';
import { useUser } from '../../state';
import { ScaledArt } from './parts';
import { DESIGNS } from './hiring/designs';
import { ORDER, ROLES, SHARED } from './hiring/roles';
import { loadHiring } from './hiring/HiringScreen';
import { COMPANY_DESIGNS } from './company/designs';
import { loadCompany } from './company/CompanyScreen';
import { COMPANY_EMAIL } from './company/posts';
import { loadShowcase } from './showcase/ShowcaseScreen';
import { SHOWCASE_TYPES } from './showcase/types';
import './marketing.css';

/** The posters' box in a card's picture, from the picture's size: as big as fits, three across. */
function usePosterBox(): [React.RefObject<HTMLUListElement>, { w: number; h: number }] {
  const ref = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState({ w: 150, h: 200 });
  useEffect(() => {
    const list = ref.current;
    const pic = list?.querySelector<HTMLElement>('.mk-card__pic');
    if (!list || !pic || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const h = Math.max(150, Math.min(pic.clientHeight - 80, (pic.clientWidth / 1.45) * (4 / 3)));
      setBox((before) => (Math.abs(before.h - h) < 2 ? before : { w: Math.round((h * 3) / 4), h: Math.round(h) }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(pic);
    return () => watch.disconnect();
  }, []);
  return [ref, box];
}

/** Each card's turn of its fan: one card turns every 2 s, so each turns every 6 s. Still while the
 *  pointer is over the cards, while the window is hidden, and when Windows' animation effects are off. */
function useFanTurns(cards: number): [number[], { onMouseEnter: () => void; onMouseLeave: () => void }] {
  const [tick, setTick] = useState(0);
  const paused = useRef(false);
  useEffect(() => {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (!paused.current && document.visibilityState === 'visible') setTick((t) => t + 1);
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);
  const turns = Array.from({ length: cards }, (_, k) => Math.floor((tick + cards - 1 - k) / cards));
  return [turns, { onMouseEnter: () => (paused.current = true), onMouseLeave: () => (paused.current = false) }];
}

/** Left, front, right: where poster i stands after the fan has turned `turn` times. */
const FAN_SPOT = [0, 1, 2] as const;
const spotOf = (i: number, turn: number) => FAN_SPOT[(i + turn) % 3]!;

export function MarketingScreen() {
  const canEdit = canManage(useUser());
  const { roles, shared } = useMemo(() => (canEdit ? loadHiring() : { roles: ROLES, shared: SHARED }), [canEdit]);
  const company = useMemo(loadCompany, []);
  const showcase = useMemo(loadShowcase, []);
  const [listRef, box] = usePosterBox();
  const [turns, pauseTurns] = useFanTurns(3);

  const fan = (posters: readonly ReactNode[], turn: number) => (
    <span className="mk-card__fan" style={{ '--fan-x': `${Math.round(box.w * 0.6)}px` } as React.CSSProperties}>
      {posters.map((poster, i) => (
        <span key={i} className={`mk-fan mk-fan--${spotOf(i, turn)}`}>
          {poster}
        </span>
      ))}
    </span>
  );

  const doors = [
    {
      to: paths.showcase,
      title: 'Property showcase',
      about: 'A post for each kind of property, from a real listing.',
      count: `${SHOWCASE_TYPES.length} kinds`,
      items: ['Warehouse', 'Office', 'Shop', 'Home', 'Virtual office'],
      posters: (['cp-split', 'cp-arch', 'cp-quote'] as const).map((id, i) => {
        const d = COMPANY_DESIGNS.find((x) => x.id === id) ?? COMPANY_DESIGNS[i]!;
        const t = SHOWCASE_TYPES[[0, 4, 1][i]!]!;
        return (
          <ScaledArt key={id} size={d.size} box={box}>
            {d.draw({ post: showcase.posts[t.kind], email: COMPANY_EMAIL, kicker: t.label })}
          </ScaledArt>
        );
      }),
    },
    {
      to: paths.hiring,
      title: 'Hiring',
      about: 'Intern job posts, with a caption for each.',
      count: `3 roles · ${DESIGNS.length} designs`,
      items: ['Marketing', 'IT', 'HR'],
      posters: (['mk-viral', 'it-terminal', 'hr-id'] as const).map((id, i) => {
        const d = DESIGNS.find((x) => x.id === id) ?? DESIGNS[i]!;
        return (
          <ScaledArt key={id} size={d.size} box={box}>
            {d.draw({ role: roles[ORDER[i]!], shared, roles, picked: [ORDER[i]!] })}
          </ScaledArt>
        );
      }),
    },
    {
      to: paths.company,
      title: 'Company',
      about: 'Posts about the company, with fresh quotes.',
      count: `${company.posts.length} posts · ${COMPANY_DESIGNS.length} designs`,
      items: COMPANY_DESIGNS.map((d) => d.name),
      posters: (['cp-quote', 'cp-arch', 'cp-story'] as const).map((id, i) => {
        const d = COMPANY_DESIGNS.find((x) => x.id === id) ?? COMPANY_DESIGNS[i]!;
        return (
          <ScaledArt key={id} size={d.size} box={box}>
            {d.draw({ post: company.posts[i]!, email: company.email })}
          </ScaledArt>
        );
      }),
    },
  ];

  return (
    <div className="page mk-hub">
      <header className="page-header">
        <h1 className="page-header__title" tabIndex={-1}>
          Marketing
        </h1>
      </header>
      <ul className="mk-hub__cards" ref={listRef} {...pauseTurns}>
        {doors.map((door, i) => (
          <li key={door.to} style={{ '--i': i } as React.CSSProperties}>
            <Link className="mk-card" to={door.to}>
              <span className="mk-card__head">
                <span className="mk-card__title">{door.title}</span>
                <span className="mk-card__count tabular">{door.count}</span>
                <span className="mk-card__go">
                  Open
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </span>
              <span className="mk-card__pic" aria-hidden="true">
                {fan(door.posters, turns[i]!)}
              </span>
              <span className="mk-card__text">
                <span className="mk-card__items">
                  {door.items.map((item) => (
                    <span key={item} className="mk-card__item">
                      {item}
                    </span>
                  ))}
                </span>
                <span className="mk-card__about">{door.about}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
