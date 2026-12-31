// Delivery and read receipts against the unchanged rules: the API alone
// writes conversations.deliveredAt and users.receiptsOff, and documents
// holding them still take the app's own direct writes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
const ME = "amy";
const THEM = "ben";
const CONV = `${ME}_${THEM}`;
const COMPLETE = { email_verified: true, ageOk: true, terms: 1 };
const db = () => env.authenticatedContext(ME, COMPLETE).firestore();

beforeAll(async () => {
  const rules = readFileSync(join(__dirname, "../../../firestore.rules"), "utf8");
  env = await initializeTestEnvironment({ projectId: "demo-receipts", firestore: { rules } });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, "profiles", THEM), { name: "Ben", adult: true });
    await setDoc(doc(fs, "users", ME), { readReceipts: true, receiptsOff: { [CONV]: true } });
    await setDoc(doc(fs, "users", THEM, "follows", `user_${ME}`), { key: `user_${ME}` });
    await setDoc(doc(fs, "conversations", CONV), {
      participants: [ME, THEM],
      names: { [ME]: "Amy", [THEM]: "Ben" },
      lastMessage: "yo",
      lastMessageAt: new Date(),
      lastSenderId: THEM,
      readAt: {},
      deliveredAt: { [THEM]: new Date() },
      status: "accepted",
    });
  });
});

describe("users/{uid} holding receiptsOff", () => {
  it("still takes the app's own settings writes", async () => {
    await assertSucceeds(setDoc(doc(db(), "users", ME), { readReceipts: false }, { merge: true }));
    await assertSucceeds(setDoc(doc(db(), "users", ME), { messagePolicy: "followers" }, { merge: true }));
  });

  it("never takes receiptsOff from the client", async () => {
    await assertFails(updateDoc(doc(db(), "users", ME), { receiptsOff: {} }));
    await assertFails(setDoc(doc(db(), "users", ME), { receiptsOff: { other_x: true } }, { merge: true }));
    await assertFails(setDoc(doc(db(), "users", ME), { readReceipts: true }));
  });
});

describe("conversations/{id} holding deliveredAt", () => {
  it("still takes the client's read receipt and preview", async () => {
    await assertSucceeds(updateDoc(doc(db(), "conversations", CONV), { [`readAt.${ME}`]: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(db(), "conversations", CONV), {
        lastMessage: "hi",
        lastMessageAt: serverTimestamp(),
        lastSenderId: ME,
        [`readAt.${ME}`]: serverTimestamp(),
        [`names.${ME}`]: "Amy",
      }),
    );
  });

  it("never takes deliveredAt from the client, on update or create", async () => {
    await assertFails(updateDoc(doc(db(), "conversations", CONV), { [`deliveredAt.${ME}`]: serverTimestamp() }));
    await assertFails(updateDoc(doc(db(), "conversations", CONV), { [`readAt.${ME}`]: serverTimestamp(), [`deliveredAt.${ME}`]: serverTimestamp() }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users", "cal", "follows", `user_${ME}`), { key: `user_${ME}` });
      await setDoc(doc(ctx.firestore(), "profiles", "cal"), { name: "Cal", adult: true });
    });
    const fresh = {
      participants: [ME, "cal"],
      names: { [ME]: "Amy", cal: "Cal" },
      lastMessage: "",
      lastMessageAt: null,
      lastSenderId: "",
      readAt: {},
      createdAt: serverTimestamp(),
      status: "accepted",
    };
    await assertFails(setDoc(doc(db(), "conversations", `${ME}_cal`), { ...fresh, deliveredAt: {} }));
    await assertSucceeds(setDoc(doc(db(), "conversations", `${ME}_cal`), fresh));
  });
});
