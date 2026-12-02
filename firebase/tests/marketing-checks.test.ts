import { describe, expect, it } from "vitest";
import {
  Broken,
  CAPTION_SYSTEM,
  captionMessage,
  captionSystem,
  checkCaption,
  checkQuote,
  firstLineOf,
  jsonOf,
  PROPERTY_TYPES,
  QUOTE_SYSTEM,
  quoteMessage,
  quoteSystem,
  requestOf,
} from "../functions/src/marketing-prompt.ts";

// The checks on marketingWords' requests and on Claude's words, without the emulator (marketing.test.ts calls the
// function itself).

const QUOTE = {
  topic: "Next address",
  headline: "Every listing is someone’s *next address.*",
  sub: "Post it like it matters. To someone, it does.",
  emoji: "🏡",
};

const ASKED = { kind: "caption", style: "story", headline: "Less searching. *More living.*", sub: "We do the looking.", emoji: "🔑" } as const;

const STORY =
  "Less searching. More living. 🔑\n\nFinding the right place shouldn't take over your weekends.\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #HomeSearch #RealEstatePH";

const refusalOf = (data: unknown) => {
  try {
    requestOf(data);
  } catch (err) {
    return { code: (err as { code: string }).code, message: (err as Error).message };
  }
  throw new Error("The request wasn't refused.");
};

describe("the request", () => {
  it("takes a quote, with or without headlines to avoid", () => {
    expect(requestOf({ kind: "quote" })).toEqual({ kind: "quote", avoid: [] });
    expect(requestOf({ kind: "quote", avoid: [" Less  searching. ", "", "Home"] })).toEqual({ kind: "quote", avoid: ["Less searching.", "Home"] });
  });

  it("takes a caption, its fields tidied", () => {
    expect(requestOf({ ...ASKED, sub: "  We do the\nlooking. " })).toEqual({ ...ASKED, sub: "We do the looking." });
  });

  it.each([
    [null, "Ask for a quote or a caption."],
    [{ kind: "poster" }, "Ask for a quote or a caption."],
    [{ kind: "quote", avoid: [1] }, "The headlines to avoid must be a list of text."],
    [{ kind: "quote", avoid: Array.from({ length: 61 }, () => "a") }, "There are too many headlines to avoid."],
    [{ kind: "quote", avoid: ["a".repeat(121)] }, "A headline to avoid is too long."],
    [{ ...ASKED, style: "STORY" }, "Pick a caption style: story, short or list."],
    [{ ...ASKED, sub: undefined }, "A caption needs the quote's headline, the line under it and its emoji."],
    [{ ...ASKED, emoji: "🔑".repeat(17) }, "This quote is too long for a caption."],
    [{ ...ASKED, headline: "Open *24/7.*" }, "Take the numbers out of the headline first."],
  ])("refuses %j", (data, message) => {
    expect(refusalOf(data)).toEqual({ code: "invalid-argument", message });
  });

  it.each(PROPERTY_TYPES)("takes a quote and a caption about a %s, for a showcase", (about) => {
    expect(requestOf({ kind: "quote", about })).toStrictEqual({ kind: "quote", avoid: [], about });
    expect(requestOf({ ...ASKED, about })).toStrictEqual({ ...ASKED, about });
  });

  it("leaves about out of a Company request, null as no about", () => {
    expect(requestOf({ kind: "quote" })).toStrictEqual({ kind: "quote", avoid: [] });
    expect(requestOf({ kind: "quote", about: null })).toStrictEqual({ kind: "quote", avoid: [] });
    expect(requestOf(ASKED)).toStrictEqual(ASKED);
  });

  it.each([["villa"], ["Warehouse"], [""], [3], [["office"]], [{ about: "office" }]])("refuses about %j, on a quote or a caption", (about) => {
    const message = "Pick a property type: warehouse, office, commercial, condo or virtual office.";
    expect(refusalOf({ kind: "quote", about })).toEqual({ code: "invalid-argument", message });
    expect(refusalOf({ ...ASKED, about })).toEqual({ code: "invalid-argument", message });
  });

  it("allows 60 headlines to avoid, each up to 120 characters", () => {
    expect(requestOf({ kind: "quote", avoid: Array.from({ length: 60 }, () => "a".repeat(120)) })).toMatchObject({ kind: "quote" });
  });
});

