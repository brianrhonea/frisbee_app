import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteField, doc, setDoc, updateDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Ready-made cover designs (packages/shared/src/covers.ts): the `coverPreset`
// field on profiles (beside headerUrl), and on teams, groups and clubs
// (teams/{id} and teamDirectory/{id}). Run with `npm run test:rules`.

let env: RulesTestEnvironment;

const OWNER = "owner";
const ADMIN = "admin"; // a coach: manageTeam
const PLAYER = "player";
const OUTSIDER = "outsider";
const COMPLETE = { email_verified: true, ageOk: true, terms: 1 };
const db = (uid: string) => env.authenticatedContext(uid, COMPLETE).firestore();

// The shared list (packages/shared/fixtures/cover_presets/cases.json), read here
// because the functions package can't import packages/shared.
const fixtureIds: string[] = (
  JSON.parse(readFileSync(join(__dirname, "../../../../packages/shared/fixtures/cover_presets/cases.json"), "utf8")) as {
    cases: Array<{ presets: Array<{ id: string }> }>;
  }
).cases[0]!.presets.map((p) => p.id);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-frisbee",
    firestore: { rules: readFileSync(join(__dirname, "../../../firestore.rules"), "utf8") },
  });
}, 60_000);
afterAll(() => env.cleanup());

const own = (uid: string) =>
  `https://firebasestorage.googleapis.com/v0/b/frisbee-app-brianrhonea-dev.firebasestorage.app/o/users%2F${uid}%2Fprofile%2Fh.jpg?alt=media&token=t`;

describe("profile coverPreset", () => {
  const profile = (extra: Record<string, unknown> = {}) => ({
    name: "Pat Player",
    keywords: ["pat"],
    photoUrl: null,
    adult: true,
    updatedAt: serverTimestamp(),
    ...extra,
  });
  const ref = (uid = PLAYER) => doc(db(uid), "profiles", PLAYER);
  // The server marks adults (adult: true) and a client can't create a profile with it, so the profile exists already.
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "profiles", PLAYER), { name: "Pat Player", keywords: ["pat"], adult: true }),
    );
  });

  it("accepts every design id and clears with null or by leaving it out", async () => {
    expect(fixtureIds).toHaveLength(19);
    for (const id of fixtureIds) await assertSucceeds(setDoc(ref(), profile({ coverPreset: id })));
    await assertSucceeds(setDoc(ref(), profile({ coverPreset: null })));
    await assertSucceeds(setDoc(ref(), profile()));
  });

  it("sets and clears it on an existing profile", async () => {
    await assertSucceeds(setDoc(ref(), profile()));
    await assertSucceeds(updateDoc(ref(), { coverPreset: "beach", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref(), { coverPreset: deleteField(), updatedAt: serverTimestamp() }));
  });

  it("refuses an id that isn't a design", async () => {
    for (const bad of ["nope", "", "Beach", "beach ", "../beach", 7, true, ["beach"], { id: "beach" }]) {
      await assertFails(setDoc(ref(), profile({ coverPreset: bad })));
    }
  });

  it("refuses a design and a header photo together, but allows either alone", async () => {
    await assertFails(setDoc(ref(), profile({ coverPreset: "beach", headerUrl: own(PLAYER) })));
    await assertSucceeds(setDoc(ref(), profile({ coverPreset: "beach", headerUrl: null })));
    await assertSucceeds(setDoc(ref(), profile({ coverPreset: null, headerUrl: own(PLAYER) })));
    // Picking a design while a photo is stored must remove the photo in the same write.
    await assertFails(updateDoc(ref(), { coverPreset: "park", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref(), { coverPreset: "park", headerUrl: deleteField(), updatedAt: serverTimestamp() }));
    // And a photo over a design.
    await assertFails(updateDoc(ref(), { headerUrl: own(PLAYER), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref(), { headerUrl: own(PLAYER), coverPreset: deleteField(), updatedAt: serverTimestamp() }));
  });

  it("only the owner writes their profile", async () => {
    await assertFails(setDoc(doc(db(OUTSIDER), "profiles", PLAYER), profile({ coverPreset: "beach" })));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), "profiles", PLAYER), profile({ coverPreset: "beach" })));
  });
});

