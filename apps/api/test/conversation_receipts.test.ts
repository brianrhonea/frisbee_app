// Delivery and read receipts for direct and group conversations:
// conversations/{id}.deliveredAt and .readAt, and users/{uid}.receiptsOff.
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { receivedLimit } from "../src/messages/routes.js";
import { blockedMessage } from "../src/moderation/service.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const t0 = Date.UTC(2026, 10, 14, 12);
let now = t0;
/** Moves the clock on a second and returns the time it now is. */
const tick = () => new Date((now += 1000));

let store: FakeStore;
let call: (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object, uid?: string | null) => Promise<{ statusCode: number; json: () => any; body: string }>;

const CONV = "conversations/amy_ben";
const base = "/v1/conversations/amy_ben";
const received = (uid: string, url = base) => call("POST", `${url}/received`, undefined, uid);
const read = (uid: string, url = base) => call("POST", `${url}/read`, undefined, uid);
const send = (uid: string, url = base) => call("POST", `${url}/messages`, { text: "hi" }, uid);
const receipts = (uid: string, on: boolean, url = base) => call("PUT", `${url}/read-receipts`, { on }, uid);
const conv = (path = CONV) => structuredClone(store.doc(path)!);

beforeEach(() => {
  now = t0;
  store = new FakeStore(() => now);
  const users = new FakeUsers();
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, media: new FakeMediaStorage(), now: () => now });
  call = (method, url, body, uid = "amy") =>
    app.inject({ method, url, ...(body && { payload: body }), headers: uid ? { authorization: `Bearer token:${uid}` } : {} });
  for (const uid of ["amy", "ben", "cal", "dee"]) {
    store.put(`profiles/${uid}`, { name: uid, adult: true });
    users.records.set(uid, { name: uid, email: `${uid}@x.test` });
  }
  // An old conversation: a message from Amy, no deliveredAt at all.
  store.put(CONV, {
    participants: ["amy", "ben"],
    names: { amy: "Amy", ben: "Ben" },
    lastMessage: "yo",
    lastMessageAt: new Date(t0 - 1000),
    lastSenderId: "amy",
    readAt: {},
    status: "accepted",
  });
});

describe("a declined request", () => {
  it("shows the sender nothing: no delivery and no read, before or after a new message", async () => {
    store.put(CONV, { ...conv(), status: "declined", requestedOf: "ben" });
    for (let i = 0; i < 2; i++) {
      tick();
      expect((await received("ben")).statusCode).toBe(204);
      expect((await read("ben")).statusCode).toBe(204);
      expect(store.doc(CONV)?.readAt).not.toHaveProperty("ben");
      expect(store.doc(CONV)?.deliveredAt ?? {}).not.toHaveProperty("ben");
      expect(store.doc("users/ben/dmReads/amy_ben")?.readAt).toBeTruthy();
      await send("amy");
    }
  });

  it("takes no reaction from whoever declined, but clears one", async () => {
    store.put(CONV, { ...conv(), status: "declined", requestedOf: "ben" });
    store.put(`${CONV}/messages/m1`, { authorId: "amy", text: "yo", reactions: { ben: "🔥" } });
    const react = (emoji: string | null) => call("PUT", `${base}/messages/m1/reaction`, { emoji }, "ben");
    expect((await react("👍")).statusCode).toBe(412);
    expect(store.doc(`${CONV}/messages/m1`)?.reactions).toEqual({ ben: "🔥" });
    expect((await react(null)).statusCode).toBe(204);
    expect(store.doc(`${CONV}/messages/m1`)?.reactions).toEqual({});
  });

  it("still records the person who sent it", async () => {
    store.put(CONV, { ...conv(), status: "declined", requestedOf: "ben", lastSenderId: "ben" });
    const at = tick();
    await received("amy");
    expect(store.doc(CONV)?.deliveredAt).toEqual({ amy: at });
  });
});

