// Makes an account Hylite staff (or takes it away): sets the `staff`
// custom claim the API reads from the ID token (Caller.staff), which opens
// the website's /staff report queue (remove, dismiss, warn, suspend), and
// writes `staff/{uid}`, the "Hylite staff" badge on their profile.
//
// The person must sign out and back in (or wait up to an hour for their
// token to refresh) before it takes effect.
//
//   cd firebase/functions && npm ci            # for firebase-admin
//   node ../scripts/set-staff.mjs you@example.com                 # dev
//   node ../scripts/set-staff.mjs you@example.com --project prod  # prod
//   node ../scripts/set-staff.mjs you@example.com --remove        # take it away
//   node ../scripts/set-staff.mjs --list                          # who is staff
//   node ../scripts/set-staff.mjs you@example.com --host <teamId> # also host as Hylite
//
// General staff (no --host) get the badge and the report queue. Elevated
// staff (--host) can also host events as the official organization.
//
// --host names the official organization (an organization marked
// official with set-official.mjs, usually the hidden "Hylite" one made with
// `set-official.mjs --create "Hylite" --owner <email>`, which prints its id;
// find an id with `set-official.mjs --find "Hylite"`). Staff join it as players, so they
// can host any event as Hylite (listed first under "Official organizer"
// when hosting), with the "Hylite verified" badge, without running any
// other team or club. They join as PLAYERS with the manageEvents grant,
// not coaches, so they can't rename it or change its settings, members or
// roles. --remove takes the staff claim and badge away and removes them from
// EVERY official organization they are on (its owner stays), printing each
// field cleared. Prod needs --yes, otherwise the plan is printed; unknown
// flags are refused.
//
// Uses Application Default Credentials (`gcloud auth application-default
// login`); never a service-account key. Other custom claims are kept.

import { createRequire } from "node:module";
import { hostGrant, isValidId, isValidProject, memberRemoval, needsConfirmation, parseArgs } from "./official_lib.mjs";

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
  console.error("usage: node set-staff.mjs <email or uid> [--remove] [--host <teamId>] [--project dev|prod|<id>] [--yes]");
  console.error("       node set-staff.mjs --list [--project dev|prod|<id>]");
  console.error("  --yes  required on prod; without it the plan is printed and nothing is written");
  process.exit(2);
};
let flags;
let positional;
try {
  ({ flags, positional } = parseArgs(process.argv.slice(2), {
    "--project": "value",
    "--remove": "bool",
    "--list": "bool",
    "--host": "value",
    "--yes": "bool",
  }));
} catch (e) {
  usage(e.message);
}
const name = flags["--project"] ?? "dev";
const project = projects[name] ?? name;
const remove = flags["--remove"] === true;
const list = flags["--list"] === true;
const hostId = flags["--host"];
const who = positional[0];
if (!isValidProject(project)) usage(`Not a project id: ${project}`);
if (hostId !== undefined && !isValidId(hostId)) usage(`Not a team id: ${hostId}`);
if (list ? who !== undefined || remove || hostId !== undefined : !who) usage();
if (who !== undefined && !(who.includes("@") ? /^[^\s@]{1,64}@[^\s@]{1,255}$/.test(who) : isValidId(who))) usage(`Not an email or uid: ${who}`);
if (remove && hostId !== undefined) usage("--remove already takes them off every official organization; drop --host.");

/** Prod writes need --yes: print what would happen and stop. */
const confirmed = (plan) => {
  if (!needsConfirmation(project, projects.prod, flags["--yes"])) return;
  console.log(`PLAN (nothing written): ${plan} on ${project}.`);
  console.log("Run again with --yes to do it.");
  process.exit(0);
};

// With local (user) credentials the Auth admin API needs a quota project,
// or Google answers 403 "requires a quota project".
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= project;
initializeApp({ credential: applicationDefault(), projectId: project });
const auth = getAuth();

if (list) {
  let token;
  let n = 0;
  do {
    const page = await auth.listUsers(1000, token);
    for (const u of page.users) {
      if (u.customClaims?.staff === true) {
        console.log(`${u.uid}  ${u.email ?? ""}  ${u.displayName ?? ""}`);
        n++;
      }
    }
    token = page.pageToken;
  } while (token);
  console.log(`${n} staff on ${project}`);
  process.exit(0);
}

const user = who.includes("@") ? await auth.getUserByEmail(who) : await auth.getUser(who);
const label = user.email ?? user.uid;
confirmed(
  remove
    ? `take staff away from ${label} and remove them from every official organization they belong to`
    : `make ${label} staff${hostId ? ` and add them to official organization ${hostId} as a player who can manage events` : ""}`,
);
const claims = { ...(user.customClaims ?? {}) };
if (remove) delete claims.staff;
else claims.staff = true;
await auth.setCustomUserClaims(user.uid, claims);
// The "Hylite staff" badge on their profile (firestore.rules: read-only).
const badge = getFirestore().doc(`staff/${user.uid}`);
if (remove) await badge.delete();
else await badge.set({ since: FieldValue.serverTimestamp() });

const db = getFirestore();

// Taking staff away also takes away hosting: they leave every official
// organization they are on (its owner stays), with every per-member field
// cleared, and what was removed is printed.
if (remove) {
  const mine = await db.collection("teams").where("memberIds", "array-contains", user.uid).get();
  let left = 0;
  for (const d of mine.docs) {
    if (d.get("official") !== true) continue;
    await db.runTransaction(async (tx) => {
      const ref = d.ref;
      const team = (await tx.get(ref)).data();
      if (!team || team.official !== true) return;
      if (team.ownerId === user.uid) {
        console.log(`Kept ${label} on ${team.name ?? d.id} (${d.id}): they own it.`);
        return;
      }
      const { update, removed } = memberRemoval(team, user.uid);
      tx.update(ref, update);
      left++;
      console.log(`Removed ${label} from ${team.name ?? d.id} (${d.id}): ${removed.join(", ") || "nothing else"}.`);
    });
  }
  if (left === 0) console.log(`${label} was on no official organization.`);
}

// Hosting as Hylite: a PLAYER on the official organization with the
// manageEvents grant (memberGrants + memberPerms; can() in
// apps/api/src/teams/access.ts), so they host events as it but can't edit it,
// its members or its roles.
if (hostId) {
  const ref = db.doc(`teams/${hostId}`);
  await db.runTransaction(async (tx) => {
    const team = (await tx.get(ref)).data();
    if (!team) throw new Error(`No team ${hostId} on ${project}.`);
    if (team.official !== true || team.kind !== "organization") {
      throw new Error(`${team.name ?? hostId} isn't an official organization. Mark it with set-official.mjs first.`);
    }
    if (team.ownerId === user.uid) return; // The owner already runs it.
    tx.update(ref, hostGrant(team, user.uid, user.displayName || user.email));
  });
  console.log(`Added ${label} to ${hostId} as a player who can manage events (host as Hylite).`);
}
console.log(
  `${remove ? "Removed staff from" : "Made staff:"} ${label} on ${project}. ` +
    "They need to sign out and back in.",
);
