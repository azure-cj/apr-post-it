import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { manilaDates } from "../functions/src/limits.ts";
import { MODEL } from "../functions/src/prompt.ts";
import { admin, call, db, makeAccount, refusal, resetEmulator, signIn } from "./emulator.ts";
import { startFakeClaude, type FakeClaude } from "./fake-claude.ts";

// New words for Marketing › Company through Keystone's server and within the hub's limits, recorded under the job "marketing".
// Claude's words are checked before the app sees them: a reply that breaks a rule is refused, but still paid for.

const QUOTE = {
  topic: "Next address",
  headline: "Every listing is someone’s *next address.*",
  sub: "Post it like it matters. To someone, it does.",
  emoji: "🏡",
};

const ASKED = { headline: "Less searching. *More living.*", sub: "We do the looking for you.", emoji: "🔑" };

const CAPTIONS = {
  story:
    "Less searching. More living. 🔑\n\nFinding the right place shouldn't take over your weekends. Tell us what you need, and we do the looking.\n\nReady when you are. Message us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #HomeSearch #RealEstatePH",
  short:
    "Less searching. More living. 🔑 Tell us what you need and we'll do the looking.\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #RealEstatePH #HomeSearch",
  list:
    "Less searching. More living. 🔑\n\nWhat we can help you find:\n🏢 Office spaces\n🏠 House and lots\n🏙️ Condos\n✅ Viewings at your pace\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #RealEstatePH #PropertyPH",
} as const;

const CAME_OUT_WRONG = { code: "functions/failed-precondition", message: "Claude's words came out wrong. Try again." };

let claude: FakeClaude;
let cj = "";
let token = "";
let dates = manilaDates();

const monthDoc = () => db().doc(`claudeUsage/${dates.month}`);
const dayDoc = (uid = cj) => monthDoc().collection("days").doc(`${dates.day}_${uid}`);
const ask = <T = unknown>(data: unknown, as: string | null = token) => call<T>("marketingWords", data, as);
const quote = (avoid?: string[], as: string | null = token) => ask<typeof QUOTE>(avoid ? { kind: "quote", avoid } : { kind: "quote" }, as);
const caption = (style: string) => ask<{ text: string }>({ kind: "caption", style, ...ASKED });

/** The stand-in's next reply: `value` as Claude's JSON. */
const replies = (value: unknown) => {
  claude.answer.text = JSON.stringify(value);
};

beforeAll(async () => {
  claude = await startFakeClaude();
});

afterAll(async () => {
  await claude.close();
});

beforeEach(async () => {
  claude.reset();
  await resetEmulator();
  cj = await makeAccount("cj", "agent", "CJ Aureo");
  token = await signIn("cj");
  dates = manilaDates();
  replies(QUOTE);
});

describe("who may ask", () => {
  it("refuses a signed-out caller", async () => {
    expect(await refusal(quote(undefined, null))).toEqual({
      code: "functions/unauthenticated",
      message: "Sign in to write new words.",
    });
    expect(claude.received).toHaveLength(0);
  });

  it.each([["scanner"], [null]])("refuses an account whose role is %s", async (role) => {
    await makeAccount("someone", role);
    expect(await refusal(quote(undefined, await signIn("someone")))).toEqual({
      code: "functions/permission-denied",
      message: "Writing new words is for agents and admins.",
    });
    expect(claude.received).toHaveLength(0);
  });

  it("refuses an account turned off after signing in", async () => {
    await getAuth(admin()).updateUser(cj, { disabled: true });
    expect(await refusal(quote())).toEqual({ code: "functions/unauthenticated", message: "This sign-in has ended. Sign in again." });
    expect(claude.received).toHaveLength(0);
  });
});

