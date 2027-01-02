// Routes read in this tab, per member and post, in memory only. Kept apart from the reading
// (components/workout/useRoute.ts) so signing out can forget them without loading the database.
import type { RouteData } from "./routeMap";

// A post read and found to have no route (too short to hide its start, say) is kept too, so no space flashes
// for it again. A read that failed is not kept.
const seen = new Map<string, RouteData | null>();
const reading = new Map<string, Promise<RouteData | null>>();
/** Goes up on every sign-out, so a read still on its way knows it's no longer wanted. */
let session = 0;

const keyOf = (uid: string | undefined, postId: string) => `${uid}/${postId}`;

/** undefined when [uid] hasn't had an answer for the post. */
export const keptRoute = (uid: string | undefined, postId: string): RouteData | null | undefined => seen.get(keyOf(uid, postId));

/** A route as if [uid] had read it (also the development preview page's, which has no database). */
export function keepRoute(uid: string, postId: string, route: RouteData | null) {
  seen.set(keyOf(uid, postId), route);
}

/** On sign-out, or another member signing in. */
export function forgetRoutes() {
  session++;
  seen.clear();
  reading.clear();
}

/** One read for each post and member, however many cards ask. [current] turns false once they've signed out. */
export function readRouteOnce(uid: string, postId: string, read: (current: () => boolean) => Promise<RouteData | null>): Promise<RouteData | null> {
  const key = keyOf(uid, postId);
  const going = reading.get(key);
  if (going) return going;
  const asked = session;
  const current = () => asked === session;
  const answer = read(current).then(
    (route) => {
      if (current()) {
        seen.set(key, route);
        reading.delete(key);
      }
      return route;
    },
    (error: unknown) => {
      if (current()) reading.delete(key);
      throw error;
    },
  );
  reading.set(key, answer);
  return answer;
}
