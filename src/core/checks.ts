/**
 * The checks shown before an intern copies the posting text. A 'fail' blocks Copy;
 * a 'warn' asks the intern to look again.
 *
 * Ported from PostIt.Core/Rules/PrePostChecker.cs. The patterns were tuned against
 * the real listings, so they are .NET's, translated only where JS would read the
 * same pattern differently:
 *
 * - \d is written D: .NET's \d is any decimal digit, JS's only 0-9.
 * - \s is written S: .NET's includes U+0085 and not U+FEFF, JS's the reverse.
 * - \b is written WORD_START / WORD_END: .NET's \b knows every script, JS's only
 *   [A-Za-z0-9_], even with the u flag.
 * - "." is [^\n], and multiline ^ / $ are lookarounds on \n: JS's also break at
 *   \r, U+2028 and U+2029.
 * - .NET reads one UTF-16 unit at a time, so a character outside the BMP (𝗳𝗮𝗻𝗰𝘆
 *   text) is never a letter, digit or word character to it. JS's u flag sees
 *   whole characters, so the classes are held to the BMP to agree.
 */

import type { PostingText } from './posting-text';
import type { CheckResult } from './types';

const SPACE = String.raw`\t-\r\x85\p{Z}`;
const S = `[${SPACE}]`;
// Not (?=[\0-\u{FFFF}]): Node 22's V8 compiles "(?:(?=[\0-\u{FFFF}])\p{Nd})+/"
// differently from how it interprets it, so "50/50 split" matched on a first
// call and not after. This form gives the same answer in both.
const BMP = String.raw`(?![\u{10000}-\u{10FFFF}])`;
const D = String.raw`(?:${BMP}\p{Nd})`;

// .NET's word characters for \b, the two zero-width joiners included.
const WORD = String.raw`(?:${BMP}[\p{L}\p{Mn}\p{Nd}\p{Pc}\u{200C}\u{200D}])`;
const WORD_START = `(?<!${WORD})`;
const WORD_END = `(?!${WORD})`;

// ₱4.2M · PHP 4,200,000 · P3.6 million · ₱180K / month
// Case-sensitive apart from the units, which .NET marks (?i:…). JS has no inline
// flags yet, so their cases are spelled out; .NET's case-insensitive k also takes
// the Kelvin sign.
const CURRENCY_AMOUNT = new RegExp(
  String.raw`(?<!${BMP}[\p{L}\p{N}])(?:₱|PHP|Php|P)${S}?${D}(?:(?:${D}|,)*${D})?(?:\.${D}+)?` +
    String.raw`(?:${S}?(?:[Mm][Ii][Ll][Ll][Ii][Oo][Nn]|[Tt][Hh][Oo][Uu][Ss][Aa][Nn][Dd]|[Mm][Ii][Ll]|[Mm]|[Kk\u{212A}])${WORD_END})?` +
    String.raw`(?:${S}*(?:/|per)${S}*(?:[Mm][Oo][Nn][Tt][Hh]|[Mm][Oo])${WORD_END})?`,
  'u',
);

const PRICE_LINE = new RegExp(
  String.raw`(?<![^\n])${S}*price${S}*:(?<value>[^\n]*${D}[^\n]*)(?![^\n])`,
  'iu',
);

// PH mobiles (0917 000 0000, +63 917 000 0000) and landlines like (02) 8123 4567.
// Dots are separators too ("0917.123.4567"), which the C# missed.
const CONTACT_NUMBER = new RegExp(
  String.raw`(?<!${D})(?:(?:\+?63|0)${S}?9${D}{2}[${SPACE}\-.]?${D}{3}[${SPACE}\-.]?${D}{4}` +
    String.raw`|\(${D}{2,4}\)${S}?${D}{3,4}[${SPACE}\-.]?${D}{4})(?!${D})`,
  'gu',
);

// A share of the price: "3%", "2.5 percent", "three per cent".
const PERCENT =
  String.raw`(?:(?<!${D})${D}+(?:\.${D}+)?|${WORD_START}(?:one|two|three|four|five|six|seven|eight|nine|ten|half))` +
  String.raw`${S}*(?:%|percent${WORD_END}|per${S}+cent${WORD_END})`;