describe("what Claude is told", () => {
  it("lists the headlines in use, or none", () => {
    expect(quoteMessage([])).toBe("Write a new quote.");
    expect(quoteMessage(["A", "B"])).toBe("<in-use>\n- A\n- B\n</in-use>\n\nWrite a new quote.");
  });

  it("gives the caption's first line, without the stars", () => {
    expect(firstLineOf("Less searching. *More living.*", "🔑")).toBe("Less searching. More living. 🔑");
    expect(captionMessage({ ...ASKED, style: "short" })).toContain("first line: Less searching. More living. 🔑 (then one more sentence on the same line)");
  });

  it("has the rules and asks for JSON", () => {
    for (const system of [QUOTE_SYSTEM, CAPTION_SYSTEM]) {
      expect(system).toContain("No numbers or digits of any kind");
      expect(system).toContain('No promises such as "guaranteed"');
      expect(system).toContain("Never mention commission");
      expect(system).toContain("Reply with JSON only");
    }
    expect(CAPTION_SYSTEM).toContain("Message us or email realty@alphapremiergroup.com.");
    expect(QUOTE_SYSTEM).not.toMatch(/\$\{/);
  });

  it("tells a Company post nothing of a showcase", () => {
    expect(quoteSystem()).toBe(QUOTE_SYSTEM);
    expect(captionSystem()).toBe(CAPTION_SYSTEM);
    for (const system of [QUOTE_SYSTEM, CAPTION_SYSTEM]) expect(system).not.toContain("Property showcase");
    expect(captionMessage(ASKED)).not.toContain("showcasing");
  });

  it.each([
    ["warehouse", "Warehouse", "#Warehouse"],
    ["office", "Office space", "#OfficeSpace"],
    ["commercial", "Commercial space", "#CommercialSpace"],
    ["condo", "Condo / house and lot", "#HouseAndLot"],
    ["virtual", "Virtual office", "#VirtualOffice"],
  ] as const)("tells Claude a showcase is about a %s, with the rules kept", (about, name, tag) => {
    const quote = quoteSystem(about);
    const caption = captionSystem(about);
    for (const system of [quote, caption]) {
      expect(system).toContain(`Property showcase post about one kind of property: ${name}`);
      expect(system).toContain("no place or city names, no sizes and no prices");
      expect(system).toContain("No numbers or digits of any kind");
      expect(system).toContain("Reply with JSON only");
      expect(system).not.toMatch(/\$\{|undefined/);
    }
    expect(quote).toContain("exactly one starred part");
    expect(quote).toContain(`fitting ${name}`);
    expect(caption).toContain(`always including #AlphaPremierRealty and one hashtag for the kind of property, such as`);
    expect(caption).toContain(tag);
    expect(caption).toContain("Message us or email realty@alphapremiergroup.com.");
    expect(quoteMessage([], about)).toBe(`Write a new quote showcasing: ${name}.`);
    expect(quoteMessage(["A"], about)).toBe(`<in-use>\n- A\n</in-use>\n\nWrite a new quote showcasing: ${name}.`);
    expect(captionMessage({ ...ASKED, about })).toContain(`style: story\nshowcasing: ${name}\nfirst line:`);
  });

  it("gives a showcase topic that passes the checks", () => {
    for (const about of PROPERTY_TYPES) {
      const topic = /For example: (.+)\n- emoji/.exec(quoteSystem(about))?.[1] ?? "";
      expect(() => checkQuote({ ...QUOTE, topic }, [])).not.toThrow();
    }
  });
});

describe("Claude's reply", () => {
  it("is read as JSON, a stray fence tolerated", () => {
    expect(jsonOf('{"text":"Hi"}')).toEqual({ text: "Hi" });
    expect(jsonOf('```json\n{"text":"Hi"}\n```')).toEqual({ text: "Hi" });
    expect(jsonOf("Hi")).toBeNull();
    expect(jsonOf("[1]")).toBeNull();
    expect(jsonOf("{nope}")).toBeNull();
  });

  it("passes a good quote, trimmed", () => {
    expect(checkQuote({ ...QUOTE, topic: " Next address " }, [])).toEqual(QUOTE);
    expect(checkQuote({ topic: "Living", headline: "Less searching. *More living.*", sub: "We do the looking.", emoji: "🇵🇭" }, [])).toMatchObject({
      emoji: "🇵🇭",
    });
  });

  it.each([
    ["missing", null],
    ["a digit", { ...QUOTE, sub: "Since 2010." }],
    ["two gold parts", { ...QUOTE, headline: "*Every* listing is someone’s *next address.*" }],
    ["an unclosed star", { ...QUOTE, headline: "Every listing is someone’s *next address." }],
    ["a gold part over 18 characters", { ...QUOTE, headline: "Every listing is *someone’s next address.*" }],
    ["a gold part of four words", { ...QUOTE, headline: "Every listing *is a new home.*" }],
    ["nine words", { ...QUOTE, headline: "Every single listing we post is someone’s *next address.*" }],
    ["a sub over 60 characters", { ...QUOTE, sub: "x".repeat(61) }],
    ["a star in the sub", { ...QUOTE, sub: "Post it like it *matters.*" }],
    ["a three-word topic", { ...QUOTE, topic: "The next address" }],
    ["a topic over 16 characters", { ...QUOTE, topic: "Neighbourhoodness" }],
    ["two emoji", { ...QUOTE, emoji: "🏡🏡" }],
    ["text for an emoji", { ...QUOTE, emoji: "🏡 home" }],
    ["a line break", { ...QUOTE, sub: "Post it.\nIt matters." }],
    ["styled letters", { ...QUOTE, topic: "𝑁𝑒𝑥𝑡 address" }],
    ["a promise", { ...QUOTE, sub: "Guaranteed to sell." }],
  ])("refuses a quote with %s", (_, reply) => {
    expect(() => checkQuote(reply, [])).toThrow(Broken);
  });

  it("passes the limits exactly", () => {
    expect(() => checkQuote({ ...QUOTE, sub: "x".repeat(60), topic: "Sixteen letters!" }, [])).not.toThrow();
    expect(() => checkQuote({ ...QUOTE, headline: "One two three four five six *seven eight*" }, [])).not.toThrow();
  });

  it("refuses a headline in use", () => {
    expect(() => checkQuote(QUOTE, ["Every listing is someone's next address"])).toThrow("headline repeats one in use");
    expect(() => checkQuote(QUOTE, ["Every listing is someone’s *new address.*"])).not.toThrow();
  });

  it("passes a good caption of each style", () => {
    expect(checkCaption({ text: STORY }, ASKED)).toBe(STORY);
    const short = "Less searching. More living. 🔑 We do the looking.\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #Home #RealEstatePH #Condos #Offices";
    expect(checkCaption({ text: short }, { ...ASKED, style: "short" })).toBe(short);
    const list = "Less searching. More living. 🔑\n\nWe help you find:\n🏢 Office spaces\n🏠 House and lots\n✅ Warehouses\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #Home #RealEstatePH";
    expect(checkCaption({ text: list }, { ...ASKED, style: "list" })).toBe(list);
  });

  it("tidies line endings and spare blank lines", () => {
    const messy = STORY.replace(/\n/g, "\r\n").replace("\r\n\r\nMessage", "\r\n\r\n\r\nMessage").replace(".com.", ".com.  ");
    expect(checkCaption({ text: messy }, ASKED)).toBe(STORY);
  });

  it.each([
    ["no email", STORY.replace("Message us or email realty@alphapremiergroup.com.", "Message us.")],
    ["the email mid-line", STORY.replace("realty@alphapremiergroup.com.", "realty@alphapremiergroup.com. Thanks!")],
    ["a digit", STORY.replace("weekends", "7 weekends")],
    ["another first line", STORY.replace("Less searching. More living. 🔑", "Less searching. More living.")],
    ["no brand hashtag", STORY.replace("#AlphaPremierRealty ", "")],
    ["six hashtags", `${STORY} #A #B #C`],
    ["a hashtag line glued on", STORY.replace("\n\n#Alpha", "\n#Alpha")],
    ["a word among the hashtags", STORY.replace("#HomeSearch", "HomeSearch")],
    ["commission talk", STORY.replace("weekends", "commission")],
  ])("refuses a story caption with %s", (_, text) => {
    expect(() => checkCaption({ text }, ASKED)).toThrow(Broken);
  });

  it("holds a showcase caption to the same rules, the type's hashtag asked for but not required", () => {
    const warehouse = { ...ASKED, about: "warehouse" } as const;
    const tagged = STORY.replace("#HomeSearch", "#Warehouse");
    expect(checkCaption({ text: tagged }, warehouse)).toBe(tagged);
    expect(checkCaption({ text: STORY }, warehouse)).toBe(STORY);
    expect(() => checkCaption({ text: tagged.replace("#AlphaPremierRealty ", "") }, warehouse)).toThrow(Broken);
    expect(() => checkCaption({ text: tagged.replace("weekends", "5,000 sqm") }, warehouse)).toThrow("caption has a digit");
  });

  it("refuses a short caption with nothing after the emoji", () => {
    expect(() => checkCaption({ text: STORY }, { ...ASKED, style: "short" })).toThrow("caption doesn't open with the headline and emoji");
  });
});
