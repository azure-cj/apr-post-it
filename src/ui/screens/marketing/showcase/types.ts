/**
 * Marketing › Property showcase: one post per kind of property, in the
 * Company posts' voice and posters. Each starts from these words; Claude
 * writes new ones for its kind (Post-It's `marketingWords`, with `about`), and
 * these lists are what's used when it can't. The listing's own facts (where,
 * how big, for sale or lease) are added by the app, never written here, so
 * the words fit any listing of the kind.
 */
import type { CaptionStyle, CompanyPost } from '../company/posts';

export type ShowcaseKind = 'warehouse' | 'office' | 'commercial' | 'condo' | 'virtual';

export interface ShowcaseType {
  readonly kind: ShowcaseKind;
  /** On the switch and over the posters' headline. */
  readonly label: string;
  /** Its own hashtag, with the company's. */
  readonly tag: string;
}

export const SHOWCASE_TYPES: readonly ShowcaseType[] = [
  { kind: 'warehouse', label: 'Warehouse', tag: '#Warehouse' },
  { kind: 'office', label: 'Office space', tag: '#OfficeSpace' },
  { kind: 'commercial', label: 'Commercial space', tag: '#CommercialSpace' },
  { kind: 'condo', label: 'Condo / house and lot', tag: '#HouseAndLot' },
  { kind: 'virtual', label: 'Virtual office', tag: '#VirtualOffice' },
];

export const typeOf = (kind: ShowcaseKind): ShowcaseType => SHOWCASE_TYPES.find((t) => t.kind === kind)!;

export interface Quote {
  readonly topic: string;
  readonly headline: string;
  readonly sub: string;
  readonly emoji: string;
}

const ASK = 'Message us or email realty@alphapremiergroup.com.';

/** Each kind's quotes: the first is the one it starts with. */
export const SHOWCASE_QUOTES: Readonly<Record<ShowcaseKind, readonly Quote[]>> = {
  warehouse: [
    { topic: 'Warehouse', headline: 'Space to *store and grow.*', sub: 'Warehouses ready for your stock and your trucks.', emoji: '📦' },
    { topic: 'More room', headline: 'Your business needs *room to move.*', sub: 'Wide bays, high ceilings, easy roads.', emoji: '🚚' },
    { topic: 'Ready space', headline: 'The right space, *ready to load.*', sub: 'For lease and for sale, near the main roads.', emoji: '📦' },
    { topic: 'Bigger orders', headline: 'Bigger orders need *bigger space.*', sub: 'Let us find the warehouse that fits.', emoji: '🏭' },
  ],
  office: [
    { topic: 'Office space', headline: 'A place where *your team* works best.', sub: 'Office spaces for every size of business.', emoji: '🏢' },
    { topic: 'Next office', headline: 'Your next office is *one call away.*', sub: 'Ready units in the business districts.', emoji: '💼' },
    { topic: 'Growing team', headline: 'Grow your team in *the right space.*', sub: 'From small suites to whole floors.', emoji: '🏢' },
    { topic: 'First office', headline: 'Make it official. *Get an office.*', sub: 'We help you find it, view it and move in.', emoji: '🔑' },
  ],
  commercial: [
    { topic: 'Storefront', headline: 'Be where *customers find you.*', sub: 'Commercial spaces with the foot traffic you need.', emoji: '🏬' },
    { topic: 'Open shop', headline: 'Your shop deserves *a great spot.*', sub: 'Ground floors, corners and busy streets.', emoji: '🛍️' },
    { topic: 'Good location', headline: 'Good business starts with *location.*', sub: 'Commercial spaces for lease and for sale.', emoji: '📍' },
    { topic: 'Next branch', headline: 'Ready to open *your next branch?*', sub: 'Let us find the space that fits your brand.', emoji: '🏬' },
  ],
  condo: [
    { topic: 'Home', headline: 'Find the place you’ll call *home.*', sub: 'Condos and house and lots for every family.', emoji: '🏡' },
    { topic: 'Move in', headline: 'Your next home is *closer than you think.*', sub: 'For sale and for lease, ready to view.', emoji: '🔑' },
    { topic: 'First home', headline: 'Your *first home* starts here.', sub: 'We walk with you from viewing to keys.', emoji: '🏡' },
    { topic: 'City living', headline: 'City living, *made simple.*', sub: 'Condos near work, school and everything else.', emoji: '🏙️' },
  ],
  virtual: [
    { topic: 'Virtual office', headline: 'A prestigious address, *without the rent.*', sub: 'Your business in Ortigas, from wherever you work.', emoji: '🏢' },
    { topic: 'Look established', headline: 'Look established *from day one.*', sub: 'A business address, mail handling and meeting rooms.', emoji: '💼' },
    { topic: 'Ortigas address', headline: 'Put your business on *the map.*', sub: 'A virtual office in the heart of Ortigas.', emoji: '📍' },
    { topic: 'Work anywhere', headline: 'Work anywhere. *Meet clients here.*', sub: 'Meeting rooms and coworking when you need them.', emoji: '🤝' },
  ],
};