describe("the request", () => {
  it.each([
    ["no kind", {}, "Ask for a quote or a caption."],
    ["another kind", { kind: "listing" }, "Ask for a quote or a caption."],
    ["avoid that isn't a list", { kind: "quote", avoid: "Less searching." }, "The headlines to avoid must be a list of text."],
    ["avoid with a number in it", { kind: "quote", avoid: ["fine", 7] }, "The headlines to avoid must be a list of text."],
    ["too many to avoid", { kind: "quote", avoid: Array.from({ length: 61 }, (_, i) => `Headline ${i}`) }, "There are too many headlines to avoid."],
    ["one to avoid too long", { kind: "quote", avoid: ["x".repeat(121)] }, "A headline to avoid is too long."],
    ["no style", { kind: "caption", ...ASKED }, "Pick a caption style: story, short or list."],
    ["another style", { kind: "caption", style: "poem", ...ASKED }, "Pick a caption style: story, short or list."],
    ["no headline", { kind: "caption", style: "story", sub: ASKED.sub, emoji: ASKED.emoji }, "A caption needs the quote's headline, the line under it and its emoji."],
    ["no emoji", { kind: "caption", style: "story", headline: ASKED.headline, sub: ASKED.sub, emoji: " " }, "A caption needs the quote's headline, the line under it and its emoji."],
    ["a headline too long", { kind: "caption", style: "story", ...ASKED, headline: "y".repeat(121) }, "This quote is too long for a caption."],
    ["a headline with a number", { kind: "caption", style: "story", ...ASKED, headline: "Open *7 days.*" }, "Take the numbers out of the headline first."],
    ["a quote about another type", { kind: "quote", about: "villa" }, "Pick a property type: warehouse, office, commercial, condo or virtual office."],
    ["a caption about a type that isn't text", { kind: "caption", style: "story", ...ASKED, about: 2 }, "Pick a property type: warehouse, office, commercial, condo or virtual office."],
  ])("refuses %s, and never asks Claude", async (_, data, message) => {
    expect(await refusal(ask(data))).toEqual({ code: "functions/invalid-argument", message });
    expect(claude.received).toHaveLength(0);
    expect((await monthDoc().get()).exists).toBe(false);
  });
});

describe("a quote", () => {
  it("asks Haiku for JSON, signed in, and returns the quote", async () => {
    expect(await quote()).toEqual(QUOTE);
    expect(claude.received).toHaveLength(1);
    const [request] = claude.received;
    expect(request).toMatchObject({ path: "/v1/messages", apiKey: "stand-in-key-not-a-real-one" });
    expect(request?.body).toMatchObject({
      model: MODEL,
      output_config: { effort: "low", format: { type: "json_schema", schema: { required: ["topic", "headline", "sub", "emoji"] } } },
      messages: [{ role: "user", content: "Write a new quote." }],
    });
    expect(String(request?.body["system"])).toContain("exactly one starred part");
  });

  it("tells Claude the headlines in use", async () => {
    await quote(["Less searching. *More living.*", "  ", "Home starts *here.*"]);
    expect(claude.received[0]?.body["messages"]).toEqual([
      {
        role: "user",
        content: "<in-use>\n- Less searching. *More living.*\n- Home starts *here.*\n</in-use>\n\nWrite a new quote.",
      },
    ]);
  });

  it("trims what Claude wrote", async () => {
    replies({ ...QUOTE, topic: "  Next address ", sub: ` ${QUOTE.sub}\n` });
    expect(await quote()).toEqual(QUOTE);
  });

  it.each([
    ["a year", { ...QUOTE, sub: "Helping owners since 2010." }],
    ["two gold parts", { ...QUOTE, headline: "*Every* listing is someone’s *next address.*" }],
    ["no gold part", { ...QUOTE, headline: "Every listing is someone’s next address." }],
    ["a gold part too long", { ...QUOTE, headline: "Every listing is *someone’s next address.*" }],
    ["a headline too long", { ...QUOTE, headline: "Every single listing we post is someone’s *next address.*" }],
    ["a line under it too long", { ...QUOTE, sub: "Post it like it matters, because to someone out there it really does." }],
    ["a topic too long", { ...QUOTE, topic: "Someone's next address" }],
    ["two emoji", { ...QUOTE, emoji: "🏡🔑" }],
    ["a word for an emoji", { ...QUOTE, emoji: "home" }],
    ["a missing field", { topic: QUOTE.topic, headline: QUOTE.headline, sub: QUOTE.sub }],
    ["a promise", { ...QUOTE, sub: "A guaranteed match for every buyer." }],
    ["styled letters", { ...QUOTE, sub: "Post it like it 𝗺𝗮𝘁𝘁𝗲𝗿𝘀." }],
  ])("refuses a quote with %s, and records what it cost", async (_, reply) => {
    replies(reply);
    expect(await refusal(quote())).toEqual(CAME_OUT_WRONG);
    expect(claude.received).toHaveLength(1);
    expect((await monthDoc().get()).get("jobs")).toEqual({ marketing: { calls: 1, costUsd: 0.0002 } });
  });

  it("refuses a headline already in use, whatever its stars, case and punctuation", async () => {
    expect(await refusal(quote(["*Every listing* is someone's NEXT address"]))).toEqual(CAME_OUT_WRONG);
    expect((await dayDoc().get()).get("calls")).toBe(1);
  });

  it("refuses a reply that isn't JSON, and records it", async () => {
    claude.answer.text = "Every listing is someone’s next address.";
    expect(await refusal(quote())).toEqual(CAME_OUT_WRONG);
    expect((await dayDoc().get()).get("calls")).toBe(1);
  });
});

