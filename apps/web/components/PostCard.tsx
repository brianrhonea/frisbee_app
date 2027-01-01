"use client";
import { type PublicPost, tournamentTagHref, type WorkoutActivity, workoutActivityLabels } from "@stall10/shared";
import Link from "next/link";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { Comments } from "./Comments";
import { CommentsSheet } from "./CommentsSheet";
import { Composer } from "./Composer";
import { LocalTime } from "./LocalTime";
import { PostPhotos } from "./PostPhotoGrid";
import { PostActions } from "./PostActions";
import { useBlocks } from "@/lib/moderation";
import { BlockButton, ReportDialog } from "./Report";
import "./member.css";
import "./PostFloat.css";
import { LinkedText } from "./LinkedText";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ScorePostCard } from "./tournaments/ScorePostCard";
import { scoreViewOf } from "@/lib/scorePosts";
import { RecordedWorkout } from "./workout/RecordedWorkout";

function workoutLine(w: NonNullable<PublicPost["workout"]>): string {
  const parts: string[] = [];
  if (w.activity) parts.push(workoutActivityLabels[w.activity as WorkoutActivity] ?? w.activity);
  const mins = w.durationMinutes;
  if (mins) parts.push(`${mins} min`);
  if (w.distanceKm) parts.push(`${w.distanceKm} km`);
  if (w.effort) parts.push(`effort ${w.effort}/10`);
  return parts.join(" · ");
}

/** Shown text for a link: its host and path, without the scheme. */
function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/\/$/, "");
  } catch {
    return url;
  }
}

/** A post's own page. */
const postHref = (id: string) => `/posts/${encodeURIComponent(id)}`;

/** What a click on the card leaves to itself: anything with its own job (links, buttons, fields, menus, the dialogs inside it). */
const ownClick = 'a, button, input, textarea, select, summary, label, details, dialog, [role="button"], [role="menu"], [role="menuitem"], [role="menuitemradio"], [role="link"], [contenteditable="true"], [data-own-click], form, .comments, .comments-join';

/** Only web links become anchors (never javascript: or other schemes). */
const isWebLink = (url: string) => /^https?:\/\//i.test(url);

/** The post's kind, as the posts rule names them. */
const kindOf = (p: PublicPost) => (p.repostOf ? "repost" : p.workout ? "workout" : p.event ? "event" : "text");

/** Who wrote [post] and when, linking to their profile and the post. */
function PostHead({
  post,
  standalone,
  note,
  menu,
}: {
  post: PublicPost;
  standalone: boolean;
  note?: string;
  menu?: ReactNode;
}) {
  const author = post.authorName || "A player";
  const time = <LocalTime iso={post.createdAt} style="relative" />;
  const avatar = <Avatar name={author} url={post.authorPhotoUrl} />;
  const profile = post.authorId ? `/players/${encodeURIComponent(post.authorId)}` : null;
  return (
    <header className="post-head">
      {profile ? (
        <Link href={profile} className="post-avatar" tabIndex={-1} aria-hidden="true">
          {avatar}
        </Link>
      ) : (
        avatar
      )}
      <span className="post-who">
        <span className="post-name">
          {profile ? (
            <Link href={profile} className="post-author">
              <b>{author}</b>
            </Link>
          ) : (
            <b className="post-author">{author}</b>
          )}
          {note && <span className="post-reposted">{note}</span>}
        </span>
        {standalone ? (
          <span className="post-time">{time}</span>
        ) : (
          <Link className="post-time" href={`/posts/${encodeURIComponent(post.id)}`}>
            {time}
          </Link>
        )}
      </span>
      {menu}
    </header>
  );
}

/** "At a tournament": opens the tournament's page (its group's, for a pickup tournament). */
function TournamentTag({ post }: { post: PublicPost }) {
  const href = tournamentTagHref(post.tournamentKey);
  return (
    <p className="post-tag">
      {href ? (
        <Link href={href} className="post-tag-link" title={`Open ${post.tournamentName}`}>
          {post.tournamentName}
        </Link>
      ) : (
        post.tournamentName
      )}
    </p>
  );
}

