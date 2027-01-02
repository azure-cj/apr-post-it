/**
 * Where a listing's postable text ends. THE ONE PLACE this is decided.
 *
 * Used unchanged by:
 *   - BuildDirectory.gs, writing the directory sheet
 *   - Code.gs, re-reading a document live when a property is opened
 *   - the desktop app, which links this file at build time
 *
 * Pure JavaScript with no Apps Script services, so it runs in all three. Never
 * copy this logic. A second copy that drifts is exactly how owner details
 * reached interns once already: the directory had the full rules and the live
 * re-read still had an older list that missed 93% of the library (D13).
 *
 * The documents do not agree on one separator. Across 1,474 listings: '---' in
 * 1,079, '__' in 124, '===' in 93, a bar of box-drawing characters in 45, and a
 * bare heading such as '1 MONTH STANDARD COMMISSION' in 54. So every known
 * marker is checked and the text is cut at whichever comes first (D5).
 */

/**
 * Splits a document into what may be posted and what may not.
 *
 * Returns { posting, internal, found, cutAt }. When nothing is found the whole
 * document is in `posting` and `found` is false: nobody has separated it yet,
 * so none of it is confirmed safe (D6).
 */
function splitAtSeparator_(text) {
  // NEL, LINE SEPARATOR and PARAGRAPH SEPARATOR are line breaks too. JS's \s
  // does not include NEL, so a marker on a line begun by one would slip past.
  var raw = String(text == null ? '' : text).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n');
  var lines = raw.split('\n');

  for (var i = 0; i < lines.length; i++) {
    var kind = markerKind_(lines[i]);
    if (!kind) continue;

    // A divider or a bare label ("=== INTERNAL ===", "[Do not post]") carries
    // nothing, so the private part starts after it. A line that says something
    // ("1 MONTH STANDARD COMMISSION", "Owner Name: Cruz") is private content a
    // manager should still see.
    var skipMarkerLine = isDividerKind_(kind) || isBareLabel_(lines[i]);
    return {
      posting: lines.slice(0, i).join('\n').trim(),
      internal: lines.slice(skipMarkerLine ? i + 1 : i).join('\n').trim(),
      found: true,
      cutAt: kind,
    };
  }

  // Underscores running into the text rather than sitting on their own line.
  var inline = raw.search(/_{2,}/);
  if (inline !== -1) {
    return {
      posting: raw.slice(0, inline).trim(),
      internal: raw.slice(inline).replace(/^_+/, '').trim(),
      found: true,
      cutAt: 'inline __',
    };
  }
  return { posting: raw.trim(), internal: '', found: false, cutAt: '' };
}

/**
 * The separator to add to a document that has none: what the app's Copy
 * separator button copies (AID-176). '---', which 1,079 of the 1,474 documents
 * already use. On a line of its own it is a divider, so the text is cut there.
 */
function standardSeparator_() {
  return '---';
}

/**
 * True when a marker line is only a label: once its decoration and the marker
 * words are taken away, nothing is left. "agent's" is listed before "agents?",
 * or "agents?" takes the "Agent" and leaves "'s" behind. "Commission" and "owner" are not
 * among those words, so a line naming the commission or the owner is never
 * treated as a bare label.
 */
