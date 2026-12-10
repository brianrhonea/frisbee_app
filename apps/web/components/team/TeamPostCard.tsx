"use client";
import { type PublicTeamPost, type ReactionSummary, summarizeReactions } from "@stall10/shared";
import { type ReactNode, useState } from "react";
import { LocalTime } from "../LocalTime";
import { MemberImage } from "../MemberImage";
import { LinkedText } from "../LinkedText";
import { ScorePostCard } from "../tournaments/ScorePostCard";
import { PostFooter } from "../reactions/PostFooter";
import { TeamPostReactions } from "../reactions/TeamPostReactions";
import { scoreViewOf } from "@/lib/scorePosts";

/** A team post as the browser reads it: the public shape, plus the member-only flag. */
export type TeamPostView = PublicTeamPost & {
  public?: boolean;
  images?: Array<{ path: string; name?: string; url?: string }>;
  location?: string;
  /** Kept by the follows functions (F24); missing reads as 0. Members only. */
  commentCount?: number;
  /** Reactions by type, as a feed listening to the document gets them (the API gives `reactions`). */
  reactionCounts?: unknown;
};

const isWebLink = (url: string) => /^https?:\/\//i.test(url);

/**
 * A team's post or announcement (TeamPost in the app). A [pinned] post
 * says so on top (redesign F24); with [comments] (members) it ends with
 * its comment count, which opens the thread [comments] renders.
 */
export function TeamPostCard({
  post,
  teamName,
  showAudience,
  actions,
  pinned = false,
  comments,
  teamId,
}: {
  post: TeamPostView;
  teamName: string;
  /** The team whose post it is: with it, members can react. Without (a tournament's news), only the totals show. */
  teamId?: string;
  showAudience?: boolean;
  /** Edit, delete and pin, for the team's admins. */
  actions?: ReactNode;
  pinned?: boolean;
  comments?: () => ReactNode;
}) {
  const images = post.images ?? [];
  const links = (post.links ?? []).filter(isWebLink);
  const [open, setOpen] = useState(false);
  // An automatic final-score post is a score row that opens the game; one with a malformed score is plain text below.
  const score = scoreViewOf(post);
  if (score) return <ScorePostCard view={score} tournamentName={(post as { tournamentName?: string }).tournamentName} createdAt={post.createdAt} />;
  return (
    <article className={`post${pinned ? " post-pinned" : ""}`}>
      {pinned && (
        <p className="post-pinned-label">
          <span aria-hidden="true">📌</span> Pinned
        </p>
      )}
      <header className="post-head">
        <div className="team-post-who">
          <b>{post.title || teamName}</b>
          <span className="post-time">
            {post.authorName ? `${post.authorName} · ` : ""}
            <LocalTime iso={post.createdAt} style="relative" />
          </span>
        </div>
        {showAudience && post.public !== true && <span className="post-tag">Members only</span>}
        {(post as { kind?: unknown }).kind === "score" ? null : actions}
      </header>
      {post.location && <p className="muted small post-place" style={{ margin: "4px 0 0" }}>{post.location}</p>}
      {post.body && <p className="post-body"><LinkedText text={post.body} /></p>}
      {images.length > 0 && (
        <div className={`post-images n${Math.min(images.length, 4)}`}>
          {images.slice(0, 4).map((img) => (
            <MemberImage key={img.path} path={img.path} url={img.url ?? ""} alt={img.name ?? ""} />
          ))}
        </div>
      )}
      {links.length > 0 && (
        <ul className="post-links">
          {links.map((l) => (
            <li key={l}>
              <a href={l} target="_blank" rel="noopener nofollow ugc">
                {l.replace(/^https?:\/\//i, "")}
              </a>
            </li>
          ))}
        </ul>
      )}
      {teamId ? (
        <TeamPostReactions teamId={teamId} post={post} onComment={comments ? () => setOpen((o) => !o) : undefined} commentsOpen={comments ? open : undefined} />
      ) : (
        comments && (
          <PostFooter
            summary={(post as { reactions?: ReactionSummary }).reactions ?? summarizeReactions(post.reactionCounts)}
            commentCount={post.commentCount ?? 0}
            onComment={() => setOpen((o) => !o)}
            commentsOpen={open}
          />
        )
      )}
      {comments && open && comments()}
    </article>
  );
}
