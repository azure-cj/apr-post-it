/**
 * The Company posters: four designs, each drawn at its real size for any post,
 * in the company's black and gold, after the "next address" post the team
 * shared. Words in *stars* in a headline are gold. The Property showcase draws
 * them too, with a listing's photo, a line naming the type over the headline
 * ("WAREHOUSE · FOR LEASE") and the listing's facts under it.
 */
import type { ReactNode } from 'react';
import logo from '../../../../assets/realty-on-dark.webp';
import { photoUrl, type Size } from '../shared';
import type { CompanyPost } from './posts';
import '../hiring/posters.css';
import './company.css';


export interface CompanyDesign {
  readonly id: string;
  readonly name: string;
  readonly size: Size;
  readonly draw: (p: Drawn) => ReactNode;
}

/** What a design draws. `photo` is a picture's address in place of the post's office photo. */
export interface Drawn {
  readonly post: CompanyPost;
  readonly email: string;
  readonly photo?: string | undefined;
  /** A short line over the headline: "Warehouse · For lease". */
  readonly kicker?: string | undefined;
  /** Facts under the line, each in its own pill: "Pasig City", "1,200 sqm". */
  readonly facts?: readonly string[] | undefined;
}

/** Words in *stars* are gold. A short gold phrase stays on one line, with a short word before it ("We"). */
const isGold = (part: string) => part.startsWith('*') && part.endsWith('*') && part.length > 2;
const Gold = ({ text }: { text: string }) => {
  const parts = text.split(/(\*[^*]+\*)/);
  return (
    <>
      {parts.map((part, i) =>
        isGold(part) ? (
          <span key={i} className={part.length <= 18 ? 'cp-gold cp-gold--keep' : 'cp-gold'}>
            {part.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{isGold(parts[i + 1] ?? '') && (parts[i + 1] ?? '').length <= 18 ? part.replace(/(^|\s)(\S{1,3}) $/, '$1$2 ') : part}</span>
        ),
      )}
    </>
  );
};
export const plain = (text: string): string => text.replace(/\*/g, '');

const Divider = () => (
  <div className="cp-divider" aria-hidden="true">
    <i />
    <b />
    <i />
  </div>
);
const Mark = ({ className = '' }: { className?: string }) => (
  <span className={`cp-mark ${className}`} aria-hidden="true">
    &ldquo;
  </span>
);
const Kicker = ({ text }: { text?: string | undefined }) => (text ? <div className="cp-kicker">{text}</div> : null);
const Facts = ({ items }: { items?: readonly string[] | undefined }) =>
  items?.length ? (
    <div className="cp-facts">
      {items.map((f) => (
        <span key={f}>{f}</span>
      ))}
    </div>
  ) : null;
const MailIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

export const COMPANY_DESIGNS: readonly CompanyDesign[] = [
  {
    id: 'cp-quote',
    name: 'Quote',
    size: 'square',
    draw: ({ post, photo, kicker, facts }) => (
      <div className="hp-art hp-square cp cp-quote">
        <div className="cp-photo" style={{ backgroundImage: `url(${photo || photoUrl(post.photo)})` }} />
        <div className="cp-quote__shade" />
        <div className="cp-quote__frame" />
        <div className="cp-quote__body">
          <Mark />
          <Kicker text={kicker} />
          <h2 className="cp-quote__title">
            <Gold text={post.headline} />
          </h2>
          <Divider />
          <p className="cp-quote__sub">{post.sub}</p>
          <Facts items={facts} />
        </div>
        <img className="cp-quote__logo" src={logo} alt="" />
      </div>
    ),
  },
  {
    id: 'cp-arch',
    name: 'Arch',
    size: 'feed',
    draw: ({ post, email, photo, kicker, facts }) => (
      <div className="hp-art hp-feed cp cp-arch">
        <div className="cp-dots" />
        <div className="cp-arch__photo" style={{ backgroundImage: `url(${photo || photoUrl(post.photo)})` }} />
        <div className="hp-badge cp-arch__badge">
          <img src={logo} alt="" />
        </div>
        <div className="cp-arch__body">
          <Kicker text={kicker} />
          <h2 className="cp-arch__title">
            <Gold text={post.headline} />
          </h2>
          <Divider />
          <p className="cp-arch__sub">{post.sub}</p>
          <Facts items={facts} />
        </div>
        <div className="cp-arch__foot">
          <MailIcon />
          {email}
        </div>
      </div>
    ),
  },
  {
    id: 'cp-split',
    name: 'Split',
    size: 'square',
    draw: ({ post, email, photo, kicker, facts }) => (
      <div className="hp-art hp-square cp cp-split">
        <div className="cp-split__photo" style={{ backgroundImage: `url(${photo || photoUrl(post.photo)})` }} />
        <div className="cp-split__fade" />
        <div className="cp-split__rule" />
        <div className="cp-split__body">
          <Mark className="cp-mark--small" />
          <Kicker text={kicker} />
          <h2 className="cp-split__title">
            <Gold text={post.headline} />
          </h2>
          <p className="cp-split__sub">{post.sub}</p>
          <Facts items={facts} />
          <span className="cp-split__mail">
            <MailIcon />
            {email}
          </span>
        </div>
        <img className="cp-split__logo" src={logo} alt="" />
      </div>
    ),
  },
  {
    id: 'cp-story',
    name: 'Story',
    size: 'story',
    draw: ({ post, email, photo, kicker, facts }) => (
      <div className="hp-art hp-story cp cp-story">
        <div className="cp-story__photo" style={{ backgroundImage: `url(${photo || photoUrl(post.photo)})` }} />
        <div className="cp-story__shade" />
        <img className="cp-story__logo" src={logo} alt="" />
        <div className="cp-story__body">
          <Mark />
          <Kicker text={kicker} />
          <h2 className="cp-story__title">
            <Gold text={post.headline} />
          </h2>
          <Divider />
          <p className="cp-story__sub">{post.sub}</p>
          <Facts items={facts} />
          <div className="hp-contact hp-contact--big cp-story__contact">
            <span className="hp-contact__label">Message us or email</span>
            <strong>{email}</strong>
          </div>
        </div>
      </div>
    ),
  },
];
