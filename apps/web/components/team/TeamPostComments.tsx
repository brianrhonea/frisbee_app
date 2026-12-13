"use client";
import { teamPostCommentLimits } from "@stall10/shared";
import { limit, orderBy } from "firebase/firestore";
import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { postWithId } from "@/lib/createOnce";
import { useClientId } from "@/lib/useClientId";
import { useLiveQuery } from "@/lib/live";
import { useBlocks } from "@/lib/moderation";
import { loadDraft, saveDraft } from "@/lib/drafts";
import { focusComposer, touchKeyboard, useStickToNewest } from "../Comments";
import { useAuth } from "../AuthProvider";
import { Avatar } from "../Avatar";
import { LocalTime } from "../LocalTime";
import { ReportButton } from "../Report";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/StatusViews";
import { CommentReactions, useMyCommentReactions } from "../reactions/CommentReactions";

/** A comment on a team post as stored (TeamPostComment in the app). */
interface TeamPostComment {
  authorId: string;
  authorName?: string;
  body: string;
  createdAt?: string;
  /** Reactions by type (written by the API). */
  reactionCounts?: unknown;
}

/**
 * A team post's comments (redesign F24), live, oldest first (the newest
 * 100), with a box to add one. Members only; written through the API. Its
 * author or a team admin ([moderator]) deletes a comment.
 */
export function TeamPostComments({
  teamId,
  postId,
  moderator,
  layout = "inline",
  onRetry,
}: {
  teamId: string;
  postId: string;
  moderator: boolean;
  /** "sheet": inside the comments dialog, the thread scrolls and the box stays at the bottom. */
  layout?: "inline" | "sheet";
  /** With it a failed load offers "Try again". */
  onRetry?: () => void;
}) {
  const askConfirm = useConfirm();
  const { user } = useAuth();
  const { data, error } = useLiveQuery<TeamPostComment>(
    user ? `teams/${teamId}/posts/${postId}/comments` : null,
    [orderBy("createdAt", "desc"), limit(teamPostCommentLimits.shown)],
    `team-post-comments-${teamId}-${postId}`,
  );
  const blocks = useBlocks(user);
  const draftKey = `team_post_comment_${teamId}_${postId}`;
  const [body, setBody] = useState(() => (user ? loadDraft(user.uid, draftKey) : ""));
  const scroller = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = useMyCommentReactions(user, `/v1/teams/${encodeURIComponent(teamId)}/posts/${encodeURIComponent(postId)}/comments/reactions/mine`);
  const [problemText, setProblem] = useState<string | null>(null);
  // One id per comment: every try of it sends the same, and a posted comment makes the next a new id.
  const commentId = useClientId();
  const working = useRef(false);
  // Nothing from someone blocked either way (as the post comments and the app).
  const all = [...(data ?? [])].reverse().filter((c) => !blocks.hides(c.authorId));
  useStickToNewest(scroller, data ? all : undefined, user?.uid);
  if (!user) return null;
  const me = user;
  const base = `/v1/teams/${encodeURIComponent(teamId)}/posts/${encodeURIComponent(postId)}/comments`;

  async function run(fn: () => Promise<unknown>) {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setProblem(problem(e));
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    if (await run(() => postWithId(me, base, { body: text }, commentId.current, { conflictIsSuccess: true }))) {
      commentId.reset();
      setBody("");
      saveDraft(me.uid, draftKey, "");
    }
  }

  const sheet = layout === "sheet";
  const rows = (
    <>
      {error && <ErrorNote onRetry={onRetry}>{error}</ErrorNote>}
      {data === undefined && !error && <p className="muted small" role="status">Loading comments…</p>}
      {data !== undefined && all.length === 0 && <p className="muted small">No comments yet.</p>}
      {all.map((c) => {
        const name = c.authorName || "Member";
        return (
          <div key={c.id} className="comment">
            <Link href={`/players/${encodeURIComponent(c.authorId)}`} className="comment-avatar" tabIndex={-1}>
              <Avatar name={name} size={34} />
            </Link>
            <div className="comment-main">
              <CommentReactions
                user={me}
                commentPath={`${base}/${encodeURIComponent(c.id)}`}
                commentId={c.id}
                reactionCounts={c.reactionCounts}
                mine={mine.mine}
                mineFailed={mine.failed}
                onError={setProblem}
              >
                {({ like, pill }) => (
                  <>
              <div className="comment-bubble-wrap">
              <div className="comment-bubble">
                <Link href={`/players/${encodeURIComponent(c.authorId)}`} className="comment-author">
                  {name}
                </Link>
                <p>{c.body}</p>
              </div>
              {pill}
              </div>
              <div className="comment-meta">
                <LocalTime iso={c.createdAt} style="relative" />
                <span className="comment-dot" aria-hidden="true">
                  ·
                </span>
                {like}
                {c.authorId !== me.uid && (
                  <ReportButton
                    className=""
                    target={{ kind: "teamPostComment", teamId, postId, commentId: c.id }}
                    authorName={c.authorName || "this player"}
                  />
                )}
                {(c.authorId === me.uid || moderator) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if ((await askConfirm({ message: "Delete this comment?", confirmLabel: "Delete", destructive: true }))) void run(() => callApi(me, `${base}/${encodeURIComponent(c.id)}`, { method: "DELETE" })).then(focusComposer);
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
                  </>
                )}
              </CommentReactions>
            </div>
          </div>
        );
      })}
    </>
  );
  const composer = (
    <>
      <form className="comment-box" onSubmit={(e) => void send(e)}>
        <textarea
          value={body}
          rows={1}
          maxLength={teamPostCommentLimits.body}
          aria-label="Write a comment"
          placeholder="Add a comment…"
          onChange={(e) => {
            setBody(e.target.value);
            saveDraft(me.uid, draftKey, e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !touchKeyboard()) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="btn btn-primary btn-small" type="submit" disabled={busy || !body.trim()}>
          Comment
        </button>
      </form>
      {problemText && <p className="post-error">{problemText}</p>}
    </>
  );
  if (sheet) {
    return (
      <section className="comments comments-in-sheet" aria-label="Comment thread">
        <div className="comments-scroll" ref={scroller}>{rows}</div>
        <div className="comments-composer">{composer}</div>
      </section>
    );
  }
  return (
    <section className="comments" aria-label="Comments">
      {rows}
      {composer}
    </section>
  );
}