/** What follows a caption's first line, by kind and style: a few to swap between. */
const BODIES: Readonly<Record<ShowcaseKind, Readonly<Record<CaptionStyle, readonly string[]>>>> = {
  warehouse: {
    story: [
      'Need room for your stock, your trucks or your next big order? We have warehouses for lease and for sale, with the space and the access your business needs.',
      'A good warehouse keeps your business moving. We help you find one near the roads you use, with the height, the bays and the room you need.',
    ],
    short: ['The right space for your stock is ready.', 'Room to store, load and grow.'],
    list: [
      'What we can help you find:\n✅ Warehouses near the main roads\n✅ High ceilings and wide loading bays\n✅ Space to grow with your business',
      'Looking for a warehouse?\n📦 For lease or for sale\n🚚 Easy access for trucks\n🏭 Sizes for every business',
    ],
  },
  office: {
    story: [
      'A good office helps your team do their best work. We have office spaces in the business districts, from small suites to whole floors.',
      'Ready to move your team into a place of its own? We find the office that fits your size, your budget and your clients.',
    ],
    short: ['A place for your team is ready.', 'Your next office is waiting.'],
    list: [
      'What we can help you find:\n✅ Offices in the business districts\n✅ Small suites to whole floors\n✅ Fitted units, ready to move in',
      'Looking for an office?\n🏢 For lease or for sale\n💼 Every size of team\n🔑 We set up the viewings',
    ],
  },
  commercial: {
    story: [
      'Where you open matters. We have commercial spaces on busy streets and ground floors, where your customers already walk by.',
      'Planning a shop, a restaurant or a new branch? We help you find a space with the foot traffic and the frontage your business needs.',
    ],
    short: ['Your customers are already walking by.', 'The right spot for your shop is ready.'],
    list: [
      'What we can help you find:\n✅ Ground floors and corner units\n✅ Busy streets and malls\n✅ Space for shops, food and services',
      'Looking for a commercial space?\n🏬 For lease or for sale\n📍 Places with foot traffic\n🛍️ Room for your brand',
    ],
  },
  condo: {
    story: [
      'Every family needs a place to come home to. We have condos and house and lots for sale and for lease, and we walk with you from the first viewing to the keys.',
      'Looking for a home near work and school? We help you find the condo or house and lot that fits your family and your budget.',
    ],
    short: ['Your next home is ready to view.', 'A home for your family is waiting.'],
    list: [
      'What we can help you find:\n✅ Condos near work and school\n✅ House and lots for growing families\n✅ Homes for sale and for lease',
      'Looking for a home?\n🏙️ Condos in the city\n🏡 House and lots with room to grow\n🔑 We set up the viewings',
    ],
  },
  virtual: {
    story: [
      'Give your business a prestigious Ortigas address without paying for a whole office. Our virtual office comes with mail handling, meeting rooms and coworking when you need them.',
      'Work from anywhere and still meet clients in style. A virtual office gives you a business address, a team to handle your mail and rooms to meet in.',
    ],
    short: ['A business address in Ortigas, without the rent.', 'Look established from day one.'],
    list: [
      'What you get:\n✅ A prestigious Ortigas business address\n✅ Mail handling and reception\n✅ Meeting rooms and coworking spaces',
      'A virtual office gives you:\n📍 A business address in Ortigas\n📬 Someone to receive your mail\n🤝 Rooms to meet your clients',
    ],
  },
};

const CALLS = ['Want to see it? ' + ASK, 'Ready for a viewing? ' + ASK, 'Tell us what you need. ' + ASK];

const plain = (text: string) => text.replace(/\*/g, '');
/** The first line of a caption for this quote. */
export const opening = (q: { headline: string; emoji: string }): string => `${plain(q.headline)} ${q.emoji}`.trim();
const tags = (kind: ShowcaseKind) => `#AlphaPremierRealty ${typeOf(kind).tag} #RealEstatePH`;

function captionOf(kind: ShowcaseKind, q: Quote, style: CaptionStyle, body: string, call: string): string {
  if (style === 'short') return `${opening(q)} ${body}\n\n${ASK}\n\n${tags(kind)}`;
  return `${opening(q)}\n\n${body}\n\n${style === 'list' ? ASK : call}\n\n${tags(kind)}`;
}

/** A kind's starting post: its first quote, and a caption of each style. */
export function startOf(kind: ShowcaseKind): CompanyPost {
  const q = SHOWCASE_QUOTES[kind][0]!;
  const b = BODIES[kind];
  return {
    key: kind,
    ...q,
    captions: {
      story: captionOf(kind, q, 'story', b.story[0]!, CALLS[0]!),
      short: captionOf(kind, q, 'short', b.short[0]!, CALLS[0]!),
      list: captionOf(kind, q, 'list', b.list[0]!, CALLS[0]!),
    },
    photo: 'coworking-wide',
  };
}

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/** A new caption of this style for the post's quote, from the list, not the same as `now`. */
export function newShowcaseCaption(kind: ShowcaseKind, post: CompanyPost, style: CaptionStyle, now: string): string {
  for (let i = 0; i < 20; i++) {
    const text = captionOf(kind, post, style, pick(BODIES[kind][style]), pick(CALLS));
    if (text !== now) return text;
  }
  return now;
}

/** A quote of this kind from the list, not the one shown now. */
export function newShowcaseQuote(kind: ShowcaseKind, now: string): Quote {
  const others = SHOWCASE_QUOTES[kind].filter((q) => plain(q.headline) !== plain(now));
  return pick(others.length ? others : SHOWCASE_QUOTES[kind]);
}

/**
 * The caption with the listing's facts before its hashtags, one a line:
 * "📍 Pasig City". Nothing changes without facts.
 */
export function withFacts(text: string, facts: readonly { readonly icon: string; readonly text: string }[]): string {
  if (!facts.length) return text;
  const block = facts.map((f) => `${f.icon} ${f.text}`).join('\n');
  const parts = text.split(/\n{2,}/);
  const last = parts[parts.length - 1] ?? '';
  if (parts.length > 1 && last.trim().startsWith('#')) return [...parts.slice(0, -1), block, last].join('\n\n');
  return `${text}\n\n${block}`;
}