// Who a share goes to. A share "to" or "for" a person in the deal is commission
// however it is worded; a share of anything else ("3 percent discount", "10% down
// payment") is not, so the recipient has to be named.
const RECIPIENT =
  String.raw`(?:(?:the|any|all|our)${S}+)?(?:(?:co-?)?(?:agents?|brokers?)|referr(?:ers?|ing${S}+(?:agents?|brokers?))` +
  String.raw`|whoever${S}+(?:closes|sells|brings)|closing${S}+(?:agents?|brokers?))${WORD_END}`;

// The C# patterns first, in their order, then what it missed. Under the i flag
// JS also lets ſ (long s) stand for s, which .NET does not; the check runs on an
// NFKC copy anyway, which folds ſ to s.
const COMMISSION_WORDING = new RegExp(
  [
    String.raw`${WORD_START}commissions?${WORD_END}`,
    String.raw`${WORD_START}comm\.?${S}*${D}+(?:\.${D}+)?${S}*%?`,
    String.raw`${WORD_START}referral${S}+fees?${WORD_END}`,
    String.raw`${WORD_START}agent['’]?s?${S}+(?:share|fee|cut)s?${WORD_END}`,
    String.raw`${WORD_START}incentives?${WORD_END}`,
    // What the owner or the seller keeps: the broker's share is the rest.
    String.raw`${WORD_START}nett?[-${SPACE}]+(?:to|sa)[-${SPACE}]+(?:the${S}+)?(?:owner|seller|vendor|lessor)s?(?!${BMP}[\p{L}\p{Nd}])`,
    String.raw`${WORD_START}(?:owner|seller|vendor|lessor)s?['’]?s?${S}+nett?${WORD_END}`,
    String.raw`(?<!${D})${D}+(?:\.${D}+)?${S}*%${S}*to${S}+(?:the${S}+)?agents?${WORD_END}`,
    String.raw`${WORD_START}finder['’]?s?${S}+fees?${WORD_END}`,
    String.raw`${WORD_START}rebates?${WORD_END}`,
    String.raw`${PERCENT}${S}*(?:to|for)${S}+${RECIPIENT}`,
    String.raw`${PERCENT}${S}*(?:sharing|split)${WORD_END}`,
    String.raw`${WORD_START}co[-${SPACE}]?brok(?:e|ers?|ing)${WORD_END}`,
    String.raw`${WORD_START}brokers?['’]?s?${S}+(?:fees?|share|cut)${WORD_END}`,
    String.raw`${WORD_START}sharing${S}*(?:of${S}+)?${D}+${S}*/${S}*${D}+`,
    String.raw`(?<!${D})${D}+${S}*/${S}*${D}+${S}*(?:sharing|split)${WORD_END}`,
    String.raw`${WORD_START}split${S}+(?:with|among|between)${S}+${RECIPIENT}`,
    String.raw`${WORD_START}[ck]omis[iy]on${WORD_END}`,
    // "Owner pays our 3% from this amount": a share, an amount or months of rent
    // paid to the agency. Not a discount or a yield it gives us.
    String.raw`${WORD_START}(?:pa(?:ys?|id|ying)|g(?:ives?|ave|iven|iving))${S}+(?:us|our(?:${S}+(?:team|agency|office|company|group))?|the${S}+agency)${S}+(?:an?${S}+)?` +
      String.raw`(?:${PERCENT}|(?:₱|php)${S}*${D}|(?:${D}+|${WORD_START}(?:one|two|three|four|five|six|half)${WORD_END})[${SPACE}-]*(?:months?|mos?)${WORD_END})` +
      String.raw`(?![^\n]{0,24}${WORD_START}(?:discount\p{L}*|yield|interest|increase|escalation|lower|returns?|roi)${WORD_END})`,
  ].join('|'),
  'iu',
);

const EVERY_COMMISSION_WORDING = new RegExp(COMMISSION_WORDING.source, 'giu');

