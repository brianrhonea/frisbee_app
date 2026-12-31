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
//   node ../scripts/set-official.mjs <teamId> --unhide           # visible again, now requiring approval to join (--open keeps it open)
//   (--remove does the same for a hidden one; both warn. Prod needs --yes, otherwise the plan is printed. Unknown flags are refused.)
//   node ../scripts/set-official.mjs --create "Hylite" --owner you@example.com
//                                                                # a new hidden official organization
//   node ../scripts/set-official.mjs --list                      # official teams (hidden marked)
//   node ../scripts/set-official.mjs --find "Stall 10"           # team ids by name
//
// Setting up Hylite on dev (the owner's account becomes its owner; staff
// join it as players with the manageEvents grant so they can host):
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
import { isValidId, isValidProject, memberRemoval, needsConfirmation, parseArgs, profileWithoutTeam } from "./official_lib.mjs";

// firebase-admin is installed in firebase/functions, not beside this script.
const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const projects = {
  dev: "frisbee-app-brianrhonea-dev",
  prod: "frisbee-app-brianrhonea",
};

const usage = (problem) => {
  if (problem) console.error(problem);
  console.error("usage: node set-official.mjs <teamId> [--remove | --hidden | --unhide] [--open] [--project dev|prod|<id>] [--yes]");
  console.error('       node set-official.mjs --create "<name>" --owner <email> [--project dev|prod|<id>] [--yes]');
  console.error("       node set-official.mjs --list | --find <name> [--project dev|prod|<id>]");
  console.error("  --open   with --unhide or --remove: leave the organization open to joins (otherwise it is set to require approval)");
  console.error("  --yes    required on prod; without it the plan is printed and nothing is written");
  process.exit(2);
};
let flags;
let positional;
try {
  ({ flags, positional } = parseArgs(process.argv.slice(2), {
    "--project": "value",
    "--remove": "bool",
    "--list": "bool",
    "--hidden": "bool",
    "--unhide": "bool",
    "--open": "bool",
    "--yes": "bool",
    "--find": "value",
    "--create": "value",
    "--owner": "value",
  }));
} catch (e) {
  usage(e.message);
}
const name = flags["--project"] ?? "dev";
const project = projects[name] ?? name;
const remove = flags["--remove"] === true;
const list = flags["--list"] === true;
const hide = flags["--hidden"] === true;
const unhide = flags["--unhide"] === true;
const open = flags["--open"] === true;
const find = flags["--find"];
const create = flags["--create"];
const owner = flags["--owner"];
const teamId = positional[0];
if (!isValidProject(project)) usage(`Not a project id: ${project}`);
if (teamId !== undefined && !isValidId(teamId)) usage(`Not a team id: ${teamId}`);
if (open && !(unhide || remove)) usage("--open only goes with --unhide or --remove.");
if (create !== undefined) {
  if (!create.trim() || !owner || teamId || remove || hide || unhide || list || find) usage();
} else if (owner !== undefined) {
  usage();
} else if ((!teamId && !list && !find) || [remove, hide, unhide].filter(Boolean).length > 1 || ((list || find) && (teamId || remove || hide || unhide))) {
  usage();
}

/** Prod writes need --yes: print what would happen and stop. */
const confirmed = (plan) => {
  if (!needsConfirmation(project, projects.prod, flags["--yes"])) return;
  console.log(`PLAN (nothing written): ${plan} on ${project}.`);
  console.log("Run again with --yes to do it.");
  process.exit(0);
};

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

/**
 * Sets or clears `hostHidden` on every event hosted by [id], in batches of
 * 400. With [badge] false (--remove) it also clears `hostOfficial`, so the
 * verified badge doesn't outlive the organization's official mark.
 */
