/**
 * The hiring posters. Each field has its own look, so a Marketing post never
 * looks like an IT one, all in APG's black, gold and cream:
 *   Marketing: social media. A phone feed, a megaphone, a lock screen of notifications.
 *   IT: code. A terminal, an if statement, a system check loading.
 *   HR: people. An ID badge, a team circle, an application form.
 * Each is drawn at its real size (feed 1080 × 1350, square 1080 × 1080,
 * story 1080 × 1920) and scaled to fit, so the PNG is what is on screen.
 */
import type { ReactNode } from 'react';
import logo from '../../../../assets/realty-on-dark.webp';
import { photoUrl, type Size } from '../shared';
import { lines, ORDER, type Role, type RoleKey, type Shared } from './roles';
import './posters.css';

export interface Design {
  readonly id: string;
  readonly name: string;
  readonly size: Size;
  /** The field it is made for, or the roles picked together. */
  readonly for: RoleKey | 'all';
  /**
   * `picked`: the roles the post is for, in the switch's order. The designs for every role
   * draw those when two or more are picked, and all three when only one is (15 Dec).
   */
  readonly draw: (p: { role: Role; shared: Shared; roles: Record<RoleKey, Role>; picked: readonly RoleKey[] }) => ReactNode;
}

/** The roles a design for every role shows: the ones picked, or all three when one is. */
export const together = (picked: readonly RoleKey[]): readonly RoleKey[] => (picked.length > 1 ? picked : ORDER);

/** A role's tile on the designs for every role. */
const RoleTile = ({ k, roles, prefix }: { k: RoleKey; roles: Record<RoleKey, Role>; prefix: string }) => (
  <li className={`${prefix}__tile hp-sall__tile--${k}`}>
    <RoleIcon role={k} className={`${prefix}__icon`} />
    <div>
      <b>{k === 'it' ? `<${roles[k].title.replace(/\s+/g, '')} />` : roles[k].title}</b>
      <small>{lines(roles[k].tasks, 2).join(' · ')}</small>
    </div>
  </li>
);

/** "HR Interns" → "HR Intern". */
const one = (title: string) => title.replace(/s$/i, '');

// ---------------------------------------------------------------- shared pieces

const Badge = ({ className = '' }: { className?: string }) => (
  <div className={`hp-badge ${className}`}>
    <img src={logo} alt="" />
  </div>
);

/** A line icon per role: a megaphone, a laptop, people. */
export function RoleIcon({ role, className = '' }: { role: Role['key']; className?: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...common}>
      {role === 'marketing' ? (
        <>
          <path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Z" />
          <path d="M15 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
        </>
      ) : role === 'it' ? (
        <>
          <rect x="4" y="5" width="16" height="11" rx="1.5" />
          <path d="M2 19h20M10 9l-2 2 2 2M14 9l2 2-2 2" />
        </>
      ) : (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <circle cx="17" cy="9" r="2.4" />
          <path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5" />
        </>
      )}
    </svg>
  );
}

const Contact = ({ shared, className = '' }: { shared: Shared; className?: string }) => (
  <div className={`hp-contact ${className}`}>
    <span className="hp-contact__label">Send your resume to</span>
    <strong>{shared.email}</strong>
  </div>
);

const Svg = ({ d, className = '', width = 2 }: { d: ReactNode; className?: string; width?: number }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

const Where = ({ shared, className = '' }: { shared: Shared; className?: string }) => (
  <ul className={`hp-where ${className}`}>
    <li>
      <Svg
        d={
          <>
            <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.5" />
          </>
        }
      />
      {shared.location}
    </li>
    <li>
      <Svg
        d={
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </>
        }
      />
      {shared.schedule}
    </li>
  </ul>
);

const Heart = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21Z" />
  </svg>
);
const Check = ({ className = '' }: { className?: string }) => <Svg className={className} width={3.2} d={<path d="M5 12.5l4.5 4.5L19 7" />} />;
const Person = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="8.2" r="4.2" fill="currentColor" />
    <path fill="currentColor" d="M3.8 21.5c.6-4.6 4-7.3 8.2-7.3s7.6 2.7 8.2 7.3Z" />
  </svg>
);