// A broker's fee the price already covers is a selling point, not the broker's
// terms: "Inclusive of CGT and Broker's Fees", "(CGT, Doc Stamp, and Broker's
// Fee included)". Three listings were blocked for it in December (D48). What
// is let through is published, so this is an allow-list: the clause holds the
// fee, the word that includes it and the taxes listed beside it, and nothing
// else, and the rest of its line is a price label, an amount and how it is
// paid. Any other word ("not", "applies", "shouldered by buyer", an agent's
// fee) keeps the block, and so does a figure, a payer or a "not" on the two
// lines above or below, or in the heading the line is listed under.
const BROKERS_FEE = new RegExp(String.raw`^brokers?['’]?s?${S}+fees?$`, 'iu');
// Any line break: neither the fee nor its clause runs across one.
const LINE_BREAK = /[\n\r\v\f\x85\u2028\u2029]/u;
// A line longer than this on either side of the fee is not the plain statement.
const LINE_LIMIT = 300;
// How far the lines above and below are read; further than this, the fee blocks.
const NEIGHBOUR_LIMIT = 2000;
// How many lines with a word in them are read on each side.
const NEIGHBOURS = 2;
// What ends a clause. Not a comma: the real ones are comma lists. Nor the full
// stop of "incl." or of "5.5M" (endsClause).
const CLAUSE_BREAK = /[.;:!?|()[\]]/u;
const INCL = new RegExp(String.raw`${WORD_START}incl$`, 'iu');
const DIGIT = new RegExp(D, 'u');
// A bullet or emphasis before the clause, and what may trail it. No cross and
// no plus: "❌ Broker's fee included" and "+ broker's fee" say the opposite.
const BULLET = String.raw`[${SPACE}•·▪●◦*_\-–—✓✔✅☑👉➤►▶🔹🔸📌💰💵💲🏷📝✨⭐🌟➡📍🔑🏠🏡📄🧾\u{FE0F}]*`;
const TRAIL = String.raw`[${SPACE}*_,✓✔✅☑👍\u{FE0F}]*`;
// The taxes and fees a price covers, and what joins a list of them.
const LISTED_WORD =
  'all|the|and|other|any|applicable|government|govt|transfer|title|titling|capital|gains|documentary|doc|docs|documentation' +
  '|stamps?|cgt|dst|vat|ewt|cwt|rpt|tax|taxes|fees?|registration|notarial|notary|misc|miscellaneous|expenses|charges|processing|legal|etc';
const LISTED = String.raw`(?:(?:${LISTED_WORD})(?:${S}*[,&/+]${S}*|${S}+))*`;
// The same list after the fee: "[the fee], CGT and DST".
const LISTED_END = String.raw`(?:(?:${S}*[,&/+]${S}*|${S}+)(?:${LISTED_WORD})${WORD_END})*`;
const PRICE = String.raw`(?:(?:selling|asking|total|contract)${S}+)*(?:price|tcp|sp)`;
const ALREADY = String.raw`(?:(?:is|are|has${S}+been|have${S}+been)${S}+)?(?:(?:already|also|now)${S}+)?`;
// A peso amount, read as the price when a price label or nothing comes before it.
const AMOUNT = String.raw`(?:₱|php\.?|p)${S}*${D}(?:${D}|[,.])*(?:${S}*(?:k|m|mn|million|thousand)${WORD_END})?`;
// "CGT, Doc Stamp, and [the fee] included".
const LIST_BEFORE = new RegExp(String.raw`^${BULLET}(?:${AMOUNT}${S}*[,\-–—]${S}*)?${LISTED}$`, 'iu');
const INCLUDED_AFTER = new RegExp(
  String.raw`^${LISTED_END}${S}*[,\-–—]?${S}*${ALREADY}(?:included|inclusive|incl)(?:${S}+in${S}+(?:the${S}+)?${PRICE})?${TRAIL}$`,
  'iu',
);
// "Inclusive of all government taxes, fees & [the fee]".
const INCLUDED_BEFORE = new RegExp(
  String.raw`^${BULLET}(?:${PRICE}${S}*[\-–—]?${S}*)?(?:${AMOUNT}${S}*[,\-–—]?${S}*)?${ALREADY}` +
    String.raw`(?:inclusive${S}+of|includes|including|incl\.?(?:${S}+of)?)${S}+${LISTED}$`,
  'iu',
);
const LIST_AFTER = new RegExp(String.raw`^${LISTED_END}${TRAIL}$`, 'iu');
// "Another broker's fee" is a second broker's.
const ANOTHER = new RegExp(String.raw`${WORD_START}(?:other|another|second|2nd)${S}+$`, 'iu');
// The rest of the fee's line is an allow-list too (the second review got who
// pays the fee past a list of words to refuse). Before the clause: a bullet, a
// price label and its amount, or the heading "Inclusions:".
const LEAD = new RegExp(
  String.raw`^${BULLET}(?:(?:${PRICE}|(?:price${S}+)?inclusions?)${S}*[:\-–—]?${S}*)?(?:${AMOUNT})?[${SPACE}*_(:\-–—]*$`,
  'iu',
);
// After the clause: punctuation, and how the price is to be paid ("| Cash Term Only").
const REST_AFTER = new RegExp(
  String.raw`^(?:[${SPACE}*_).,|\]!\-–—✓✔✅☑👍\u{FE0F}]|${WORD_START}(?:cash|terms?|only|basis|payment|spot|bank|financing|loan|accepted|pag-?ibig|in-?house|clean|title)${WORD_END})*$`,
  'iu',
);