async function syncEvents(id, hidden, { badge = true } = {}) {
  const events = await db.collection("tournaments").where("hostId", "==", id).get();
  let n = 0;
  for (let i = 0; i < events.docs.length; i += 400) {
    const batch = db.batch();
    for (const e of events.docs.slice(i, i + 400)) {
      batch.update(e.ref, { hostHidden: hidden ? true : FieldValue.delete(), ...(badge ? {} : { hostOfficial: false }) });
      n++;
    }
    await batch.commit();
  }
  return n;
}

/**
 * A hidden organization isn't a page, so it must not show on its members'
 * public profiles: takes [id] out of each member's profiles/{uid}.teams and
 * teamStats. Returns how many profiles changed.
 */
async function cleanProfiles(id, uids) {
  let n = 0;
  for (const uid of uids) {
    if (!isValidId(uid)) continue;
    const ref = db.doc(`profiles/${uid}`);
    const snap = await ref.get();
    const update = snap.exists ? profileWithoutTeam(snap.data(), id) : null;
    if (update) {
      await ref.update(update);
      n++;
    }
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
  confirmed(`create the hidden official organization "${label}" owned by ${user.email}`);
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
  const cleaned = await cleanProfiles(ref.id, [user.uid]);
  console.log(`Created the hidden official organization "${label}" (${ref.id}) on ${project}, owned by ${user.email}. ${cleaned} profile(s) cleaned.`);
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
  if (team.get("kind") !== "organization") {
    console.error(`${team.get("name")} is a ${team.get("kind") ?? "team"}, not an organization. Only an organization can be hidden.`);
    process.exit(1);
  }
  confirmed(`hide ${team.get("name")} (${teamId}), remove its listing and take it off its members' public profiles`);
  // Hidden and no listing, in one write.
  const batch = db.batch();
  batch.update(ref, { hidden: true });
  batch.delete(db.doc(`teamDirectory/${teamId}`));
  await batch.commit();
  const n = await syncEvents(teamId, true);
  const cleaned = await cleanProfiles(teamId, Array.isArray(team.get("memberIds")) ? team.get("memberIds") : []);
  console.log(`Hidden: ${team.get("name")} (${teamId}) on ${project}; listing removed; ${n} event(s) marked hostHidden; ${cleaned} member profile(s) cleaned.`);
  process.exit(0);
}

/** The update that stops a formerly hidden organization being open to anyone: it asks to approve joins, unless --open. */
const closing = () => (team.get("hidden") === true && !open ? { requiresApproval: true } : {});
const closingNote = () =>
  team.get("hidden") === true
    ? open
      ? "WARNING: --open left it open to joins: anyone signed in can join it now."
      : "It now requires approval to join (requiresApproval: true). Pass --open to leave it open."
    : "";

if (unhide) {
  confirmed(`unhide ${team.get("name")} (${teamId})${team.get("hidden") === true && !open ? " and require approval to join" : ""}`);
  await ref.update({ hidden: FieldValue.delete(), ...closing() });
  const n = await syncEvents(teamId, false);
  console.log(
    `No longer hidden: ${team.get("name")} (${teamId}) on ${project}; ${n} event(s) cleared. ` +
      "Re-publish its listing from the app (Team settings) if it should be found in search.",
  );
  if (closingNote()) console.log(closingNote());
  process.exit(0);
}

if (remove) {
  confirmed(`remove the official mark from ${team.get("name")} (${teamId}), clearing the badge on its events`);
  // Hidden means nothing without official: clear both, close it to joins if it was hidden, and clear the events' markers.
  await ref.update({ official: FieldValue.delete(), hidden: FieldValue.delete(), ...closing() });
  const n = await syncEvents(teamId, false, { badge: false });
  console.log(`${n} event(s) lost the verified badge and hidden marker.`);
  if (closingNote()) console.log(closingNote());
} else {
  confirmed(`mark ${team.get("name")} (${teamId}) official`);
  await ref.update({ official: true });
}
console.log(`${remove ? "No longer official" : "Official"}: ${team.get("name")} (${teamId}) on ${project}.`);
