// Marks a team as an official organizer (or takes it away): sets
// `teams/{id}.official`, which only admin tools can write (firestore.rules
// officialHost). Events it hosts carry the verified badge, it appears under
// "Official organizer" when hosting, and team listings show the mark.
//
// A HIDDEN official organization (`teams/{id}.hidden: true`, only meaningful
// with `official: true`) is a host that is not a page: Hylite staff host
// events as "Hylite" with the verified badge, but nobody can find it, open
// its page, join it or be invited. It has no teamDirectory listing (this
// script deletes any), and its events carry `hostHidden: true` (the API
// stamps it; this script brings existing events in step) so the apps show
// the host name as plain text. Clients can never set or clear `hidden`:
// only this script (the Admin SDK) writes it.
//
//   cd firebase/functions && npm ci            # for firebase-admin
//   node ../scripts/set-official.mjs <teamId>                    # dev
//   node ../scripts/set-official.mjs <teamId> --project prod     # prod
//   node ../scripts/set-official.mjs <teamId> --remove           # take it away (also unhides)
//   node ../scripts/set-official.mjs <teamId> --hidden           # make an existing official org hidden
//   node ../scripts/set-official.mjs <teamId> --unhide           # visible again (re-publish its listing in the app)
//   node ../scripts/set-official.mjs --create "Hylite" --owner you@example.com
//                                                                # a new hidden official organization
//   node ../scripts/set-official.mjs --list                      # official teams (hidden marked)
//   node ../scripts/set-official.mjs --find "Stall 10"           # team ids by name
//
// Setting up Hylite on dev (the owner's account becomes its owner; staff
// join it as coaches so they can host):
//   1. node ../scripts/set-official.mjs --create "Hylite" --owner <email>     # prints the id
//   2. node ../scripts/set-staff.mjs <email> --host <id>
//
// General staff (set-staff.mjs without --host) only get the badge and the
// report queue. Elevated staff (--host) can also host events as the
// official organization.
//
// Uses Application Default Credentials (`gcloud auth application-default
// login`); never a service-account key.

import { createRequire } from "node:module";

// firebase-admin is installed in firebase/functions, not beside this script.
const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const projects = {
  dev: "frisbee-app-brianrhonea-dev",
  prod: "frisbee-app-brianrhonea",
};

const args = process.argv.slice(2);
const valueAfter = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const name = valueAfter("--project") ?? "dev";
const project = projects[name] ?? name;
const remove = args.includes("--remove");
const list = args.includes("--list");
const hide = args.includes("--hidden");
const unhide = args.includes("--unhide");
const find = valueAfter("--find");
const create = valueAfter("--create");
const owner = valueAfter("--owner");
const flagValues = new Set([valueAfter("--project"), find, create, owner]);
const teamId = args.find((a) => !a.startsWith("--") && !flagValues.has(a));
const usage = () => {
  console.error("usage: node set-official.mjs <teamId> [--remove | --hidden | --unhide] [--project dev|prod|<id>]");
  console.error('       node set-official.mjs --create "<name>" --owner <email> [--project dev|prod|<id>]');
  console.error("       node set-official.mjs --list | --find <name> [--project dev|prod|<id>]");
  process.exit(2);
};
if (!project || project.startsWith("--")) usage();
if (create !== undefined) {
  if (!create.trim() || create.startsWith("--") || !owner || owner.startsWith("--") || teamId || remove || hide || unhide || list || find) usage();
} else if (owner !== undefined) {
  usage();
} else if ((!teamId && !list && !find) || [remove, hide, unhide].filter(Boolean).length > 1) {
  usage();
}

process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= project;
initializeApp({ credential: applicationDefault(), projectId: project });
const db = getFirestore();

if (list || find) {
  const q = list ? db.collection("teams").where("official", "==", true) : db.collection("teams").where("name", "==", find);
  const snap = await q.get();
  for (const d of snap.docs) {
    console.log(
      `${d.id}  ${d.get("name")}  kind=${d.get("kind") ?? "team"}  official=${d.get("official") === true}  hidden=${d.get("official") === true && d.get("hidden") === true}`,
    );
  }
  console.log(`${snap.size} team(s) on ${project}`);
  process.exit(0);
}