describe("POST /received", () => {
  it("records when the other person received it, on a conversation that had no deliveredAt", async () => {
    const at = tick();
    const res = await received("ben");
    expect(res.statusCode).toBe(204);
    expect(store.doc(CONV)?.deliveredAt).toEqual({ ben: at });
    expect(store.doc(CONV)?.readAt).toEqual({});
  });

  it("writes nothing on a repeat, and again only after a newer message", async () => {
    const first = tick();
    await received("ben");
    tick();
    const before = conv();
    expect((await received("ben")).statusCode).toBe(204);
    expect(conv()).toEqual(before);
    tick();
    await send("amy");
    const later = tick();
    await received("ben");
    expect(later.getTime()).toBeGreaterThan(first.getTime());
    expect((store.doc(CONV)?.deliveredAt as Record<string, Date>).ben).toEqual(later);
  });

  it("writes nothing for the last sender or with no message yet", async () => {
    let before = conv();
    tick();
    expect((await received("amy")).statusCode).toBe(204);
    expect(conv()).toEqual(before);
    store.put(CONV, { participants: ["amy", "ben"], lastMessageAt: null, lastSenderId: "", readAt: {}, status: "accepted" });
    before = conv();
    expect((await received("ben")).statusCode).toBe(204);
    expect(conv()).toEqual(before);
  });

  it("writes nothing while a request waits on the caller", async () => {
    store.put(CONV, { ...conv(), status: "request", requestedOf: "ben" });
    const before = conv();
    tick();
    expect((await received("ben")).statusCode).toBe(204);
    expect(conv()).toEqual(before);
  });

  it("is a 404 for anyone else, a 401 without sign-in, a 400 for a bad id, and writes nothing", async () => {
    const before = conv();
    const outsider = await received("cal");
    expect(outsider.statusCode).toBe(404);
    const missing = await received("amy", "/v1/conversations/amy_zed");
    expect(missing.statusCode).toBe(404);
    expect(outsider.json()).toEqual(missing.json());
    expect((await call("POST", `${base}/received`, undefined, null)).statusCode).toBe(401);
    expect((await received("ben", "/v1/conversations/amy_ben%2Fx")).statusCode).toBe(400);
    store.put("conversations/g-abc", { kind: "group", participants: ["amy", "ben"], lastMessageAt: new Date(t0), lastSenderId: "amy" });
    expect((await received("cal", "/v1/conversations/g-abc")).statusCode).toBe(404);
    expect(conv()).toEqual(before);
  });

  it("keeps each group member's own entry when several arrive together", async () => {
    store.put("conversations/g-abc", { kind: "group", participants: ["amy", "ben", "cal", "dee"], lastMessageAt: new Date(t0), lastSenderId: "amy", readAt: {} });
    const at = tick();
    const res = await Promise.all(["ben", "cal", "dee"].map((u) => received(u, "/v1/conversations/g-abc")));
    expect(res.map((r) => r.statusCode)).toEqual([204, 204, 204]);
    expect(store.doc("conversations/g-abc")?.deliveredAt).toEqual({ ben: at, cal: at, dee: at });
  });
});

describe("POST /read", () => {
  it("shares the read and marks delivery when receipts are on", async () => {
    const at = tick();
    expect((await read("ben")).statusCode).toBe(204);
    expect(store.doc(CONV)).toMatchObject({ readAt: { ben: at }, deliveredAt: { ben: at } });
    expect(store.doc("users/ben/dmReads/amy_ben")?.readAt).toEqual(at);
  });

  it("moves readAt on a second read but leaves a current deliveredAt alone", async () => {
    const delivered = tick();
    await received("ben");
    const at = tick();
    await read("ben");
    expect(store.doc(CONV)).toMatchObject({ readAt: { ben: at }, deliveredAt: { ben: delivered } });
  });

  for (const [name, user] of [
    ["the account setting is off", { readReceipts: false }],
    ["this conversation is switched off", { receiptsOff: { amy_ben: true } }],
    ["both are off", { readReceipts: false, receiptsOff: { amy_ben: true } }],
  ] as const) {
    it(`keeps the read private when ${name}`, async () => {
      store.put("users/ben", user);
      const delivered = tick();
      await read("ben");
      expect(store.doc(CONV)?.readAt).toEqual({});
      expect(store.doc(CONV)?.deliveredAt).toEqual({ ben: delivered });
      const before = conv();
      const at = tick();
      expect((await read("ben")).statusCode).toBe(204);
      // Nothing on the shared document moves, so nothing tells when they read.
      expect(conv()).toEqual(before);
      expect(store.doc("users/ben/dmReads/amy_ben")?.readAt).toEqual(at);
    });
  }

  it("is unaffected by another conversation being switched off", async () => {
    store.put("users/ben", { receiptsOff: { ben_cal: true } });
    const at = tick();
    await read("ben");
    expect(store.doc(CONV)?.readAt).toEqual({ ben: at });
  });

  for (const [id, kind] of [["g-abc", "group"], ["g-tour", "tournament"]] as const) {
    it(`always shares in a ${kind} chat, whatever the settings`, async () => {
      store.put("users/ben", { readReceipts: false, receiptsOff: { [id]: true } });
      store.put(`conversations/${id}`, { kind, participants: ["amy", "ben"], lastMessageAt: new Date(t0), lastSenderId: "amy", readAt: {} });
      const at = tick();
      await read("ben", `/v1/conversations/${id}`);
      expect(store.doc(`conversations/${id}`)).toMatchObject({ readAt: { ben: at }, deliveredAt: { ben: at } });
    });
  }

  it("shares nothing while a request waits on the caller", async () => {
    store.put(CONV, { ...conv(), status: "request", requestedOf: "ben" });
    const before = conv();
    const at = tick();
    expect((await read("ben")).statusCode).toBe(204);
    expect(conv()).toEqual(before);
    expect(store.doc("users/ben/dmReads/amy_ben")?.readAt).toEqual(at);
  });

  it("refuses outsiders and visitors", async () => {
    const before = conv();
    expect((await read("cal")).statusCode).toBe(404);
    expect((await call("POST", `${base}/read`, undefined, null)).statusCode).toBe(401);
    expect(conv()).toEqual(before);
    expect(store.doc("users/cal/dmReads/amy_ben")).toBeUndefined();
  });
});

