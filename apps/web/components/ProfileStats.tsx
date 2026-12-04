"use client";
import Link from "next/link";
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
 * app's three SummaryTiles). On your own profile Followers and Following open the follow list
 * (/settings/following, as the app's Routes.following does); on someone else's they are plain numbers.
 * Posts is left out until its count is known.
 */
export function ProfileStats({ uid, isMe, posts, showPosts = true }: { uid: string; isMe: boolean; posts: number | null; showPosts?: boolean }) {
  const { followers, following } = useFollowCounts(uid);
  const items: Array<{ id: string; value: string; label: string; href?: string }> = [
    ...(showPosts && posts !== null ? [{ id: "posts", value: posts >= postCountCap ? `${postCountCap}+` : String(posts), label: posts === 1 ? "Post" : "Posts" }] : []),
    { id: "followers", value: String(followers), label: followers === 1 ? "Follower" : "Followers", href: isMe ? "/settings/following" : undefined },
    { id: "following", value: String(following), label: "Following", href: isMe ? "/settings/following" : undefined },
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
        return <li key={i.id}>{i.href ? <Link href={i.href}>{inner}</Link> : <div>{inner}</div>}</li>;
      })}
    </ul>
  );
}
