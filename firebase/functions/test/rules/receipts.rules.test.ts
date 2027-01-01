// Delivery and read receipts: the API alone writes conversations.deliveredAt
// and users.receiptsOff; documents holding them still take old app builds' own
// direct writes, within the block, mute and receipt-setting checks.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, deleteField, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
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
  it("still takes the client's preview, and refuses the read receipt with the chat switched off", async () => {
    // Changed on purpose: the lone readAt write used to succeed here.
    await assertFails(updateDoc(doc(db(), "conversations", CONV), { [`readAt.${ME}`]: serverTimestamp() }));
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

// What old app builds (up to 0.0.75) still write themselves, and who may.
const seed = (path: string, data: object) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data));
const past = () => new Date(Date.now() - 60_000);
const ref = (id = CONV) => doc(db(), "conversations", id);
const readIt = (id = CONV, value: unknown = serverTimestamp()) => updateDoc(ref(id), { [`readAt.${ME}`]: value });
const preview = (extra: Record<string, unknown> = {}) => ({
  lastMessage: "hi",
  lastMessageAt: serverTimestamp(),
  lastSenderId: ME,
  [`names.${ME}`]: "Amy",
  ...extra,
});
/** An old build's send: the message and the preview in one batch. */
const sendIt = (id = CONV) => {
  const fs = db();
  const batch = writeBatch(fs);
  batch.set(doc(fs, "conversations", id, "messages", "m1"), {
    authorId: ME,
    authorName: "Amy",
    text: "hi",
    attachments: [],
    createdAt: serverTimestamp(),
  });
  batch.update(doc(fs, "conversations", id), preview({ [`readAt.${ME}`]: serverTimestamp() }));
  return batch.commit();
};
/** An old build's read: the private marker and the receipt in one batch. */
const openIt = (id = CONV) => {
  const fs = db();
  const batch = writeBatch(fs);
  batch.set(doc(fs, "users", ME, "dmReads", id), { readAt: serverTimestamp() }, { merge: true });
  batch.update(doc(fs, "conversations", id), { [`readAt.${ME}`]: serverTimestamp() });
  return batch.commit();
};
/** As the API writes a block: both people get a document. */
const block = async (by: string, other: string) => {
  await seed(`users/${by}/blocks/${other}`, { mine: true });
  await seed(`users/${other}/blocks/${by}`, { mine: false });
};
const GROUP = "g-rcpt";
const seedGroup = (id = GROUP, kind = "group", extra: object = {}) =>
  seed(`conversations/${id}`, {
    kind,
    name: "Carpool",
    createdBy: ME,
    participants: [ME, THEM],
    names: { [ME]: "Amy", [THEM]: "Ben" },
    lastMessage: "yo",
    lastMessageAt: new Date(),
    lastSenderId: THEM,
    readAt: {},
    ...extra,
  });
const BLOCKS = [
  ["they are blocked", ME, THEM],
  ["they blocked the writer", THEM, ME],
] as const;

describe("a direct chat's readAt write", () => {
  beforeEach(() => seed(`users/${ME}`, { readReceipts: true }));

  it("is taken with receipts on: no user document, no setting, or another chat switched off", async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), "users", ME)));
    await assertSucceeds(readIt());
    await seed(`users/${ME}`, { messagePolicy: "everyone" });
    await assertSucceeds(readIt());
    await seed(`users/${ME}`, { readReceipts: true, receiptsOff: { other_x: true } });
    await assertSucceeds(openIt());
  });

  for (const [name, user] of [
    ["the account", { readReceipts: false }],
    ["this chat", { receiptsOff: { [CONV]: true } }],
  ] as const) {
    it(`is refused with receipts off for ${name}`, async () => {
      await seed(`users/${ME}`, user);
      await assertFails(readIt());
      await assertFails(openIt());
      // The private marker alone still saves.
      await assertSucceeds(setDoc(doc(db(), "users", ME, "dmReads", CONV), { readAt: serverTimestamp() }));
    });
  }

  for (const [name, by, other] of BLOCKS) {
    it(`is refused when ${name}`, async () => {
      await block(by, other);
      await assertFails(readIt());
      await assertFails(openIt());
    });
  }

  for (const [id, kind] of [[GROUP, "group"], ["g-tour", "tournament"]] as const) {
    it(`is still taken in a ${kind} chat, whatever the settings`, async () => {
      await seedGroup(id, kind);
      await seed(`users/${ME}`, { readReceipts: false, receiptsOff: { [id]: true } });
      await block(ME, THEM);
      await assertSucceeds(openIt(id));
    });
  }
});

