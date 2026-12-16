// A post can carry a copy of a team's event (`event.teamId`, with its location and
// team name). The copy is made server-side only for teams whose events may be public
// (posts/shared_event.ts), but posts can also be written directly, and a team can
// become private, youth or deleted after the copy was made. So every read of a post
// for someone other than the team's members goes through here: the copy is dropped
// unless the host (the team and its listing) passes the same checks as the team's own
// public page (isPrivateHost / isYouthHost / drafted league / deleting / missing).
// Members of the team always see it; signed-out visitors never see a hidden host's.
import type { PublicPost } from "@stall10/shared";
import type { Firestore } from "firebase-admin/firestore";
import { validId } from "./model.js";
import { hostFields, isDraftedLeagueTeam, isPrivateHost, isYouthHost } from "./visibility.js";

type Data = Record<string, unknown>;

/** A team and its directory listing (either may be missing). */
export interface EventHost {
  listing: Data | null;
  team: Data | null;
}

/** Reads the hosts of [ids] (one batch each for teams and listings). Fields: eventHostFields. */
export type EventHostReader = (ids: string[]) => Promise<Map<string, EventHost>>;

/** The team-doc fields the checks read: never the member maps beyond memberIds (checked here, not returned). */
export const eventHostFields = [...hostFields, "deletingAt", "memberIds"] as const;

/** One batched read of the teams and listings of [ids], with field masks. */
export async function readEventHosts(db: Firestore, ids: string[]): Promise<Map<string, EventHost>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const [teams, listings] = await Promise.all([
    db.getAll(...unique.map((id) => db.doc(`teams/${id}`)), { fieldMask: [...eventHostFields] }),
    db.getAll(...unique.map((id) => db.doc(`teamDirectory/${id}`)), { fieldMask: [...hostFields] }),
  ]);
  return new Map(unique.map((id, i) => [id, { team: teams[i]?.exists ? (teams[i]!.data() as Data) : null, listing: listings[i]?.exists ? (listings[i]!.data() as Data) : null }]));
}

const teamOf = (e: unknown): string | null => {
  const t = e && typeof e === "object" ? (e as Data).teamId : undefined;
  return typeof t === "string" && t ? t : null;
};

/** Whether [viewer] is in the team doc's memberIds. */
const isMemberOf = (team: Data | null, viewer: string | undefined): boolean =>
  !!viewer && !!team && Array.isArray(team.memberIds) && team.memberIds.includes(viewer);

/**
 * [views] (and their reposts' originals) without any `event` of a team the viewer may not see:
 * the team is missing, being deleted, private (group, page off, hidden organization), youth or a
 * league's drafted team, and [viewer] isn't one of its members. Fails closed: without a [read]
 * every team event is dropped. The views are copied, not changed.
 */
export async function redactHiddenEvents(views: PublicPost[], read: EventHostReader | undefined, viewer?: string): Promise<PublicPost[]> {
  const ids = new Set<string>();
  const collect = (v: PublicPost | null | undefined) => {
    const t = teamOf(v?.event);
    if (t) ids.add(t);
  };
  for (const v of views) {
    collect(v);
    collect(v.original);
  }
  if (ids.size === 0) return views;
  const valid = [...ids].filter((id) => validId(id));
  const hosts = read && valid.length > 0 ? await read(valid) : new Map<string, EventHost>();
  const hidden = (teamId: string): boolean => {
    if (!validId(teamId)) return true;
    const h = hosts.get(teamId);
    if (isMemberOf(h?.team ?? null, viewer)) return false;
    if (!h?.listing || !h.team || h.team.deletingAt) return true;
    return isPrivateHost(h.listing, h.team) || isYouthHost(h.listing, h.team) || isDraftedLeagueTeam(teamId);
  };
  const strip = (v: PublicPost): PublicPost => {
    const t = teamOf(v.event);
    if (!t || !hidden(t)) return v;
    const { event: _event, ...rest } = v;
    return rest as PublicPost;
  };
  return views.map((v) => {
    const out = strip(v);
    return out.original ? { ...out, original: strip(out.original) } : out;
  });
}
