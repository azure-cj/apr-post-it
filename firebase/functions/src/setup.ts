import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";
import { serviceAccountIn } from "./project.js";

// Once per instance, before any function: the hub's region (its firebase/functions/src/setup.ts), so the app's
// getFunctions(app, "asia-southeast1") finds Post-It's functions where it finds the hub's. In Keystone's project they run
// as Post-It's own service account (project.ts).
initializeApp();
const serviceAccount = serviceAccountIn(process.env);
setGlobalOptions({ region: "asia-southeast1", maxInstances: 10, ...(serviceAccount ? { serviceAccount } : {}) });
