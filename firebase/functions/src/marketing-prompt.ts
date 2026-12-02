import { HttpsError } from "firebase-functions/https";

// What Claude is told when it writes new words for Marketing › Company: short brand posts about Alpha Premier Realty
// itself, not about a listing. A quote is the poster's words (a headline with a gold part, a line under it, a name for
// its tab and an emoji); a caption is the Facebook text posted with that poster. The function checks Claude's words
// against the rules below before the app sees them (checkQuote, checkCaption), and refuses words that break them; the
// rules are in the prompt so that it rarely happens. A request with `about` is for Marketing › Property showcase
// instead: the same quote and caption, about one kind of property (a warehouse, an office...), kept general because the
// app adds the listing's details (city, size, sale or lease) after the caption itself.

/** The sentence every caption's call to message ends with. It has no digits, so the no-digits rule holds for it. */
export const CALL_TO_MESSAGE = "Message us or email realty@alphapremiergroup.com.";

/** The hashtag every caption carries. */
export const BRAND_TAG = "#AlphaPremierRealty";

export const CAPTION_STYLES = ["story", "short", "list"] as const;
export type CaptionStyle = (typeof CAPTION_STYLES)[number];

/** The limits of a quote, in characters (code points) and words. Written in the prompt too; change both. */
export const QUOTE_LIMITS = Object.freeze({ headlineWords: 8, headline: 64, gold: 18, goldWords: 3, sub: 60, topic: 16, topicWords: 2 });

/** The most headlines a quote request may ask Claude to steer clear of, and the longest each may be. */
export const MAX_AVOID = 60;
export const MAX_AVOID_LENGTH = 120;

/** The longest headline or line a caption request may send, and the longest emoji (a flag or a family is several). */
const MAX_QUOTE_FIELD = 120;
const MAX_EMOJI = 16;

/** The longest caption accepted back, in characters. A list caption is well under it. */
const MAX_CAPTION = 1500;

const ABOUT = `You write short brand posts for the Facebook page of Alpha Premier Realty, a real estate brokerage in the Philippines. These posts are about the company and what it does for people, not about any one listing.

What the company offers, if you mention it: condos, house and lots, office spaces, commercial spaces and warehouses; listing a property for its owner; and viewings.`;

const RULES = `Rules (the app checks these, and refuses words that break them):
- Warm, plain, confident English. Short everyday words, no jargon, no hype.
- No numbers or digits of any kind: no prices, sizes, years, dates, client counts or phone numbers.
- No claims the company hasn't made: no awards, rankings, "the best", "number one", years in business or numbers of clients or deals.
- No promises such as "guaranteed".
- Never mention commission, referral fees, sharing or co-brokers.
- Plain standard characters only. Never styled Unicode letters (bold, italic or script lookalikes), so the words are searchable and read on every device.`;

