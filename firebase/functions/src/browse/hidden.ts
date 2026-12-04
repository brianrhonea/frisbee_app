// The hidden official organization (`teams/{id}` with `official: true` and
// `hidden: true`; isHiddenTeam in packages/shared/src/team.ts). Only the
// admin scripts (firebase/scripts/set-official.mjs) set either flag. It is
// never discoverable: no `teamDirectory` listing, so no search, suggestion
// or public page. The browse callables and the search callable check the
// team doc as well, in case a listing is left over from before it was
// hidden, and the `teamHidden` trigger deletes any such listing.

import type { Firestore } from "firebase-admin/firestore";

type Data = Record<string, unknown>;

/** The team-doc fields these checks read (a field mask: never the member maps). */
export const hiddenFields = ["official", "hidden"] as const;

/** Whether [team] (a team doc's data, or a masked read of it) is a hidden official organization. */
export function isHiddenTeam(team: Data | undefined | null): boolean {
  return team?.official === true && team?.hidden === true;
}

/** Whether an update turned [before] into a hidden organization (it wasn't before, is now). */
export function becameHidden(before: Data | undefined | null, after: Data | undefined | null): boolean {
  return !isHiddenTeam(before) && isHiddenTeam(after);
}

/** Of [ids], those whose team doc is a hidden official organization. */
export async function hiddenAmong(db: Firestore, ids: readonly string[]): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Set();
  const snaps = await db.getAll(...unique.map((id) => db.doc(`teams/${id}`)), { fieldMask: [...hiddenFields] });
  return new Set(snaps.filter((s) => s.exists && isHiddenTeam(s.data())).map((s) => s.id));
}

/**
 * Deletes the directory listing of a team that just became hidden. Returns
 * whether it did anything (the trigger runs on every team update, so most
 * runs return false without a write).
 */
export async function removeListingIfBecameHidden(
  db: Firestore,
  teamId: string,
  before: Data | undefined | null,
  after: Data | undefined | null,
): Promise<boolean> {
  if (!becameHidden(before, after)) return false;
  // Events can arrive late or out of order: act on the team as it is now, so a
  // delivery from before an unhide never deletes a listing re-published since.
  if (!(await hiddenAmong(db, [teamId])).has(teamId)) return false;
  await db.doc(`teamDirectory/${teamId}`).delete();
  return true;
}
