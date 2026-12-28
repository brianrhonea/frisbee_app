import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

// The hidden official organization (`teams/{id}` with official + hidden,
// set only by firebase/scripts/set-official.mjs): not listed, not joinable,
// still a host. Each denial has a control against an ordinary organization
// so a rule that denies everything can't pass. Run with `npm run test:rules`.

let env: RulesTestEnvironment;

const OWNER = "owner";
const STAFF = "staff"; // added as a coach by set-staff.mjs --host
const OUTSIDER = "outsider";
const HIDDEN = "hylite";
const PLAIN = "plainorg"; // an ordinary (not official, not hidden) organization
const OFFICIAL = "officialorg"; // official, not hidden
const T = "t1";
const COMPLETE = { email_verified: true, ageOk: true, terms: 1 };
const db = (uid: string) => env.authenticatedContext(uid, COMPLETE).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-frisbee",
    firestore: { rules: readFileSync(join(__dirname, "../../../firestore.rules"), "utf8") },
  });
}, 60_000);
afterAll(() => env.cleanup());

const org = (extra: Record<string, unknown> = {}) => ({
  name: "Hylite",
  kind: "organization",
  division: "mixed",
  level: "pickup",
  city: "",
  description: "",
  requiresApproval: false,
  location: null,
  ownerId: OWNER,
  members: { [OWNER]: "owner", [STAFF]: "coach" },
  memberIds: [OWNER, STAFF],
  memberNames: { [OWNER]: "Owner", [STAFF]: "Staff" },
  ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, "teams", HIDDEN), org({ official: true, hidden: true }));
    await setDoc(doc(fs, "teams", PLAIN), org({ name: "Plain Org" }));
    await setDoc(doc(fs, "teams", OFFICIAL), org({ name: "Official Org", official: true }));
  });
});

const joinUpdate = (uid = OUTSIDER) => ({
  [`members.${uid}`]: "player",
  [`memberNames.${uid}`]: "New Player",
  memberIds: arrayUnion(uid),
});

describe("a client can't set or clear hidden (or official)", () => {
  it("not on the organization, by its owner or a coach", async () => {
    for (const uid of [OWNER, STAFF]) {
      const ref = doc(db(uid), "teams", HIDDEN);
      await assertFails(updateDoc(ref, { hidden: false }));
      await assertFails(updateDoc(ref, { hidden: deleteField() }));
      await assertFails(updateDoc(ref, { official: false }));
      await assertFails(updateDoc(ref, { official: deleteField() }));
      await assertFails(updateDoc(ref, { name: "Renamed", hidden: false }));
    }
    // An outsider can't touch it at all.
    await assertFails(updateDoc(doc(db(OUTSIDER), "teams", HIDDEN), { hidden: false }));
  });

  it("not on an ordinary or an official-only organization", async () => {
    await assertFails(updateDoc(doc(db(OWNER), "teams", PLAIN), { hidden: true }));
    await assertFails(updateDoc(doc(db(OWNER), "teams", PLAIN), { official: true, hidden: true }));
    await assertFails(updateDoc(doc(db(OWNER), "teams", OFFICIAL), { hidden: true }));
  });

  it("not when creating an organization", async () => {
    await assertFails(
      setDoc(doc(db(OUTSIDER), "teams", "mine"), org({ ownerId: OUTSIDER, members: { [OUTSIDER]: "owner" }, memberIds: [OUTSIDER], memberNames: { [OUTSIDER]: "Me" }, official: true, hidden: true })),
    );
    await assertFails(
      setDoc(doc(db(OUTSIDER), "teams", "mine"), org({ ownerId: OUTSIDER, members: { [OUTSIDER]: "owner" }, memberIds: [OUTSIDER], memberNames: { [OUTSIDER]: "Me" }, hidden: true })),
    );
    // Control: the same organization without them is created.
    await assertSucceeds(
      setDoc(doc(db(OUTSIDER), "teams", "mine"), org({ ownerId: OUTSIDER, members: { [OUTSIDER]: "owner" }, memberIds: [OUTSIDER], memberNames: { [OUTSIDER]: "Me" } })),
    );
  });

  it("its owner still edits the details the rules allow (control)", async () => {
    await assertSucceeds(updateDoc(doc(db(OWNER), "teams", HIDDEN), { name: "Hylite Events", city: "Denver" }));
  });
});

