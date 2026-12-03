// The firstGameAt backfill against the Firestore emulator (npm run test:server):
// the dry run writes nothing, --apply writes only what differs, and a rerun
// changes nothing.

import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { runBackfill } from "../../scripts/backfill-first-game-at";

vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();
const ts = (iso: string) => Timestamp.fromDate(new Date(iso));

describe("backfillFirstGameAt", () => {
  it("dry run reads only; apply sets the missing and stale ones; a rerun is a no-op", async () => {
    const run = `bf${Date.now()}`;
    const id = (n: string) => `${run}_${n}`;
    await db.doc(`tournaments/${id("missing")}`).set({ name: "A", startsOn: ts("2027-03-01T05:00:00Z") });
    await db.doc(`tournaments/${id("missing")}/divisions/d1/games/g1`).set({ startsAt: ts("2027-03-01T17:00:00Z") });
    await db.doc(`tournaments/${id("missing")}/divisions/d1/games/g2`).set({ startsAt: ts("2027-03-01T15:00:00Z") });
    await db.doc(`tournaments/${id("missing")}/divisions/d2/games/g1`).set({ startsAt: null });
    await db.doc(`tournaments/${id("stale")}`).set({ name: "B", startsOn: ts("2027-04-01T05:00:00Z"), firstGameAt: ts("2020-01-01T00:00:00Z") });
    await db.doc(`tournaments/${id("stale")}/divisions/d1/games/g1`).set({ startsAt: null });
    // No games at all: null.
    await db.doc(`tournaments/${id("nogames")}`).set({ name: "E", startsOn: ts("2027-07-01T05:00:00Z"), firstGameAt: ts("2020-01-01T00:00:00Z") });
    await db.doc(`tournaments/${id("untimed")}`).set({ name: "C", startsOn: ts("2027-05-01T05:00:00Z") });
    await db.doc(`tournaments/${id("untimed")}/divisions/d1/games/g1`).set({ startsAt: null });
    await db.doc(`tournaments/${id("fine")}`).set({ name: "D", startsOn: ts("2027-06-01T05:00:00Z"), firstGameAt: ts("2027-06-01T05:00:00Z") });
    await db.doc(`tournaments/${id("fine")}/divisions/d1/games/g1`).set({});

    const lines: string[] = [];
    const mine = (r: { changes: Array<{ id: string }> }) => r.changes.filter((c) => c.id.startsWith(run)).map((c) => c.id.slice(run.length + 1)).sort();

    const dry = await runBackfill(db, false, (m) => lines.push(m));
    expect(dry.written).toBe(0);
    expect(mine(dry)).toEqual(["missing", "nogames", "stale", "untimed"]);
    expect((await db.doc(`tournaments/${id("missing")}`).get()).get("firstGameAt")).toBeUndefined();
    expect(lines.some((l) => l.includes("would set") && l.includes(id("missing")))).toBe(true);

    const applied = await runBackfill(db, true, () => {});
    expect(mine(applied)).toEqual(["missing", "nogames", "stale", "untimed"]);
    const first = async (n: string) => (await db.doc(`tournaments/${id(n)}`).get()).get("firstGameAt")?.toDate().toISOString();
    expect(await first("missing")).toBe("2027-03-01T15:00:00.000Z");
    expect(await first("stale")).toBe("2027-04-01T05:00:00.000Z");
    expect(await first("untimed")).toBe("2027-05-01T05:00:00.000Z");
    expect(await first("nogames")).toBeUndefined();
    expect(await first("fine")).toBe("2027-06-01T05:00:00.000Z");

    const again = await runBackfill(db, true, () => {});
    expect(mine(again)).toEqual([]);
  });
});