describe("the preview write", () => {
  it("is taken in an old build's send batch, with every document the rules look at present", async () => {
    await seed(`users/${ME}`, { readReceipts: true, receiptsOff: {} });
    await seed(`limits/${ME}`, { mutedUntil: past(), suspended: false });
    await assertSucceeds(sendIt());
  });

  // An old build always sends readAt with its preview: refusing it would stop it sending at all.
  it("still carries an old build's readAt with receipts off", async () => {
    await seed(`users/${ME}`, { readReceipts: false, receiptsOff: { [CONV]: true } });
    await assertSucceeds(sendIt());
  });

  for (const [name, by, other] of BLOCKS) {
    it(`is refused on its own and in a batch when ${name}`, async () => {
      await block(by, other);
      await assertFails(updateDoc(ref(), preview()));
      await assertFails(sendIt());
    });
  }

  for (const [name, limit] of [
    ["muted", { mutedUntil: new Date(Date.now() + 3_600_000) }],
    ["suspended", { suspended: true }],
  ] as const) {
    it(`is refused from someone ${name}, in a direct chat and a group`, async () => {
      await seed(`limits/${ME}`, limit);
      await assertFails(updateDoc(ref(), preview()));
      await assertFails(sendIt());
      await seedGroup();
      await assertFails(updateDoc(ref(GROUP), preview()));
    });
  }

  it("is refused to someone not marked an adult", async () => {
    await seed(`profiles/${THEM}`, { name: "Ben" });
    await assertFails(updateDoc(ref(), preview()));
  });

  it("is still taken in a group holding someone blocked", async () => {
    await seedGroup();
    await block(ME, THEM);
    await seed(`limits/${ME}`, { mutedUntil: past() });
    await assertSucceeds(sendIt(GROUP));
  });
});

describe("the writer's own readAt", () => {
  const bad: [string, () => unknown][] = [
    ["in the past", past],
    ["in the future", () => new Date(Date.now() + 3_600_000)],
    ["removed", deleteField],
    ["null", () => null],
    ["not a time", () => "now"],
  ];

  for (const [name, value] of bad) {
    it(`can't be ${name}, in a direct or group chat, alone or with a preview`, async () => {
      await seed(`users/${ME}`, { readReceipts: true });
      for (const id of [CONV, GROUP]) {
        if (id === GROUP) await seedGroup();
        await env.withSecurityRulesDisabled((ctx) =>
          updateDoc(doc(ctx.firestore(), "conversations", id), { [`readAt.${ME}`]: past() }),
        );
        const other = name === "in the past" ? new Date(0) : value();
        await assertFails(readIt(id, other));
        await assertFails(updateDoc(ref(id), preview({ [`readAt.${ME}`]: other })));
      }
    });
  }

  it("can't be added as null where there was none", async () => {
    await assertFails(updateDoc(ref(), preview({ [`readAt.${ME}`]: null })));
  });

  it("may stay as it is while the preview moves, and the whole map can't go", async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), "conversations", CONV), { [`readAt.${ME}`]: past() }));
    await assertSucceeds(updateDoc(ref(), preview()));
    await assertFails(updateDoc(ref(), preview({ readAt: deleteField() })));
    await assertFails(updateDoc(ref(), { readAt: deleteField() }));
  });

  it("can't ride along with a group rename", async () => {
    await seedGroup();
    await assertFails(updateDoc(ref(GROUP), { name: "New", [`readAt.${ME}`]: past() }));
    await assertSucceeds(updateDoc(ref(GROUP), { name: "New" }));
  });
});

