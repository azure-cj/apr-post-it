/**
 * New quote and New caption without Claude: Claude writes them when it can
 * (Post-It's `marketingWords` function, through Keystone and within the hub's
 * limits); these are what's used when it can't (not signed in to Firebase,
 * Claude off, a limit reached, or no answer).
 *
 * Any quote goes with any caption: a caption is its quote's words as the first
 * line, then a body, a call to message, and hashtags.
 */
import { CAPTION_STYLES, COMPANY_POSTS, type CaptionStyle, type CompanyPost } from './posts';

export interface Quote {
  topic: string;
  /** Words in *stars* are gold. */
  headline: string;
  sub: string;
  emoji: string;
}

const ASK = 'Message us or email realty@alphapremiergroup.com.';

export const EXTRA_QUOTES: readonly Quote[] = [
  { topic: 'Good days', headline: 'Good spaces make *good days.*', sub: 'Find a place that works as hard as you do.', emoji: '🌤️' },
  { topic: 'Big plans', headline: 'Big plans need the *right space.*', sub: 'Offices, stores and warehouses for growing businesses.', emoji: '🏢' },
  { topic: 'Every key', headline: 'Every key has a *story.*', sub: 'Let’s start yours.', emoji: '🔑' },
  { topic: 'Fresh start', headline: 'Start fresh in a *new place.*', sub: 'Condos and house and lots, ready for you.', emoji: '🏡' },
  { topic: 'Location', headline: 'Location *matters.*', sub: 'We help you find the right spot.', emoji: '📍' },
  { topic: 'Less searching', headline: 'Less searching. *More living.*', sub: 'Tell us what you need. We’ll do the looking.', emoji: '🔎' },
  { topic: 'Your way', headline: 'Your space, *your way.*', sub: 'Find a place that fits the way you live and work.', emoji: '✨' },
  { topic: 'The way home', headline: 'We know the way *home.*', sub: 'Let us show you around.', emoji: '🏡' },
  { topic: 'For business', headline: 'Built for business. *Ready for you.*', sub: 'Office and commercial spaces for lease.', emoji: '🏢' },
  { topic: 'One message', headline: 'Your next move starts with *one message.*', sub: 'Tell us what you’re looking for.', emoji: '💬' },
  { topic: 'What’s next', headline: 'Make room for *what’s next.*', sub: 'Bigger spaces for bigger plans.', emoji: '📦' },
  { topic: 'Move in', headline: 'Find it. Love it. *Move in.*', sub: 'We’ll help with every step.', emoji: '🔑' },
  { topic: 'Your own', headline: 'A place to *call your own.*', sub: 'Condos and house and lots for every budget.', emoji: '🏡' },
  { topic: 'Great space', headline: 'Great businesses start with a *great space.*', sub: 'Let’s find yours.', emoji: '🏬' },
  { topic: 'Closer', headline: 'Home is closer than *you think.*', sub: 'Tell us where you want to be.', emoji: '📍' },
  { topic: 'Every meter', headline: 'Every square meter *counts.*', sub: 'Space that fits your needs and your budget.', emoji: '📐' },
  { topic: 'Ready', headline: 'Ready when *you are.*', sub: 'Message us any time. We’ll get back to you.', emoji: '💬' },
  { topic: 'With care', headline: 'We list with *care.*', sub: 'Because to someone, it’s their next home.', emoji: '🤍' },
  { topic: 'Search ends', headline: 'Your search *ends here.*', sub: 'Condos, homes, offices and warehouses in one place.', emoji: '🔎' },
  { topic: 'Something new', headline: 'Open the door to *something new.*', sub: 'Your next place could be one message away.', emoji: '🚪' },
  { topic: 'Go fast', headline: 'Good homes go *fast.*', sub: 'Message us early to see the newest listings.', emoji: '⏰' },
  { topic: 'You grow', headline: 'You grow. *We’ll find the room.*', sub: 'Office, commercial and warehouse space.', emoji: '📈' },
  { topic: 'Trust', headline: 'Trust is our *foundation.*', sub: 'Honest answers about every listing.', emoji: '🤝' },
  { topic: 'Perfect fit', headline: 'Let’s find your *perfect fit.*', sub: 'Tell us your budget and we’ll send options.', emoji: '🧩' },
];

