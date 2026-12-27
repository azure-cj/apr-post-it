import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { databaseIn } from "../functions/src/project.js";

// Which database the functions use (D49). No emulator needed.

describe("the functions' database", () => {
  it("is List-It's own in Keystone's project, never Keystone's records", () => {
    expect(databaseIn({ GCLOUD_PROJECT: "apg-keystone" })).toBe("list-it");
  });

  it("is the default one on List-It's old project and the emulator", () => {
    expect(databaseIn({ GCLOUD_PROJECT: "apr-listing-live" })).toBe("(default)");
    expect(databaseIn({ GOOGLE_CLOUD_PROJECT: "demo-apr-listing" })).toBe("(default)");
  });

  it("is never guessed for a project it doesn't know", () => {
    expect(() => databaseIn({ GCLOUD_PROJECT: "some-other" })).toThrow(/some-other/);
    expect(() => databaseIn({})).toThrow();
  });

  it("is reached only through project.ts", () => {
    const src = new URL("../functions/src/", import.meta.url);
    const reaching = readdirSync(src).filter((name) => readFileSync(new URL(name, src), "utf8").includes("getFirestore("));
    expect(reaching).toEqual(["project.ts"]);
  });
});
