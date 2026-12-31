// Pure helpers shared by set-official.mjs and set-staff.mjs (no Firebase
// imports, so they are unit tested: firebase/functions/test/scripts).

/** Document ids the scripts accept (as the API's docIdParam does). */
export const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
export const isValidId = (v) => typeof v === "string" && idPattern.test(v);

/** A project alias or id: lowercase letters, digits and dashes. */
export const isValidProject = (v) => typeof v === "string" && /^[a-z][a-z0-9-]{3,62}[a-z0-9]$|^(dev|prod)$/.test(v);

/**
 * Parses [argv] against [spec] ({ "--flag": "bool" | "value" }). Unknown
 * flags, a value flag with no value, a repeated flag and a second positional
 * all throw, so a typo can never be read as something else.
 * Returns { flags, positional }.
 */
export function parseArgs(argv, spec, maxPositional = 1) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const kind = Object.hasOwn(spec, a) ? spec[a] : undefined;
      if (!kind) throw new Error(`Unknown flag ${a}.`);
      if (Object.hasOwn(flags, a)) throw new Error(`${a} was given twice.`);
      if (kind === "bool") {
        flags[a] = true;
      } else {
        const v = argv[i + 1];
        if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value.`);
        flags[a] = v;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  if (positional.length > maxPositional) throw new Error(`Unexpected argument ${positional[maxPositional]}.`);
  return { flags, positional };
}

/** Production needs --yes; without it the caller prints the plan and exits. */
export const needsConfirmation = (project, prodProject, yes) => project === prodProject && yes !== true;

const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
const map = (v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? v : {});
const without = (v, uid) => Object.fromEntries(Object.entries(map(v)).filter(([k]) => k !== uid));

/**
 * The team-doc update that takes [uid] out of every per-member field
 * (the API's removal in apps/api/src/teams/access.ts, plus `orgMembers`).
 * Only fields the team has are included. Returns { update, removed } where
 * [removed] names the fields that held the person.
 */
export function memberRemoval(team, uid) {
  const update = {};
  const removed = [];
  const note = (field, had) => {
    if (had) removed.push(field);
  };
  for (const f of ["members", "memberNames", "memberRoles", "memberPerms", "memberGrants"]) {
    if (f in team) {
      update[f] = without(team[f], uid);
      note(f, Object.hasOwn(map(team[f]), uid));
    }
  }
  for (const f of ["memberIds", "statKeepers", "orgMembers"]) {
    if (f in team || f === "memberIds") {
      update[f] = strings(team[f]).filter((u) => u !== uid);
      note(f, strings(team[f]).includes(uid));
    }
  }
  return { update, removed };
}

/**
 * The update that makes [uid] hosting staff on an official organization:
 * a PLAYER with the manageEvents grant (memberGrants + memberPerms, the
 * current role model), never a coach, so they can host events as it but
 * can't edit the organization, its members or its roles.
 */
export function hostGrant(team, uid, displayName) {
  const members = { ...map(team.members), [uid]: "player" };
  const grants = { ...map(team.memberGrants) };
  grants[uid] = [...new Set([...strings(grants[uid]), "manageEvents"])];
  const perms = { ...map(team.memberPerms) };
  perms[uid] = [...new Set([...strings(perms[uid]), "manageEvents"])];
  return {
    members,
    memberIds: [...new Set([...strings(team.memberIds), uid])],
    memberNames: { ...map(team.memberNames), [uid]: String(displayName || "Staff").slice(0, 80) },
    memberGrants: grants,
    memberPerms: perms,
  };
}

/**
 * A profile's `teams` list and `teamStats` without team [teamId], or null
 * when it didn't mention it (nothing to write).
 */
export function profileWithoutTeam(profile, teamId) {
  const update = {};
  if (Array.isArray(profile?.teams) && profile.teams.some((t) => t?.id === teamId)) {
    update.teams = profile.teams.filter((t) => t?.id !== teamId);
  }
  if (Object.hasOwn(map(profile?.teamStats), teamId)) update.teamStats = without(profile.teamStats, teamId);
  return Object.keys(update).length > 0 ? update : null;
}