describe("team, group and club coverPreset", () => {
  const TEAM = "team1";
  const GROUP = "group1";
  const CLUB = "club1";
  const base = (extra: Record<string, unknown>) => ({
    name: "Thing",
    division: "mixed",
    level: "college",
    city: "",
    ownerId: OWNER,
    members: { [OWNER]: "owner", [ADMIN]: "coach", [PLAYER]: "player" },
    memberIds: [OWNER, ADMIN, PLAYER],
    memberNames: { [OWNER]: "O", [ADMIN]: "A", [PLAYER]: "P" },
    ...extra,
  });
  const listing = (extra: Record<string, unknown> = {}) => ({
    name: "Thing",
    division: "mixed",
    level: "college",
    city: "",
    keywords: ["t"],
    ...extra,
  });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      await setDoc(doc(fs, "teams", TEAM), base({}));
      await setDoc(
        doc(fs, "teams", GROUP),
        base({ kind: "community", level: "pickup", description: "", requiresApproval: false, location: null }),
      );
      await setDoc(
        doc(fs, "teams", CLUB),
        base({ kind: "organization", level: "pickup", description: "", requiresApproval: false, location: null }),
      );
    });
  });

  for (const [what, id] of [["team", TEAM], ["group", GROUP], ["club", CLUB]] as const) {
    it(`a ${what} admin sets and clears its cover design`, async () => {
      for (const who of [OWNER, ADMIN]) {
        await assertSucceeds(updateDoc(doc(db(who), "teams", id), { coverPreset: "grad-ocean" }));
        await assertSucceeds(updateDoc(doc(db(who), "teams", id), { coverPreset: null }));
      }
      await assertSucceeds(updateDoc(doc(db(ADMIN), "teams", id), { coverPreset: "disc-closeup" }));
      await assertSucceeds(updateDoc(doc(db(ADMIN), "teams", id), { coverPreset: deleteField() }));
    });

    it(`a ${what} admin can't set an unknown design`, async () => {
      for (const bad of ["nope", "", "Beach", 3, ["beach"]]) {
        await assertFails(updateDoc(doc(db(ADMIN), "teams", id), { coverPreset: bad }));
      }
    });

    it(`a ${what} member who isn't an admin, or an outsider, can't set it`, async () => {
      await assertFails(updateDoc(doc(db(PLAYER), "teams", id), { coverPreset: "beach" }));
      await assertFails(updateDoc(doc(db(OUTSIDER), "teams", id), { coverPreset: "beach" }));
      await assertFails(updateDoc(doc(env.unauthenticatedContext().firestore(), "teams", id), { coverPreset: "beach" }));
    });
  }

  it("the directory listing carries the same design as the team, and nothing else", async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), "teams", TEAM), { coverPreset: "park" }));
    const ref = (uid: string) => doc(db(uid), "teamDirectory", TEAM);
    await assertFails(setDoc(ref(ADMIN), listing()));
    await assertFails(setDoc(ref(ADMIN), listing({ coverPreset: "beach" })));
    await assertSucceeds(setDoc(ref(ADMIN), listing({ coverPreset: "park" })));
    await assertFails(setDoc(ref(PLAYER), listing({ coverPreset: "park" })));
    await assertFails(setDoc(ref(OUTSIDER), listing({ coverPreset: "park" })));
    // Clearing: the team and its listing change together in one batch.
    const fs = db(ADMIN);
    const batch = writeBatch(fs);
    batch.update(doc(fs, "teams", TEAM), { coverPreset: deleteField() });
    batch.set(doc(fs, "teamDirectory", TEAM), listing());
    await assertSucceeds(batch.commit());
  });

  it("an admin sets team and listing together in one batch, as the app does", async () => {
    const fs = db(ADMIN);
    const batch = writeBatch(fs);
    batch.update(doc(fs, "teams", GROUP), { coverPreset: "solid-teal" });
    batch.set(doc(fs, "teamDirectory", GROUP), listing({ level: "pickup", kind: "community", description: "", requiresApproval: false, coverPreset: "solid-teal", location: null }));
    await assertSucceeds(batch.commit());
  });

  it("a listing can't take an unknown design", async () => {
    await assertFails(setDoc(doc(db(ADMIN), "teamDirectory", TEAM), listing({ coverPreset: "nope" })));
  });

  it("a new team can't be created with a design in it (set it by editing)", async () => {
    await assertFails(
      setDoc(doc(db(OUTSIDER), "teams", "t9"), {
        name: "New", division: "open", level: "college", city: "", ownerId: OUTSIDER,
        members: { [OUTSIDER]: "owner" }, memberIds: [OUTSIDER], memberNames: { [OUTSIDER]: "Me" },
        coverPreset: "beach",
      }),
    );
  });
});