/**
 * A post's words. With [moreHref] they stop after 3 lines and, only when the text really is longer than
 * that (measured, not counted), end with "…more" to the post's own page. Without it (the post page) the
 * whole text shows.
 */
export function PostText({ text, moreHref, author, large = false }: { text: string; moreHref?: string; author: string; large?: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!moreHref || !el) {
      setOver(false);
      return;
    }
    const measure = () => setOver(el.scrollHeight - el.clientHeight > 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, moreHref]);
  return (
    <>
      <p ref={ref} className={`post-body post-float-text${large ? " post-float-text-large" : ""}${moreHref ? " post-float-clamp" : ""}`}>
        <LinkedText text={text} />
      </p>
      {moreHref && over && (
        <Link href={moreHref} className="post-float-more" aria-label={`More of ${author}'s post`}>
          …more
        </Link>
      )}
    </>
  );
}

/** A workout: typed in, a line and its exercises; recorded with GPS (it has its exact time), the app's box. */
function PostWorkout({ postId, workout }: { postId: string; workout: NonNullable<PublicPost["workout"]> }) {
  const exercises = workout.exercises?.length ? (
    <ul>
      {workout.exercises.map((x, i) => (
        <li key={i}>
          {x.name}
          {x.sets ? ` · ${x.sets}×${x.reps ?? ""}` : ""}
          {x.weight ? ` · ${x.weight}` : ""}
        </li>
      ))}
    </ul>
  ) : null;
  const seconds = workout.durationSeconds;
  if (seconds) {
    return (
      <RecordedWorkout postId={postId} workout={{ ...workout, durationSeconds: seconds }}>
        {exercises}
      </RecordedWorkout>
    );
  }
  return (
    <div className="post-box">
      <b>Workout</b> {workoutLine(workout)}
      {exercises}
    </div>
  );
}

