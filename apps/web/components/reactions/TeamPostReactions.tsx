"use client";
import { type ReactionResult, type ReactionSummary as Summary, summarizeReactions } from "@stall10/shared";
import { useEffect, useMemo, useState } from "react";
import { ApiError, callApi } from "@/lib/client";
import { footerTimeoutMs } from "@/lib/footerTimeout";
import { teamPostState } from "@/lib/postState";
import { summaryKey } from "@/lib/reactions";
import { useAuth } from "../AuthProvider";
import { PostFooter } from "./PostFooter";
import { useReaction } from "./useReaction";

/**
 * A team post's footer: the counts line, then Like and, for members, Comment
 * ([onComment] opens the thread, as the "N comments" count does). The
 * member's own reaction comes from the batched `GET /v1/teams/posts/state`;
 * the totals are the post's live ones (its `reactions` from the API, or the
 * `reactionCounts` of the document a feed listens to). Visitors, and posts
 * the member can't react to (the state leaves them out), see the totals only.
 */
export function TeamPostReactions({
  teamId,
  post,
  onComment,
  commentsOpen,
  commentsDialog,
}: {
  teamId: string;
  post: { id: string; reactions?: Summary; reactionCounts?: unknown; commentCount?: number };
  onComment?: (opener?: HTMLElement) => void;
  commentsOpen?: boolean;
  /** The thread opens in a dialog (Home): the buttons say so. */
  commentsDialog?: boolean;
}) {
  const { user } = useAuth();
  const live = useMemo(() => post.reactions ?? summarizeReactions(post.reactionCounts), [post.reactions, post.reactionCounts]);
  const path = `/v1/teams/${encodeURIComponent(teamId)}/posts/${encodeURIComponent(post.id)}`;
  const react = useReaction(
    (next) => callApi<ReactionResult>(user!, `${path}/reaction`, next ? { method: "PUT", body: { type: next }, timeoutMs: footerTimeoutMs, keepalive: true } : { method: "DELETE", timeoutMs: footerTimeoutMs, keepalive: true }),
    live,
  );
  const { load, syncLive } = react;
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  // The API says whether this member may open the "who reacted" list; an older API says nothing: allowed.
  const [canList, setCanList] = useState(true);

  useEffect(() => {
    if (!user) return;
    let current = true;
    setStatus("loading");
    teamPostState(user, teamId, post.id).then(
      (s) => {
        if (!current) return;
        if (!s) return setStatus("unavailable");
        load(s);
        setCanList(s.canListReactors !== false);
        setStatus("ready");
      },
      // An API older than team-post reactions has no such route: the totals alone.
      (e) => current && setStatus(e instanceof ApiError && e.status === 404 ? "unavailable" : "error"),
    );
    return () => {
      current = false;
    };
  }, [user, teamId, post.id, load, attempt]);

  const key = summaryKey(live);
  useEffect(() => {
    syncLive(live);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for live's content.
  }, [key, syncLive]);

  // Comments are for members (as the app): without a way to open them there is no count either.
  const commentCount = onComment ? (post.commentCount ?? 0) : 0;
  if (!user || status === "unavailable") {
    return <PostFooter summary={react.summary} commentCount={commentCount} onComment={onComment} commentsOpen={commentsOpen} commentsDialog={commentsDialog} />;
  }
  return (
    <PostFooter
      summary={react.summary}
      listPath={canList ? path : undefined}
      like={{ value: react.mine, ready: react.ready, onChange: react.set }}
      commentCount={commentCount}
      onComment={onComment}
      commentsOpen={commentsOpen}
      commentsDialog={commentsDialog}
      notice={
        <>
          {status === "error" && (
            <p className="post-error post-retry" role="alert">
              Couldn&apos;t load your reactions.{" "}
              <button type="button" className="text-btn" onClick={() => setAttempt((a) => a + 1)}>
                Retry
              </button>
            </p>
          )}
          {react.error && (
            <p className="post-error" role="alert">
              {react.error}
            </p>
          )}
        </>
      }
    />
  );
}

