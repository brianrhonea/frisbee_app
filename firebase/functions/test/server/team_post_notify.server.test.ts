// notifyTeamPost (the teamPost trigger's body) against the Firestore
// emulator (npm run test:server): an ordinary team post notifies followers;
// the automatic score post (kind "score") never does.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { notifyTeamPost } from "../../src/notifications/triggers";

vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();
let next = 0;

async function setup() {
  const n = ++next;
  const teamId = `tp_team${n}_${Date.now()}`;
  const fan = `tp_fan${n}_${Date.now()}`;
  await db.doc(`teams/${teamId}`).set({ name: "Hosts", memberIds: [], publicPage: true });
  await db.doc(`users/${fan}/follows/team_${teamId}`).set({ key: `team_${teamId}`, notify: true });
  return { teamId, fan, feed: () => db.collection(`users/${fan}/notifications`).get() };
}

describe("notifyTeamPost", () => {
  it("notifies followers of an ordinary public team post", async () => {
    const s = await setup();
    await notifyTeamPost(s.teamId, { kind: "text", title: "Tryouts", body: "Sunday", public: true, authorId: "coach" });
    expect((await s.feed()).size).toBe(1);
  });

  it("notifies for a post with no kind", async () => {
    const s = await setup();
    await notifyTeamPost(s.teamId, { title: "Hi", body: "x", public: true, authorId: "coach" });
    expect((await s.feed()).size).toBe(1);
  });

  it("sends nothing for a score post, even from a followed team and tournament", async () => {
    const s = await setup();
    await db.doc(`users/${s.fan}/follows/tournament_${s.teamId}_t1`).set({ key: `tournament_${s.teamId}_t1`, notify: true });
    await notifyTeamPost(s.teamId, {
      kind: "score",
      score: { tournamentId: "t1", divisionId: "d1", gameId: "g1", scoreA: 13, scoreB: 11 },
      tournamentKey: `tournament_${s.teamId}_t1`,
      title: "Final score",
      body: "A 13–11 B",
      public: true,
      authorId: "system",
    });
    expect((await s.feed()).size).toBe(0);
  });
});