// The fee itself: a share, or so many months, weeks or days of rent.
const COUNT_WORD =
  String.raw`one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\p{L}+teen|twenty|thirty|half|an?|isang?|dalawang?|tatlong?|kalahati\p{L}*|double|twice`;
const RENT = String.raw`(?:rent\p{L}*|upa|renta)`;
const FEE_FIGURE = new RegExp(
  String.raw`[%٪‰‱]|${PERCENT}|${WORD_START}(?:percent\p{L}*|per[${SPACE}-]*cent\p{L}*|pct|prcnt|porsi?yento)${WORD_END}` +
    String.raw`|(?:${D}|${WORD_START}(?:${COUNT_WORD})${WORD_END})${S}*(?:pc|p\.c|pts?|points?)${WORD_END}` +
    String.raw`|${D}(?:${D}|[.,/])*${S}*(?:of|ng)${S}+(?:the${S}+)?(?:${PRICE}|selling|presyo|proceeds|${RENT})${WORD_END}` +
    String.raw`|(?:${D}|${WORD_START}(?:${COUNT_WORD})${WORD_END})` +
    String.raw`(?:${S}*\(${S}*${D}+${S}*\))?[${SPACE}-]*(?:(?:full|whole|the)${S}+)?` +
    String.raw`(?:months?|mos?|mths?|mon|buwan\p{L}*|monthly${S}+${RENT}|(?:weeks?|days?)['’]?s?${S}+(?:of${S}+)?${RENT})${WORD_END}`,
  'iu',
);
// What a figure on a neighbouring line is a share of, when it is not the fee:
// only with the figure right beside it ("20% down payment", "balance in 12 months").
const FIGURE = String.raw`(?:${D}+(?:\.${D}+)?${S}*%|(?:${D}+|${WORD_START}(?:${COUNT_WORD})${WORD_END})[${SPACE}-]*(?:months?|mos?|mths?)${WORD_END})`;
const NOT_THE_FEE = new RegExp(
  [
    String.raw`(?<!${D})100${S}*%(?!${S}*(?:of|ng|sa)${WORD_END})`,
    String.raw`${WORD_START}(?:(?:exclusive|inclusive|net)${S}+of${S}+)?(?:12${S}*%${S}*)?vat(?:[${SPACE}-]*(?:exclusive|inclusive|ex|inc))?${WORD_END}`,
    String.raw`${FIGURE}${S}*(?:of${S}+)?(?:the${S}+)?(?:down[${SPACE}-]*payment|dp|(?:security${S}+)?deposits?|advance|reservation|discount|off|equity|interest|loanable|yield|roi)${WORD_END}`,
    String.raw`${WORD_START}(?:balance|install?ments?|amorti[sz]ation|lease|contract|turnover|transfer)(?:[${SPACE}:\-–]+(?:in|within|over|for|of|up|to|minimum|min|term|period))*[${SPACE}:\-–]+(?:${D}+${S}*[-–]${S}*)?${D}+[${SPACE}-]*(?:months?|mos?|mths?)${WORD_END}`,
    String.raw`${D}+[${SPACE}-]*(?:months?|mos?|mths?)${S}+to${S}+pay${WORD_END}`,
  ].join('|'),
  'giu',
);
// A neighbouring line that sizes the fee in words, says who pays it, or that it is not in the price.
const NEIGHBOUR_SAYS = new RegExp(
  String.raw`${WORD_START}(?:equivalent|equals?|worth|katumbas|pf|(?:professional|service)${S}+fees?|shoulder\p{L}*|pa(?:ys?|ying)|(?:paid|payable|charged|borne|covered)${S}+by|settle\p{L}*|charge(?:d|able)?${S}+to|account|c/o|care${S}+of|covers?` +
    String.raw`|sagot|bayad\p{L}*|babayaran|responsib\p{L}*|expense|deduct\p{L}*|on${S}+top|separately|exclud\p{L}*|exclusive${S}+of|exclusions?|excl)${WORD_END}` +
    String.raw`|${WORD_START}(?:not|never|hindi|di|wala\p{L}*)${S}+(?:\p{L}+${S}+){0,3}(?:includ\p{L}*|inclusive|incl|kasama|part)${WORD_END}` +
    String.raw`|${WORD_START}(?:not|hindi|non)[^\p{L}\p{N}]*$` +
    String.raw`|n['’]t${S}+(?:\p{L}+${S}+){0,2}(?:includ\p{L}*|inclusive)`,
  'iu',
);
// A peso amount anywhere on a neighbouring line.
const MONEY =
  String.raw`(?:₱|\$|${WORD_START}(?:php\.?|usd|p\.?)${S}*(?=${D}))${S}*${D}(?:${D}|[,.])*(?:${S}*(?:k|m|mn|million|thousand|pesos?)${WORD_END})?` +
  String.raw`|(?<!${D}|[.,])${D}{1,3}(?:,${D}{3})+(?![.,]?${D})(?!${S}*(?:sq|sqm|m2|m²|square|hectares?|has?)${WORD_END})(?:${S}*(?:pesos?|php)${WORD_END})?` +
  String.raw`|${D}(?:\.${D}+)?${S}*k${WORD_END}` +
  String.raw`|${WORD_START}(?:pesos?|piso|php|dollars?|thousand|hundred|million|libo\p{L}*|milyon\p{L}*)${WORD_END}`;