/** The kinds of property a Property showcase post is about, one post each. */
export const PROPERTY_TYPES = ["warehouse", "office", "commercial", "condo", "virtual"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** What Claude is told about each kind of property it showcases. Every example is digit-free and fits the limits. */
interface Showcase {
  /** The type's name, as the app shows it. */
  readonly name: string;
  /** What the type is, for Claude. */
  readonly what: string;
  /** Who the post is for. */
  readonly reader: string;
  /** What the type means to them: the post's idea. */
  readonly angle: string;
  /** An example topic, within QUOTE_LIMITS (one or two words). */
  readonly topic: string;
  /** The hashtag that fits the type, suggested but not checked. */
  readonly tag: string;
}

const SHOWCASES: Readonly<Record<PropertyType, Showcase>> = Object.freeze({
  warehouse: {
    name: "Warehouse",
    what: "warehouses",
    reader: "businesses looking to lease or buy a warehouse",
    angle: "room to store stock and grow, and smooth logistics and deliveries",
    topic: "Growing room",
    tag: "#Warehouse",
  },
  office: {
    name: "Office space",
    what: "office spaces",
    reader: "businesses looking to lease or buy an office",
    angle: "a place for your team to do its best work",
    topic: "Team space",
    tag: "#OfficeSpace",
  },
  commercial: {
    name: "Commercial space",
    what: "commercial spaces, such as shops, restaurants and showrooms",
    reader: "business owners looking to lease or buy a commercial space",
    angle: "a storefront where customers find you",
    topic: "Your storefront",
    tag: "#CommercialSpace",
  },
  condo: {
    name: "Condo / house and lot",
    what: "condos and house and lots",
    reader: "people and families looking to buy or rent a condo or a house and lot",
    angle: "a home, a place to settle in, raise a family or start fresh",
    topic: "Home base",
    tag: "#CondoForSale or #HouseAndLot",
  },
  virtual: {
    name: "Virtual office",
    what: "virtual offices: a business address in a prime business district, with mail handling, meeting rooms and coworking. Not a physical unit for sale or lease",
    reader: "freelancers, startups and growing businesses that need a business address",
    angle: "a prestigious address without the rent",
    topic: "Prime address",
    tag: "#VirtualOffice",
  },
});

/** The paragraph that turns a Company post into a Property showcase post about one kind of property. */
function showcaseOf(about: PropertyType, post: "quote" | "caption"): string {
  const type = SHOWCASES[about];
  return `This ${post} is for a Property showcase post about one kind of property: ${type.name}, meaning ${type.what}. Write it for ${type.reader}. The idea to build on: ${type.angle}. Keep it general, about the kind of property, not one listing: no place or city names, no sizes and no prices. The app adds the listing's details itself.`;
}

export function quoteSystem(about?: PropertyType): string {
  const showcase = about ? `\n\n${showcaseOf(about, "quote")}` : "";
  const topic = about ? `naming the quote for a tab, fitting ${SHOWCASES[about].name}` : "naming the quote for a tab";
  const topicExample = about ? SHOWCASES[about].topic : "Next address";
  return `${ABOUT}

Write one new quote for a poster. The user message may list headlines already in use inside <in-use> tags: don't repeat any of them or come close to one, in wording or in idea.${showcase}

The quote:
- headline: a short line for the poster, at most ${QUOTE_LIMITS.headlineWords} words. Wrap 1 to ${QUOTE_LIMITS.goldWords} of its words in single stars, *like this*, to show them in gold: exactly one starred part, at most ${QUOTE_LIMITS.gold} characters between the stars, usually the end of the line. For example: Every listing is someone’s *next address.* Or: Less searching. *More living.*
- sub: one line under the headline, at most ${QUOTE_LIMITS.sub} characters, with no stars. For example: Post it like it matters. To someone, it does.
- topic: 1 or ${QUOTE_LIMITS.topicWords} words ${topic}, at most ${QUOTE_LIMITS.topic} characters. For example: ${topicExample}
- emoji: exactly one emoji that fits the quote, and nothing else. For example: 🏡

${RULES}

Reply with JSON only: an object with the string fields topic, headline, sub and emoji.`;
}

export function captionSystem(about?: PropertyType): string {
  const showcase = about ? `\n\n${showcaseOf(about, "caption")} Invite them to message us about it.` : "";
  const tags = about
    ? `always including ${BRAND_TAG} and one hashtag for the kind of property, such as ${SHOWCASES[about].tag}`
    : `always including ${BRAND_TAG}`;
  return `${ABOUT}

The user message holds a poster's quote inside <quote> tags: its headline, the line under it, its emoji, the caption style wanted and the caption's first line. Write one Facebook caption to post with the poster.${showcase}

Every caption:
- Starts with the first line given, exactly as written: the headline without its stars, a space, then the emoji.
- Has a call to message that ends with exactly: ${CALL_TO_MESSAGE}
- Then a blank line, then 3 to 5 hashtags on one line, ${tags}. No numbers in hashtags.

The styles:
- story: the first line, a blank line, one or two short paragraphs on why the quote matters to the reader, a blank line, then the call to message.
- short: the first line goes on after the emoji with one more sentence. Then a blank line and the call to message.
- list: the first line, a blank line, a short lead-in line ending in a colon, then 3 to 5 lines that each start with an emoji or ✅, a blank line, then the call to message.

${RULES}

Reply with JSON only: an object with the caption in the string field text, its lines separated by newlines.`;
}

/** The Company prompts, about the brand. */
export const QUOTE_SYSTEM = quoteSystem();
export const CAPTION_SYSTEM = captionSystem();

/** The shape Claude's reply is held to (structured outputs): only what the API's JSON schemas support. */
export const QUOTE_FORMAT = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: {
      topic: { type: "string" },
      headline: { type: "string" },
      sub: { type: "string" },
      emoji: { type: "string" },
    },
    required: ["topic", "headline", "sub", "emoji"],
    additionalProperties: false,
  },
} as const;

export const CAPTION_FORMAT = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: { text: { type: "string" } },
    required: ["text"],
    additionalProperties: false,
  },
} as const;

/** What the app asks for. `about`, when set, makes it a Property showcase post about that kind of property. */
export type MarketingRequest =
  | { readonly kind: "quote"; readonly avoid: readonly string[]; readonly about?: PropertyType }
  | {
      readonly kind: "caption";
      readonly style: CaptionStyle;
      readonly headline: string;
      readonly sub: string;
      readonly emoji: string;
      readonly about?: PropertyType;
    };

