import { describe, expect, it } from 'vitest';
import { runChecks } from './checks';
import { copyTextFor, parsePostingText } from './posting-text';
import type { CheckResult } from './types';

// TestApp.StandardDoc in the C# tests.
const STANDARD_DOC =
  'Category: Lot\nLocation: Tagaytay\n\nFOR SALE: 320 sqm lot\nCool climate.\nPrice: ₱4.2M\n' +
  'Contact: 0917 000 0000 / 0920 000 0000\n\n=== INTERNAL — DO NOT POST ===\nCommission: 3% to agent\nOwner: Mr. Reyes';

// src/PostIt.App/SampleData/Properties/Commercial/Mabini Commercial Space/posting.txt,
// copied so these tests outlive the prototype.
const MABINI_DOC =
  'Category: Commercial\nLocation: Makati\n\n' +
  'FOR LEASE: Ground floor · 120 sqm – Mabini Commercial Space, Makati\n' +
  'High foot traffic along Mabini, suitable for a café or clinic.\nPrice: ₱180K / month\n' +
  'Contact: 0917 000 0000 / 0920 000 0000\n5% commission to referring agents — inquire for details.\n' +
  'Site visits by appointment. Message us to book a schedule.\n\n=== INTERNAL — DO NOT POST ===\n' +
  'Commission: 4% to agent, 1% referral fee\nOwner: Dr. Lim (direct). Net to owner ₱8.2M.\n' +
  'Terms: 20% DP, balance 12 months\nNotes: Title under transfer, ETA 2 weeks.\n';

// The public part of the Mabini sample as the C# prototype cut it, at its INTERNAL
// line: what its check was handed, commission line included.
const MABINI_PUBLIC_AS_THE_CSHARP_CUT_IT =
  'FOR LEASE: Ground floor · 120 sqm – Mabini Commercial Space, Makati\n' +
  'High foot traffic along Mabini, suitable for a café or clinic.\nPrice: ₱180K / month\n' +
  'Contact: 0917 000 0000 / 0920 000 0000\n5% commission to referring agents — inquire for details.\n' +
  'Site visits by appointment. Message us to book a schedule.';

const PRICE = 'Price present';
const CONTACTS = 'Contact numbers present';
const COMMISSION = 'No commission wording';
const INTERNAL = 'Internal section hidden';

function named(checks: CheckResult[], name: string): CheckResult {
  const found = checks.filter((c) => c.name === name);
  expect(found).toHaveLength(1);
  return found[0]!;
}

// End to end: the document is split first, by the same Separators.gs the server uses.
const run = (doc: string): CheckResult[] => runChecks(parsePostingText(doc));
const check = (doc: string, name: string): CheckResult => named(run(doc), name);

// The checks alone, handed public text no splitter has seen: the safety net.
const direct = (publicText: string, name: string): CheckResult =>
  named(runChecks({ publicText, hasInternal: true }), name);

const price = (doc: string): string => check(doc, PRICE).detail;
const contacts = (doc: string): string => check(doc, CONTACTS).detail;
const found = (quoted: string): string => `Found "${quoted}" — remove it before posting`;