describe("across a block, and before a request is answered", () => {
  const message = () => doc(db(), "conversations", CONV, "messages", "m1");
  const typing = (id = CONV) => doc(db(), "conversations", id, "typing", ME);
  const request = (status: string) => seed(`conversations/${CONV}`, { participants: [ME, THEM], names: {}, readAt: {}, status, requestedOf: ME });
  beforeEach(() => seed(`conversations/${CONV}/messages/m1`, { authorId: THEM, text: "yo", reactions: { [ME]: "🔥" } }));

  it("reacts and types without a block", async () => {
    await assertSucceeds(updateDoc(message(), { [`reactions.${ME}`]: "👍" }));
    await assertSucceeds(setDoc(typing(), { at: serverTimestamp() }));
  });

  for (const [name, by, other] of BLOCKS) {
    it(`only clears a reaction or typing mark when ${name}`, async () => {
      await seed(`conversations/${CONV}/typing/${ME}`, { at: new Date() });
      await block(by, other);
      await assertFails(updateDoc(message(), { [`reactions.${ME}`]: "you can read this" }));
      await assertFails(updateDoc(message(), { [`reactions.${ME}`]: "👍" }));
      await assertSucceeds(updateDoc(message(), { [`reactions.${ME}`]: deleteField() }));
      await assertFails(setDoc(typing(), { at: serverTimestamp() }));
      await assertSucceeds(deleteDoc(typing()));
    });

    it(`declines but can't accept a request when ${name}`, async () => {
      await request("request");
      await block(by, other);
      await assertFails(updateDoc(ref(), { status: "accepted" }));
      await assertSucceeds(updateDoc(ref(), { status: "declined" }));
    });
  }

  for (const status of ["request", "declined"]) {
    it(`only clears a reaction or typing mark on a ${status} waiting on them`, async () => {
      await request(status);
      await seed(`conversations/${CONV}/typing/${ME}`, { at: new Date() });
      await assertFails(updateDoc(message(), { [`reactions.${ME}`]: "👍" }));
      await assertSucceeds(updateDoc(message(), { [`reactions.${ME}`]: deleteField() }));
      await assertFails(setDoc(typing(), { at: serverTimestamp() }));
      await assertSucceeds(deleteDoc(typing()));
    });

    it(`lets the sender of a ${status} react and type, so it tells them nothing`, async () => {
      await seed(`conversations/${CONV}`, { participants: [ME, THEM], names: {}, readAt: {}, status, requestedOf: THEM });
      await assertSucceeds(updateDoc(message(), { [`reactions.${ME}`]: "👍" }));
      await assertSucceeds(setDoc(typing(), { at: serverTimestamp() }));
    });
  }

  it("leaves groups alone", async () => {
    await seedGroup();
    await seed(`conversations/${GROUP}/messages/m1`, { authorId: THEM, text: "yo" });
    await block(ME, THEM);
    await assertSucceeds(updateDoc(doc(db(), "conversations", GROUP, "messages", "m1"), { [`reactions.${ME}`]: "👍" }));
    await assertSucceeds(setDoc(typing(GROUP), { at: serverTimestamp() }));
  });

  it("takes no read receipt from someone who hasn't accepted, or declined", async () => {
    await seed(`users/${ME}`, { readReceipts: true });
    for (const status of ["request", "declined"]) {
      await request(status);
      await assertFails(readIt());
    }
    await request("request");
    await assertSucceeds(updateDoc(ref(), { status: "accepted" }));
    await assertSucceeds(readIt());
  });
});