describe("nobody joins or is added to it", () => {
  it("an open join of the organization (even with no approval needed) fails; an ordinary one works", async () => {
    await assertFails(updateDoc(doc(db(OUTSIDER), "teams", HIDDEN), joinUpdate()));
    await assertSucceeds(updateDoc(doc(db(OUTSIDER), "teams", PLAIN), joinUpdate()));
  });

  it("joining with a live code or link fails", async () => {
    const code = { teamId: HIDDEN, createdBy: OWNER, createdAt: new Date(), ttl: 3600, expiresAt: new Date(Date.now() + 3600_000) };
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "inviteCodes", "ABCDEFGHJKLMNPQRSTUV"), code));
    const fs = db(OUTSIDER);
    await assertFails(
      writeBatch(fs)
        .set(doc(fs, "teams", HIDDEN, "joins", OUTSIDER), { code: "ABCDEFGHJKLMNPQRSTUV" })
        .update(doc(fs, "teams", HIDDEN), joinUpdate())
        .commit(),
    );
  });

  it("accepting an invite fails, and no one sends one", async () => {
    const invite = { teamName: "Hylite", kind: "organization", invitedBy: OWNER, invitedByName: "O", createdAt: serverTimestamp() };
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "profiles", OUTSIDER), { name: "Outsider", keywords: [], photoUrl: null, adult: true }),
    );
    // Control: the owner of an ordinary organization invites.
    await assertSucceeds(setDoc(doc(db(OWNER), "users", OUTSIDER, "teamInvites", PLAIN), { ...invite, teamName: "Plain Org" }));
    // Neither its owner nor a coach invites to the hidden one.
    await assertFails(setDoc(doc(db(OWNER), "users", OUTSIDER, "teamInvites", HIDDEN), invite));
    await assertFails(setDoc(doc(db(STAFF), "users", OUTSIDER, "teamInvites", HIDDEN), { ...invite, invitedBy: STAFF }));
    // An invite already waiting (sent before it was hidden) can't be accepted.
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "users", OUTSIDER, "teamInvites", HIDDEN), { ...invite, createdAt: new Date() }),
    );
    const fs = db(OUTSIDER);
    await assertFails(
      writeBatch(fs)
        .update(doc(fs, "teams", HIDDEN), joinUpdate())
        .delete(doc(fs, "users", OUTSIDER, "teamInvites", HIDDEN))
        .commit(),
    );
  });

  it("no one creates a join request for it; an approval group's still works", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "teams", HIDDEN), { requiresApproval: true });
      await updateDoc(doc(ctx.firestore(), "teams", PLAIN), { requiresApproval: true });
    });
    const request = { name: "N", createdAt: serverTimestamp() };
    await assertFails(setDoc(doc(db(OUTSIDER), "teams", HIDDEN, "joinRequests", OUTSIDER), request));
    await assertSucceeds(setDoc(doc(db(OUTSIDER), "teams", PLAIN, "joinRequests", OUTSIDER), request));
  });

  it("a request left from before can't be approved into membership", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "teams", HIDDEN), { requiresApproval: true });
      await setDoc(doc(ctx.firestore(), "teams", HIDDEN, "joinRequests", OUTSIDER), { name: "N", createdAt: new Date() });
    });
    const fs = db(OWNER);
    await assertFails(
      writeBatch(fs)
        .update(doc(fs, "teams", HIDDEN), joinUpdate())
        .delete(doc(fs, "teams", HIDDEN, "joinRequests", OUTSIDER))
        .commit(),
    );
  });

  it("no one mints an invite code or link for it; an ordinary organization's are minted", async () => {
    const code = (teamId: string) => ({
      teamId,
      createdBy: OWNER,
      createdAt: serverTimestamp(),
      ttl: 3600,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await assertFails(setDoc(doc(db(OWNER), "inviteCodes", "ABCDEFGHJKLMNPQRSTUV"), code(HIDDEN)));
    await assertSucceeds(setDoc(doc(db(OWNER), "inviteCodes", "ABCDEFGHJKLMNPQRSTUW"), code(PLAIN)));
  });

  it("a team can't ask to join it as a community; an ordinary organization takes the request", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "teams", "team1"), {
        name: "Team", division: "mixed", level: "college", city: "", ownerId: OUTSIDER,
        members: { [OUTSIDER]: "owner" }, memberIds: [OUTSIDER], memberNames: { [OUTSIDER]: "Me" },
      }),
    );
    const ask = (orgId: string) => {
      const fs = db(OUTSIDER);
      return writeBatch(fs)
        .update(doc(fs, "teams", "team1"), { orgId, orgName: "Org" })
        .set(doc(fs, "teams", orgId, "linkRequests", "team1"), {
          teamName: "Team", division: "mixed", requestedBy: OUTSIDER, requestedByName: "Me", createdAt: serverTimestamp(),
        })
        .commit();
    };
    await assertFails(ask(HIDDEN));
    await assertSucceeds(ask(PLAIN));
  });
});

