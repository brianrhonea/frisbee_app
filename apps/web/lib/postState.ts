"use client";
import {
  type PostState,
  type PostStates,
  postStateLimit,
  type ReactionState,
  type TeamPostStates,
  teamPostRef,
  teamPostStateLimit,
} from "@stall10/shared";
import type { User } from "firebase/auth";
import { callApi } from "./client";
import { footerTimeoutMs } from "./footerTimeout";

// The signed-in member's reactions and reposts of the posts on a page. Every
// card asks for its own post; the asks made together go to the API as one
// request (up to 50 each), so a page of posts is one call: player posts
// `GET /v1/posts/state?ids=`, team posts `GET /v1/teams/posts/state?refs=`.

type Waiter<V> = { resolve: (s: V | undefined) => void; reject: (e: unknown) => void };

/** A batching reader: [get] asks about one key; the asks of one tick go to [fetchChunk] [limit] keys at a time. */
function batcher<V>(limit: number, fetchChunk: (user: User, keys: string[]) => Promise<Record<string, V>>) {
  let queue = new Map<string, Waiter<V>[]>();
  let queuedFor: User | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    const batch = queue;
    const user = queuedFor;
    queue = new Map();
    queuedFor = null;
    if (!user || batch.size === 0) return;
    const keys = [...batch.keys()];
    for (let i = 0; i < keys.length; i += limit) {
      const chunk = keys.slice(i, i + limit);
      const settle = (fn: (w: Waiter<V>) => void) => chunk.forEach((k) => batch.get(k)?.forEach(fn));
      fetchChunk(user, chunk).then(
        (states) => chunk.forEach((k) => batch.get(k)?.forEach((w) => w.resolve(states[k]))),
        (e) => settle((w) => w.reject(e)),
      );
    }
  }

  return function get(user: User, key: string): Promise<V | undefined> {
    return new Promise((resolve, reject) => {
      if (queuedFor && queuedFor.uid !== user.uid) flush();
      queuedFor = user;
      queue.set(key, [...(queue.get(key) ?? []), { resolve, reject }]);
      timer ??= setTimeout(flush, 0);
    });
  };
}

const ids = (keys: string[]) => keys.map(encodeURIComponent).join(",");

const playerPosts = batcher<PostState>(postStateLimit, (user, keys) => callApi<PostStates>(user, `/v1/posts/state?ids=${ids(keys)}`, { timeoutMs: footerTimeoutMs }));
const teamPosts = batcher<ReactionState>(teamPostStateLimit, (user, keys) => callApi<TeamPostStates>(user, `/v1/teams/posts/state?refs=${ids(keys)}`, { timeoutMs: footerTimeoutMs }));

/** [user]'s state for post [id] (undefined when it's gone, or they can't see it). */
export function postState(user: User, id: string): Promise<PostState | undefined> {
  return playerPosts(user, id);
}

/** [user]'s reaction and the totals for team post [postId] of [teamId] (undefined when it's gone, or they can't see it). */
export function teamPostState(user: User, teamId: string, postId: string): Promise<ReactionState | undefined> {
  return teamPosts(user, teamPostRef(teamId, postId));
}