describe('runChecks — ported from PrePostCheckerTests', () => {
  it('passes a clean document on all four checks, in order', () => {
    const checks = run(STANDARD_DOC);

    expect(checks.map((c) => c.name)).toEqual([PRICE, CONTACTS, COMMISSION, INTERNAL]);
    expect(checks.map((c) => c.status)).toEqual(['pass', 'pass', 'pass', 'pass']);
    expect(checks.map((c) => c.detail)).toEqual(['₱4.2M', '2 found', 'Clean', 'Kept out of the copy']);
  });

  it('reads the price formats', () => {
    expect(price('Price: ₱180K / month\n')).toBe('₱180K / month');
    expect(price('Selling at PHP 4,200,000, cash only')).toBe('PHP 4,200,000');
    expect(price('Php 3.5 million, negotiable')).toBe('Php 3.5 million');
    expect(price('Now P3.6M!')).toBe('P3.6M');
    expect(price('Price: 4,200,000 negotiable')).toBe('4,200,000 negotiable');

    const missing = check('Price: ask us\nUP 5 floors', PRICE);
    expect(missing.status).toBe('warn');
    expect(missing.detail).toBe('No price found in the public text');
  });

  it('does not count a price in the internal part', () => {
    expect(check('Nice lot\n=== INTERNAL ===\nNet ₱3.9M', PRICE).status).toBe('warn');
  });

  it('counts mobile and landline numbers, each once', () => {
    expect(contacts('Call +63 917 123 4567 or (02) 8123 4567')).toBe('2 found');
    expect(contacts('Text 0917-123-4567 / 0917 123 4567')).toBe('1 found');
    expect(contacts('Viber 09171234567')).toBe('1 found');

    const none = check('Message us on Facebook. Lot 12, 320 sqm.', CONTACTS);
    expect(none.status).toBe('warn');
    expect(none.detail).toBe('No contact number found');
  });

  // The C# handed these lines to the check inside a document. The splitter now
  // cuts some of them out first (see below), so the check is tested on them
  // directly: it is still the net behind the splitter.
  it.each([
    ['5% Commission to referring agents', 'Commission'],
    ['Comm. 5% for brokers', 'Comm. 5%'],
    ['Referral fee available', 'Referral fee'],
    ["Agent's share is generous", "Agent's share"],
    ['Big incentive for buyers', 'incentive'],
    ['Net to owner ₱3.9M', 'Net to owner'],
    ['3% to agents', '3% to agents'],
    ["Finder's fee given", "Finder's fee"],
    ['Cash rebate on signing', 'rebate'],
  ])('fails on commission wording handed to it, and quotes it: %j', (line, quoted) => {
    const result = direct(`FOR SALE\n${line}\n`, COMMISSION);

    expect(result.status).toBe('fail');
    expect(result.detail).toBe(found(quoted));
  });

  it('quotes the first hit', () => {
    expect(direct('Rebate! Also a commission.', COMMISSION).detail).toBe(found('Rebate'));
  });

  it('passes commission wording in the internal part, and words that merely contain it', () => {
    expect(check(STANDARD_DOC, COMMISSION).status).toBe('pass');
    expect(check('Community pool and clubhouse', COMMISSION).status).toBe('pass');
  });

  it('blocks copying when there is no internal marker', () => {
    // Not a warning. A document with no separator has not been checked by anyone,
    // and in the real library those are exactly the ones carrying the owner's
    // mobile number (D6).
    const result = check('FOR SALE\nPrice: ₱1M', INTERNAL);

    expect(result.status).toBe('fail');
    expect(result.detail).toContain('No separator');
  });

  it("keeps the Mabini sample's commission line out of the public text", () => {
    const text = parsePostingText(MABINI_DOC);

    expect(text.publicText.toLowerCase()).not.toContain('commission');
    expect(text.internalText.startsWith('5% commission to referring agents')).toBe(true);
    expect(text.cutAt).toBe('mentions commission');
    // Cutting at the first marker costs the line after it too (D5): a short post
    // can be fixed, a published commission cannot.
    expect(text.publicText).not.toContain('Site visits by appointment');
    expect(runChecks(text).map((c) => `${c.status}: ${c.detail}`)).toEqual([
      'pass: ₱180K / month',
      'pass: 2 found',
      'pass: Clean',
      'pass: Kept out of the copy',
    ]);
  });

  it('would fail the Mabini sample on its commission line, had it reached the check', () => {
    expect(direct(MABINI_PUBLIC_AS_THE_CSHARP_CUT_IT, COMMISSION)).toMatchObject({
      status: 'fail',
      detail: found('commission'),
    });
  });
});