const EVERY_MONEY = new RegExp(MONEY, 'giu');
// A line that says what its amount is: the price, the rent, a deposit, the dues.
const PRICE_LINE_START = new RegExp(
  String.raw`^${BULLET}(?:(?:(?:selling|asking|total|contract|net|gross|list|listing|sale|sales)${S}+)*(?:price|tcp|sp)|(?:monthly${S}+)?(?:rent(?:al)?|lease)(?:${S}+(?:rate|price))?` +
    String.raw`|reservation(?:${S}+fee)?|(?:security${S}+)?deposits?|advance|down[${SPACE}-]*payment|dp|(?:(?:association|assoc\.?|monthly|hoa|condo)${S}+)*dues|(?:monthly${S}+)?amorti[sz]ation|equity)${WORD_END}`,
  'iu',
);
// A line that is only an amount: the price, when it is above the fee.
const BARE_AMOUNT = new RegExp(
  String.raw`^[^\p{L}\p{N}₱$]*(?:${MONEY})(?:[^\p{L}\p{N}]|${WORD_START}(?:only|net|gross|negotiable|nego|firm|all-?in)${WORD_END})*$`,
  'iu',
);
// A heading above the fee's line that is not about who pays.
const PLAIN_HEADING = new RegExp(
  String.raw`^${BULLET}(?:(?:(?:property|price|other|key|main)${S}+)?(?:inclusions?|included|features|details|highlights)|${PRICE})${S}*:${TRAIL}$`,
  'iu',
);
// A heading further up that the fee's line may be listed under: "Buyer's account:".
const HEADINGS = 10;
const COLON_END = new RegExp(String.raw`:${TRAIL}$`, 'u');
const WHOSE = new RegExp(
  String.raw`${WORD_START}(?:buyer|seller|tenant|lessee|lessor|owner|purchaser|vendor|client)s?${WORD_END}|${WORD_START}(?:not|no|non|hindi|di|wala\p{L}*|exclu\p{L}*|excl|fees?|rates?|pf)${WORD_END}`,
  'iu',
);
const HEADING_END = new RegExp(String.raw`[:,]${TRAIL}$`, 'u');
const HAS_WORD = /[\p{L}\p{N}]/u;
const HIDDEN = /[\p{Mn}\p{Cf}]/gu;
// The line below opening with a peso amount, or being a bare number: "₱150,000 only", "(50K)".
const AMOUNT_FIRST = new RegExp(
  String.raw`^[^\p{L}\p{N}₱]*(?:(?:₱|php|p)${S}*${D}|${D}(?:${D}|[,.])*${S}*(?:k|m|mn|million|thousand)?[^\p{L}\p{N}]*$)`,
  'iu',
);

const SPACE_CHAR = new RegExp(S, 'u');
const NOT_DIGIT = /\P{Nd}/gu;

