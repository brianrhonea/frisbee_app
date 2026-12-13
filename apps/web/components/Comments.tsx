"use client";
import { commentBodyMax, type MyCommentReactions } from "@stall10/shared";
import { limit, orderBy } from "firebase/firestore";
import Link from "next/link";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import { loadDraft, saveDraft } from "@/lib/drafts";
import { callApi, problem } from "@/lib/client";
import { newId } from "@/lib/upload";
import { queuedNotice, submitOutbox } from "@/lib/outbox";
import { type Doc, useLiveQuery } from "@/lib/live";
import { useBlocks } from "@/lib/moderation";
import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { LocalTime } from "./LocalTime";
import { ReportButton } from "./Report";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { CommentReactions, useMyCommentReactions } from "./reactions/CommentReactions";

/** A comment as stored (PostComment in the app). */
interface Comment {
  body: string;
  authorId: string;
  authorName?: string;
  authorPhotoUrl?: string | null;
  createdAt?: string;
  editedAt?: string;
  parentId?: string;
  replyToName?: string;
  /** Reactions by type (the API's writes); `likedBy` is what older builds kept. */
  reactionCounts?: unknown;
  likedBy?: string[];
}

/**
 * The most comments a post shows: the newest 100, oldest first, as the app
 * does. The rules refuse a comments query for more (security review S4).
 */
const commentsShown = 100;

/** A touch screen (a phone keyboard): Enter is a new line and the button sends; a desktop keyboard sends with Enter. */
export const touchKeyboard = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/** Where the comment dialog's thread scrolls to: the newest, as it opens and when you send one. */
export function useStickToNewest(scroller: RefObject<HTMLElement | null>, list: Array<{ authorId: string }> | undefined, uid: string | undefined) {
  const seen = useRef(0);
  const n = list?.length ?? 0;
  const last = list && n > 0 ? list[n - 1]!.authorId : undefined;
  useEffect(() => {
    const el = scroller.current;
    if (el && n > seen.current && (seen.current === 0 || last === uid)) el.scrollTop = el.scrollHeight;
    seen.current = n;
  }, [n, last, uid, scroller]);
}

/** After a delete the button is gone: put focus in the writing box of the dialog, not lost to the page. */
export const focusComposer = () => document.querySelector<HTMLElement>(".comments-in-sheet .comments-composer textarea")?.focus();


/**
 * A post's comments, live, with replies one level deep under each one.
 * Members comment, reply, react, and edit or delete their own (the post's
 * author may delete any). Enter sends; Shift+Enter adds a line.
 */
