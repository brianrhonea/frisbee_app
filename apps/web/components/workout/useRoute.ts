"use client";
// The route of a recorded workout. The API leaves routes out of every post it returns, so a signed-in member's
// browser reads the post itself, where the database's rules decide who may (the app does the same). A visitor
// is never asked for one. Kept in memory for this tab only, per member.
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { firestoreDb } from "@/lib/firebase";
import { type RouteData, routeOf } from "@/lib/routeMap";

const seen = new Map<string, RouteData>();

/** For the development preview page, which has no database: a route as if [uid] had read it. */
export function keepRoute(uid: string, postId: string, route: RouteData) {
  seen.set(`${uid}/${postId}`, route);
}

/** undefined while it isn't known; null when there is none to show. */
export function useRoute(uid: string | undefined, postId: string, wanted: boolean): RouteData | null | undefined {
  const key = `${uid}/${postId}`;
  const [found, setFound] = useState<{ key: string; route: RouteData | null } | null>(null);
  useEffect(() => {
    if (!uid || !wanted) return;
    const kept = seen.get(key);
    if (kept) return setFound({ key, route: kept });
    let live = true;
    void (async () => {
      const db = firestoreDb();
      if (!db) return null;
      return routeOf((await getDoc(doc(db, "posts", postId))).data());
    })()
      // Refused, offline or unreadable: the post shows without a map.
      .catch(() => null)
      .then((route) => {
        if (route) seen.set(key, route);
        if (live) setFound({ key, route });
      });
    return () => {
      live = false;
    };
  }, [uid, postId, wanted, key]);
  if (!uid) return null;
  return found?.key === key ? found.route : (seen.get(key) ?? undefined);
}
