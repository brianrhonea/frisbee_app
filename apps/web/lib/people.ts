"use client";
// People's public listings (profiles/{uid}: name, photo, username) for
// labelling chat messages and rows: one read per person, shared by every
// place that shows them, and read again after [maxAgeMs] so a new photo
// arrives. No listener per face. The app's PeopleRepository.
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useSyncExternalStore } from "react";
import { firebaseAuth, firestoreDb } from "./firebase";

export interface Person {
  name?: string;
  photoUrl?: string;
  username?: string;
}

export const maxAgeMs = 5 * 60_000;

/** Keyed by who is looking too: what one account may read isn't kept for the next. */
const cache = new Map<string, { person: Person | null; at: number }>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

const keyOf = (uid: string) => `${firebaseAuth()?.currentUser?.uid ?? ""}/${uid}`;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function lookUp(uid: string) {
  const key = keyOf(uid);
  const db = firestoreDb();
  if (!db || pending.has(key) || Date.now() - (cache.get(key)?.at ?? -maxAgeMs) < maxAgeMs) return;
  pending.add(key);
  let person = cache.get(key)?.person ?? null;
  try {
    const snap = await getDoc(doc(db, "profiles", uid));
    person = snap.exists() ? (snap.data() as Person) : null;
  } catch {
    // Not theirs to read, or offline: initials, and it's tried again later.
  }
  cache.set(key, { person, at: Date.now() });
  pending.delete(key);
  for (const l of listeners) l();
}

/** Drops everything kept (tests). */
export function forgetPeople() {
  cache.clear();
  pending.clear();
}

/** [uid]'s listing; null while unknown, when there's none, or when it can't be read. */
export function usePerson(uid: string | undefined): Person | null {
  const person = useSyncExternalStore(
    subscribe,
    () => (uid ? (cache.get(keyOf(uid))?.person ?? null) : null),
    () => null,
  );
  useEffect(() => {
    if (uid) void lookUp(uid);
  });
  return person;
}