export function Comments({ postId, postAuthorId, autoFocus = false, layout = "inline", onCount, onRetry }: {
  postId: string;
  postAuthorId?: string;
  autoFocus?: boolean;
  /**
   * "inline" (the card's own block, a reply box under its thread) or "sheet" (inside the comments dialog: the
   * thread scrolls, the writing box stays at the bottom, and a reply shows a "Replying to" bar over it).
   */
  layout?: "inline" | "sheet";
  /** The number of comments (replies too) once it is exact, as the thread changes: the card shows it. Not called when the thread is cut at the most shown. */
  onCount?: (count: number) => void;
  /** With it a failed load offers "Try again". */
  onRetry?: () => void;
}) {
  const { user } = useAuth();
  const { data, error } = useLiveQuery<Comment>(
    user ? `posts/${postId}/comments` : null,
    [orderBy("createdAt", "desc"), limit(commentsShown)],
    `comments-${postId}`,
  );
  const [replyTo, setReplyTo] = useState<Doc<Comment> | null>(null);
  const blocks = useBlocks(user);
  // The member's own reactions on this thread, read once for all its comments.
  const mine = useMyCommentReactions(user, `/v1/posts/${encodeURIComponent(postId)}/comments/reactions/mine`);
  const scroller = useRef<HTMLDivElement>(null);
  // Oldest first, as shown (the query is newest first).
  useStickToNewest(scroller, data ? [...data].reverse() : undefined, user?.uid);
  const count = data && data.length < commentsShown ? data.length : null;
  const report = useRef(onCount);
  report.current = onCount;
  useEffect(() => {
    if (count !== null) report.current?.(count);
  }, [count]);

  if (user === undefined) return null;
  if (!user) {
    return (
      <p className="muted small comments-join">
        <Link href="/sign-up">Sign up</Link> or <Link href="/sign-in">log in</Link> to read and write comments.
      </p>
    );
  }
  // Nothing from someone blocked either way (as the app).
  const all = [...(data ?? [])].reverse().filter((c) => !blocks.hides(c.authorId));
  const top = all.filter((c) => !c.parentId);
  const replies = (id: string) => all.filter((c) => c.parentId === id);

  if (layout === "sheet") {
    return (
      <section className="comments comments-in-sheet" aria-label="Comment thread">
        <div className="comments-scroll" ref={scroller}>
          {error && <ErrorState onRetry={onRetry}>{error}</ErrorState>}
          {data === undefined && !error && <LoadingState label="Loading comments…" />}
          {data !== undefined && top.length === 0 && <EmptyState quiet>No comments yet. Start the conversation.</EmptyState>}
          {top.map((c) => (
            <div key={c.id} className="comment-thread">
              <CommentRow comment={c} postId={postId} postAuthorId={postAuthorId} myReactions={mine} onReply={() => setReplyTo(c)} />
              {replies(c.id).map((r) => (
                <CommentRow key={r.id} comment={r} postId={postId} postAuthorId={postAuthorId} myReactions={mine} reply onReply={() => setReplyTo(r)} />
              ))}
            </div>
          ))}
        </div>
        <div className="comments-composer">
          {replyTo && (
            <p className="comments-replying" role="status">
              <span>
                Replying to <b>{replyTo.authorName || "this comment"}</b>
              </span>
              <button type="button" className="text-btn" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>
                Cancel
              </button>
            </p>
          )}
          <CommentBox postId={postId} replyTo={replyTo ?? undefined} onDone={() => setReplyTo(null)} remember />
        </div>
      </section>
    );
  }

  return (
    <section className="comments" aria-label="Comments">
      {error && <ErrorState onRetry={onRetry}>{error}</ErrorState>}
      {data === undefined && !error && <LoadingState label="Loading comments…" />}
      {data !== undefined && top.length === 0 && <EmptyState quiet>No comments yet. Start the conversation.</EmptyState>}
      {top.map((c) => (
        <div key={c.id} className="comment-thread">
          <CommentRow comment={c} postId={postId} postAuthorId={postAuthorId} myReactions={mine} onReply={() => setReplyTo(c)} />
          {replies(c.id).map((r) => (
            <CommentRow
              key={r.id}
              comment={r}
              postId={postId}
              postAuthorId={postAuthorId}
              myReactions={mine}
              reply
              onReply={() => setReplyTo(r)}
            />
          ))}
          {replyTo && (replyTo.id === c.id || replyTo.parentId === c.id) && (
            <CommentBox
              postId={postId}
              replyTo={replyTo}
              autoFocus
              onDone={() => setReplyTo(null)}
              onCancel={() => setReplyTo(null)}
            />
          )}
        </div>
      ))}
      <CommentBox postId={postId} autoFocus={autoFocus} />
    </section>
  );
}

function CommentRow({
  comment: c,
  postId,
  postAuthorId,
  myReactions,
  reply = false,
  onReply,
}: {
  comment: Doc<Comment>;
  postId: string;
  postAuthorId?: string;
  myReactions: { mine: MyCommentReactions | null; failed: boolean };
  reply?: boolean;
  onReply: () => void;
}) {
  const askConfirm = useConfirm();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const me = user;
  const mine = c.authorId === me.uid;
  const path = `/v1/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(c.id)}`;
  const name = c.authorName || "A player";

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`comment${reply ? " reply" : ""}`}>
      <Link href={`/players/${encodeURIComponent(c.authorId)}`} className="comment-avatar" tabIndex={-1}>
        <Avatar name={name} url={c.authorPhotoUrl ?? undefined} size={reply ? 28 : 34} />
      </Link>
      <div className="comment-main">
        <CommentReactions
          user={me}
          commentPath={path}
          commentId={c.id}
          reactionCounts={c.reactionCounts}
          likedBy={c.likedBy}
          mine={myReactions.mine}
          mineFailed={myReactions.failed}
          onError={setError}
        >
          {({ like, pill }) => (
            <>
        <div className="comment-bubble-wrap">
        <div className="comment-bubble">
          <Link href={`/players/${encodeURIComponent(c.authorId)}`} className="comment-author">
            {name}
          </Link>
          {editing ? (
            <CommentBox
              postId={postId}
              editing={c}
              autoFocus
              onDone={() => setEditing(false)}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <p>
              {c.replyToName && <span className="comment-to">@{c.replyToName} </span>}
              {c.body}
            </p>
          )}
        </div>
        {pill}
        </div>
        <div className="comment-meta">
          <LocalTime iso={c.createdAt} style="relative" />
          {c.editedAt && <span>edited</span>}
          <span className="comment-dot" aria-hidden="true">
            ·
          </span>
          {like}
          <span className="comment-dot" aria-hidden="true">
            ·
          </span>
          <button type="button" onClick={onReply}>
            Reply
          </button>
          {mine && !editing && (
            <button type="button" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
          {!mine && (
            <ReportButton
              className=""
              target={{ kind: "comment", postId, commentId: c.id }}
              authorName={name}
            />
          )}
          {(mine || postAuthorId === me.uid) && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if ((await askConfirm({ message: "Delete this comment?", confirmLabel: "Delete", destructive: true }))) void run(() => callApi(me, path, { method: "DELETE" })).then(focusComposer);
              }}
            >
              Delete
            </button>
          )}
        </div>
            </>
          )}
        </CommentReactions>
        {error && <p className="post-error">{error}</p>}
      </div>
    </div>
  );
}

