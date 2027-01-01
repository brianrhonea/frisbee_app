// What "Near you" keeps in this browser (docs/specifications/contracts/near-you.md): the place and the
// distance, per account, cleared at sign-out. Never a device position: only the city it resolved to.
import { defaultNearbyMiles, type NearbyMiles, nearbyMiles, type Place } from "@stall10/shared";
import { isCurrentMember } from "./swrCache";

const prefix = "hylite.near.v1:";
/** Set once this browser has been asked for its location by itself. No account or position in it, so it stays after sign-out. */
const askedKey = "hylite.near.asked";

export interface NearbyPrefs {
  /** The device's city (worked out again later), or one the member chose (stays until changed). */
  mode: "current" | "chosen";
  place: Place | null;
  miles: NearbyMiles;
  /** When the current location's city was last worked out. */
  at: number;
}

export const noPrefs: NearbyPrefs = { mode: "current", place: null, miles: defaultNearbyMiles, at: 0 };

export function loadPrefs(uid: string): NearbyPrefs {
  try {
    const p = JSON.parse(window.localStorage.getItem(prefix + uid) ?? "null") as Partial<NearbyPrefs> | null;
    if (!p || typeof p !== "object") return noPrefs;
    const place = p.place && typeof p.place.id === "string" && typeof p.place.label === "string" ? { id: p.place.id, label: p.place.label } : null;
    return {
      mode: p.mode === "chosen" ? "chosen" : "current",
      place,
      miles: (nearbyMiles as readonly unknown[]).includes(p.miles) ? (p.miles as NearbyMiles) : defaultNearbyMiles,
      at: typeof p.at === "number" ? p.at : 0,
    };
  } catch {
    return noPrefs;
  }
}

/** Keeps [prefs] for [uid]; refused once that member is no longer signed in, so a late answer can't bring them back. */
export function savePrefs(uid: string, prefs: NearbyPrefs) {
  if (!isCurrentMember(uid)) return;
  // Named field by field: a search result's extra fields are not kept.
  const place = prefs.place ? { id: prefs.place.id, label: prefs.place.label } : null;
  try {
    window.localStorage.setItem(prefix + uid, JSON.stringify({ mode: prefs.mode, place, miles: prefs.miles, at: prefs.at }));
  } catch {
    // No storage (a private window, say): nothing is kept.
  }
}

/** Removes every account's place and distance but [keepUid]'s: on sign-out and whenever the member changes. */
export function clearNearby(keepUid: string | null) {
  try {
    const s = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(prefix) && k !== prefix + keepUid) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // No storage: nothing was kept.
  }
}

export function wasAsked(): boolean {
  try {
    return window.localStorage.getItem(askedKey) === "1";
  } catch {
    // Nowhere to remember it: don't ask by itself.
    return true;
  }
}

export function markAsked() {
  try {
    window.localStorage.setItem(askedKey, "1");
  } catch {
    // Nothing more to do.
  }
}