describe('commission wording, end to end', () => {
  // The splitter cuts at any line that mentions commission or the net to owner,
  // so these never reach the check: the cut is the defence, and Cut at says so.
  it.each([
    ['5% Commission to referring agents', 'mentions commission'],
    ['Net to owner ₱3.9M', 'heading: Net to owner ₱3.9M'],
    ['Rebate! Also a commission.', 'mentions commission'],
    // Moved here from the check-alone table below when the splitter learned the
    // plural (Oct 31): its row went red there, as it was written to.
    ['Commissions to referring agents', 'heading: Commissions to referring agents'],
  ])('cuts %j out of the public text before the check sees it', (line, cutAt) => {
    const text = parsePostingText(`FOR SALE\n${line}\nMr. Reyes, 0917 123 4567`);

    expect(text.publicText).toBe('FOR SALE');
    expect(text.cutAt).toBe(cutAt);
    expect(text.internalText).toBe(`${line}\nMr. Reyes, 0917 123 4567`);
    expect(named(runChecks(text), COMMISSION).status).toBe('pass');
  });

  // The splitter does not cut at these, so the check is the only defence: it must
  // fail the document with the wording still in its public text. If the splitter
  // starts cutting one, its row goes red: move it to the table above.
  it.each([
    ['Comm. 5% for brokers', 'Comm. 5%'],
    ['Referral fee available', 'Referral fee'],
    ["Agent's share is generous", "Agent's share"],
    ['Agent’s cut is 2%', 'Agent’s cut'],
    ['Agents fee: ₱50,000', 'Agents fee'],
    ['Big incentive for buyers', 'incentive'],
    ['3% to agents', '3% to agents'],
    ["Finder's fee given", "Finder's fee"],
    ['Finder’s fee given', 'Finder’s fee'],
    ['Cash rebate on signing', 'rebate'],
  ])('leaves %j in the public text, where the check alone fails it', (line, quoted) => {
    const text = parsePostingText(`FOR SALE\n${line}\n=== INTERNAL ===\nMr. Reyes, 0917 123 4567`);

    expect(text.publicText).toBe(`FOR SALE\n${line}`);
    expect(text.cutAt).toBe('heading: === INTERNAL ===');
    expect(named(runChecks(text), COMMISSION)).toMatchObject({ status: 'fail', detail: found(quoted) });
  });

  it('still fails a referral fee split over two lines by NEL, which is a line break now', () => {
    expect(check('FOR SALE\nReferral\x85fee available\n=== INTERNAL ===\nx', COMMISSION).status).toBe('fail');
  });
});

describe('runChecks — beyond the C# tests', () => {
  it('runs on a property as the server sent it', () => {
    const fromServer = { publicText: 'FOR SALE\nPrice: ₱1M\nCall 0917 123 4567', hasInternal: false };
    const checks = runChecks(fromServer);

    expect(checks.map((c) => c.status)).toEqual(['pass', 'pass', 'pass', 'fail']);
    expect(checks[3]?.detail).toBe(
      "No separator in the document, so none of this text is confirmed safe to post. Add one above the owner's details.",
    );
  });

  it('still says why when the server withheld an unseparated document from an intern', () => {
    expect(runChecks({ publicText: '', hasInternal: false }).map((c) => c.status)).toEqual(['warn', 'warn', 'pass', 'fail']);
  });

  it('reads the units in any case, as .NET\'s (?i:…) does, but not "per" or the currency', () => {
    expect(price('P3.6 MILLION')).toBe('P3.6 MILLION');
    expect(price('PHP 2 Thousand')).toBe('PHP 2 Thousand');
    expect(price('₱180k per MO')).toBe('₱180k per MO');
    expect(price('₱180K PER MONTH')).toBe('₱180K');
    // .NET's case-insensitive k also takes the Kelvin sign.
    expect(price('₱180\u{212A}')).toBe('₱180\u{212A}');
    expect(check('Ask php 5', PRICE).status).toBe('warn');
  });

  it('does not take the "mil" of a Filipino "milyon" as a unit', () => {
    expect(price('₱3.5 milyon')).toBe('₱3.5');
  });

  it('quotes commission wording without the spaces the pattern swallowed', () => {
    expect(check('Comm 5 for brokers', COMMISSION).detail).toBe(found('Comm 5'));
  });

  it('ignores a number run into other digits', () => {
    expect(check('Lot 1209171234567', CONTACTS).status).toBe('warn');
  });

  it('counts the same mobile written +63 and 0 as two, as the C# did: it compares digits as written', () => {
    expect(contacts('+63 917 123 4567 / 0917 123 4567')).toBe('2 found');
  });

  // The splitter breaks lines at U+2028, so a "Price:" after one starts a line by
  // the time the check sees it. Handed the raw text, the check reads it as .NET
  // did (below) and does not.
  it('reads a price line begun by U+2028, which the splitter has made a line break', () => {
    expect(price('Call us\u{2028}Price: 4,200,000')).toBe('4,200,000');
  });
});