/** Every quote: the twelve posts' own, then the extra ones. */
export const QUOTES: readonly Quote[] = [
  ...COMPANY_POSTS.map(({ topic, headline, sub, emoji }) => ({ topic, headline, sub, emoji })),
  ...EXTRA_QUOTES,
];

const BODIES: Record<CaptionStyle, readonly string[]> = {
  story: [
    'Whether it’s your first home or your next office, we’re here to help you find a place that fits your plans and your budget.',
    'We know looking for a place can take time. Tell us what you need, and we’ll do the searching for you.',
    'Every family, business and investor we work with is looking for something different. That’s why we listen first, then find options that fit.',
    'From condos in the city to warehouses for your stock, we help people find space that works for them.',
    'A good space can change the way you live and work. We’ll help you find yours, one viewing at a time.',
    'We post every listing with care, answer every question, and walk with you all the way to move-in day.',
    'Looking for something specific? Tell us the area, the size and your budget. We’ll send you options that match.',
    'Buying, renting or leasing, we make the search simpler, so you can focus on what comes next.',
  ],
  short: [
    'Tell us what you need and we’ll send you options.',
    'Your next place could be one message away.',
    'Condos, house and lots, offices, commercial spaces and warehouses.',
    'We’ll help you find the right fit.',
    'Let’s find your next place together.',
    'Message us and we’ll get back to you.',
  ],
  list: [
    'What are you looking for?\n🏙️ Condos\n🏡 House and lots\n🏢 Office spaces\n🏬 Commercial spaces\n📦 Warehouses',
    'How it works:\n1️⃣ Tell us what you need\n2️⃣ We send you options\n3️⃣ We set up the viewings\n4️⃣ You pick your place',
    'Why people message us:\n✅ Listings posted with care\n✅ A real person answers\n✅ Help from the search to move-in day',
    'Tell us three things:\n📍 Where\n📐 How big\n💰 Your budget',
    'We can help you:\n🔑 Buy your first home\n🏢 Lease an office\n📦 Find a warehouse\n📈 Invest in property',
  ],
};

const CALLS: readonly string[] = [
  `Looking for a condo, house and lot, office space, commercial space or warehouse? ${ASK}`,
  `Ready to start? ${ASK}`,
  `Let’s talk. ${ASK}`,
  `Tell us what you need. ${ASK}`,
];

const TAGS: readonly string[] = [
  '#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease',
  '#AlphaPremierRealty #RealEstatePH #Condo #HouseAndLot',
  '#AlphaPremierRealty #OfficeSpace #CommercialSpace #ForLease',
  '#AlphaPremierRealty #RealEstatePH #PropertyPH',
  '#AlphaPremierRealty #RealEstatePH #ForLease #ForSale',
];

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
const plain = (text: string) => text.replace(/\*/g, '');

/** The first line of a caption for this quote. */
export const opening = (q: { headline: string; emoji: string }) => `${plain(q.headline)} ${q.emoji}`.trim();

/** A new caption in this style for the post's quote, not the same as `now`. */
export function newCaption(post: CompanyPost, style: CaptionStyle, now: string): string {
  for (let i = 0; i < 20; i++) {
    const body = pick(BODIES[style]);
    const text =
      style === 'short'
        ? `${opening(post)} ${body}\n\n${ASK}\n\n${pick(TAGS)}`
        : `${opening(post)}\n\n${body}\n\n${style === 'list' ? `${ASK}` : pick(CALLS)}\n\n${pick(TAGS)}`;
    if (text !== now) return text;
  }
  return now;
}

/** A quote none of the posts shows now. */
export function newQuote(posts: readonly CompanyPost[]): Quote {
  const used = new Set(posts.map((p) => p.headline));
  const free = QUOTES.filter((q) => !used.has(q.headline));
  return pick(free.length ? free : QUOTES);
}

/** The post with this quote: its words, and each caption's first line to match. */
export function withQuote(post: CompanyPost, q: Quote): CompanyPost {
  const swap = (text: string) => {
    const was = opening(post);
    if (text.startsWith(was)) return opening(q) + text.slice(was.length);
    const [, ...rest] = text.split('\n');
    return [opening(q), ...rest].join('\n');
  };
  const captions = Object.fromEntries(CAPTION_STYLES.map(({ key }) => [key, swap(post.captions[key])])) as CompanyPost['captions'];
  return { ...post, topic: q.topic, headline: q.headline, sub: q.sub, emoji: q.emoji, captions };
}