describe("it is never listed", () => {
  const listing = (extra: Record<string, unknown> = {}) => ({
    name: "Hylite", division: "mixed", level: "pickup", city: "", kind: "organization",
    description: "", requiresApproval: false, location: null, keywords: ["hylite"], ...extra,
  });

  it("its owner and coaches can't publish a directory listing; an ordinary organization's can", async () => {
    await assertFails(setDoc(doc(db(OWNER), "teamDirectory", HIDDEN), listing({ official: true })));
    await assertFails(setDoc(doc(db(STAFF), "teamDirectory", HIDDEN), listing({ official: true })));
    await assertFails(setDoc(doc(db(OWNER), "teamDirectory", HIDDEN), listing()));
    await assertSucceeds(setDoc(doc(db(OWNER), "teamDirectory", PLAIN), listing({ name: "Plain Org" })));
  });

  it("the batch that hides it can't leave a listing either (the check reads the team after the write)", async () => {
    const fs = db(OWNER);
    await assertFails(
      writeBatch(fs)
        .update(doc(fs, "teams", HIDDEN), { name: "Hylite 2" })
        .set(doc(fs, "teamDirectory", HIDDEN), listing({ name: "Hylite 2", official: true }))
        .commit(),
    );
  });
});

describe("no other public rows that would name it", () => {
  it("its managers can't write public events or in-group tournaments (with a listing); an ordinary organization's can", async () => {
    const pub = { title: "Open game", type: "game", startsAt: new Date(Date.now() + 86_400_000), endsAt: null, location: "", notes: "", updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(db(OWNER), "teams", HIDDEN, "publicEvents", "e1"), pub));
    await assertFails(setDoc(doc(db(STAFF), "teams", HIDDEN, "publicEvents", "e1"), pub));
    await assertSucceeds(setDoc(doc(db(OWNER), "teams", PLAIN, "publicEvents", "e1"), pub));

    const group = (groupId: string) => ({
      groupId,
      tournamentId: "gt1",
      name: "Hat",
      startsAt: new Date(Date.now() + 86_400_000),
      endsOn: null,
      status: "setup",
      format: "singleElim",
    });
    await assertFails(setDoc(doc(db(OWNER), "tournamentDirectory", `${HIDDEN}_gt1`), group(HIDDEN)));
    await assertSucceeds(setDoc(doc(db(OWNER), "tournamentDirectory", `${PLAIN}_gt1`), group(PLAIN)));
    const gt = (uid: string, teamId: string) => doc(db(uid), "teams", teamId, "groupTournaments", "gt1");
    const body = {
      name: "Hat", eventId: null, settings: {}, status: "setup", teams: [], participantIds: [], captains: {},
      createdBy: OWNER, createdAt: serverTimestamp(),
    };
    await assertFails(setDoc(gt(OWNER, HIDDEN), body));
    await assertSucceeds(setDoc(gt(OWNER, PLAIN), body));
  });
});

