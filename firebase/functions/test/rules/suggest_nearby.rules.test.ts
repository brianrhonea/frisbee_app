// "Near you" (docs/specifications/contracts/near-you.md section 1): users/{uid}.suggestNearby is written only
// by the API. No rules change: the users document's allow-list of client fields already refuses it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteField, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
const ME = "amy";
const THEM = "ben";
const NEW = "cat";
const COMPLETE = { email_verified: true, ageOk: true, terms: 1 };
const db = (uid = ME) => env.authenticatedContext(uid, COMPLETE).firestore();

beforeAll(async () => {
  const rules = readFileSync(join(__dirname, "../../../firestore.rules"), "utf8");
  env = await initializeTestEnvironment({ projectId: "demo-suggest-nearby", firestore: { rules } });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users", ME), { displayName: "Amy" });
    await setDoc(doc(ctx.firestore(), "users", THEM), { displayName: "Ben", suggestNearby: true });
  });
});

describe("users/{uid}.suggestNearby", () => {
  it("is never written by the client: not created, changed or added", async () => {
    await assertFails(setDoc(doc(db(NEW), "users", NEW), { suggestNearby: true }));
    await assertFails(updateDoc(doc(db(), "users", ME), { suggestNearby: true }));
    await assertFails(setDoc(doc(db(), "users", ME), { suggestNearby: false }, { merge: true }));
    await assertFails(updateDoc(doc(db(THEM), "users", THEM), { suggestNearby: false }));
    await assertFails(updateDoc(doc(db(THEM), "users", THEM), { suggestNearby: deleteField() }));
  });

  it("stays as it is through the client's own settings writes", async () => {
    await assertSucceeds(updateDoc(doc(db(THEM), "users", THEM), { displayName: "Benjamin" }));
    // A whole-document write that drops it is refused.
    await assertFails(setDoc(doc(db(THEM), "users", THEM), { displayName: "Ben" }));
  });

  it("is read by its owner alone, and never written by anyone else", async () => {
    await assertSucceeds(getDoc(doc(db(THEM), "users", THEM)));
    await assertFails(getDoc(doc(db(), "users", THEM)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "users", THEM)));
    await assertFails(updateDoc(doc(db(), "users", THEM), { suggestNearby: false }));
    await assertFails(setDoc(doc(db(), "users", THEM), { suggestNearby: true }, { merge: true }));
  });
});
