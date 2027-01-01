"use client";
// The member's own recent exercise names, from their newest posts. Read once, the first time the workout
// form opens; if that fails the suggestions are just the common ones.
import { collection, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { recentExerciseNames } from "@/lib/exercises";
import { firestoreDb } from "@/lib/firebase";

export const recentPostsRead = 20;

export function useRecentExercises(uid: string | undefined, open: boolean): string[] {
  const read = useRef<{ uid: string; names: Promise<string[]> } | null>(null);
  const [found, setFound] = useState<{ uid: string; names: string[] } | null>(null);
  useEffect(() => {
    if (!uid || !open) return;
    if (read.current?.uid !== uid) {
      const names = (async () => {
        const db = firestoreDb();
        if (!db) return [];
        const snap = await getDocs(
          query(collection(db, "posts"), where("authorId", "==", uid), orderBy("createdAt", "desc"), limit(recentPostsRead)),
        );
        return recentExerciseNames(snap.docs.map((d) => d.data()));
      })().catch(() => []);
      read.current = { uid, names };
    }
    let live = true;
    void read.current.names.then((names) => live && setFound({ uid, names }));
    return () => {
      live = false;
    };
  }, [uid, open]);
  return found && found.uid === uid ? found.names : [];
}
