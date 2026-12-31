// Last good answers kept in this browser so a page can show them at once
// and refresh behind them (stale-while-revalidate). Always read after
// mounting (in an effect), never during render, so server and client
// markup agree.
//
// Rules (mirrored by the app's cache):
// - Key `hylite.swr.v1:<scope>:<name>`; scope is `public` (answers that
//   don't depend on who asks) or a member's uid.
// - An entry is `{ v: 1, at, data }`. Older than 7 days, another format
//   version, or unreadable JSON: ignored and removed.
// - A member's entries are removed on sign-out and when anyone else signs
//   in (clearMemberCaches), so one member's data is never shown to another
//   person or to a visitor. Chats and messages are never cached here.

import { firebaseAuth } from "./firebase";

const prefix = "hylite.swr.v1:";
const formatVersion = 1;
/** Entries older than this are discarded (7 days). */
export const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
export const publicScope = "public";

interface Entry<T> {
  v: number;
  at: number;
  data: T;
}

const keyOf = (scope: string, name: string) => `${prefix}${scope}:${name}`;

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The saved answer for [scope]/[name], or null when there is none, it is too old, or it can't be read. */
export function readCache<T>(scope: string, name: string, now = Date.now()): T | null {
  const s = store();
  if (!s) return null;
  const key = keyOf(scope, name);
  try {
    const raw = s.getItem(key);
    if (raw === null) return null;
    const e = JSON.parse(raw) as Partial<Entry<T>> | null;
    const ok =
      e !== null &&
      typeof e === "object" &&
      e.v === formatVersion &&
      typeof e.at === "number" &&
      now - e.at >= -60_000 &&
      now - e.at <= maxAgeMs &&
      e.data !== undefined &&
      e.data !== null;
    if (!ok) {
      s.removeItem(key);
      return null;
    }
    return e.data as T;
  } catch {
    try {
      s.removeItem(key);
    } catch {
      // Nothing more to do.
    }
    return null;
  }
}

/**
 * True when [uid] is the member signed in right now. Where Firebase isn't
 * configured (no one can be signed in) there is nothing to compare with,
 * so it answers true.
 */
export function isCurrentMember(uid: string): boolean {
  const auth = firebaseAuth();
  return auth === null || auth.currentUser?.uid === uid;
}

/** Forgets one saved answer (a member whose session was refused must not keep seeing it). */
export function removeCache(scope: string, name: string) {
  try {
    store()?.removeItem(keyOf(scope, name));
  } catch {
    // Nothing more to do.
  }
}

/**
 * Remembers [data] as the latest good answer; a full or missing storage just means nothing is kept.
 * A member's answer is refused unless that member is still signed in, so a read that finishes
 * after sign-out can't bring their data back.
 */
export function writeCache<T>(scope: string, name: string, data: T, now = Date.now()) {
  if (scope !== publicScope && !isCurrentMember(scope)) return;
  try {
    store()?.setItem(keyOf(scope, name), JSON.stringify({ v: formatVersion, at: now, data } satisfies Entry<T>));
  } catch {
    // Storage full or blocked: skip.
  }
}

/**
 * Removes every member's saved answers except [keepUid]'s (none kept when
 * null): call on sign-out, account deletion and whenever the signed-in
 * member changes. Public answers stay.
 */
export function clearMemberCaches(keepUid: string | null = null) {
  const s = store();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) {
      const scope = k.slice(prefix.length).split(":")[0];
      if (scope !== publicScope && scope !== keepUid) s.removeItem(k);
    }
  } catch {
    // Nothing more to do.
  }
}
