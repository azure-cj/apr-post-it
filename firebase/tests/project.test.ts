import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseIn, serviceAccountIn } from "../functions/src/project.js";

// Which database the functions use (D49), and which service account they run as (D53). No emulator needed.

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

describe("the functions' service account", () => {
  const KEYSTONE = "post-it-functions@apg-keystone.iam.gserviceaccount.com";

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is Post-It's own in Keystone's project, whose server refuses the default one", () => {
    expect(serviceAccountIn({ GCLOUD_PROJECT: "apg-keystone" })).toBe(KEYSTONE);
  });

  it("is the project's default one on List-It's old project and the emulator", () => {
    expect(serviceAccountIn({ GCLOUD_PROJECT: "apr-listing-live" })).toBeUndefined();
    expect(serviceAccountIn({ GCLOUD_PROJECT: "demo-apr-listing" })).toBeUndefined();
    expect(serviceAccountIn({})).toBeUndefined();
  });

  it.each([
    ["apg-keystone", KEYSTONE],
    ["apr-listing-live", undefined],
  ])("is what a deploy to %s gives every function, and no function holds a secret", async (project, account) => {
    vi.resetModules();
    vi.stubEnv("GCLOUD_PROJECT", project);
    const functions = Object.values(await import("../functions/src/index.js")) as { __endpoint: { serviceAccountEmail?: unknown; secretEnvironmentVariables?: unknown[] } }[];
    expect(functions).toHaveLength(2);
    for (const { __endpoint } of functions) {
      expect(typeof __endpoint.serviceAccountEmail === "string" ? __endpoint.serviceAccountEmail : undefined).toBe(account);
      expect(__endpoint.secretEnvironmentVariables ?? []).toEqual([]);
    }
  });
});