describe("a caption", () => {
  it.each(Object.entries(CAPTIONS))("writes a %s caption for the quote", async (style, text) => {
    replies({ text });
    expect(await caption(style)).toEqual({ text });
    const [request] = claude.received;
    expect(request?.body).toMatchObject({
      model: MODEL,
      output_config: { effort: "low", format: { type: "json_schema", schema: { required: ["text"] } } },
    });
    const content = String((request?.body["messages"] as { content: string }[])[0]?.content);
    expect(content).toContain(`style: ${style}`);
    expect(content).toContain("first line: Less searching. More living. 🔑");
    expect(String(request?.body["system"])).toContain("Message us or email realty@alphapremiergroup.com.");
  });

  it("accepts straight quotes for curly ones, and tidies line endings", async () => {
    replies({ text: "Home is who's there. 🏠 We help you find the place for them.\r\n\r\nMessage us or email realty@alphapremiergroup.com.\r\n\r\n#AlphaPremierRealty #Home #RealEstatePH" });
    expect(await ask({ kind: "caption", style: "short", headline: "Home is *who’s there.*", sub: "x", emoji: "🏠" })).toEqual({
      text: "Home is who's there. 🏠 We help you find the place for them.\n\nMessage us or email realty@alphapremiergroup.com.\n\n#AlphaPremierRealty #Home #RealEstatePH",
    });
  });

  it.each([
    ["no email", CAPTIONS.story.replace("Message us or email realty@alphapremiergroup.com.", "Message us today.")],
    ["a phone number", CAPTIONS.story.replace("Ready when you are.", "Call 0927 555 5803.")],
    ["another first line", CAPTIONS.story.replace("Less searching. More living. 🔑", "Less searching, more living 🔑")],
    ["the stars kept", CAPTIONS.story.replace("Less searching. More living.", "Less searching. *More living.*")],
    ["no brand hashtag", CAPTIONS.story.replace("#AlphaPremierRealty", "#AlphaPremier")],
    ["a number in a hashtag", CAPTIONS.story.replace("#RealEstatePH", "#RealEstate2026")],
    ["too few hashtags", CAPTIONS.story.replace(" #HomeSearch #RealEstatePH", "")],
    ["commission talk", CAPTIONS.story.replace("Ready when you are.", "No commission for buyers.")],
  ])("refuses a caption with %s, and records what it cost", async (_, text) => {
    replies({ text });
    expect(await refusal(caption("story"))).toEqual(CAME_OUT_WRONG);
    expect((await monthDoc().get()).get("jobs")).toEqual({ marketing: { calls: 1, costUsd: 0.0002 } });
  });

  it("refuses a short caption that stops at the emoji", async () => {
    replies({ text: CAPTIONS.story.replace(/\n\nFinding[^\n]+/, "") });
    expect(await refusal(caption("short"))).toEqual(CAME_OUT_WRONG);
  });
});

describe("a Property showcase post", () => {
  it("tells Claude a Company post is about the brand, and nothing of a showcase", async () => {
    await quote();
    replies({ text: CAPTIONS.story });
    await caption("story");
    for (const request of claude.received) {
      expect(String(request.body["system"])).not.toContain("Property showcase");
      expect(JSON.stringify(request.body["messages"])).not.toContain("showcasing");
    }
  });

  it("asks for a quote about the type, and checks it the same way", async () => {
    replies({ ...QUOTE, topic: "Growing room", headline: "Room to store. *Room to grow.*", sub: "Warehouses for businesses on the move.", emoji: "📦" });
    expect(await ask({ kind: "quote", about: "warehouse", avoid: ["Home starts *here.*"] })).toMatchObject({ topic: "Growing room", emoji: "📦" });
    const [request] = claude.received;
    expect(String(request?.body["system"])).toContain("Property showcase post about one kind of property: Warehouse");
    expect(String(request?.body["system"])).toContain("exactly one starred part");
    expect(request?.body["messages"]).toEqual([
      { role: "user", content: "<in-use>\n- Home starts *here.*\n</in-use>\n\nWrite a new quote showcasing: Warehouse." },
    ]);
    expect((await monthDoc().get()).get("jobs")).toEqual({ marketing: { calls: 1, costUsd: 0.0002 } });
  });

  it("refuses a showcase quote with a number in it, and records what it cost", async () => {
    replies({ ...QUOTE, sub: "Offices from fifty to 500 square meters." });
    expect(await refusal(ask({ kind: "quote", about: "office" }))).toEqual(CAME_OUT_WRONG);
    expect((await monthDoc().get()).get("jobs")).toEqual({ marketing: { calls: 1, costUsd: 0.0002 } });
  });

  it("asks for a caption about the type, with its hashtag", async () => {
    const text = CAPTIONS.story.replace("#HomeSearch", "#VirtualOffice");
    replies({ text });
    expect(await ask({ kind: "caption", style: "story", about: "virtual", ...ASKED })).toEqual({ text });
    const [request] = claude.received;
    const system = String(request?.body["system"]);
    expect(system).toContain("Property showcase post about one kind of property: Virtual office");
    expect(system).toContain("#VirtualOffice");
    expect(system).toContain("Message us or email realty@alphapremiergroup.com.");
    expect(String((request?.body["messages"] as { content: string }[])[0]?.content)).toContain("showcasing: Virtual office");
    expect((await monthDoc().get()).get("jobs")).toEqual({ marketing: { calls: 1, costUsd: 0.0002 } });
  });

  it("refuses a showcase caption without the brand hashtag", async () => {
    replies({ text: CAPTIONS.story.replace("#AlphaPremierRealty", "#CommercialSpace") });
    expect(await refusal(ask({ kind: "caption", style: "story", about: "commercial", ...ASKED }))).toEqual(CAME_OUT_WRONG);
  });
});

