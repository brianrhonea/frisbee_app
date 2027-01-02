"use client";
// The route of a recorded workout. The API leaves routes out of every post it returns, so a signed-in member's
// browser reads it itself, where the database's rules decide who may (the app does the same): the post's route
// document, or the post for one whose route hasn't been moved there. A visitor is never asked for one. Kept in
// memory for this tab only, per member (lib/routeCache).
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { firestoreDb } from "@/lib/firebase";
import { keptRoute, readRouteOnce } from "@/lib/routeCache";
import { type RouteData, routeOf, storedRouteOf } from "@/lib/routeMap";

async function readRoute(postId: string, current: () => boolean): Promise<RouteData | null> {
  const db = firestoreDb();
  if (!db) throw new Error("no database");
  try {
    const apart = await getDoc(doc(db, "posts", postId, "private", "route"));
    if (apart.exists()) return storedRouteOf(apart.data());
  } catch (error) {
    // Refused: the post may still hold it. Offline or anything else: no second read.
    if ((error as { code?: unknown } | null)?.code !== "permission-denied") throw error;
  }
  // Signed out while asking: ask nothing more as whoever is here now.
  if (!current()) return null;
  return routeOf((await getDoc(doc(db, "posts", postId))).data());
}

/** undefined while it isn't known; null when there is none to show. */
export function useRoute(uid: string | undefined, postId: string, wanted: boolean): RouteData | null | undefined {
  const key = `${uid}/${postId}`;
  const [found, setFound] = useState<{ key: string; route: RouteData | null } | null>(null);
  useEffect(() => {
    if (!uid || !wanted) return;
    const kept = keptRoute(uid, postId);
    if (kept !== undefined) return setFound({ key, route: kept });
    let live = true;
    readRouteOnce(uid, postId, (current) => readRoute(postId, current)).then(
      (route) => {
        if (live) setFound({ key, route });
      },
      // Refused, offline or unreadable: the post shows without a map.
      () => {
        if (live) setFound({ key, route: null });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, postId, wanted, key]);
  if (!uid) return null;
  return found?.key === key ? found.route : keptRoute(uid, postId);
}
