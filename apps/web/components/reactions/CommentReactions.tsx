"use client";
import { type MyCommentReactions, type ReactionResult, summarizeReactions } from "@stall10/shared";
import type { User } from "firebase/auth";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { callApi } from "@/lib/client";
import { footerTimeoutMs } from "@/lib/footerTimeout";
import { likesAsReactions, summaryKey } from "@/lib/reactions";
import { ReactionButton } from "./ReactionButton";
import { ReactionSummary } from "./ReactionSummary";
import { useReaction } from "./useReaction";

/**
 * The caller's reactions on the comments of one post (`…/comments/reactions/mine`,
 * only the comments they reacted to), read once for the whole thread. [mine]
 * is null until it answers; [failed] when it could not (an API older than
 * reactions: the comments' `likedBy` stands in for it).
 */
export function useMyCommentReactions(user: User | null | undefined, path: string): { mine: MyCommentReactions | null; failed: boolean } {
  const [state, setState] = useState<{ mine: MyCommentReactions | null; failed: boolean }>({ mine: null, failed: false });
  const uid = user?.uid;
  useEffect(() => {
    if (!user) return;
    let live = true;
    setState({ mine: null, failed: false });
    callApi<MyCommentReactions>(user, path, { timeoutMs: footerTimeoutMs }).then(
      (mine) => live && setState({ mine: mine && typeof mine === "object" ? mine : {}, failed: false }),
      () => live && setState({ mine: null, failed: true }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the member and the thread, not the User object's identity.
  }, [uid, path]);
  return state;
}

/**
 * A comment's reaction button and totals, for a comment of a player post or a
 * team post. [commentPath] is the comment's API path; the totals are the
 * comment's own live `reactionCounts` (its `likedBy` before reactions).
 */
export function CommentReactions({
  user,
  commentPath,
  commentId,
  reactionCounts,
  likedBy,
  mine,
  mineFailed,
  onError,
  children,
}: {
  user: User;
  commentPath: string;
  commentId: string;
  reactionCounts?: unknown;
  likedBy?: string[];
  mine: MyCommentReactions | null;
  mineFailed: boolean;
  onError?: (message: string | null) => void;
  /** Lays the two parts out: [like] goes in the "2h · Like · Reply" line, [pill] on the bubble's bottom corner. */
  children: (parts: { like: ReactNode; pill: ReactNode }) => ReactNode;
}) {
  const live = useMemo(() => (reactionCounts ? summarizeReactions(reactionCounts) : likesAsReactions(likedBy?.length)), [reactionCounts, likedBy]);
  const react = useReaction(
    (next) => callApi<ReactionResult>(user, `${commentPath}/reaction`, next ? { method: "PUT", body: { type: next }, timeoutMs: footerTimeoutMs, keepalive: true } : { method: "DELETE", timeoutMs: footerTimeoutMs, keepalive: true }),
    live,
  );
  const { load, syncLive } = react;
  const ready = mine !== null || mineFailed;

  useEffect(() => {
    if (!ready) return;
    load({ myReaction: mine ? (mine[commentId] ?? null) : likedBy?.includes(user.uid) ? "like" : null, reactions: live });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the thread's answer is in; later totals come through syncLive.
  }, [ready, mine, load]);

  const key = summaryKey(live);
  useEffect(() => {
    syncLive(live);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for live's content.
  }, [key, syncLive]);

  useEffect(() => onError?.(react.error), [react.error, onError]);

  return (
    <>
      {children({
        like: <ReactionButton compact subject="comment" value={react.mine} disabled={!react.ready} onChange={react.set} />,
        pill: <ReactionSummary variant="pill" summary={react.summary} listPath={commentPath} />,
      })}
    </>
  );
}
