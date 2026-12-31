// A youth team's shared event never leaves the `browse` callables with its location
// (npm run test:server): `feed`, `post` and `profile` answer posts without `event`.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { adults } from "../../src/browse/adults";
import { feed, post, profile } from "../../src/browse/functions";

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();
const run = `be${Date.now()}`;
const author = `${run}_au`;
const postId = `${run}_p`;
const repostId = `${run}_r`;

const call = (fn: unknown, data: unknown, uid?: string) =>
  (fn as { run: (r: unknown) => Promise<any> }).run({ data, auth: uid ? { uid, token: {} } : undefined, rawRequest: { headers: {}, ip: "127.0.0.1" } });

const event = { teamId: `${run}_youth`, teamName: "Youth Secret", title: "Practice", location: "12 Secret Lane" };

beforeAll(async () => {
  await db.doc(`profiles/${author}`).set({ name: "Pat", private: false });
  await db.doc(`posts/${postId}`).set({ authorId: author, kind: "event", body: "come", event, createdAt: Timestamp.now() });
  await db.doc(`posts/${repostId}`).set({ authorId: author, kind: "repost", repostOf: { authorId: author, body: "o", event }, createdAt: Timestamp.now() });
});
afterEach(() => vi.restoreAllMocks());

describe("browse callables and shared team events", () => {
  it("feed, post and profile return no event or location", async () => {
    vi.spyOn(adults, "hidden").mockResolvedValue(new Set());
    const f = await call(feed, {});
    const mine = f.posts.filter((p: { id: string }) => [postId, repostId].includes(p.id));
    expect(mine.length).toBe(2);
    const one = await call(post, { id: postId });
    const pr = await call(profile, { uid: author }, "viewer1");
    const all = [...mine, one.post, ...pr.posts.filter((p: { id: string }) => [postId, repostId].includes(p.id))];
    expect(pr.posts.length).toBeGreaterThanOrEqual(2);
    for (const p of all) {
      expect(p.data.event).toBeUndefined();
      expect(p.data.repostOf?.event).toBeUndefined();
    }
    const text = JSON.stringify(all);
    expect(text).not.toContain("12 Secret Lane");
    expect(text).not.toContain("Youth Secret");
    expect(one.post.data.body).toBe("come");
  });
});