describe("sending", () => {
  it("marks the sender's own read and delivery when receipts are on, leaving others'", async () => {
    const theirs = tick();
    await read("ben");
    const at = tick();
    expect((await send("amy")).statusCode).toBe(201);
    expect(store.doc(CONV)).toMatchObject({ readAt: { ben: theirs, amy: at }, deliveredAt: { ben: theirs, amy: at }, lastMessageAt: at });
  });

  for (const [name, user] of [
    ["account", { readReceipts: false }],
    ["conversation", { receiptsOff: { amy_ben: true } }],
  ] as const) {
    it(`doesn't change readAt with receipts off for the ${name}, but does mark delivery`, async () => {
      store.put("users/ben", user);
      store.put(CONV, { ...conv(), readAt: { ben: new Date(t0 - 5000) } });
      const at = tick();
      expect((await send("ben")).statusCode).toBe(201);
      expect(store.doc(CONV)?.readAt).toEqual({ ben: new Date(t0 - 5000) });
      expect(store.doc(CONV)?.deliveredAt).toEqual({ ben: at });
    });
  }

  it("always marks the sender's read in a group", async () => {
    store.put("users/amy", { readReceipts: false });
    store.put("conversations/g-abc", { kind: "group", participants: ["amy", "ben"], names: {}, readAt: {} });
    const at = tick();
    expect((await send("amy", "/v1/conversations/g-abc")).statusCode).toBe(201);
    expect(store.doc("conversations/g-abc")).toMatchObject({ readAt: { amy: at }, deliveredAt: { amy: at } });
  });

  it("then /received by the sender writes nothing", async () => {
    tick();
    await send("amy");
    const before = conv();
    tick();
    await received("amy");
    expect(conv()).toEqual(before);
  });
});