export interface Quote {
  readonly topic: string;
  readonly headline: string;
  readonly sub: string;
  readonly emoji: string;
}

/** The app's request, checked; refuses one that is malformed or too big. */
export function requestOf(data: unknown): MarketingRequest {
  const fields = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  const kind = fields["kind"];
  if (kind !== "quote" && kind !== "caption") throw new HttpsError("invalid-argument", "Ask for a quote or a caption.");
  // Set only when asked for, so a Company request reads exactly as it always has.
  const about = aboutOf(fields["about"]);
  const showcase = about ? { about } : {};
  if (kind === "quote") return { kind, avoid: avoidOf(fields["avoid"]), ...showcase };

  const style = fields["style"];
  if (typeof style !== "string" || !(CAPTION_STYLES as readonly string[]).includes(style)) {
    throw new HttpsError("invalid-argument", "Pick a caption style: story, short or list.");
  }
  const [headline, sub, emoji] = [fields["headline"], fields["sub"], fields["emoji"]].map((value) =>
    typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "",
  ) as [string, string, string];
  if (!headline || !sub || !emoji) {
    throw new HttpsError("invalid-argument", "A caption needs the quote's headline, the line under it and its emoji.");
  }
  if (length(headline) > MAX_QUOTE_FIELD || length(sub) > MAX_QUOTE_FIELD || length(emoji) > MAX_EMOJI) {
    throw new HttpsError("invalid-argument", "This quote is too long for a caption.");
  }
  // A caption starts with the headline and may have no digits, so a headline with one could never pass.
  if (/\p{Nd}/u.test(headline)) throw new HttpsError("invalid-argument", "Take the numbers out of the headline first.");
  return { kind, style: style as CaptionStyle, headline, sub, emoji, ...showcase };
}

/** The kind of property a showcase post is about, or undefined for a Company post. */
function aboutOf(value: unknown): PropertyType | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !(PROPERTY_TYPES as readonly string[]).includes(value)) {
    throw new HttpsError("invalid-argument", "Pick a property type: warehouse, office, commercial, condo or virtual office.");
  }
  return value as PropertyType;
}