describe("the hub's limits", () => {
  it("refuses while Claude is switched off, and never asks it", async () => {
    await db().doc("config/claude").set({ on: false });
    expect(await refusal(quote())).toEqual({ code: "functions/failed-precondition", message: "Claude is switched off for now." });
    expect(claude.received).toHaveLength(0);
  });

  it("refuses a person whose day is used up, counting their rewords and the hub's jobs", async () => {
    await dayDoc().set({ uid: cj, day: dates.day, calls: 12, costUsd: 5 });
    expect(await refusal(caption("story"))).toEqual({
      code: "functions/resource-exhausted",
      message: "You've used today's $5 of Claude. Claude is back tomorrow.",
    });
    expect(claude.received).toHaveLength(0);
  });

  it("refuses everyone once the month's budget is used up", async () => {
    await monthDoc().set({ month: dates.month, calls: 900, costUsd: 50 });
    expect(await refusal(quote())).toEqual({ code: "functions/resource-exhausted", message: "This month's Claude budget is used up." });
    expect(claude.received).toHaveLength(0);
  });
});

describe("what it costs", () => {
  it("is recorded once, under marketing, with the right cost", async () => {
    await quote();
    // claude-haiku-5-5: $0.1 in and $0.5 out per million tokens; 1,000 in and 200 out.
    const cost = (1000 * 0.1 + 200 * 0.5) / 1_000_000;
    expect((await monthDoc().get()).data()).toEqual({
      month: dates.month,
      calls: 1,
      costUsd: cost,
      inputTokens: 1000,
      outputTokens: 200,
      jobs: { marketing: { calls: 1, costUsd: cost } },
      people: { [cj]: { name: "CJ Aureo", calls: 1, costUsd: cost } },
    });
    expect((await dayDoc().get()).data()).toEqual({ uid: cj, day: dates.day, calls: 1, costUsd: cost });
  });

  it("sits beside the rewords in the same month and day", async () => {
    claude.answer.text = "A reworded post.";
    await call("paraphrase", { text: "FOR SALE: lot in Verdant Hills" }, token);
    replies(QUOTE);
    await quote();
    const month = (await monthDoc().get()).data()!;
    expect(month["calls"]).toBe(2);
    expect(month["jobs"]).toEqual({ paraphrase: { calls: 1, costUsd: 0.0002 }, marketing: { calls: 1, costUsd: 0.0002 } });
    expect((await dayDoc().get()).get("calls")).toBe(2);
  });

  it("isn't recorded when Claude refuses", async () => {
    claude.answer.stopReason = "refusal";
    expect(await refusal(quote())).toEqual({
      code: "functions/failed-precondition",
      message: "Claude wouldn't write these words. Try again, or write your own.",
    });
    expect((await monthDoc().get()).exists).toBe(false);
    expect((await dayDoc().get()).exists).toBe(false);
  });

  it("is recorded but refused when the words run out of room", async () => {
    claude.answer.stopReason = "max_tokens";
    expect(await refusal(quote())).toEqual({
      code: "functions/failed-precondition",
      message: "Claude's words came out too long. Try again.",
    });
    expect((await monthDoc().get()).get("calls")).toBe(1);
  });

  it("isn't recorded when the call fails", async () => {
    claude.answer.status = 500;
    expect(await refusal(quote())).toEqual({ code: "functions/unavailable", message: "Claude didn't answer. Try again." });
    expect((await monthDoc().get()).exists).toBe(false);
  });
});