/** A megaphone with its sound, drawn large. */
const Megaphone = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 220 200" className={className} aria-hidden="true">
    <path d="M150 70q24 30 0 60M168 48q42 52 0 104M186 26q60 74 0 148" fill="none" stroke="#0e0e0e" strokeWidth="9" strokeLinecap="round" />
    <path d="M70 118l14 54a8 8 0 0 0 10 6l14-4a8 8 0 0 0 5-10l-12-40" fill="#0e0e0e" />
    <path d="M30 78l100-46v136L30 122Z" fill="#fff" stroke="#0e0e0e" strokeWidth="8" strokeLinejoin="round" />
    <rect x="8" y="74" width="30" height="52" rx="8" fill="#0e0e0e" />
    <ellipse cx="130" cy="100" rx="16" ry="68" fill="#0e0e0e" />
    <path d="M56 92l50-20" stroke="#a8822f" strokeWidth="8" strokeLinecap="round" />
  </svg>
);

/** Circuit traces for the IT posters. */
const Circuit = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 400 400" className={className} fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <path d="M0 60h120l40 40h120M0 140h80l40 40v120M0 220h40l30 30v150M200 0v60l40 40M300 0v40l60 60h40M120 400v-60l40-40h80" />
    {[
      [280, 100],
      [120, 300],
      [240, 300],
      [400, 100],
    ].map(([x, y]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r="9" fill="currentColor" stroke="none" />
    ))}
  </svg>
);

// ---------------------------------------------------------------- Marketing: social media

