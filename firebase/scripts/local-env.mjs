// Writes the emulator's own setting into functions/, once: CLAUDE_URL pointing at the Claude stand-in on port 8799
// (functions/.env.local overrides functions/.env in the emulator only). The file is ignored by git.

import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const path = join(dirname(fileURLToPath(import.meta.url)), "..", "functions", ".env.local");

if (!existsSync(path)) {
  writeFileSync(path, "CLAUDE_URL=http://127.0.0.1:8799\n");
  console.log("Wrote functions/.env.local for the emulator.");
}