describe("PUT /read-receipts", () => {
  it("switches one conversation off and back on, leaving the rest of the user doc", async () => {
    store.put("users/ben", { messagePolicy: "followers" });
    expect((await receipts("ben", false)).statusCode).toBe(204);
    expect(store.doc("users/ben")).toEqual({ messagePolicy: "followers", receiptsOff: { amy_ben: true } });
    expect((await receipts("ben", false)).statusCode).toBe(204);
    expect((await receipts("ben", true)).statusCode).toBe(204);
    expect(store.doc("users/ben")).toEqual({ messagePolicy: "followers", receiptsOff: {} });
    // The other person's setting, and the shared conversation, are untouched.
    expect(store.doc("users/amy")).toBeUndefined();
    expect(store.doc(CONV)).not.toHaveProperty("receiptsOff");
  });

  it("creates nothing when turning on what was never off", async () => {
    expect((await receipts("ben", true)).statusCode).toBe(204);
    expect(store.doc("users/ben")).toBeUndefined();
  });

  it("refuses group chats and bad bodies", async () => {
    store.put("conversations/g-abc", { kind: "group", participants: ["amy", "ben"] });
    const group = await receipts("amy", false, "/v1/conversations/g-abc");
    expect(group.statusCode).toBe(400);
    expect(group.json().error.code).toBe("invalid_argument");
    // The same for an outsider: the id alone decides, so it tells them nothing.
    expect((await receipts("cal", false, "/v1/conversations/g-abc")).statusCode).toBe(400);
    for (const body of [{}, { on: "no" }, { on: 0 }, { on: false, uid: "amy" }]) {
      expect((await call("PUT", `${base}/read-receipts`, body, "ben")).statusCode, JSON.stringify(body)).toBe(400);
    }
    expect((await call("PUT", `${base}/read-receipts`, undefined, "ben")).statusCode).toBe(400);
    expect(store.doc("users/ben")).toBeUndefined();
  });

  it("is a 404 for outsiders and missing conversations, a 401 without sign-in", async () => {
    expect((await receipts("cal", false)).statusCode).toBe(404);
    expect((await receipts("amy", false, "/v1/conversations/amy_zed")).statusCode).toBe(404);
    expect((await call("PUT", `${base}/read-receipts`, { on: false }, null)).statusCode).toBe(401);
    expect(store.doc("users/cal")).toBeUndefined();
    expect(store.doc("users/amy")).toBeUndefined();
  });

  it("caps the map at 1000 conversations, still allowing repeats and turning on", async () => {
    const full = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`ben_x${i}`, true]));
    store.put("users/ben", { receiptsOff: full });
    const over = await receipts("ben", false);
    expect(over.statusCode).toBe(412);
    expect(Object.keys(store.doc("users/ben")!.receiptsOff as object)).toHaveLength(1000);
    store.put("users/ben", { receiptsOff: { ...full, amy_ben: true } });
    expect((await receipts("ben", false)).statusCode).toBe(204);
    expect((await receipts("ben", true)).statusCode).toBe(204);
    expect(Object.keys(store.doc("users/ben")!.receiptsOff as object)).toHaveLength(1000);
  });
});

