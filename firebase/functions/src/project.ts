import { getFirestore, type Firestore } from "firebase-admin/firestore";

// Which Firestore database Post-It's functions use, by the project they run in (D49). They need three things of
// List-It's: Claude's limits (config/claude), what has been spent (claudeUsage) and people's names (users). On
// apr-listing-live those are in the default database. In Keystone's project the default database holds Keystone's own
// records, which nothing of Post-It's may touch, and List-It's are in a database of its own.
//
// A table in code, not an .env file: a forgotten file would leave the functions on Keystone's records with no error.

const DEFAULT_DATABASE = "(default)";

const DATABASES: Readonly<Record<string, string>> = {
  "apr-listing-live": DEFAULT_DATABASE,
  "apg-keystone": "list-it",
};

type Env = Readonly<Record<string, string | undefined>>;

/** The database for the project `env` names. Throws for a project not in the table, but for the emulator's `demo-` ones. */
export function databaseIn(env: Env): string {
  const project = env["GCLOUD_PROJECT"] || env["GOOGLE_CLOUD_PROJECT"] || "";
  const database = Object.hasOwn(DATABASES, project) ? DATABASES[project] : project.startsWith("demo-") ? DEFAULT_DATABASE : undefined;
  if (!database) throw new Error(`Post-It's functions don't know which database to use in the project "${project}".`);
  return database;
}

/**
 * The service account the functions run as, by project; Keystone's server answers them by it (D53, `relay.ts` in
 * Keystone's repo). In Keystone's project it's one of Post-It's own: the default one there is Keystone's functions' too,
 * so it's refused. On apr-listing-live it's the project's default one, which needs no name here.
 */
const SERVICE_ACCOUNTS: Readonly<Record<string, string>> = {
  "apg-keystone": "post-it-functions@apg-keystone.iam.gserviceaccount.com",
};

/** The service account for the project `env` names, or undefined for its default one. Read when the functions are deployed. */
export function serviceAccountIn(env: Env): string | undefined {
  const project = env["GCLOUD_PROJECT"] || env["GOOGLE_CLOUD_PROJECT"] || "";
  return Object.hasOwn(SERVICE_ACCOUNTS, project) ? SERVICE_ACCOUNTS[project] : undefined;
}

/** The only way Post-It's functions reach Firestore. */
export function firestore(): Firestore {
  return getFirestore(databaseIn(process.env));
}