/** A post's own content: text, workout, event, photos and links. [moreHref] cuts the text at 3 lines (see PostText). */
function PostContent({ post, moreHref }: { post: PublicPost; moreHref?: string }) {
  const links = (post.links ?? []).filter(isWebLink);
  const textOnly = !post.workout && !post.event && !post.images?.length;
  return (
    <>
      {post.tournamentName && <TournamentTag post={post} />}
      {post.body && <PostText text={post.body} moreHref={moreHref} author={post.authorName || "A player"} large={textOnly} />}
      {post.workout && <PostWorkout postId={post.id} workout={post.workout} />}
      {post.event && (
        <div className="post-box">
          <b>{post.event.title || "Event"}</b>
          <div className="muted">
            <LocalTime iso={post.event.startsAt} style="dateTime" />
            {post.event.location ? ` · ${post.event.location}` : ""}
          </div>
          {post.event.teamId && post.event.teamName && (
            <Link href={`/teams/${encodeURIComponent(post.event.teamId)}`}>{post.event.teamName}</Link>
          )}
        </div>
      )}
      {post.images?.length ? <PostPhotos images={post.images} author={post.authorName || "A player"} /> : null}
      {links.length ? (
        <ul className="post-links">
          {links.map((l) => (
            <li key={l}>
              <a href={l} target="_blank" rel="noopener nofollow ugc">
                {linkLabel(l)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** Edit and delete, for the post's author. */
function OwnerMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <details className="post-menu">
      <summary aria-label="Post options">⋯</summary>
      <div className="menu-list">
        <button
          type="button"
          onClick={(e) => {
            (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
            onEdit();
          }}
        >
          Edit
        </button>
        <button type="button" className="danger" onClick={onDelete}>
          Delete
        </button>
      </div>
    </details>
  );
}

/** Report the post or block its author, for everyone else. */
function OthersMenu({ onReport, block }: { onReport: () => void; block: { uid: string; name: string } | null }) {
  return (
    <details className="post-menu">
      <summary aria-label="Post options">⋯</summary>
      <div className="menu-list">
        <button
          type="button"
          onClick={(e) => {
            (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
            onReport();
          }}
        >
          Report post
        </button>
        {block && <BlockButton uid={block.uid} name={block.name} className="danger" />}
      </div>
    </details>
  );
}

/**
 * A player's post. A repost shows the reposter's note over the original
 * as it is now, as the app does. `standalone` (the post's own page) drops
 * the link to itself and opens its comments. Its author edits or deletes
 * it in place; members like, repost and comment (PostActions, Comments).
 *
 * A click anywhere on the card that is not a control opens the post's page,
 * as on the app: the time link stays the one real link (so it is a link for
 * keyboards and screen readers), and the card hands the click to it. Ctrl,
 * Cmd or Shift click and middle click open a new tab; selecting text does
 * not navigate. [commentsIn] "sheet" (the Home feed) opens the comments in
 * a dialog (CommentsSheet) instead of inline.
 */
export function PostCard({ post: initial, standalone = false, commentsIn = "inline" }: { post: PublicPost; standalone?: boolean; commentsIn?: "inline" | "sheet" }) {
  const askConfirm = useConfirm();
  const { user } = useAuth();
  const [post, setPost] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [showComments, setShowComments] = useState(standalone);
  // The comments dialog (commentsIn "sheet"), the button that opened it, and the count its thread reported.
  const [sheet, setSheet] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const [counted, setCounted] = useState<number | undefined>();
  // A new count from the live page wins over the one the dialog last reported.
  const givenCount = (initial.repostOf ? initial.original : initial)?.commentCount;
  useEffect(() => setCounted(undefined), [givenCount]);
  const article = useRef<HTMLElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const blocks = useBlocks(user);
  // A live page passes the post again when it changes (an edit elsewhere,
  // new counts); keep what's being edited here.
  useEffect(() => {
    if (!editing) setPost(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new post from the page.
  }, [initial]);

  const closeSheet = useCallback(() => {
    setSheet(false);
    // Safari does not focus a clicked button, so the dialog cannot find its way back: go there explicitly.
    const back = opener.current;
    if (back) requestAnimationFrame(() => back.isConnected && back.focus());
  }, []);

  if (deleted) return null;
  const mine = !!user && user.uid === post.authorId;
  const target = post.repostOf ? post.original : post;
  // Someone blocked either way: their posts and reposts of them aren't shown.
  if (blocks.hides(post.authorId) || blocks.hides(target?.authorId)) return null;

  async function remove() {
    if (!user || !(await askConfirm(post.repostOf ? { title: "Take back this repost?", confirmLabel: "Take back" } : { title: "Delete this post?", message: "This can't be undone.", confirmLabel: "Delete", destructive: true }))) return;
    setError(null);
    try {
      await callApi(user, `/v1/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
      setDeleted(true);
    } catch (e) {
      setError(problem(e, "Couldn't delete it. Try again."));
    }
  }

  // An automatic score post is the system's: nobody edits, deletes, reports or blocks it (kind "score", well-formed or not).
  const menu =
    (post as { kind?: unknown }).kind === "score" ? undefined : mine && !editing ? (
      <OwnerMenu onEdit={() => setEditing(true)} onDelete={() => void remove()} />
    ) : user && post.authorId && !mine ? (
      <OthersMenu onReport={() => setReporting(true)} block={{ uid: post.authorId, name: post.authorName || "this player" }} />
    ) : undefined;
  const report = reporting && post.authorId && (
    <ReportDialog
      target={{ kind: "post", postId: post.id }}
      authorName={post.authorName || "this player"}
      onClose={() => setReporting(false)}
    />
  );
  const editor = editing && (
    <Composer
      editing={{
        id: post.id,
        body: post.body ?? "",
        links: post.links ?? [],
        images: post.images ?? [],
        kind: kindOf(post),
        tournament: post.tournamentKey ? { key: post.tournamentKey, name: post.tournamentName ?? "" } : null,
      }}
      autoFocus
      onCancel={() => setEditing(false)}
      onSaved={(r, saved) => {
        // Show the edit at once: its words and links as sent, and the photos kept.
        setPost((p) => ({
          ...p,
          body: saved.body,
          links: saved.links,
          ...(saved.tournament !== undefined && { tournamentKey: saved.tournament?.key, tournamentName: saved.tournament?.name || undefined }),
          images: r.images.map((i) => ({ ...i, url: p.images?.find((x) => x.path === i.path)?.url ?? "" })),
        }));
        setEditing(false);
      }}
    />
  );
  const inSheet = commentsIn === "sheet" && !standalone;
  const footer = (
    <>
      <PostActions
        post={post}
        commentCount={counted}
        commentsDialog={inSheet}
        onComment={
          target
            ? (from) => {
                if (inSheet) {
                  opener.current = from ?? null;
                  setSheet(true);
                } else setShowComments((s) => !s);
              }
            : undefined
        }
      />
      {error && <p className="post-error">{error}</p>}
      {showComments && !inSheet && target && (
        <Comments postId={target.id} postAuthorId={target.authorId} autoFocus={!standalone} />
      )}
      {report}
    </>
  );
  // The dialog sits beside the card, not in it, so a click in it never reaches the card.
  const commentsSheet = sheet && inSheet && target && (
    <CommentsSheet postId={target.id} postAuthorId={target.authorId} onClose={closeSheet} onCount={setCounted} />
  );

  /** The post's one real link: the time under the name (a repost's own, not the quoted post's). */
  const pageLink = () => article.current?.querySelector<HTMLAnchorElement>(":scope > .post-head a.post-time") ?? null;
  const openable = !standalone && !editing && !reporting;
  const onCardClick = openable
    ? (e: MouseEvent<HTMLElement>) => {
        if (e.defaultPrevented || e.button !== 0 || !(e.target instanceof Element)) return;
        // A click from a portal (a dialog React renders elsewhere) still bubbles here through React: it is not on the card.
        if (!e.currentTarget.contains(e.target)) return;
        const own = e.target.closest(ownClick);
        if (own && e.currentTarget.contains(own)) return;
        const link = pageLink();
        if (!link) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          window.open(link.href, "_blank", "noopener");
          return;
        }
        // Selecting text by dragging is not a click on the card (the first click of a double click still is: a known limit).
        if (window.getSelection()?.toString()) return;
        link.click();
      }
    : undefined;
  const onCardAux = openable
    ? (e: MouseEvent<HTMLElement>) => {
        if (e.button !== 1 || !(e.target instanceof Element) || !e.currentTarget.contains(e.target)) return;
        const own = e.target.closest(ownClick);
        if (own && e.currentTarget.contains(own)) return;
        const link = pageLink();
        if (link) window.open(link.href, "_blank", "noopener");
      }
    : undefined;
  const cardProps = { ref: article, onClick: onCardClick, onAuxClick: onCardAux };
  const cardClass = `post post-float${openable ? " post-openable" : ""}`;

  // An automatic final-score post (it can reach this feed as a followed tournament's post) is a score row; a malformed one is plain text.
  const score = !post.repostOf && !editing ? scoreViewOf(post) : null;
  if (score) return <ScorePostCard view={score} tournamentName={post.tournamentName} createdAt={post.createdAt} />;
  if (!post.repostOf) {
    return (
      <>
        <article className={cardClass} {...cardProps}>
          <PostHead post={post} standalone={standalone} menu={menu} />
          {editor ? (
            <>
              {editor}
              {/* Only the words and photos are edited: the workout (and its route) stays as it is. */}
              {post.workout && <PostWorkout postId={post.id} workout={post.workout} />}
            </>
          ) : (
            <PostContent post={post} moreHref={standalone ? undefined : postHref(post.id)} />
          )}
          {footer}
        </article>
        {commentsSheet}
      </>
    );
  }
  const original = post.original;
  return (
    <>
    <article className={cardClass} {...cardProps}>
      <PostHead post={post} standalone={standalone} note="reposted" menu={menu} />
      {editor || (post.body && <PostText text={post.body} moreHref={standalone ? undefined : postHref(post.id)} author={post.authorName || "A player"} />)}
      {original ? (
        <div className="post-original post-float-quote">
          <PostHead post={original} standalone={false} />
          <PostContent post={original} moreHref={standalone ? undefined : postHref(original.id)} />
        </div>
      ) : (
        <p className="post-original post-missing">
          {post.repostOf.authorName ? `${post.repostOf.authorName}'s post` : "This post"} was deleted.
        </p>
      )}
      {footer}
    </article>
    {commentsSheet}
    </>
  );
}
