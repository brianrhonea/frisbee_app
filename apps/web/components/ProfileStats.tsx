"use client";
import Link from "next/link";
import { followListHref, noteListOpened } from "@/lib/followList";
import { useLiveDoc } from "@/lib/live";

/** What `followCounts/{key}` holds (kept by Cloud Functions; the rules let any signed-in member read one by its key). */
interface Counts {
  followers?: number;
  following?: number;
}

/** A count as the app reads it: a whole number, never below 0. */
export function countOf(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

/** The most posts a count can say (the rules list at most 50), shown "50+". */
export const postCountCap = 50;

/** Followers and Following of [uid], live: `followCounts/user_{uid}` (the app's FollowRepository.watchCounts). */
export function useFollowCounts(uid: string, enabled = true): { followers: number; following: number } {
  const doc = useLiveDoc<Counts>(enabled ? `followCounts/user_${uid}` : null);
  return { followers: countOf(doc.data?.followers), following: countOf(doc.data?.following) };
}

/**
 * One compact card, to the right of the name in the profile header: Posts, Followers, Following (the
 * app's three SummaryTiles). Followers and Following are links when the viewer may open the lists
 * ([canOpen]; always on your own profile) and plain numbers otherwise. Your own Following opens the
 * settings list (/settings/following). Posts is left out until its count is known (a locked profile's comes
 * from the server).
 */
export function ProfileStats({ uid, isMe, canOpen = false, posts, showPosts = true }: { uid: string; isMe: boolean; canOpen?: boolean; posts: number | null; showPosts?: boolean }) {
  const { followers, following } = useFollowCounts(uid);
  const open = isMe || canOpen;
  const items: Array<{ id: string; value: string; label: string; href?: string }> = [
    ...(showPosts && posts !== null ? [{ id: "posts", value: posts >= postCountCap ? `${postCountCap}+` : String(posts), label: posts === 1 ? "Post" : "Posts" }] : []),
    { id: "followers", value: String(followers), label: followers === 1 ? "Follower" : "Followers", href: open ? followListHref(uid, "followers", isMe) : undefined },
    { id: "following", value: String(following), label: "Following", href: open ? followListHref(uid, "following", isMe) : undefined },
  ];
  return (
    <ul className="profile-stats" aria-label="Profile stats">
      {items.map((i) => {
        const inner = (
          <>
            <b>{i.value}</b>
            <span>{i.label}</span>
          </>
        );
        return (
          <li key={i.id}>
            {i.href ? (
              // The list opens over this page, which keeps its place.
              <Link href={i.href} scroll={i.href === "/settings/following"} aria-label={`${i.label}, ${i.value}`} onClick={() => noteListOpened(uid)}>
                {/* The word first, so the link's name "Followers, 6" holds its text in order; the number is drawn above. */}
                <span>{i.label}</span> <b>{i.value}</b>
              </Link>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
