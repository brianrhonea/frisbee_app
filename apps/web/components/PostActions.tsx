"use client";
import {
  type PostState,
  type PublicPost,
  type ReactionResult,
  type RepostResult,
  repostNoteMax,
} from "@stall10/shared";
import type { User } from "firebase/auth";
import Link from "next/link";
import { useEffect, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { footerTimeoutMs } from "@/lib/footerTimeout";
import { postState } from "@/lib/postState";
import { reactionStateOf, summaryKey, summaryOf } from "@/lib/reactions";
import { useAuth } from "./AuthProvider";
import { NavIcon } from "./NavIcons";
import { PostFooter } from "./reactions/PostFooter";
import { useReaction } from "./reactions/useReaction";
import { postUrl, ShareButton } from "./ShareButton";

/**
 * A post's reactions, reposts and comments. Members react and repost here (a
 * repost's go to its original, as in the app) and open the comments with
 * [onComment]; visitors are asked to sign up.
 */
export function PostActions({
  post,
  onComment,
  commentsDialog = false,
  commentCount: liveCommentCount,
}: {
  post: PublicPost;
  onComment?: (opener?: HTMLElement) => void;
  /** The comments open in a dialog (the Home feed), not inline. */
  commentsDialog?: boolean;
  /** The comment count the card knows better than the post it was given (the open comments just counted them). */
  commentCount?: number;
}) {
  const { user } = useAuth();
  // What likes and reposts count toward: the post, or a repost's original.
  const target = post.repostOf ? post.original : post;
  const [state, setState] = useState<PostState | null>(null);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Reading my reactions failed: say so with a Retry (the Like button waits for the answer, so it must not stay disabled for good).
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const react = useReaction(
    (next) =>
      callApi<ReactionResult>(user as User, `/v1/posts/${encodeURIComponent(post.id)}/reaction`, next ? { method: "PUT", body: { type: next }, timeoutMs: footerTimeoutMs, keepalive: true } : { method: "DELETE", timeoutMs: footerTimeoutMs, keepalive: true }),
    summaryOf(target),
  );
  const { load, syncLive } = react;

  useEffect(() => {
    if (!user || !target) return;
    let live = true;
    setLoadFailed(false);
    postState(user, post.id).then(
      (s) => {
        if (!live || !s) return;
        setState(s);
        load(reactionStateOf(s));
      },
      () => live && setLoadFailed(true),
    );
    return () => {
      live = false;
    };
  }, [user, post.id, target, load, attempt]);

  // Counts from a live page (someone else reacted or reposted) win over ours.
  const liveSummary = target ? summaryOf(target) : undefined;
  const liveKey = liveSummary ? summaryKey(liveSummary) : "";
  const liveReposts = target?.repostCount;
  useEffect(() => {
    if (liveSummary) syncLive(liveSummary);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liveKey stands for liveSummary's content.
  }, [liveKey, syncLive]);
  useEffect(() => {
    if (liveReposts === undefined) return;
    setState((s) => (s ? { ...s, repostCount: liveReposts } : s));
  }, [liveReposts]);
  if (!target) return null;
  const repostCount = state?.repostCount ?? target.repostCount;
  const commentCount = liveCommentCount ?? target.commentCount ?? 0;

  if (!user) {
    return (
      <PostFooter
        summary={react.summary}
        commentCount={commentCount}
        repostCount={repostCount}
        actions={(iconOnly) => <ShareButton url={postUrl(post.id)} label="Send" iconOnly={iconOnly} iconSize={20} />}
        notice={
          user === null && (
            <Link className="post-join" href="/sign-up">
              Sign up to react and reply
            </Link>
          )
        }
      />
    );
  }

  async function repost(undo: boolean) {
    if (!user || !state) return;
    setBusy(true);
    setError(null);
    try {
      const r = await callApi<RepostResult>(user, `/v1/posts/${encodeURIComponent(post.id)}/repost`, {
        method: undo ? "DELETE" : "PUT",
        body: undo ? undefined : { note },
      });
      setState((s) => (s ? { ...s, ...r } : s));
      setComposing(false);
      setNote("");
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }

  const ready = state !== null && !busy;
  const reposted = state?.reposted ?? false;
  const errorText = error ?? react.error;
  return (
    <PostFooter
      summary={react.summary}
      listPath={`/v1/posts/${encodeURIComponent(post.id)}`}
      like={{ value: react.mine, ready: react.ready, onChange: react.set }}
      commentCount={commentCount}
      onComment={onComment}
      commentsDialog={commentsDialog}
      repostCount={repostCount}
      actions={(iconOnly) => (
        <>
          {/* A fixed slot, so Send never moves. The button is in it only when it can be used: hidden until the state loads, for your own post and private ones. Kept once reposted, so it can be undone. The sizer is invisible, unfocusable and not announced. */}
          <span className="repost-slot" data-testid="repost-slot">
            <span className="post-action repost-sizer" aria-hidden="true">
              <NavIcon name="repost" size={20} />
              {!iconOnly && <span className="post-action-label">Reposted</span>}
            </span>
            {state && (state.canRepost || state.reposted) && (
              <button
                type="button"
                className={`post-action${reposted ? " on" : ""}`}
                aria-pressed={reposted}
                aria-label={reposted ? "Reposted" : "Repost"}
                title={reposted ? "Undo your repost" : "Repost to your followers"}
                disabled={!ready}
                onClick={() => (reposted ? void repost(true) : setComposing((c) => !c))}
              >
                <NavIcon name="repost" size={20} />
                {!iconOnly && <span className="post-action-label" aria-hidden="true">{reposted ? "Reposted" : "Repost"}</span>}
              </button>
            )}
          </span>
          <ShareButton url={postUrl(post.id)} label="Send" iconOnly={iconOnly} iconSize={20} />
        </>
      )}
      notice={
        <>
          {composing && !reposted && (
            <form
              className="repost-form"
              onSubmit={(e) => {
                e.preventDefault();
                void repost(false);
              }}
            >
              <label htmlFor={`note-${post.id}`}>Repost to your followers</label>
              <textarea
                id={`note-${post.id}`}
                value={note}
                maxLength={repostNoteMax}
                rows={2}
                placeholder="Add a note (optional)"
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="repost-buttons">
                <button className="btn btn-small" type="button" onClick={() => setComposing(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-small" type="submit" disabled={!ready}>
                  {busy ? "Reposting…" : "Repost"}
                </button>
              </div>
            </form>
          )}
          {loadFailed && (
            <p className="post-error post-retry" role="alert">
              Couldn&apos;t load your reactions.{" "}
              <button type="button" className="text-btn" onClick={() => setAttempt((a) => a + 1)}>
                Retry
              </button>
            </p>
          )}
          {errorText && (
            <p className="post-error" role="alert">
              {errorText}
            </p>
          )}
        </>
      }
    />
  );
}