/** Writing a comment, a reply, or an edit of one. */
function CommentBox({
  postId,
  replyTo,
  editing,
  autoFocus = false,
  onDone,
  onCancel,
  remember = false,
}: {
  postId: string;
  /** Keep what is typed here, per member and post (the app keeps an unsent comment), until it is sent or they sign out. */
  remember?: boolean;
  replyTo?: Doc<Comment>;
  editing?: Doc<Comment>;
  autoFocus?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const draftKey = `post_comment_${postId}`;
  const [body, setBody] = useState(() => editing?.body ?? (remember && user ? loadDraft(user.uid, draftKey) : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Choosing Reply on another comment moves the writing to it (the one box of the comments dialog).
  const replyId = replyTo?.id;
  useEffect(() => {
    if (replyId) box.current?.focus();
  }, [replyId]);
  if (!user) return null;
  const me = user;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setQueued(null);
    const base = `/v1/posts/${encodeURIComponent(postId)}/comments`;
    try {
      if (editing) {
        await callApi(me, `${base}/${encodeURIComponent(editing.id)}`, { method: "PATCH", body: { body: text } });
      } else {
        const done = await submitOutbox(me, {
          kind: "comment",
          id: newId(),
          target: postId,
          label: "Comment",
          path: base,
          body: { body: text, ...(replyTo && { replyTo: replyTo.id }) },
          preview: text,
        });
        if (done === "queued") setQueued(queuedNotice("Comment"));
        setBody("");
        if (remember) saveDraft(me.uid, draftKey, "");
        // The button that sent it goes dark with the empty box: keep focus in the box, not lost to the page.
        box.current?.focus();
      }
      onDone?.();
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`comment-box${replyTo ? " reply" : ""}`} onSubmit={(e) => void send(e)}>
      <textarea
        ref={box}
        value={body}
        rows={1}
        maxLength={commentBodyMax}
        autoFocus={autoFocus}
        aria-label={editing ? "Edit your comment" : replyTo ? `Reply to ${replyTo.authorName ?? "this comment"}` : "Write a comment"}
        placeholder={editing ? "" : replyTo ? `Reply to ${replyTo.authorName ?? "this comment"}` : "Add a comment…"}
        onChange={(e) => {
          setBody(e.target.value);
          if (remember) saveDraft(me.uid, draftKey, e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${e.target.scrollHeight}px`;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !touchKeyboard()) {
            e.preventDefault();
            void send();
          }
          // Escape ends the edit or reply, not the dialog around it (which would lose what is typed).
          if (e.key === "Escape" && onCancel) {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <Button variant="primary" size="small" type="submit" disabled={busy || !body.trim()}>
        {editing ? "Save" : replyTo ? "Reply" : "Comment"}
      </Button>
      {onCancel && (
        <Button size="small" onClick={onCancel}>
          Cancel
        </Button>
      )}
      {error && <p className="post-error">{error}</p>}
      {queued && (
        <p className="muted small" role="status">
          {queued}
        </p>
      )}
    </form>
  );
}
