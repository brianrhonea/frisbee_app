"use client";
import { type PublicTeamPost, type ReactionSummary, summarizeReactions } from "@stall10/shared";
import { type ReactNode, useCallback, useState } from "react";
import { LocalTime } from "../LocalTime";
import { PostPhotoGrid } from "../PostPhotoGrid";
import { PhotoViewer } from "../ui/PhotoViewer";
import { TeamLogo } from "../ui/Avatar";
import { LinkedText } from "../LinkedText";
import { ScorePostCard } from "../tournaments/ScorePostCard";
import { PostFooter } from "../reactions/PostFooter";
import { TeamPostReactions } from "../reactions/TeamPostReactions";
import { scoreViewOf } from "@/lib/scorePosts";
import "./team-post.css";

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
const MAX_PHOTOS = 4;
type TeamPostImage = NonNullable<TeamPostView["images"]>[number];

/** The post's first photo, full width at 4:5, with its headline over a dark fade; the rest of the photos go in a grid below. */
function HeroPhoto({ first, rest, total, author, headline, children }: { first: TeamPostImage; rest: TeamPostImage[]; total: number; author: string; headline?: string; children?: ReactNode }) {
  const [heroSrc, setHeroSrc] = useState<(string | null)[]>([null]);
  const [restSrc, setRestSrc] = useState<(string | null)[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const onHero = useCallback((s: (string | null)[]) => setHeroSrc(s), []);
  const onRest = useCallback((s: (string | null)[]) => setRestSrc(s), []);
  return (
    <>
      <div className="team-hero" data-testid="team-hero">
        <PostPhotoGrid images={[first]} author={author} labelTotal={total} className="team-hero-grid" onSourcesChange={onHero} onOpen={() => setOpen(0)} />
        <div className="team-hero-caption">
          <span className="team-hero-label">Team update</span>
          {headline && <span className="team-headline">{headline}</span>}
        </div>
      </div>
      {children}
      {rest.length > 0 && (
        <PostPhotoGrid images={rest} author={author} labelOffset={1} labelTotal={total} onSourcesChange={onRest} onOpen={(i) => setOpen(i + 1)} />
      )}
      {open !== null && <PhotoViewer sources={[...heroSrc, ...restSrc]} startIndex={open} label={`Photos from ${author}'s post`} onClose={() => setOpen(null)} />}
    </>
  );
}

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
  const shown = images.slice(0, MAX_PHOTOS);
  const hero = shown.length > 0;
  const headline = post.title?.trim() || undefined;
  const [open, setOpen] = useState(false);
  // An automatic final-score post is a score row that opens the game; one with a malformed score is plain text below.
  const score = scoreViewOf(post);
  if (score) return <ScorePostCard view={score} tournamentName={(post as { tournamentName?: string }).tournamentName} createdAt={post.createdAt} />;
  return (
    <article className={`post post-team${pinned ? " post-pinned" : ""}`}>
      {pinned && (
        <p className="post-pinned-label">
          <span aria-hidden="true">📌</span> Pinned
        </p>
      )}
      <header className="post-head team-post-head">
        <TeamLogo name={teamName} kind="team" size={44} />
        <div className="team-post-who">
          <b>{teamName}</b>
          <span className="post-time">
            {post.authorName ? `${post.authorName} · ` : ""}
            <LocalTime iso={post.createdAt} style="relative" />
          </span>
          {showAudience && post.public !== true && (
            <span className="team-post-chip">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              Members only
            </span>
          )}
        </div>
        {(post as { kind?: unknown }).kind === "score" ? null : actions}
      </header>
      {post.location && <p className="muted small post-place" style={{ margin: "4px 0 0" }}>{post.location}</p>}
      {hero ? (
        <HeroPhoto first={shown[0]} rest={shown.slice(1)} total={shown.length} author={post.authorName || teamName} headline={headline}>
          {post.body && <p className="post-body team-post-body"><LinkedText text={post.body} /></p>}
        </HeroPhoto>
      ) : (
        <>
          {headline && <p className="team-headline team-headline-plain">{headline}</p>}
          {post.body && <p className="post-body team-post-body"><LinkedText text={post.body} /></p>}
        </>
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
