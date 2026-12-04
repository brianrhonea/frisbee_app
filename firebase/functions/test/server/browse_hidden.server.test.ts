// The hidden official organization in the browse functions, against the
// Firestore emulator (npm run test:server): its page and search entry are
// never served, even from a listing left over, and the `teamHidden` trigger
// removes the listing when a team becomes hidden.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeAll, describe, expect, it } from "vitest";

import { events, search, team, teamHidden } from "../../src/browse/functions";

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();

const call = (fn: unknown, data: unknown, uid = "viewerHidden1") =>
  (fn as { run: (r: unknown) => Promise<any> }).run({ data, auth: { uid, token: {} }, rawRequest: { headers: {}, ip: "127.0.0.1" } });

const trigger = (teamId: string, before: Record<string, unknown>, after: Record<string, unknown>) =>
  (teamHidden as unknown as { run: (e: unknown) => Promise<void> }).run({
    params: { teamId },
    data: { before: { data: () => before }, after: { data: () => after } },
  });

const listing = (name: string) => ({
  name, division: "mixed", level: "club", city: "Denver", keywords: ["zorkhidden"],
});

beforeAll(async () => {
  // An ordinary team, an official but visible one, and a hidden one with a stale listing.
  await db.doc("teams/hoPlain").set({ name: "Plain", kind: "team" });
  await db.doc("teamDirectory/hoPlain").set(listing("Plain"));
  await db.doc("teams/hoOfficial").set({ name: "Official", kind: "organization", official: true });
  await db.doc("teamDirectory/hoOfficial").set({ ...listing("Official"), kind: "organization", official: true });
  await db.doc("teams/hoHidden").set({ name: "Hylite", kind: "organization", official: true, hidden: true });
  await db.doc("teamDirectory/hoHidden").set({ ...listing("Hylite"), kind: "organization", official: true });
});

describe("browse callables and a hidden official organization", () => {
  it("its page is not found, even with a listing left over; ordinary and official-only pages answer", async () => {
    await expect(call(team, { id: "hoHidden" })).rejects.toThrow(/No such team/);
    expect((await call(team, { id: "hoPlain" })).listing).toMatchObject({ name: "Plain" });
    expect((await call(team, { id: "hoOfficial" })).listing).toMatchObject({ name: "Official" });
  });

  it("search leaves it out and keeps the others", async () => {
    const found = await call(search, { kind: "teams", key: "zorkhidden" });
    const ids = found.results.map((r: { id: string }) => r.id).sort();
    expect(ids).toEqual(["hoOfficial", "hoPlain"]);
  });

  it("the events list drops a hidden organization's public events and group tournaments, even with a leftover", async () => {
    const soon = Timestamp.fromMillis(Date.now() + 86_400_000);
    await db.doc("teams/hoHidden/publicEvents/hoE1").set({ title: "Staff game", startsAt: soon });
    await db.doc("teams/hoPlain/publicEvents/hoE2").set({ title: "Open game", startsAt: soon });
    await db.doc("tournamentDirectory/hoHidden_g1").set({ groupId: "hoHidden", tournamentId: "g1", name: "Hat", startsAt: soon });
    await db.doc("tournamentDirectory/hoPlain_g1").set({ groupId: "hoPlain", tournamentId: "g1", name: "Plain Hat", startsAt: soon });
    const body = await call(events, {});
    const ours = body.events.filter((e: { id: string }) => ["hoE1", "hoE2"].includes(e.id));
    expect(ours.map((e: { id: string }) => e.id)).toEqual(["hoE2"]);
    const hats = body.tournaments.filter((t: { id: string }) => t.id.startsWith("ho")).map((t: { id: string }) => t.id);
    expect(hats).toEqual(["hoPlain_g1"]);
  });

  it("hidden without official means nothing: the team stays listed", async () => {
    await db.doc("teams/hoOnlyHidden").set({ name: "Odd", kind: "team", hidden: true });
    await db.doc("teamDirectory/hoOnlyHidden").set(listing("Odd"));
    expect((await call(team, { id: "hoOnlyHidden" })).listing).toMatchObject({ name: "Odd" });
    await trigger("hoOnlyHidden", { name: "Odd" }, { name: "Odd", hidden: true });
    expect((await db.doc("teamDirectory/hoOnlyHidden").get()).exists).toBe(true);
  });
});

describe("teamHidden trigger", () => {
  it("removes the listing when a team becomes hidden", async () => {
    await db.doc("teams/hoBecomes").set({ name: "Soon", kind: "organization", official: true, hidden: true });
    await db.doc("teamDirectory/hoBecomes").set({ ...listing("Soon"), kind: "organization" });
    await trigger("hoBecomes", { name: "Soon", official: true }, { name: "Soon", official: true, hidden: true });
    expect((await db.doc("teamDirectory/hoBecomes").get()).exists).toBe(false);
  });

  it("does nothing for other updates: ordinary, already hidden, unhidden", async () => {
    await trigger("hoPlain", { name: "Plain" }, { name: "Plain 2" });
    await trigger("hoOfficial", { name: "Official" }, { name: "Official", official: true });
    // Already hidden before: a later edit doesn't re-delete (nothing to do, and no error).
    await trigger("hoHidden", { name: "Hylite", official: true, hidden: true }, { name: "Hylite 2", official: true, hidden: true });
    // Unhidden: a listing is not created by the trigger (the owner republishes it).
    await trigger("hoUnhidden", { name: "Back", official: true, hidden: true }, { name: "Back", official: true });
    expect((await db.doc("teamDirectory/hoPlain").get()).exists).toBe(true);
    expect((await db.doc("teamDirectory/hoOfficial").get()).exists).toBe(true);
    expect((await db.doc("teamDirectory/hoHidden").get()).exists).toBe(true);
    expect((await db.doc("teamDirectory/hoUnhidden").get()).exists).toBe(false);
  });
});