describe("it still hosts events", () => {
  // Firestore refuses undefined, so a field passed as undefined is left off.
  const event = (extra: Record<string, unknown> = {}) => Object.fromEntries(Object.entries({
    hostId: HIDDEN,
    hostName: "Hylite",
    hostKind: "organization",
    hostOfficial: true,
    hostHidden: true,
    name: "Hylite Open",
    startsOn: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    endsOn: null,
    description: "",
    location: "City Park",
    visibility: "public",
    entryType: "teams",
    status: "draft",
    bidFee: null,
    divisions: [],
    createdBy: OWNER,
    createdAt: serverTimestamp(),
    ...extra,
  }).filter(([, v]) => v !== undefined));
  const tRef = (uid: string, id = T) => doc(db(uid), "tournaments", id);

  it("its owner and its staff (coaches) create events with the badge and the hidden marker", async () => {
    await assertSucceeds(setDoc(tRef(OWNER), event()));
    await assertSucceeds(setDoc(tRef(STAFF, "t2"), event({ createdBy: STAFF })));
  });

  it("someone who isn't on it can't host as it", async () => {
    await assertFails(setDoc(tRef(OUTSIDER), event({ createdBy: OUTSIDER })));
  });

  it("hostHidden can't be forged: left off a hidden host, set on an ordinary one, or set false", async () => {
    await assertFails(setDoc(tRef(OWNER), event({ hostHidden: undefined })));
    await assertFails(setDoc(tRef(OWNER), event({ hostHidden: false })));
    await assertFails(setDoc(tRef(OWNER), event({ hostHidden: "yes" })));
    // On an ordinary organization and on an official one that isn't hidden.
    await assertFails(setDoc(tRef(OWNER), event({ hostId: PLAIN, hostName: "Plain Org", hostKind: "organization", hostOfficial: false })));
    await assertFails(setDoc(tRef(OWNER), event({ hostId: OFFICIAL, hostName: "Official Org" })));
    // Controls: those hosts create events without it.
    await assertSucceeds(setDoc(tRef(OWNER), event({ hostId: PLAIN, hostName: "Plain Org", hostKind: "organization", hostOfficial: false, hostHidden: undefined })));
    await assertSucceeds(setDoc(tRef(OWNER, "t3"), event({ hostId: OFFICIAL, hostName: "Official Org", hostHidden: undefined })));
  });

  it("an edit keeps the marker: it can't be dropped, flipped or added", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "tournaments", T), event({ createdAt: new Date() })),
    );
    await assertSucceeds(updateDoc(tRef(OWNER), { name: "Hylite Open 2027" }));
    await assertFails(updateDoc(tRef(OWNER), { hostHidden: false }));
    await assertFails(updateDoc(tRef(OWNER), { hostHidden: deleteField() }));
    await assertFails(updateDoc(tRef(STAFF), { hostHidden: false }));
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "tournaments", "t4"), event({ hostId: PLAIN, hostName: "Plain Org", hostKind: "organization", hostOfficial: false, hostHidden: undefined, createdAt: new Date() })),
    );
    await assertSucceeds(updateDoc(tRef(OWNER, "t4"), { name: "Plain event" }));
    await assertFails(updateDoc(tRef(OWNER, "t4"), { hostHidden: true }));
  });
});

