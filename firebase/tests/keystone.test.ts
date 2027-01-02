import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { askClaude, type Words } from "../functions/src/claude.ts";

// How Post-It asks Claude on live (D53), which the emulator's tests can't show: there it signs in with a made-up word.
// Here the functions' own code runs as it does on live, with Google's address and Keystone's server stood in for.

const KEYSTONE = "https://asia-southeast1-apg-keystone.cloudfunctions.net/claudeForSystems";
const METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";
/** What Keystone's server passes on to Claude; anything else it refuses (apg-keystone, apps/server/src/relay.ts). */
const PASSED_ON = ["model", "max_tokens", "messages", "system", "output_config", "thinking", "cache_control", "fallbacks"];

const WORDS: Words = { task: "a reword", signIn: "Sign in.", notAllowed: "Not allowed.", busy: "Claude is busy.", notSetUp: "Claude isn't set up.", noAnswer: "No answer." };
const ASK = { max_tokens: 2000, system: "Reword the post.", output_config: { effort: "low" as const }, messages: [{ role: "user" as const, content: "FOR SALE: 320 sqm lot" }] };
const ANSWER = { id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "A lot for sale." }], usage: { input_tokens: 1, output_tokens: 1 } };

interface Heard {
  url: string;
  headers: Headers;
  body: string;
}

/** Stands in for the network: Google's token, then Keystone's answer. */
function network(status = 200, body: unknown = ANSWER, token: Response = new Response("google-token\n")) {
  const heard: Heard[] = [];
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    heard.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body ?? "") });
    if (String(url).startsWith(METADATA)) return token;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-should-retry": "false" } });
  });
  return heard;
}

beforeAll(() => {
  // As deployed: not the emulator, and the address from functions/.env.
  vi.stubEnv("FUNCTIONS_EMULATOR", "");
  vi.stubEnv("CLAUDE_URL", /^CLAUDE_URL=(.*)$/m.exec(readFileSync(new URL("../functions/.env", import.meta.url), "utf8"))?.[1]);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => vi.unstubAllEnvs());

describe("asking Claude through Keystone's server", () => {
  it("signs in with a Google token made for Keystone's address alone, and holds no key", async () => {
    const heard = network();
    expect((await askClaude(ASK, WORDS)).content).toEqual([{ type: "text", text: "A lot for sale." }]);
    expect(heard.map((h) => h.url)).toEqual([`${METADATA}?format=full&audience=${encodeURIComponent(KEYSTONE)}`, `${KEYSTONE}/v1/messages`]);
    expect(heard[0]?.headers.get("metadata-flavor")).toBe("Google");
    expect(heard[1]?.headers.get("authorization")).toBe("Bearer google-token");
    expect(heard[1]?.headers.get("x-api-key")).toBeNull();
  });

  it("sends only what Keystone passes on", async () => {
    const heard = network();
    await askClaude(ASK, WORDS);
    const body = JSON.parse(heard[1]?.body ?? "{}") as Record<string, unknown>;
    expect(body).toMatchObject({ model: "claude-haiku-5-5", system: "Reword the post." });
    expect(Object.keys(body).filter((name) => !PASSED_ON.includes(name))).toEqual([]);
  });

  it.each([
    [401, "authentication_error", "Claude isn't set up."],
    [403, "permission_error", "Claude isn't set up."],
    [429, "rate_limit_error", "Claude is busy."],
    [502, "api_error", "No answer."],
  ])("says so when Keystone answers %i", async (status, type, sentence) => {
    network(status, { type: "error", error: { type, message: "Refused." } });
    await expect(askClaude(ASK, WORDS)).rejects.toMatchObject({ message: sentence });
  });

  it("asks nobody when Google gives no token", async () => {
    const heard = network(200, ANSWER, new Response("", { status: 404 }));
    await expect(askClaude(ASK, WORDS)).rejects.toMatchObject({ message: "No answer." });
    expect(heard.some((h) => h.url.startsWith(KEYSTONE))).toBe(false);
  });
});