function isBareLabel_(line) {
  var rest = String(line == null ? '' : line)
    .replace(/\b(internal|notes?|only|for|use|agent['\u2019]s|agents?|do|not|post|posting)\b/gi, '')
    .replace(/[^A-Za-z0-9]+/g, '');
  return rest === '';
}

/**
 * The four divider kinds. A heading's kind is 'heading: ' plus its own text,
 * which can itself end in "line" ("Owner hotline", "Commission: 3% online"),
 * so the kinds are listed rather than matched on a pattern.
 */
function isDividerKind_(kind) {
  return kind === '__ line' || kind === 'bar line' || kind === 'equals line' || kind === '--- line';
}

/**
 * The lines of a document nobody has separated that may hold the owner's or
 * the broker's details: 0-based indexes into its lines, split as
 * splitAtSeparator_ splits them (D15).
 *
 * Such a document is shown to an intern with a warning, and these lines are
 * marked on screen and left out of what Copy copies. A line is flagged when
 * markerKind_ calls it anything, when it carries a Philippine mobile or
 * landline number, or when it mentions an owner or a commission. Listing copy
 * such as "Owner financing available" is not flagged. Flagging a line too many
 * costs the intern one line of the post; missing one publishes it.
 *
 * Two lines every post carries are not flagged: Alpha Premier's own contact
 * line (isAgencyContactLine_) and the disclaimer "Property's availability is
 * upon owner's confirmation" (isDisclaimerLine_). In December they were 27 of
 * the 58 lines flagged across the library, and a post went out without its
 * contact line. Each is left alone only when the line is nothing else: a line
 * that holds any other word or digit is judged as it always was.
 */
function flaggedLines_(text) {
  var raw = String(text == null ? '' : text).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n');
  var lines = raw.split('\n');
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    if (isFlaggedLine_(lines[i])) out.push(i);
  }
  return out;
}

/**
 * Alpha Premier's own mobile numbers, the ten digits from the 9 on. They are
 * in every post, so they are nobody's private number. The Virtual Office's
 * offer (offer.ts) prints the same three.
 */
var AGENCY_MOBILES_ = ['9275555803', '9158889482', '9212174555'];

/** True when one line may hold an owner's or a broker's details (flaggedLines_). */
function isFlaggedLine_(line) {
  var s = String(line == null ? '' : line);
  if (!s.trim()) return false;
  if (markerKind_(s)) return true;
  if (isAgencyContactLine_(s) || isDisclaimerLine_(s)) return false;
  // Mobiles: 0917 123 4567, +63 917 123 4567, 0917-123-4567, 0917.123.4567.
  if (/(?:\+\s?63|\b63|\b0)\s?9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/.test(s)) return true;
  // Landlines: (02) 8123 4567, 02 8123 4567, +63 2 8123 4567, (049) 123 4567.
  if (/\(\s?0?\d{1,3}\s?\)\s?\d{3,4}[\s.-]?\d{4}(?!\d)/.test(s)) return true;
  if (/(?:\+\s?63\s?|\b0)\d{1,3}[\s.-]\d{3,4}[\s.-]?\d{4}(?!\d)/.test(s)) return true;
  // The owner, by name or role: "Owner: Juan", "c/o owner", "owner's".
  if (/\bowner(?:['\u2019]?s)?\b(?![-\s]+(occupied|financ|managed))/i.test(s)) return true;
  // The broker's terms, however they are spelled.
  if (/\b(commissions?|[ck]omis[iy]on|comm\.?\s*\d|net\s+to\s+(the\s+)?(owner|seller)|net\s+price)\b/i.test(s)) return true;
  return false;
}

/**
 * True when a line is Alpha Premier's own numbers and, at most, the words that
 * introduce them: "For inquiries and viewing contact: 0927 555 5803 | 0915 888 9482". Any
 * other word, digit or '@' on the line (a name, a second number in any form,
 * an email) and it is not, so the line is flagged for its number as before.
 * The agency's numbers are also read with brackets: "(0927) 555-5803".
 */
function isAgencyContactLine_(line) {
  var taken = 0;
  var rest = String(line).normalize('NFKC').replace(/(?:\+\s?63|\b63|\b0)\s?\(?9\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g, function (number) {
    if (AGENCY_MOBILES_.indexOf(number.replace(/\D/g, '').slice(-10)) === -1) return number;
    taken++;
    return ' ';
  });
  if (!taken) return false;
  rest = rest.replace(/\b(?:for|inquire|inquiry|inquiries|and|or|viewing|viewings|contact|call|text|message|us|at|today|now|please|mobile|viber|whatsapp|alpha|premier|realty|site|appointments?|numbers?|nos?|tel|phone|more|details)\b/gi, ' ');
  // Letters drawn as symbols (squared, circled, flags, braille) spell a name too.
  return !/[\p{L}\p{N}@\u{1F100}-\u{1F1FF}\u{2800}-\u{28FF}]/u.test(rest);
}

/** True when a line is the standard disclaimer and nothing else. */
function isDisclaimerLine_(line) {
  // One character class after the label, so a long run of spaces is read once.
  return /^[^\p{L}\p{N}\u{1F100}-\u{1F1FF}\u{2800}-\u{28FF}]*(?:(?:disclaimer|note)[^\p{L}\p{N}\u{1F100}-\u{1F1FF}\u{2800}-\u{28FF}]*)?(?:the\s+)?(?:property(?:['\u2019\u2018\u02BC`]?s)?\s+)?availability\s+is\s+(?:upon|subject\s+to)\s+(?:the\s+)?owner['\u2019\u2018\u02BC`]?s?['\u2019\u2018\u02BC`]?\s+confirmation[^\p{L}\p{N}\u{1F100}-\u{1F1FF}\u{2800}-\u{28FF}]*$/iu
    .test(String(line).normalize('NFKC'));
}

/** What kind of marker a line is, or '' when it is ordinary text. */
function markerKind_(line) {
  var s = String(line == null ? '' : line);

  // Divider lines. A label beginning '=' would be a formula to Sheets (D7), so
  // the equals case is named in words.
  if (/^\s*_{2,}\s*$/.test(s))                    return '__ line';
  if (/^\s*[\u2500-\u257F]{3,}\s*$/.test(s))      return 'bar line';
  if (/^\s*[=~]{3,}\s*$/.test(s))                 return 'equals line';
  if (/^\s*[-\u2013\u2014]{3,}\s*$/.test(s))      return '--- line';

  // A broker-only heading. Any decoration may come first, emoji bullets
  // included (a pin emoji, then "Owner: Juan"). The words are the union of what the
  // real library uses and what the C# prototype recognised. Listing copy that
  // merely starts with one of them is let through: "Internal area: 120 sqm",
  // "Owner financing available" and "Owner-occupied" are things to post.
  if (/^[^A-Za-z0-9]*(owner(?![-\s]+(occupied|financ|managed))|internal(?!\s+(area|floor|size|space|dimensions?|measurements?))|for\s+internal(\s+use)?|commissions?|net\s+to\s+owner|net\s+price|for\s+agents?(\s+only)?|agent['\u2019]?s?\s+notes?|do\s+not\s+post|not\s+for\s+posting)\b/i
        .test(s)) {
    return 'heading: ' + s.trim().replace(/\s+/g, ' ').slice(0, 40);
  }
  // "1 MONTH STANDARD COMMISSION" and friends: a short all-caps line naming it.
  if (/^[^a-z]{0,60}\b(COMMISSIONS?|NET TO OWNER|OWNER['\u2019]?S? (DETAILS|INFO))\b/.test(s.trim())) {
    return 'heading: ' + s.trim().replace(/\s+/g, ' ').slice(0, 40);
  }

  // Broker terms do not always sit under a heading. "Sale: 3-5% Commission"
  // begins with "Sale", so matching only the start of a line let 21 through.
  // Anywhere in the line counts: cutting a line too early is recoverable, and
  // publishing the owner's terms is not.
  if (/\b(commissions?|net\s+to\s+owner|net\s+price)\b/i.test(s)) return 'mentions commission';

  // Google Docs types a curly apostrophe by default, so "owner's" is matched
  // either way.
  if (/\bowner['\u2019]?s?\s*(name|contact|number|mobile|viber)\b/i.test(s)) return 'mentions the owner';

  // "Call the owner at 0917 123 4567" names no name, contact or number, but a
  // line that mentions the owner and carries a mobile number is the owner's.
  if (/\bowner\b(?![-\s]+(occupied|financ|managed))/i.test(s) &&
      /(?:\+?63|\b0)9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/.test(s)) {
    return 'mentions the owner';
  }
  return '';
}
