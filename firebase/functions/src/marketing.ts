import "./setup.js";
import { logger } from "firebase-functions";
import { HttpsError, onCall } from "firebase-functions/https";
import { askClaude, caller, CLAUDE_API_KEY, record, replyText, withinLimits, type Words } from "./claude.js";
import {
  Broken,
  CAPTION_FORMAT,
  captionMessage,
  captionSystem,
  checkCaption,
  checkQuote,
  jsonOf,
  QUOTE_FORMAT,
  quoteMessage,
  quoteSystem,
  requestOf,
} from "./marketing-prompt.js";

// New words for Marketing › Company: a fresh quote for a brand poster, or a Facebook caption for one; with `about`, the
// same for a Property showcase post about one kind of property. Same key, same
// limits and same record as paraphrase, under the job "marketing". Claude's words are checked here before the app sees
// them (marketing-prompt.ts), so a poster never shows a number, a missing email or a second gold part.

const JOB = "marketing";

const WORDS: Words = {
  task: "marketing words",
  signIn: "Sign in to write new words.",
  notAllowed: "Writing new words is for agents and admins.",
  busy: "Claude is busy. Try again in a minute.",
  notSetUp: "Claude isn't set up right. Tell the owner.",
  noAnswer: "Claude didn't answer. Try again.",
};

/** Shown when Claude's words break a rule: they were paid for, but the person only needs to ask again. */
const CAME_OUT_WRONG = "Claude's words came out wrong. Try again.";

// invoker "public", as paraphrase: Cloud Run lets the call in, and caller() holds it to a signed-in agent or admin.
export const marketingWords = onCall({ secrets: [CLAUDE_API_KEY], timeoutSeconds: 120, invoker: "public" }, async (request) => {
  const who = await caller(request, WORDS);
  const asked = requestOf(request.data);

  // The limits first: nothing is asked of Claude, or spent, past them.
  const usage = await withinLimits(who.uid);

  const message = await askClaude(
    {
      // A quote is a few words and a caption a few short lines; low effort keeps the thinking, billed as output, short.
      // The cap only stops a runaway reply, which is recorded and refused below.
      max_tokens: 4000,
      output_config: { effort: "low", format: asked.kind === "quote" ? QUOTE_FORMAT : CAPTION_FORMAT },
      system: asked.kind === "quote" ? quoteSystem(asked.about) : captionSystem(asked.about),
      messages: [{ role: "user", content: asked.kind === "quote" ? quoteMessage(asked.avoid, asked.about) : captionMessage(asked) }],
    },
    WORDS,
  );

  // Refused by Claude: not recorded, as a refused reword isn't.
  if (message.stop_reason === "refusal") {
    logger.warn("Claude refused marketing words", { uid: who.uid, kind: asked.kind, category: message.stop_details?.category ?? null });
    throw new HttpsError("failed-precondition", "Claude wouldn't write these words. Try again, or write your own.");
  }

  await record(JOB, who, usage, message);

  // Answered and paid for, so recorded above, but not usable.
  if (message.stop_reason === "max_tokens") {
    throw new HttpsError("failed-precondition", "Claude's words came out too long. Try again.");
  }
  const reply = jsonOf(replyText(message));
  try {
    return asked.kind === "quote" ? checkQuote(reply, asked.avoid) : { text: checkCaption(reply, asked) };
  } catch (err) {
    if (!(err instanceof Broken)) throw err;
    logger.warn("Claude's marketing words broke a rule", { uid: who.uid, kind: asked.kind, about: asked.about ?? null, rule: err.message });
    throw new HttpsError("failed-precondition", CAME_OUT_WRONG);
  }
});