// Handed the public text directly, so these test the checks' own patterns,
// whatever the splitter in front of them does. Each reads differently under a
// literal translation of the .NET pattern into JS, and each expectation is what
// .NET 8 returned for the same input to the C# they were ported from.
describe("the checks' own patterns read text as .NET does", () => {
  it('end a word at ₱, ’ and other punctuation outside ASCII', () => {
    expect(direct('‘Commission’ negotiable', COMMISSION).detail).toBe(found('Commission'));
    expect(direct('Agent’s share is generous', COMMISSION).detail).toBe(found('Agent’s share'));
    expect(direct('Finder’s fee given', COMMISSION).detail).toBe(found('Finder’s fee'));
    expect(direct('₱4.2M—negotiable', PRICE).detail).toBe('₱4.2M');
  });

  it('do not end a word at an accented letter or a combining mark', () => {
    expect(direct('Commissioné', COMMISSION).status).toBe('pass');
    expect(direct('Rebate\u{301}', COMMISSION).status).toBe('pass');
    expect(direct('P5Mé', PRICE).detail).toBe('P5');
  });

  it('do not read a currency sign at the end of a word, in any script, as a price', () => {
    expect(direct('UP 5 floors', PRICE).status).toBe('warn');
    expect(direct('ÑP 5 floors', PRICE).status).toBe('warn');
  });

  it('read digits in any script, as .NET\'s \\d does', () => {
    expect(direct('₱４.２M', PRICE).detail).toBe('₱４.２M');
    expect(direct('Call (０２) ８１２３ ４５６７', CONTACTS).detail).toBe('1 found');
    expect(direct('Comm. ５% to brokers', COMMISSION).detail).toBe(found('Comm. ５%'));
    // A mobile's leading 0, 9 or 63 is written literally in the pattern, so only ASCII will do.
    expect(direct('Call ０９１７ １２３ ４５６７', CONTACTS).status).toBe('warn');
  });

  it('count U+0085 as a space, as .NET\'s \\s does', () => {
    expect(direct('Referral\x85fee available', COMMISSION).detail).toBe(found('Referral\x85fee'));
  });

  it('end a line only at \\n, for "." and for ^ and $', () => {
    expect(direct('Price:\u{2028}call 0917 123 4567', PRICE).detail).toBe('call 0917 123 4567');
    expect(direct('Call us\u{2028}Price: 4,200,000', PRICE).status).toBe('warn');
  });

  // Beyond .NET: the commission check reads an NFKC copy, so 𝗫 is X there and
  // "commission𝗫" is one word, not commission. The splitter cuts that line anyway.
  it('never take "fancy" text outside the BMP for letters or digits', () => {
    expect(direct('commission𝗫', COMMISSION).status).toBe('pass');
    expect(direct('𝗫₱4.2M', PRICE).detail).toBe('₱4.2M');
    expect(direct('Price ₱𝟰.𝟮𝗠', PRICE).status).toBe('warn');
  });
});

