import "./setup.js";
import Anthropic from "@anthropic-ai/sdk";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { HttpsError, type CallableRequest } from "firebase-functions/https";
import { defineString } from "firebase-functions/params";
import { costOf, limitsOf, manilaDates, refusalOf, spentIn } from "./limits.js";
import { MODEL } from "./prompt.js";

// What every Post-It function that asks Claude shares: who may call, the hub's limits before the call, the call itself,
// and the record of what it cost. Each function brings its own words for the person, so a refusal names what they
// were doing.

/**
 * Where Claude is asked: Keystone's server on live (functions/.env), which adds the company's key (D50); the stand-in on
 * port 8799 in the emulator (functions/.env.local).
 */
const CLAUDE_URL = defineString("CLAUDE_URL");

/** Google's own address inside a function: it makes a token that says which service account the function runs as. */
const IDENTITY = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";

/** In the emulator, which has no service account. The stand-in takes any word. */
const STAND_IN_SIGN_IN = "stand-in-key-not-a-real-one";

/**
 * What Post-It signs in to Keystone's server with, in place of a key (D50): a Google token, made for that address alone
 * and good for an hour at most. Google keeps it until it's nearly run out, so it's asked for on each call.
 */
async function signInToKeystone(): Promise<string> {
  if (process.env["FUNCTIONS_EMULATOR"] === "true") return STAND_IN_SIGN_IN;
  const reply = await fetch(`${IDENTITY}?format=full&audience=${encodeURIComponent(CLAUDE_URL.value())}`, {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!reply.ok) throw new Error(`Google gave no token for Keystone's server (${reply.status}).`);
  return (await reply.text()).trim();
}

/** The roles that use Post-It: an agent is an intern there, an admin or owner an admin (D18). */
const POST_IT_ROLES: readonly string[] = ["owner", "admin", "agent"];

const db = () => getFirestore();

/** A function's own words, shown to the person as they are, and its name for a call in the logs. */
export interface Words {
  /** In the logs: "a reword". */
  readonly task: string;
  /** Not signed in. */
  readonly signIn: string;
  /** Signed in, but not as an agent or admin. */
  readonly notAllowed: string;
  /** Claude rate-limited the call. */
  readonly busy: string;
  /** Keystone's server, or Claude, turned Post-It away. */
  readonly notSetUp: string;
  /** Claude failed the call. */
  readonly noAnswer: string;
}

/** The signed-in agent or admin making a call. */
export interface Caller {
  readonly uid: string;
  readonly email: string;
}

/**
 * The signed-in agent or admin making the call. Firebase is asked about the account now, not only the sign-in's copy
 * of it: a sign-in lasts an hour, so an account turned off, signed out everywhere or stripped of its role on the hub's
 * People screen is stopped at once, as the hub's requireCurrentRole does (D30).
 */
export async function caller(request: CallableRequest, words: Words): Promise<Caller> {
  const auth = request.auth;
  if (!auth) throw new HttpsError("unauthenticated", words.signIn);
  if (!isPostItRole(auth.token["role"])) throw new HttpsError("permission-denied", words.notAllowed);
  const user = await getAuth().getUser(auth.uid).catch(() => null);
  const validSince = user?.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) : 0;
  if (!user || user.disabled || auth.token.auth_time * 1000 < validSince) {
    throw new HttpsError("unauthenticated", "This sign-in has ended. Sign in again.");
  }
  if (!isPostItRole(user.customClaims?.["role"])) throw new HttpsError("permission-denied", words.notAllowed);
  return { uid: auth.uid, email: typeof auth.token.email === "string" ? auth.token.email : "" };
}

function isPostItRole(role: unknown): boolean {
  return typeof role === "string" && POST_IT_ROLES.includes(role);
}

/** Where a call is counted: the Manila day and month it falls in, the month's document and the caller's day in it. */
export interface Usage {
  readonly day: string;
  readonly month: string;
  readonly monthRef: FirebaseFirestore.DocumentReference;
  readonly dayRef: FirebaseFirestore.DocumentReference;
}

/** Throws the reason Claude can't be asked now, by config/claude; otherwise where the call will be counted. */
export async function withinLimits(uid: string): Promise<Usage> {
  const { day, month } = manilaDates();
  const monthRef = db().doc(`claudeUsage/${month}`);
  const dayRef = monthRef.collection("days").doc(`${day}_${uid}`);
  const [config, today, thisMonth] = await db().getAll(db().doc("config/claude"), dayRef, monthRef);
  const refused = refusalOf(limitsOf(config?.data()), spentIn(today?.data()), spentIn(thisMonth?.data()));
  if (refused) throw refused;
  return { day, month, monthRef, dayRef };
}

/** Asks Claude (MODEL) through Keystone's server, turning its failures into refusals in `words`. */
export async function askClaude(
  params: Omit<Anthropic.MessageCreateParamsNonStreaming, "model">,
  words: Words,
): Promise<Anthropic.Message> {
  const baseURL = CLAUDE_URL.value();
  // The emulator and its tests use the stand-in, never Anthropic's API.
  if (process.env["FUNCTIONS_EMULATOR"] === "true" && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(baseURL)) {
    throw new HttpsError("failed-precondition", "The emulator only talks to the Claude stand-in. Set CLAUDE_URL in functions/.env.local.");
  }
  const client = new Anthropic({ apiKey: signInToKeystone, baseURL, maxRetries: 1, timeout: 90_000 });
  try {
    return await client.messages.create({ ...params, model: MODEL });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      logger.warn(`Claude rate-limited ${words.task}`, { status: err.status });
      throw new HttpsError("unavailable", words.busy);
    }
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      logger.error("Keystone's server, or Claude, refused Post-It", { status: err.status, message: err.message });
      throw new HttpsError("internal", words.notSetUp);
    }
    // APIError is one of these; so is Google giving no token to sign in with.
    if (err instanceof Anthropic.AnthropicError) {
      logger.error(`Claude failed ${words.task}`, { status: err instanceof Anthropic.APIError ? err.status : null, message: err.message });
      throw new HttpsError("unavailable", words.noAnswer);
    }
    throw err;
  }
}

/** Adds one answered call to the month and to the caller's day under `job`, next to the hub's jobs. */
export async function record(job: string, who: Caller, usage: Usage, message: Anthropic.Message): Promise<void> {
  const { uid } = who;
  const tokensIn = message.usage.input_tokens;
  const tokensOut = message.usage.output_tokens;
  const cost = costOf(message.model || MODEL, tokensIn, tokensOut);
  const person = await db().doc(`users/${uid}`).get();
  const kept = person.get("name");
  const name = typeof kept === "string" && kept.trim() ? kept : who.email;
  const add = FieldValue.increment;
  const batch = db().batch();
  batch.set(
    usage.monthRef,
    {
      month: usage.month,
      calls: add(1),
      costUsd: add(cost),
      inputTokens: add(tokensIn),
      outputTokens: add(tokensOut),
      jobs: { [job]: { calls: add(1), costUsd: add(cost) } },
      people: { [uid]: { name, calls: add(1), costUsd: add(cost) } },
    },
    { merge: true },
  );
  batch.set(usage.dayRef, { uid, day: usage.day, calls: add(1), costUsd: add(cost) }, { merge: true });
  await batch.commit();
}

/** The text of Claude's reply, its text blocks joined. */
export function replyText(message: Anthropic.Message): string {
  return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
}