/**
 * Runs every check on the public part of the document. Always the same four, in
 * the same order: price, contact numbers, commission wording, internal section.
 * Takes a parsed document or a property as the server sent it.
 *
 * For a document nobody has separated that is shown to be checked (D15), pass
 * what Copy would copy (copyTextFor) with `unseparated: true`: the missing
 * separator then asks for a look rather than blocking, and a commission word
 * the flags missed still blocks.
 */
export function runChecks(
  text: Pick<PostingText, 'publicText' | 'hasInternal'> & { readonly unseparated?: boolean | undefined },
): CheckResult[] {
  return [
    checkPrice(text.publicText),
    checkContacts(text.publicText),
    checkCommission(text.publicText),
    // Blocks, rather than warns (D6). Across the real library, 79 of 1,474
    // documents had no marker of any kind, and documents in that state were found
    // to carry owner names, mobile numbers and commission terms. "No marker" does
    // not mean "nothing private in here", it means nobody has separated it yet —
    // so Copy waits for a person. Since D15 such a document can be shown to be
    // checked: then its flagged lines are out of the copy, and this only warns.
    text.hasInternal
      ? { name: 'Internal section hidden', status: 'pass', detail: 'Kept out of the copy' }
      : text.unseparated === true
        ? { name: 'Internal section hidden', status: 'warn', detail: 'No separator. Marked lines are left out.' }
        : {
            name: 'Internal section hidden',
            status: 'fail',
            detail:
              "No separator in the document, so none of this text is confirmed safe to post. Add one above the owner's details.",
          },
  ];
}

function checkPrice(text: string): CheckResult {
  const name = 'Price present';
  const amount = CURRENCY_AMOUNT.exec(text);
  if (amount) return { name, status: 'pass', detail: trim(amount[0]) };

  const line = PRICE_LINE.exec(text);
  return line
    ? { name, status: 'pass', detail: trim(line.groups?.value ?? '') }
    : { name, status: 'warn', detail: 'No price found in the public text' };
}

function checkContacts(text: string): CheckResult {
  const name = 'Contact numbers present';
  // 0917-123-4567 and 0917 123 4567 are one number written two ways.
  const distinct = new Set(Array.from(text.matchAll(CONTACT_NUMBER), (m) => m[0].replace(NOT_DIGIT, ''))).size;
  return distinct > 0
    ? { name, status: 'pass', detail: `${distinct} found` }
    : { name, status: 'warn', detail: 'No contact number found' };
}

function checkCommission(text: string): CheckResult {
  const name = 'No commission wording';
  const { folded, origin } = foldCompatibility(text);
  for (const hit of folded.matchAll(EVERY_COMMISSION_WORDING)) {
    if (isIncludedBrokersFee(folded, hit.index, hit[0])) continue;
    const quoted = text.slice(origin[hit.index], origin[hit.index + hit[0].length]);
    return { name, status: 'fail', detail: `Found "${trim(quoted)}" — remove it before posting` };
  }
  return { name, status: 'pass', detail: 'Clean' };
}

/** True when the wording found at `index` is a broker's fee said to be in the price, and nothing more (BROKERS_FEE). */
function isIncludedBrokersFee(folded: string, index: number, found: string): boolean {
  if (!BROKERS_FEE.test(found) || LINE_BREAK.test(found)) return false;
  const feeEnd = index + found.length;
  const start = lineEdge(folded, index, -1);
  const end = lineEdge(folded, feeEnd, 1);
  if (start === -1 || end === -1) return false;

  let from = index;
  while (from > start && !endsClause(folded, from - 1)) from--;
  let to = feeEnd;
  while (to < end && !CLAUSE_BREAK.test(folded.charAt(to))) to++;
  const before = folded.slice(from, index);
  const after = folded.slice(feeEnd, to);
  const lead = folded.slice(start, from);
  const tail = folded.slice(to, end);
  if (ANOTHER.test(before)) return false;
  const plain =
    (LIST_BEFORE.test(before) && INCLUDED_AFTER.test(after)) || (INCLUDED_BEFORE.test(before) && LIST_AFTER.test(after));
  if (!plain || !LEAD.test(lead) || !REST_AFTER.test(tail)) return false;
  if (FEE_FIGURE.test(folded.slice(start, end))) return false;

  // The lines around it: a figure there is the fee's, and so is who pays it.

  const above = linesBeside(folded, start, -1, NEIGHBOURS);
  const below = linesBeside(folded, end, 1, NEIGHBOURS);
  if (above === null || below === null) return false;
  if (below[0] !== undefined && AMOUNT_FIRST.test(below[0])) return false;
  const heading = above[0];
  if (heading !== undefined && HEADING_END.test(heading) && !PLAIN_HEADING.test(heading)) return false;
  // The nearest heading above, when the fee's line is one of a list under it.
  const listedUnder = (linesBeside(folded, start, -1, HEADINGS) ?? above).find((line) => COLON_END.test(line));
  if (listedUnder !== undefined && WHOSE.test(listedUnder.normalize('NFD').replace(HIDDEN, ''))) return false;
  return !above.some((line) => tellsOnFee(line, -1)) && !below.some((line) => tellsOnFee(line, 1));
}