/** Sets or clears `hostHidden` on every event hosted by [id], in batches of 400. */
async function syncEvents(id, hidden) {
  const events = await db.collection("tournaments").where("hostId", "==", id).get();
  let n = 0;
  for (let i = 0; i < events.docs.length; i += 400) {
    const batch = db.batch();
    for (const e of events.docs.slice(i, i + 400)) {
      batch.update(e.ref, { hostHidden: hidden ? true : FieldValue.delete() });
      n++;
    }
    await batch.commit();
  }
  return n;
}

if (create !== undefined) {
  const label = create.trim().slice(0, 80);
  const user = await getAuth().getUserByEmail(owner);
  const same = await db
    .collection("teams")
    .where("name", "==", label)
    .where("kind", "==", "organization")
    .where("official", "==", true)
    .get();
  if (!same.empty) {
    console.error(`An official organization named "${label}" already exists on ${project}: ${same.docs.map((d) => d.id).join(", ")}.`);
    process.exit(1);
  }
  const ref = db.collection("teams").doc();
  const access = () => ({ readRoles: ["everyone"], writeRoles: ["everyone"], readUsers: [], writeUsers: [] });
  const room = (roomName, kind, folderId, position) => ({
    name: roomName,
    ...access(),
    folderId,
    position,
    kind,
    createdBy: user.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  const batch = db.batch();
  // As the API starts a community (newTeamDocuments in apps/api/src/teams/documents.ts),
  // plus official and hidden. requiresApproval is false on purpose: an event's
  // announcements are public posts under its host (teams/{hostId}/posts), which
  // anyone reads unless the group requires approval. Nobody can join it either
  // way (hidden is refused on every join path in the rules and the API).
  // No teamDirectory listing is written: that is what keeps it out of search.
  batch.set(ref, {
    name: label,
    city: "",
    kind: "organization",
    description: "",
    requiresApproval: false,
    location: null,
    official: true,
    hidden: true,
    ownerId: user.uid,
    members: { [user.uid]: "owner" },
    memberIds: [user.uid],
    memberNames: { [user.uid]: (user.displayName || user.email || "Owner").slice(0, 80) },
    createdAt: FieldValue.serverTimestamp(),
  });
  batch.set(ref.collection("chats").doc("general"), room("General", "text", null, 0));
  batch.set(ref.collection("chatFolders").doc("voice"), {
    name: "Voice Channels",
    position: 1000,
    ...access(),
    createdBy: user.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  [
    ["voice-lounge", "Lounge"],
    ["voice-sideline", "Sideline"],
    ["voice-film", "Film Room"],
  ].forEach(([id, roomName], i) => {
    batch.set(ref.collection("chats").doc(id), room(roomName, "voice", "voice", i));
  });
  await batch.commit();
  console.log(`Created the hidden official organization "${label}" (${ref.id}) on ${project}, owned by ${user.email}.`);
  console.log(`Next: node ../scripts/set-staff.mjs <staff email> --host ${ref.id}`);
  process.exit(0);
}

const ref = db.doc(`teams/${teamId}`);
const team = await ref.get();
if (!team.exists) {
  console.error(`No team ${teamId} on ${project}.`);
  process.exit(1);
}

if (hide) {
  if (team.get("official") !== true) {
    console.error(`${team.get("name")} isn't official. Run set-official.mjs ${teamId} first (hidden only means something with official).`);
    process.exit(1);
  }
  // Hidden and no listing, in one write.
  const batch = db.batch();
  batch.update(ref, { hidden: true });
  batch.delete(db.doc(`teamDirectory/${teamId}`));
  await batch.commit();
  const n = await syncEvents(teamId, true);
  console.log(`Hidden: ${team.get("name")} (${teamId}) on ${project}; listing removed; ${n} event(s) marked hostHidden.`);
  process.exit(0);
}

if (unhide) {
  await ref.update({ hidden: FieldValue.delete() });
  const n = await syncEvents(teamId, false);
  console.log(
    `No longer hidden: ${team.get("name")} (${teamId}) on ${project}; ${n} event(s) cleared. ` +
      "Re-publish its listing from the app (Team settings) if it should be found in search.",
  );
  process.exit(0);
}

if (remove) {
  // Hidden means nothing without official: clear both, and the events' marker.
  await ref.update({ official: FieldValue.delete(), hidden: FieldValue.delete() });
  if (team.get("hidden") === true) await syncEvents(teamId, false);
} else {
  await ref.update({ official: true });
}
console.log(`${remove ? "No longer official" : "Official"}: ${team.get("name")} (${teamId}) on ${project}.`);
