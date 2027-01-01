// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Every sign-out button goes through lib/signOut.ts, which asks before unsent items are lost.
const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}
const sources = ["components", "app", "lib"].flatMap((d) => files(join(web, d))).map((f) => ({ name: relative(web, f).replace(/\\/g, "/"), text: readFileSync(f, "utf8") }));

describe("signing out", () => {
  it("is called from Firebase only by the shared function and account deletion", () => {
    // An import of signOut from firebase/auth, or the line that destructures it from import("firebase/auth").
    const direct = sources.filter((s) => s.text.includes('"firebase/auth"') && /^(import |\s*const \[)[^;]*[{,]\s*signOut\b/m.test(s.text)).map((s) => s.name);
    expect(direct.sort()).toEqual(["lib/firebase.ts", "lib/signOut.ts"]);
  });

  it("is shared by every button", () => {
    const users = sources.filter((s) => /useSignOut\(\)/.test(s.text) && s.name !== "lib/signOut.ts").map((s) => s.name);
    expect(users.sort()).toEqual(["components/AdultOnly.tsx", "components/AgreeTerms.tsx", "components/HeaderAuth.tsx", "components/VerifyEmail.tsx"]);
  });
});