describe("a host's name and kind are its team's own (impersonation)", () => {
  const ev = (extra: Record<string, unknown> = {}) => ({
    hostId: PLAIN, hostName: "Plain Org", hostKind: "organization", hostOfficial: false,
    name: "Open", startsOn: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), endsOn: null, description: "",
    location: "Park", visibility: "public", entryType: "teams", status: "draft", bidFee: null, divisions: [],
    createdBy: OWNER, createdAt: serverTimestamp(), ...extra,
  });
  const tRef = (uid: string, id = T) => doc(db(uid), "tournaments", id);

  it("create: another team can't claim the name Hylite or the wrong kind; its own name and kind are accepted", async () => {
    await assertFails(setDoc(tRef(OWNER), ev({ hostName: "Hylite" })));
    await assertFails(setDoc(tRef(OWNER), ev({ hostName: "Hylite", hostOfficial: true })));
    await assertFails(setDoc(tRef(OWNER), ev({ hostKind: "team" })));
    await assertSucceeds(setDoc(tRef(OWNER), ev()));
  });

  it("update: changing hostName or hostKind must match the team; other edits are unaffected", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "tournaments", T), ev({ createdAt: new Date() })));
    await assertFails(updateDoc(tRef(OWNER), { hostName: "Hylite" }));
    await assertFails(updateDoc(tRef(OWNER), { hostKind: "team" }));
    await assertSucceeds(updateDoc(tRef(OWNER), { name: "Open 2027" }));
    await assertSucceeds(updateDoc(tRef(OWNER), { hostName: "Plain Org" }));
  });

  it("an event saved after a team rename with an older name still saves while the name isn't touched", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "tournaments", T), ev({ hostName: "Old Name", createdAt: new Date() }));
    });
    await assertSucceeds(updateDoc(tRef(OWNER), { description: "now" }));
  });
});

describe("following a hidden organization directly", () => {
  const follow = (uid: string, teamId: string) =>
    setDoc(doc(db(uid), "users", uid, "follows", `team_${teamId}`), {
      key: `team_${teamId}`, type: "team", targetId: teamId, name: "Team", notify: true, createdAt: serverTimestamp(),
    });

  it("is denied for a hidden organization and allowed for an ordinary one", async () => {
    await assertFails(follow(OUTSIDER, HIDDEN));
    await assertSucceeds(follow(OUTSIDER, PLAIN));
    await assertSucceeds(follow(OUTSIDER, OFFICIAL));
  });

  it("a team that doesn't exist (any id) is still followable as before", async () => {
    await assertSucceeds(follow(OUTSIDER, "gone1"));
  });
});

describe("what a non-member can read of it", () => {
  it("not the organization, its member lists, its codes or requests; nothing is listed", async () => {
    await assertFails(getDoc(doc(db(OUTSIDER), "teams", HIDDEN)));
    await assertFails(getDocs(query(collection(db(OUTSIDER), "teams"), where("kind", "==", "organization"))));
    await assertFails(getDocs(collection(db(OUTSIDER), "teams", HIDDEN, "joinRequests")));
    await assertFails(getDoc(doc(db(OUTSIDER), "teams", HIDDEN, "joins", OWNER)));
    const listed = await assertSucceeds(getDoc(doc(db(OUTSIDER), "teamDirectory", HIDDEN)));
    if (listed.exists()) throw new Error("a hidden organization has a listing");
    // Members read it as before.
    await assertSucceeds(getDoc(doc(db(STAFF), "teams", HIDDEN)));
  });

  it("an event's own document (host name, badge, hostHidden) and the organization's public posts are readable", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      await setDoc(doc(fs, "tournaments", T), {
        hostId: HIDDEN, hostName: "Hylite", hostKind: "organization", hostOfficial: true, hostHidden: true,
        name: "Hylite Open", status: "registration", visibility: "public", startsOn: new Date(),
      });
      await setDoc(doc(fs, "teams", HIDDEN, "posts", "p1"), { title: "Update", body: "Pool play starts at 9", public: true, tournamentKey: `tournament_${HIDDEN}_${T}` });
      await setDoc(doc(fs, "teams", HIDDEN, "posts", "p2"), { title: "Staff only", body: "x", public: false });
    });
    const t = await getDoc(doc(db(OUTSIDER), "tournaments", T));
    if (t.data()?.hostName !== "Hylite" || t.data()?.hostHidden !== true) throw new Error("event doc not readable as expected");
    // Tournament announcements are public posts under the host (the event page reads them by hostId).
    await assertSucceeds(getDoc(doc(db(OUTSIDER), "teams", HIDDEN, "posts", "p1")));
    await assertFails(getDoc(doc(db(OUTSIDER), "teams", HIDDEN, "posts", "p2")));
  });
});