/** Where the line holding `at` starts (step -1) or ends (step 1), or -1 when that is further than LINE_LIMIT. */
function lineEdge(text: string, at: number, step: -1 | 1): number {
  let i = at;
  for (let n = 0; n <= LINE_LIMIT; n++, i += step) {
    if (step === -1 ? i === 0 || LINE_BREAK.test(text.charAt(i - 1)) : i === text.length || LINE_BREAK.test(text.charAt(i))) return i;
  }
  return -1;
}

/** True when the character at `i` ends a clause: the full stop of "incl." and of "5.5M" do not. */
function endsClause(text: string, i: number): boolean {
  const c = text.charAt(i);
  if (!CLAUSE_BREAK.test(c)) return false;
  if (c !== '.') return true;
  if (INCL.test(text.slice(Math.max(0, i - 8), i))) return false;
  return !(DIGIT.test(text.charAt(i - 1)) && DIGIT.test(text.charAt(i + 1)));
}

/**
 * The nearest NEIGHBOURS lines that hold a letter or a digit, above the line
 * starting at `edge` (step -1) or below the one ending there (step 1), nearest
 * first. Null when they are not all within NEIGHBOUR_LIMIT characters.
 */
function linesBeside(text: string, edge: number, step: -1 | 1, count: number): string[] | null {
  const lines: string[] = [];
  let i = step === 1 ? edge : edge - 1;
  let read = 0;
  while (lines.length < count && i >= 0 && i < text.length) {
    i += step;
    let j = i;
    while (j >= 0 && j < text.length && !LINE_BREAK.test(text.charAt(j))) {
      if (++read > NEIGHBOUR_LIMIT) return null;
      j += step;
    }
    const line = step === 1 ? text.slice(i, j) : text.slice(j + 1, i + 1);
    if (HAS_WORD.test(line)) lines.push(line);
    if (++read > NEIGHBOUR_LIMIT) return null;
    i = j;
  }
  return lines;
}

/** True when a line above (side -1) or below (side 1) the fee's may give the fee's size, who pays it, or that it is not in the price. */
function tellsOnFee(line: string, side: -1 | 1): boolean {
  // "5 per<soft hyphen>cent" and "5 pércent" read as "5 percent".
  const seen = line.normalize('NFD').replace(HIDDEN, '');
  const rest = seen.replace(NOT_THE_FEE, ' ');
  if (FEE_FIGURE.test(rest) || NEIGHBOUR_SAYS.test(rest)) return true;
  const amounts = seen.match(EVERY_MONEY);
  if (amounts === null) return false;
  if (amounts.length > 1) return true;
  return !(PRICE_LINE_START.test(seen) || (side === -1 && BARE_AMOUNT.test(seen)));
}

// "𝗖𝗼𝗺𝗺𝗶𝘀𝘀𝗶𝗼𝗻" and "ｃｏｍｍｉｓｓｉｏｎ" are commission to a reader, so the
// pattern is matched against an NFKC copy, folded one character at a time so
// that every position in it maps back to the original, which is what is quoted.
function foldCompatibility(text: string): { folded: string; origin: number[] } {
  let folded = '';
  const origin: number[] = [];
  let at = 0;
  for (const char of text) {
    const piece = char.normalize('NFKC');
    for (let i = 0; i < piece.length; i++) origin.push(at);
    folded += piece;
    at += char.length;
  }
  origin.push(at);
  return { folded, origin };
}

// .NET's Trim(), by the same whitespace as S. A loop, because /\s+$/ backtracks
// quadratically through a long run of spaces in the middle of a line.
function trim(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && SPACE_CHAR.test(s.charAt(start))) start++;
  while (end > start && SPACE_CHAR.test(s.charAt(end - 1))) end--;
  return s.slice(start, end);
}