const marketing: Design[] = [
  {
    id: 'mk-viral',
    name: 'Go viral',
    size: 'feed',
    for: 'marketing',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-feed hp-mk hp-viral">
        <div className="hp-blob hp-blob--pink" />
        <div className="hp-blob hp-blob--orange" />
        <Badge className="hp-badge--left" />
        <div className="hp-viral__head">
          <span className="hp-mk-kicker">We&apos;re hiring</span>
          <h2 className="hp-viral__title">
            Make ideas
            <br />
            <span className="hp-mk-grad">go viral.</span>
          </h2>
        </div>
        <div className="hp-viral__left">
          <div className="hp-mk-role">
            <RoleIcon role={role.key} className="hp-mk-role__icon" />
            {role.title}
          </div>
          <ul className="hp-mk-list">
            {lines(role.tasks).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <ul className="hp-mk-perks">
            {lines(shared.perks).map((p) => (
              <li key={p}>
                <Check className="hp-mk-perks__tick" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="hp-phone hp-viral__phone">
          <div className="hp-phone__screen">
            <div className="hp-ig__top">
              <span className="hp-ig__avatar">
                <img src={logo} alt="" />
              </span>
              <div className="hp-ig__who">
                <b>alphapremierrealty</b>
                <small>Ortigas Center</small>
              </div>
              <span className="hp-ig__more">•••</span>
            </div>
            <div className="hp-ig__photo" style={{ backgroundImage: `url(${photoUrl(shared.photo)})` }}>
              <span className="hp-ig__tag">Now hiring: {role.title}</span>
            </div>
            <div className="hp-ig__actions">
              <Heart className="hp-ig__heart" />
              <Svg d={<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.6A8.4 8.4 0 1 1 21 11.5Z" />} />
              <Svg d={<path d="M22 3 11 14M22 3l-7 19-4-8-8-4Z" />} />
            </div>
            <b className="hp-ig__likes">12,480 likes</b>
            <p className="hp-ig__cap">
              <b>alphapremierrealty</b> {role.headline}
            </p>
            <p className="hp-ig__cmts">View all 846 comments</p>
          </div>
        </div>
        <div className="hp-float hp-float--heart">
          <Heart className="hp-float__icon" /> 2.4K
        </div>
        <div className="hp-float hp-float--comment">Where do I apply? 🙋</div>
        <div className="hp-float hp-float--follow">+1,240 followers</div>
        <div className="hp-viral__foot">
          <span className="hp-mk-closing">{shared.closing}</span>
          <Contact shared={shared} className="hp-contact--mk" />
        </div>
      </div>
    ),
  },
  {
    id: 'mk-mega',
    name: 'Megaphone',
    size: 'square',
    for: 'marketing',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-square hp-mk hp-mega">
        <div className="hp-mega__dots" />
        <Badge className="hp-badge--left hp-badge--ink" />
        <div className="hp-mega__words">
          <span>We&apos;re</span>
          <span>hiring!</span>
        </div>
        <div className="hp-mega__role">
          <RoleIcon role={role.key} className="hp-mega__icon" />
          {role.title}
        </div>
        <div className="hp-mega__stickers">
          {lines(role.tasks).map((t, i) => (
            <span key={t} className={`hp-mega__sticker hp-mega__sticker--${i}`}>
              {t}
            </span>
          ))}
        </div>
        <Megaphone className="hp-mega__horn" />
        <Contact shared={shared} className="hp-contact--ink" />
      </div>
    ),
  },
  {
    id: 'mk-lock',
    name: 'Story: Notifications',
    size: 'story',
    for: 'marketing',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-story hp-mk hp-lock">
        <div className="hp-lock__wall" style={{ backgroundImage: `url(${photoUrl(shared.photo)})` }} />
        <div className="hp-lock__tint" />
        <div className="hp-lock__time">
          <span className="hp-lock__day">Monday · Ortigas</span>
          <span className="hp-lock__clock">8:00</span>
          <span className="hp-lock__sub">Your first day could start here.</span>
        </div>
        <div className="hp-lock__stack">
          <div className="hp-note hp-note--main">
            <span className="hp-note__app">
              <img src={logo} alt="" />
            </span>
            <div className="hp-note__text">
              <span className="hp-note__meta">
                Alpha Premier Realty <i>now</i>
              </span>
              <b>We&apos;re hiring {role.title}! 📣</b>
              <span>{shared.closing}</span>
            </div>
          </div>
          <div className="hp-note">
            <span className="hp-note__app hp-note__app--grad">
              <Heart className="hp-note__glyph" />
            </span>
            <div className="hp-note__text">
              <span className="hp-note__meta">
                Your projects <i>2m</i>
              </span>
              <b>3 new projects for you</b>
              <ul className="hp-note__list">
                {lines(role.tasks).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="hp-note">
            <span className="hp-note__app hp-note__app--gold">★</span>
            <div className="hp-note__text">
              <span className="hp-note__meta">
                Perks <i>5m</i>
              </span>
              <b>{lines(shared.perks).join(' · ')}</b>
            </div>
          </div>
          <div className="hp-note hp-note--mail">
            <span className="hp-note__app hp-note__app--mail">
              <Svg
                d={
                  <>
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </>
                }
              />
            </span>
            <div className="hp-note__text">
              <span className="hp-note__meta">
                Mail <i>now</i>
              </span>
              <span>Send your resume to</span>
              <b className="hp-note__mail">{shared.email}</b>
            </div>
          </div>
        </div>
        <Where shared={shared} className="hp-where--center hp-lock__where" />
      </div>
    ),
  },
];

// ---------------------------------------------------------------- IT: code

const Prompt = () => (
  <>
    <span className="c-green">➜</span> <span className="c-cyan">~</span>{' '}
  </>
);

const it: Design[] = [
  {
    id: 'it-terminal',
    name: 'Terminal',
    size: 'feed',
    for: 'it',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-feed hp-it hp-term">
        <div className="hp-it-grid" />
        <div className="hp-it-glow" />
        <Badge className="hp-badge--it" />
        <div className="hp-term__head">
          <span className="hp-it-kicker">// now hiring</span>
          <h2 className="hp-term__title">
            We&apos;re hiring
            <br />
            <span className="hp-it-grad">&lt;{role.title.replace(/\s+/g, '')} /&gt;</span>
          </h2>
        </div>
        <div className="hp-term__win">
          <div className="hp-term__bar">
            <i />
            <i />
            <i />
            <span>alpha-premier — careers.sh</span>
          </div>
          <div className="hp-term__body">
            <p>
              <Prompt />
              whoami
            </p>
            <p className="c-cyan">future_it_intern</p>
            <p>
              <Prompt />
              ./apply.sh --role <span className="c-amber">&quot;{role.title}&quot;</span>
            </p>
            {lines(role.tasks).map((t) => (
              <p key={t} className="c-green">
                ✔ {t}
              </p>
            ))}
            <p className="c-dim"># perks: {lines(shared.perks).join(', ').toLowerCase()}</p>
            <p>
              <Prompt />
              mail <span className="c-amber">{shared.email}</span>
            </p>
            <p>
              <Prompt />
              <span className="hp-cursor" />
            </p>
          </div>
        </div>
        <div className="hp-term__foot">
          <span className="hp-it-closing">&gt; {shared.closing}</span>
          <Where shared={shared} className="hp-where--mono" />
        </div>
      </div>
    ),
  },
  {
    id: 'it-if',
    name: 'if (you.love)',
    size: 'square',
    for: 'it',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-square hp-it hp-ifcode">
        <div className="hp-it-grid" />
        <Circuit className="hp-circuit hp-circuit--tr" />
        <Circuit className="hp-circuit hp-circuit--bl" />
        <Badge className="hp-badge--it hp-badge--small" />
        <div className="hp-ifcode__main">
          <span className="hp-it-kicker">// we&apos;re hiring</span>
          <div className="hp-code">
            <div>
              <i>1</i>
              <span className="c-pink">if</span> (<span className="c-cyan">you</span>.<span className="c-blue">love</span>(<span className="c-green">&quot;tech&quot;</span>)) {'{'}
            </div>
            <div>
              <i>2</i>
              {'  '}
              <span className="c-blue">apply</span>(<span className="c-green">&quot;{one(role.title)}&quot;</span>);
            </div>
            <div>
              <i>3</i>
              {'}'}
              <span className="hp-cursor hp-cursor--small" />
            </div>
          </div>
          <h2 className="hp-ifcode__title">{role.title}</h2>
          <div className="hp-it-chips">
            {lines(role.tasks).map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <Contact shared={shared} className="hp-contact--it" />
        </div>
      </div>
    ),
  },
  {
    id: 'it-boot',
    name: 'Story: Loading',
    size: 'story',
    for: 'it',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-story hp-it hp-boot">
        <div className="hp-it-grid" />
        <div className="hp-it-glow hp-it-glow--story" />
        <Circuit className="hp-circuit hp-circuit--story" />
        <Badge className="hp-badge--it hp-badge--story" />
        <div className="hp-boot__body">
          <span className="hp-it-kicker">// system check</span>
          <h2 className="hp-boot__title">
            Loading your
            <br />
            <span className="hp-it-grad">tech career</span>
          </h2>
          <div className="hp-boot__bar">
            <div className="hp-boot__fill" />
            <span>87%</span>
          </div>
          <ul className="hp-boot__list">
            {lines(role.tasks).map((t) => (
              <li key={t}>
                <span className="c-green">[✔]</span> {t}
              </li>
            ))}
            <li className="c-amber">
              <span>[ ]</span> You: waiting for your resume
              <span className="hp-cursor hp-cursor--amber" />
            </li>
          </ul>
          <Contact shared={shared} className="hp-contact--it hp-contact--big" />
          <Where shared={shared} className="hp-where--center hp-where--mono" />
        </div>
      </div>
    ),
  },
];

// ---------------------------------------------------------------- HR: people

const TEAM = ['#d9b25a', '#2a2620', '#a8822f', '#4a4235', '#c9a14a', '#1a1712', '#b8923c', '#5c523f'];

const hr: Design[] = [
  {
    id: 'hr-id',
    name: 'ID badge',
    size: 'feed',
    for: 'hr',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-feed hp-hr hp-idcard">
        <div className="hp-hr-dots" />
        <div className="hp-idcard__strap hp-idcard__strap--l" />
        <div className="hp-idcard__strap hp-idcard__strap--r" />
        <div className="hp-idcard__card">
          <div className="hp-idcard__clip" />
          <div className="hp-idcard__top">
            <img src={logo} alt="" />
            <span>
              Alpha Premier
              <br />
              Realty
            </span>
          </div>
          <div className="hp-idcard__face">
            <Person className="hp-idcard__person" />
          </div>
          <div className="hp-idcard__name">Your name here</div>
          <div className="hp-idcard__role">{one(role.title)}</div>
          <div className="hp-idcard__code" />
        </div>
        <div className="hp-idcard__text">
          <span className="hp-hr-kicker">Now hiring</span>
          <h2 className="hp-idcard__title">
            This seat
            <br />
            could be
            <br />
            <em>yours.</em>
          </h2>
          <div className="hp-hr-role">
            <RoleIcon role={role.key} className="hp-hr-role__icon" />
            {role.title}
          </div>
          <ul className="hp-hr-checks">
            {lines(role.tasks).map((t) => (
              <li key={t}>
                <Check className="hp-hr-checks__tick" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <Contact shared={shared} className="hp-contact--teal hp-idcard__contact" />
        <div className="hp-hr-bar">
          <Where shared={shared} />
        </div>
      </div>
    ),
  },
  {
    id: 'hr-team',
    name: 'Team circle',
    size: 'square',
    for: 'hr',
    draw: ({ role, shared }) => {
      const at = TEAM.map((_, i) => {
        const a = ((i * 45 + 22.5) * Math.PI) / 180;
        return { x: 540 + 300 * Math.cos(a), y: 530 + 265 * Math.sin(a) };
      });
      return (
        <div className="hp-art hp-square hp-hr hp-team">
          <div className="hp-hr-dots" />
          <Badge className="hp-badge--left hp-badge--small" />
          <h2 className="hp-team__title">
            Join our <em>team</em>
          </h2>
          <svg className="hp-team__lines" viewBox="0 0 1080 1080" aria-hidden="true">
            {at.map((p, i) => (
              <line key={i} x1="540" y1="530" x2={p.x} y2={p.y} />
            ))}
            {at.map((p, i) => {
              const q = at[(i + 1) % at.length]!;
              return <line key={`r${i}`} className="hp-team__ring" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />;
            })}
          </svg>
          {at.map((p, i) => (
            <div key={i} className="hp-team__p" style={{ left: p.x - 62, top: p.y - 62, background: TEAM[i] }}>
              <Person className="hp-team__person" />
            </div>
          ))}
          <div className="hp-team__you">You?</div>
          <div className="hp-team__band">
            <RoleIcon role={role.key} className="hp-team__icon" />
            {role.title} wanted
          </div>
          <p className="hp-team__mail">
            Send your resume to <b>{shared.email}</b>
          </p>
        </div>
      );
    },
  },
  {
    id: 'hr-form',
    name: 'Story: Application',
    size: 'story',
    for: 'hr',
    draw: ({ role, shared }) => (
      <div className="hp-art hp-story hp-hr hp-form">
        <div className="hp-hr-dots" />
        <div className="hp-form__arc" />
        <Badge className="hp-badge--story" />
        <div className="hp-form__body">
          <h2 className="hp-form__title">
            <em>We&apos;re hiring</em>
            <span>{role.title}</span>
          </h2>
          <div className="hp-form__paper">
            <div className="hp-form__head">Internship application</div>
            <div className="hp-form__field">
              <span>Name</span>
              <span className="hp-form__line" />
            </div>
            <div className="hp-form__field">
              <span>Position</span>
              <span className="hp-form__line hp-form__hand">{one(role.title)}</span>
            </div>
            <div className="hp-form__label">What you&apos;ll do</div>
            {lines(role.tasks).map((t) => (
              <div key={t} className="hp-form__box">
                <span className="hp-form__check">
                  <Check />
                </span>
                {t}
              </div>
            ))}
            <div className="hp-form__label">What you get</div>
            <div className="hp-form__perks">
              {lines(shared.perks).map((p) => (
                <span key={p}>{p}</span>
              ))}
            </div>
            <div className="hp-form__stamp">Apply now</div>
          </div>
          <Contact shared={shared} className="hp-contact--teal hp-contact--big" />
          <Where shared={shared} className="hp-where--center" />
        </div>
      </div>
    ),
  },
];

// ---------------------------------------------------------------- the roles together

const all: Design[] = [
  {
    // A feed post for the roles together (15 Dec), as the story is.
    id: 'all-feed',
    name: 'Together',
    size: 'feed',
    for: 'all',
    draw: ({ shared, roles, picked }) => (
      <div className={`hp-art hp-feed hp-sall hp-fall hp-fall--${together(picked).length}`}>
        <div className="hp-fall__photo" style={{ backgroundImage: `url(${photoUrl(shared.photo)})` }} />
        <Badge />
        <div className="hp-fall__body">
          <span className="hp-kicker">Internship · Ortigas</span>
          <h2 className="hp-fall__title">
            Interns <span className="hp-gold">wanted</span>
          </h2>
          <ul className="hp-fall__roles">
            {together(picked).map((k) => (
              <RoleTile key={k} k={k} roles={roles} prefix="hp-fall" />
            ))}
          </ul>
          <div className="hp-fall__end">
            <Contact shared={shared} />
            <div className="hp-sticker">{shared.closing}</div>
          </div>
        </div>
        <div className="hp-fall__bar">
          <Where shared={shared} />
        </div>
      </div>
    ),
  },
  {
    id: 'all-roles',
    name: 'Story: Together',
    size: 'story',
    for: 'all',
    draw: ({ shared, roles, picked }) => (
      <div className="hp-art hp-story hp-sall">
        <div className="hp-sall__photo" style={{ backgroundImage: `url(${photoUrl(shared.photo)})` }} />
        <Badge className="hp-badge--story" />
        <div className="hp-sall__body">
          <span className="hp-kicker hp-kicker--center">Internship · Ortigas</span>
          <h2 className="hp-sall__title">
            Interns <span className="hp-gold">wanted</span>
          </h2>
          <ul className="hp-sall__roles">
            {together(picked).map((k) => (
              <RoleTile key={k} k={k} roles={roles} prefix="hp-sall" />
            ))}
          </ul>
          <div className="hp-sticker">{shared.closing}</div>
          <Contact shared={shared} className="hp-contact--big" />
          <Where shared={shared} className="hp-where--center" />
        </div>
      </div>
    ),
  },
];

export const DESIGNS: readonly Design[] = [...marketing, ...it, ...hr, ...all];