function avoidOf(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new HttpsError("invalid-argument", "The headlines to avoid must be a list of text.");
  }
  if (value.length > MAX_AVOID) throw new HttpsError("invalid-argument", "There are too many headlines to avoid.");
  if (value.some((item: string) => length(item) > MAX_AVOID_LENGTH)) {
    throw new HttpsError("invalid-argument", "A headline to avoid is too long.");
  }
  return value.map((item: string) => item.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The user message for a quote. */
export function quoteMessage(avoid: readonly string[], about?: PropertyType): string {
  const ask = about ? `Write a new quote showcasing: ${SHOWCASES[about].name}.` : "Write a new quote.";
  if (!avoid.length) return ask;
  return `<in-use>\n${avoid.map((headline) => `- ${headline}`).join("\n")}\n</in-use>\n\n${ask}`;
}

/** The user message for a caption. */
export function captionMessage(quote: Extract<MarketingRequest, { kind: "caption" }>): string {
  return [
    "<quote>",
    `headline: ${quote.headline}`,
    `sub: ${quote.sub}`,
    `emoji: ${quote.emoji}`,
    `style: ${quote.style}`,
    ...(quote.about ? [`showcasing: ${SHOWCASES[quote.about].name}`] : []),
    `first line: ${firstLineOf(quote.headline, quote.emoji)}${quote.style === "short" ? " (then one more sentence on the same line)" : ""}`,
    "</quote>",
  ].join("\n");
}

/** A caption's first line: the headline without its stars, a space and the emoji. */
export function firstLineOf(headline: string, emoji: string): string {
  return `${headline.replace(/\*/g, "").replace(/\s+/g, " ").trim()} ${emoji.trim()}`;
}

/** The JSON object in Claude's reply, or null. Structured outputs send it alone; a stray fence or note is tolerated. */
export function jsonOf(reply: string): Record<string, unknown> | null {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    const value: unknown = JSON.parse(reply.slice(start, end + 1));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A failed check: what was wrong, for the logs only. The person is told only to try again. */
export class Broken extends Error {}

/** The quote in Claude's reply, held to the rules; throws Broken naming the first rule broken. */
export function checkQuote(reply: Record<string, unknown> | null, avoid: readonly string[]): Quote {
  const topic = field(reply, "topic");
  const headline = field(reply, "headline");
  const sub = field(reply, "sub");
  const emoji = field(reply, "emoji");
  for (const [name, value] of [["topic", topic], ["headline", headline], ["sub", sub], ["emoji", emoji]] as const) {
    if (/\n/.test(value)) throw new Broken(`${name} has more than one line`);
    if (/\p{Nd}/u.test(value)) throw new Broken(`${name} has a digit`);
    if (STYLED.test(value)) throw new Broken(`${name} has styled letters`);
    if (name !== "headline" && value.includes("*")) throw new Broken(`${name} has a star`);
  }

  if (length(topic) > QUOTE_LIMITS.topic || wordsIn(topic) < 1 || wordsIn(topic) > QUOTE_LIMITS.topicWords) {
    throw new Broken("topic is too long");
  }
  if (length(sub) > QUOTE_LIMITS.sub) throw new Broken("sub is too long");
  if (!isOneEmoji(emoji)) throw new Broken("emoji is not one emoji");

  const gold = /^[^*]*\*([^*]+)\*[^*]*$/.exec(headline)?.[1]?.trim();
  if (!gold) throw new Broken("headline has no single starred part");
  if (length(gold) > QUOTE_LIMITS.gold || wordsIn(gold) < 1 || wordsIn(gold) > QUOTE_LIMITS.goldWords) {
    throw new Broken("the starred part is too long");
  }
  const plain = headline.replace(/\*/g, "");
  if (length(headline) > QUOTE_LIMITS.headline || wordsIn(plain) > QUOTE_LIMITS.headlineWords) {
    throw new Broken("headline is too long");
  }
  if (avoid.some((used) => sameWords(used, headline))) throw new Broken("headline repeats one in use");
  if (FORBIDDEN.test(`${headline} ${sub} ${topic}`)) throw new Broken("a forbidden word");
  return { topic, headline, sub, emoji };
}

/** The caption in Claude's reply, held to the rules for `quote`; throws Broken naming the first rule broken. */
export function checkCaption(reply: Record<string, unknown> | null, quote: Extract<MarketingRequest, { kind: "caption" }>): string {
  const text = field(reply, "text")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  if (length(text) > MAX_CAPTION) throw new Broken("caption is too long");
  if (/\p{Nd}/u.test(text)) throw new Broken("caption has a digit");
  if (STYLED.test(text)) throw new Broken("caption has styled letters");
  if (FORBIDDEN.test(text)) throw new Broken("a forbidden word");

  const lines = text.split("\n");
  const first = loose(lines[0] ?? "");
  const expected = loose(firstLineOf(quote.headline, quote.emoji));
  const opens = quote.style === "short" ? first.startsWith(`${expected} `) && first.length > expected.length + 1 : first === expected;
  if (!opens) throw new Broken("caption doesn't open with the headline and emoji");

  if (!lines.some((line) => line.trim().endsWith(CALL_TO_MESSAGE))) throw new Broken("caption has no call to message");
  const tags = (lines[lines.length - 1] ?? "").trim().split(/\s+/);
  if (lines[lines.length - 2]?.trim() !== "") throw new Broken("hashtags aren't after a blank line");
  if (tags.length < 3 || tags.length > 5 || !tags.every((tag) => /^#[\p{L}_]+$/u.test(tag))) {
    throw new Broken("caption doesn't end with three to five hashtags");
  }
  if (!tags.includes(BRAND_TAG)) throw new Broken(`caption has no ${BRAND_TAG}`);
  return text;
}

/** Styled lookalike letters and digits (Mathematical Alphanumeric Symbols). */
const STYLED = /[\u{1D400}-\u{1D7FF}]/u;

/** Words the rules forbid outright: promises and commission talk. */
const FORBIDDEN = /\b(guarantee[ds]?|commissions?|co-?brok\w*)\b/i;

function field(reply: Record<string, unknown> | null, name: string): string {
  const value = reply?.[name];
  if (typeof value !== "string" || !value.trim()) throw new Broken(`${name} is missing`);
  return value.trim();
}

/** Characters as a person counts them (code points, so an emoji is not two). */
function length(text: string): number {
  return [...text].length;
}

/** The words in `text`: runs of non-space with a letter in them. */
function wordsIn(text: string): number {
  return text.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
}

/** Exactly one emoji: one grapheme that is a pictograph or a flag. */
function isOneEmoji(text: string): boolean {
  const graphemes = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)];
  return graphemes.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text) && !/[\p{L}\p{Nd}]/u.test(text);
}

/** Two headlines with the same words, whatever their stars, case, punctuation and spacing. */
function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\s']/gu, " ").replace(/\s+/g, " ").trim();
  return words(a) === words(b);
}

/** A line as compared: curly quotes made straight, spacing collapsed. */
function loose(line: string): string {
  return line.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}
