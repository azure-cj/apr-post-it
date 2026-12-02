import "./setup.js";
import { logger } from "firebase-functions";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/https";
import { askClaude, caller, CLAUDE_API_KEY, record, replyText, withinLimits, type Words } from "./claude.js";
import { MAX_TEXT, postMessage, rewordOf, SYSTEM } from "./prompt.js";

// Rewording a post (AID-129): Post-It's first use of Claude. It uses the Listing Hub's key and counts against the hub's
// limits: config/claude says whether Claude is on and how much a person and the month may spend, and each call is
// added to claudeUsage under the job "paraphrase", next to the hub's own jobs.

const JOB = "paraphrase";

const WORDS: Words = {
  task: "a reword",
  signIn: "Sign in to reword a post.",
  notAllowed: "Rewording is for agents and admins.",
  busy: "Claude is busy. Try again in a minute, or post the original.",
  notSetUp: "Claude isn't set up right. Tell the owner, and post the original for now.",
  noAnswer: "Claude didn't answer. Try again, or post the original.",
};

// invoker "public": Cloud Run lets the call in, and caller() then holds it to a signed-in agent or admin. Without
// it, Cloud Run turns the app away before this code runs, with no CORS headers, and the app sees "internal [0]".
export const paraphrase = onCall({ secrets: [CLAUDE_API_KEY], timeoutSeconds: 120, invoker: "public" }, async (request) => {
  const who = await caller(request, WORDS);
  const text = textOf(request);

  // The limits first: nothing is asked of Claude, or spent, past them.
  const usage = await withinLimits(who.uid);

  const message = await askClaude(
    {
      max_tokens: 16000,
      // A reword needs little thought, and thinking is billed as output. The app checks any per-sqm rate it works out.
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: postMessage(text) }],
    },
    WORDS,
  );

  // Refused by Claude: not recorded, and the person posts the original.
  if (message.stop_reason === "refusal") {
    logger.warn("Claude refused a reword", { uid: who.uid, category: message.stop_details?.category ?? null });
    throw new HttpsError("failed-precondition", "Claude wouldn't reword this post. Post the original.");
  }

  await record(JOB, who, usage, message);

  // Answered and paid for, so recorded above, but not usable.
  if (message.stop_reason === "max_tokens") {
    throw new HttpsError("failed-precondition", "The reword came out too long. Post the original.");
  }
  const reword = rewordOf(replyText(message));
  if (!reword) throw new HttpsError("internal", "Claude's reword came back empty. Try again, or post the original.");
  return { text: reword };
});

function textOf(request: CallableRequest): string {
  const data: unknown = request.data;
  const text = typeof data === "object" && data !== null ? (data as Record<string, unknown>)["text"] : undefined;
  if (typeof text !== "string" || !text.trim()) throw new HttpsError("invalid-argument", "There's no text to reword.");
  if (text.length > MAX_TEXT) throw new HttpsError("invalid-argument", "This post is too long to reword.");
  return text.trim();
}