// Wording the C# patterns let through as Clean. The C# is being retired, so the
// check now goes beyond it; each row below is a real shape of the same offer.
describe('commission wording the C# missed', () => {
  it.each([
    ['Will sign with any broker; 3 percent to whoever closes', '3 percent to whoever closes'],
    ['three percent to the closing agent', 'three percent to the closing agent'],
    ['2.5 per cent to the broker', '2.5 per cent to the broker'],
    ['5% to brokers', '5% to brokers'],
    ['3% for brokers who bring a buyer', '3% for brokers'],
    ['2% to co-brokers', '2% to co-brokers'],
    ['3% sharing', '3% sharing'],
    ['Open for co-broke', 'co-broke'],
    ['Co-broker welcome', 'Co-broker'],
    ['cobroke ok', 'cobroke'],
    ["Broker's fee shouldered by seller", "Broker's fee"],
    ['Sharing 50/50 with agents', 'Sharing 50/50'],
    ['50/50 split on closing', '50/50 split'],
    ['Willing to split with brokers', 'split with brokers'],
    ['May komisyon sa ahente', 'komisyon'],
    // Two real listings (Dec 16, 2026).
    ['Selling Price: ₱32,000,000 net to seller (owner pays our 3% from this amount)', 'net to seller'],
    ['💰 Selling Price: ₱3,000,000 NET to Seller', 'NET to Seller'],
    ['₱8.2M net to the owner', 'net to the owner'],
    ['Owner pays our 3% from this amount', 'pays our 3%'],
    ['Owner will pay us 3%', 'pay us 3%'],
    ['Seller is giving us 5%', 'giving us 5%'],
    ['Owner pays our team 3%', 'pays our team 3%'],
    ['Owner gave us one month', 'gave us one month'],
    ['₱30M net-to-seller', 'net-to-seller'],
    ['Net to sellers: ₱30M', 'Net to sellers'],
    ['Seller’s net: ₱30M', 'Seller’s net'],
    ['Seller gives us five percent on closing', 'gives us five percent'],
    ['The lessor is paying us a 2.5 per cent share', 'paying us a 2.5 per cent'],
    ['Comisyon 3%', 'Comisyon'],
    ['𝗖𝗼𝗺𝗺𝗶𝘀𝘀𝗶𝗼𝗻 3%', '𝗖𝗼𝗺𝗺𝗶𝘀𝘀𝗶𝗼𝗻'],
    ['ＣＯＭＭＩＳＳＩＯＮ', 'ＣＯＭＭＩＳＳＩＯＮ'],
    ['𝟯% to agents', '𝟯% to agents'],
  ])('fails on %j, quoting it as written', (line, quoted) => {
    expect(direct(`FOR SALE\n${line}\n`, COMMISSION)).toMatchObject({ status: 'fail', detail: found(quoted) });
  });

  // Shares of other things, and numbers that are not shares, that real listings post.
  it.each([
    '3 percent discount for cash buyers',
    // A price said to be net, or an area, is what listings post.
    '₱25,000,000.00 NET',
    'Price is NET (Buyer will shoulder DOAS, CGT, and all documentation fees)',
    'Monthly Rent: ₱250,000 / month (net of VAT, inclusive of association dues)',
    'Net Usable Area: 313 sqm',
    'Selling Price: ₱150,000,000 (gross; capital gains tax shouldered by the seller)',
    'Seller pays the 6% capital gains tax',
    'Internet to seller’s specification',
    'The developer gives us a 10% discount for spot cash',
    'This unit gives us 7% rental yield per year',
    'The layout gives us 3 bedrooms',
    '10% down payment, balance in 12 months',
    '50/50 sea and city view',
    'Near the broker’s office? No, near the market.',
    '20% DP, 80% bank financing',
    'Brokers and agents welcome to view',
    'Split-level house, 3 bedrooms',
    'Commissioner’s office nearby',
    'Promisory note available',
  ])('passes %j', (line) => {
    expect(direct(`FOR SALE\n${line}\n`, COMMISSION)).toMatchObject({ status: 'pass', detail: 'Clean' });
  });

  it('counts a number written with dots', () => {
    expect(direct('Call 0917.123.4567', CONTACTS).detail).toBe('1 found');
    expect(direct('Call 0917.123.4567 or 0917 123 4567', CONTACTS).detail).toBe('1 found');
    expect(direct('Lot area 1.234.5678', CONTACTS).status).toBe('warn');
  });
});

// V8 compiles a regex after its first use; a pattern it compiles wrongly gives a
// different answer from the second call on. Ask everything twice.
describe('the same answer every time', () => {
  it.each([
    '50/50 split on closing',
    'Sharing 50/50 with agents',
    'Call 0917.123.4567',
    '₱4.2M',
    '3% to agents',
    '(CGT, Doc Stamp, and Broker’s Fee included)',
    'Broker’s fee included\n5% of TCP',
  ])(
    'for %j',
    (text) => {
      const first = runChecks({ publicText: text, hasInternal: true });
      for (let i = 0; i < 3; i++) expect(runChecks({ publicText: text, hasInternal: true })).toEqual(first);
    },
  );
});

describe('runChecks on a document nobody has separated, shown to be checked (D15)', () => {
  const whole = 'FOR SALE: Lot 9\nPrice: PHP 1,200,000\nCall the owner 0918 765 4321';

  it('still blocks when it is not shown: no separator fails', () => {
    expect(runChecks({ publicText: whole, hasInternal: false }).find((c) => c.name === INTERNAL)?.status).toBe('fail');
  });

  it('only warns about the separator when it is, and checks what would be copied', () => {
    const copy = copyTextFor({ publicText: whole, hasInternal: false });
    const checks = runChecks({ publicText: copy, hasInternal: false, unseparated: true });

    expect(checks.map((c) => [c.name, c.status])).toEqual([
      [PRICE, 'pass'],
      [CONTACTS, 'warn'],
      [COMMISSION, 'pass'],
      [INTERNAL, 'warn'],
    ]);
    expect(checks[3]!.detail).toBe('No separator. Marked lines are left out.');
  });

  it('still fails on commission wording the flags missed', () => {
    const copy = copyTextFor({ publicText: `${whole}\nRebate for agents.`, hasInternal: false });
    expect(copy).toContain('Rebate');
    expect(runChecks({ publicText: copy, hasInternal: false, unseparated: true }).find((c) => c.name === COMMISSION)).toMatchObject({
      status: 'fail',
      detail: 'Found "Rebate" — remove it before posting',
    });
  });
});