describe("a blocked one-to-one chat", () => {
  const block = async (by: string, other: string) =>
    expect((await call("PUT", `/v1/me/blocks/${other}`, undefined, by)).statusCode).toBe(204);
  /** Blocks after the request's first checks and before its transaction. */
  const blockBeforeNextTransaction = (by: string, other: string) => {
    const real = store.transact.bind(store);
    store.transact = async (fn) => {
      store.transact = real;
      await block(by, other);
      return real(fn);
    };
  };

  for (const [name, by, other] of [
    ["the caller blocked them", "ben", "amy"],
    ["they blocked the caller", "amy", "ben"],
  ] as const) {
    it(`shares nothing on read or received when ${name}, and answers as usual`, async () => {
      await block(by, other);
      const before = conv();
      const at = tick();
      const got = await received("ben");
      expect([got.statusCode, got.body]).toEqual([204, ""]);
      expect(conv()).toEqual(before);
      const res = await read("ben");
      expect([res.statusCode, res.body]).toEqual([204, ""]);
      expect(conv()).toEqual(before);
      expect(store.doc("users/ben/dmReads/amy_ben")?.readAt).toEqual(at);
    });

    it(`sees a block inside the transaction when ${name}`, async () => {
      const before = conv();
      tick();
      blockBeforeNextTransaction(by, other);
      expect((await received("ben")).statusCode).toBe(204);
      expect(conv()).toEqual(before);
      await call("DELETE", `/v1/me/blocks/${other}`, undefined, by);
      blockBeforeNextTransaction(by, other);
      expect((await read("ben")).statusCode).toBe(204);
      expect(conv()).toEqual(before);
    });

    it(`refuses a send that a block overtakes, writing nothing, when ${name}`, async () => {
      const before = conv();
      tick();
      blockBeforeNextTransaction(by, other);
      const res = await send("ben");
      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toBe(blockedMessage);
      expect(conv()).toEqual(before);
      expect([...store.docs.keys()].filter((k) => k.startsWith(`${CONV}/messages/`))).toEqual([]);
    });
  }

  for (const [name, by, other] of [
    ["the caller blocked them", "ben", "amy"],
    ["they blocked the caller", "amy", "ben"],
  ] as const) {
    it(`takes no reaction or typing mark, but clears them, when ${name}`, async () => {
      const m = `${CONV}/messages/m1`;
      store.put(m, { authorId: "amy", text: "yo", reactions: { ben: "🔥" } });
      store.put(`${CONV}/typing/ben`, { at: new Date(now) });
      await block(by, other);
      const react = (emoji: string | null) => call("PUT", `${base}/messages/m1/reaction`, { emoji }, "ben");
      const typing = (on: boolean) => call("PUT", `${base}/typing`, { typing: on }, "ben");
      const res = await react("👍");
      expect([res.statusCode, res.json().error.message]).toEqual([403, blockedMessage]);
      expect(store.doc(m)?.reactions).toEqual({ ben: "🔥" });
      expect((await react(null)).statusCode).toBe(204);
      expect(store.doc(m)?.reactions).toEqual({});
      expect((await typing(false)).statusCode).toBe(204);
      expect((await typing(true)).statusCode).toBe(204);
      expect(store.doc(`${CONV}/typing/ben`)).toBeUndefined();
    });

    it(`can't accept a request, only decline it, when ${name}`, async () => {
      store.put(CONV, { ...conv(), status: "request", requestedOf: "ben" });
      await block(by, other);
      const answer = (accept: boolean) => call("PUT", `${base}/request`, { accept }, "ben");
      expect((await answer(true)).statusCode).toBe(403);
      expect(conv().status).toBe("request");
      expect((await answer(false)).statusCode).toBe(204);
      expect(conv().status).toBe("declined");
    });
  }

  it("shows a request's sender no reaction or typing before it is accepted", async () => {
    store.put(CONV, { ...conv(), status: "request", requestedOf: "ben" });
    store.put(`${CONV}/messages/m1`, { authorId: "amy", text: "yo" });
    expect((await call("PUT", `${base}/messages/m1/reaction`, { emoji: "👍" }, "ben")).statusCode).toBe(412);
    expect(store.doc(`${CONV}/messages/m1`)?.reactions).toBeUndefined();
    expect((await call("PUT", `${base}/typing`, { typing: true }, "ben")).statusCode).toBe(204);
    expect(store.doc(`${CONV}/typing/ben`)).toBeUndefined();
    await call("PUT", `${base}/request`, { accept: true }, "ben");
    expect((await call("PUT", `${base}/messages/m1/reaction`, { emoji: "👍" }, "ben")).statusCode).toBe(204);
  });

  for (const [id, kind] of [["g-abc", "group"], ["g-tour", "tournament"]] as const) {
    it(`leaves a ${kind} chat as it was, block or not`, async () => {
      await block("amy", "ben");
      store.put(`conversations/${id}`, { kind, participants: ["amy", "ben"], names: {}, lastMessageAt: new Date(t0), lastSenderId: "amy", readAt: {} });
      const url = `/v1/conversations/${id}`;
      const at = tick();
      await received("ben", url);
      expect(store.doc(`conversations/${id}`)?.deliveredAt).toEqual({ ben: at });
      const later = tick();
      await read("ben", url);
      expect(store.doc(`conversations/${id}`)?.readAt).toEqual({ ben: later });
      expect((await send("ben", url)).statusCode).toBe(201);
    });
  }
});

describe("rate limits", () => {
  it(`/received takes ${receivedLimit.max} a minute per caller, then 429`, async () => {
    const codes: number[] = [];
    for (let i = 0; i <= receivedLimit.max; i++) codes.push((await received("ben")).statusCode);
    expect(codes.slice(0, receivedLimit.max).every((c) => c === 204)).toBe(true);
    expect(codes[receivedLimit.max]).toBe(429);
    expect((await received("amy")).statusCode).toBe(204);
  });

  it("still works once heavy typing has used up the caller's other writes", async () => {
    let last = 204;
    for (let i = 0; i < 130; i++) last = (await call("PUT", `${base}/typing`, { typing: true }, "ben")).statusCode;
    expect(last).toBe(429);
    expect((await received("ben")).statusCode).toBe(204);
    expect(store.doc(CONV)?.deliveredAt).toHaveProperty("ben");
  });

  it("doesn't use up the caller's other writes", async () => {
    for (let i = 0; i < 150; i++) await received("ben");
    expect((await call("PUT", `${base}/typing`, { typing: true }, "ben")).statusCode).toBe(204);
  });

  it("counts calls that fail against the any-write limit", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 121; i++) codes.push((await received("cal")).statusCode);
    expect(codes.slice(0, 120).every((c) => c === 404)).toBe(true);
    expect(codes[120]).toBe(429);
  });
});
