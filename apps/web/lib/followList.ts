// The followers and following lists (docs/specifications/contracts/follow-lists.md).

export type FollowListKind = "followers" | "following";

export const profileHref = (uid: string) => `/players/${encodeURIComponent(uid)}`;

/** Where a list opens. Your own Following keeps the settings list (teams, tournaments, bells). */
export function followListHref(uid: string, kind: FollowListKind, isMe: boolean): string {
  return isMe && kind === "following" ? "/settings/following" : `${profileHref(uid)}/${kind}`;
}

/** The list the address asks for over a profile, or null on the profile itself. */
export function followListIn(pathname: string | null): FollowListKind | null {
  const m = /^\/players\/[^/]+\/(followers|following)\/?$/.exec(pathname ?? "");
  return m ? (m[1] as FollowListKind) : null;
}

// Which profile a list was opened from in this tab, so closing it can go back (keeping the profile's scroll)
// rather than add to the history. A reload or a shared link starts with none.
let openedFrom: string | null = null;
export function noteListOpened(uid: string): void {
  openedFrom = uid;
}
export function listWasOpenedFrom(uid: string): boolean {
  return openedFrom === uid;
}
export function forgetListOpened(): void {
  openedFrom = null;
}