// A broker's fee the price already covers is a selling point. Three listings
// were blocked for saying so (Dec 16, 2026); the first three rows are theirs.
describe("a broker's fee said to be in the price", () => {
  it.each([
    '(CGT, Doc Stamp, and Broker’s Fee included)',
    "Inclusions: Inclusive of CGT and Broker's Fees",
    'Selling Price: ₱21,000,000 (Inclusive of all government taxes, fees & broker’s fee | Cash Term Only)',
    'broker fee included',
    'Brokers fee is already included',
    'Price includes transfer taxes and broker’s fee',
    'Including CGT, DST and brokers’ fees',
    'Incl. CGT and broker’s fee',
    'ＢＲＯＫＥＲ’Ｓ ＦＥＥ ＩＮＣＬＵＤＥＤ',
    '✅ Broker’s fee included',
    '**Broker’s fee included in the price**',
    'Price is inclusive of CGT and broker’s fee',
    'Inclusive of CGT + broker’s fee',
    'SELLING PRICE: ₱5,000,000 (broker’s fee included)',
    // The line below is its own subject, not the fee.
    'Inclusive of CGT and broker’s fee\n20% down payment, balance in 12 months',
    'Broker’s fee included\n2 months deposit, 1 month advance',
    'Rates exclusive of 12% VAT\nBroker’s fee included',
    'Broker’s fee included\n2 bedrooms',
    // The price in the clause, the fee first in the list, an emoji bullet.
    'TCP: ₱5,000,000 inclusive of taxes and broker’s fee',
    'Price: ₱5.5M, broker’s fee included',
    'Inclusive of broker’s fee, CGT and DST',
    '💰 Selling Price: ₱21,000,000\n(Inclusive of CGT and broker’s fee)',
  ])('passes %j', (line) => {
    expect(direct(`FOR SALE\n${line}\nLot 12`, COMMISSION)).toMatchObject({ status: 'pass', detail: 'Clean' });
  });

  it.each([
    // The fee itself, as a share or as months of rent.
    ['Inclusive of 3% broker’s fee', 'broker’s fee'],
    ['Broker’s fee of 5% included', 'Broker’s fee'],
    ['5% broker’s fee included', 'broker’s fee'],
    ['Three percent broker’s fee, included', 'broker’s fee'],
    ['Inclusive of 1 month broker’s fee', 'broker’s fee'],
    ['Broker’s fee included (one month)', 'Broker’s fee'],
    ['Inclusive of half-month broker’s fee', 'broker’s fee'],
    ['Broker’s fee ₱50,000 included', 'Broker’s fee'],
    ['Inclusive of ₱50,000 broker’s fee', 'broker’s fee'],
    // The fee's size, however it is written and wherever it sits (the reviewers' wordings, Dec 16, 2026).
    ['Broker’s fee included: ₱50,000', 'Broker’s fee'],
    ['Broker’s fee included (₱50,000)', 'Broker’s fee'],
    ['Broker’s fee included | 50K', 'Broker’s fee'],
    ['₱50,000 broker’s fee included', 'broker’s fee'],
    ['Broker’s fee of fifty thousand pesos included', 'Broker’s fee'],
    ['Inclusive of broker’s fee worth 150k', 'broker’s fee'],
    ['Broker’s fee included: five (5) percent', 'Broker’s fee'],
    ['Broker’s fee included (3 pct)', 'Broker’s fee'],
    ['Broker’s fee included. Tres porsyento', 'Broker’s fee'],
    ['Broker’s fee included, one (1) month rent', 'Broker’s fee'],
    ['Broker’s fee included (one (1) month)', 'Broker’s fee'],
    ['Broker’s fee included (isang buwan)', 'Broker’s fee'],
    ['Broker’s fee included. Equivalent to monthly rent', 'Broker’s fee'],
    ['Broker’s fee included\n(5% of selling price)', 'Broker’s fee'],
    ['Broker’s fee included\n\n5% of TCP, payable upon closing', 'Broker’s fee'],
    ['Broker’s fee included\n(one month’s rent, for a 1-year lease)', 'Broker’s fee'],
    ['Broker’s fee included\n₱150,000 only', 'Broker’s fee'],
    ['Broker’s fee included\n(150K)', 'Broker’s fee'],
    ['PF: 5%\nBroker’s fee included', 'Broker’s fee'],
    // Anything else said in the clause, or about it on the line.
    ['Broker’s fee shouldered by seller, CGT included', 'Broker’s fee'],
    ['Parking included, broker’s fee applies', 'broker’s fee'],
    ['Parking included – broker’s fee applies', 'broker’s fee'],
    ['Price includes CGT, buyer pays broker’s fee', 'broker’s fee'],
    ['Inclusive of taxes, broker’s fee to be shouldered by buyer', 'broker’s fee'],
    ['Broker’s fee on top, VAT included', 'Broker’s fee'],
    ['Inclusive of CGT, without broker’s fee', 'broker’s fee'],
    ['Non-inclusive of broker’s fee', 'broker’s fee'],
    ['Broker’s fee hindi included', 'Broker’s fee'],
    ['❌ Broker’s fee included', 'Broker’s fee'],
    ['+ Broker’s fee included', 'Broker’s fee'],
    ['For buyer’s account: inclusive of CGT and broker’s fee', 'broker’s fee'],
    ['(Not) inclusive of broker’s fee', 'broker’s fee'],
    ['Agent’s/broker’s fee included', 'broker’s fee'],
    ['Professional fee and broker’s fee included', 'broker’s fee'],
    ['Broker’s fee included, sub-agents welcome', 'Broker’s fee'],
    ['Broker’s\nfee included', 'Broker’s\nfee'],
    ['Inclusive of dues\u2028Broker’s fee', 'Broker’s fee'],
    [`${'Corner lot, '.repeat(30)}broker’s fee included`, 'broker’s fee'],
    // Not in the price.
    ['Broker’s fee not included', 'Broker’s fee'],
    ["Broker's fee isn't included", "Broker's fee"],
    ['Broker’s fee isn’t included', 'Broker’s fee'],
    ['Not inclusive of broker’s fee', 'broker’s fee'],
    ['Price is not yet inclusive of CGT and broker’s fee', 'broker’s fee'],
    ['Not incl. broker’s fee', 'broker’s fee'],
    ['No broker’s fee included', 'broker’s fee'],
    ['Broker’s fee is never included', 'Broker’s fee'],
    ['Exclusive of broker’s fee', 'broker’s fee'],
    ['Broker’s fee', 'Broker’s fee'],
    ['Broker’s fee: ask us', 'Broker’s fee'],
    ["Broker's fee shouldered by seller", "Broker's fee"],
    // The word that includes is in another clause, or on another line.
    ['Parking included. Broker’s fee applies', 'Broker’s fee'],
    ['Included: parking; broker’s fee to follow', 'broker’s fee'],
    ['Broker’s fee: see below. Parking included', 'Broker’s fee'],
    ['Broker’s fee\nincluded in the price', 'Broker’s fee'],
    ['Inclusive of CGT\nBroker’s fee', 'Broker’s fee'],
    // Only a fee, and only the broker's.
    ['Broker’s share included', 'Broker’s share'],
    ['Broker’s cut included', 'Broker’s cut'],
    ['Agent’s fee included', 'Agent’s fee'],
    ['Referral fee included', 'Referral fee'],
    ['Finder’s fee included', 'Finder’s fee'],
    ['Inclusive of commission', 'commission'],
  ])('still fails on %j', (line, quoted) => {
    expect(direct(`FOR SALE\n${line}\nLot 12`, COMMISSION)).toMatchObject({ status: 'fail', detail: found(quoted) });
  });

  // The second review (Dec 16, 2026): what got past the first allow-list.
  it.each([
    // A figure beside a word that is not its subject, on the line above or below.
    'Broker’s fee included\n3% plus VAT',
    'Broker’s fee included\nequivalent to 1 month deposit',
    'Broker’s fee included\n(3%, due upon reservation)',
    'Rate: 5% plus VAT\nBroker’s fee included in the price',
    'Broker’s fee included\n1 buwang upa',
    'Broker’s fee included\n4 weeks of rent',
    'Broker’s fee included\n5 porsiyento',
    // Two lines away, or past a long gap.
    'Broker’s fee included\nLot 12\n5% of TCP',
    `Broker’s fee included\n${' '.repeat(2500)}\n5% of TCP`,
    // An amount on the line below, or a fee's amount above.
    'Broker’s fee included\nPF: ₱150,000',
    'Broker’s fee included\n150,000 pesos',
    'Broker’s fee included\n150K only',
    'Fee: ₱150,000\nBroker’s fee included',
    // Who pays it, or that it is not in the price, on the same line.
    'All taxes and fees c/o buyer (including broker’s fee)',
    'Broker’s fee included (sagot ng seller)',
    'Broker’s fee included. Charged to the buyer.',
    'Broker’s fee included; buyer settles it directly with the broker',
    'Broker’s fee included ❌',
    'Broker’s fee included: none',
    'Broker’s fee included (limang porsiyento)',
    'Broker’s fee included | shared with the buyer’s broker',
    'Gross ₱21M / Net ₱20M (broker’s fee included)',
    'PF 5% | Broker’s fee included',
    '1 month: broker’s fee included',
    'Broker’s fee included ₱50,000',
    'Broker’s fee included, ₱50,000',
    'Inclusive of CGT and broker’s fee ₱50,000',
    'Broker’s fee included. Fifty thousand pesos',
    'Broker’s fee included (two weeks)',
    'Broker’s fee included in the buyer’s closing costs',
    'Broker’s fee included in the professional fee',
    'Inclusive of the other broker’s fee',
    // The same, on a line above or below, or in the heading it is listed under.
    'Buyer pays all transfer expenses\n(including broker’s fee)',
    'The price is not\ninclusive of broker’s fee',
    'BUYER’S ACCOUNT\nInclusive of CGT, DST and broker’s fee',
    'Buyer’s account:\nTransfer tax\nRegistration fee\nDocumentary stamps\nInclusive of broker’s fee',
    'Broker’s fee included\nPayable by the buyer on top of the price',
  ])('still fails on %j', (text) => {
    const check = direct(`FOR SALE\n${text}\nLot 12`, COMMISSION);
    expect(check?.status).toBe('fail');
    expect(check?.detail).toMatch(/broker’s fee/i);
  });

  // The three listings as they are written, with the lines around the fee.
  it.each([
    "Unit Details:\nParking: Included (4th floor parking)\nSelling Price: ₱14,500,000 (GROSS)\nInclusions: Inclusive of CGT and Broker's Fees\nPayment Term: Cash Basis Only\n\nLocation Highlights:",
    "Property Type: Residential Condominium\nSelling Price: ₱21,000,000 (Inclusive of all government taxes, fees & broker’s fee | Cash Term Only)\n\nProperty Details:\n2 Bedrooms",
    "Selling Price: ₱960,000\n\nInclusions:\nComplete legal documents\nFree transfer of title\n(CGT, Doc Stamp, and Broker’s Fee included)\nCemented road with canal lining\nElectricity and water line source available",
  ])('passes the real listing %#', (text) => {
    expect(direct(text, COMMISSION)).toMatchObject({ status: 'pass', detail: 'Clean' });
  });

  it('fails on other commission wording in the same text, wherever it is', () => {
    expect(direct('Broker’s fee included\n3% to agents', COMMISSION).detail).toBe(found('Broker’s fee'));
    expect(direct('Broker’s fee included\nLot 12\n3% to agents', COMMISSION).detail).toBe(found('Broker’s fee'));
    expect(direct('Broker’s fee included\nLot 12\nCorner lot\n3% to agents', COMMISSION).detail).toBe(found('3% to agents'));
    expect(direct('Broker’s fee included, commission on top', COMMISSION).detail).toBe(found('Broker’s fee'));
    // "On top" on the next line may be about the fee, so the fee is what it names; further down, the commission is.
    expect(direct('Broker’s fee included\nCommission on top', COMMISSION).detail).toBe(found('Broker’s fee'));
    expect(direct('Broker’s fee included\nLot 12\nCorner lot\nCommission on top', COMMISSION).detail).toBe(found('Commission'));
    expect(direct('Broker’s fee included\nAsk about commission', COMMISSION).detail).toBe(found('commission'));
    expect(direct('Co-broker’s fee included', COMMISSION).detail).toBe(found('Co-broker'));
    expect(direct('Inclusive of broker’s fee. Broker’s fee: 3%', COMMISSION).detail).toBe(found('broker’s fee'));
    expect(direct('Inclusive of broker’s fee\nBroker’s fee: ask', COMMISSION).detail).toBe(found('Broker’s fee'));
  });
});
