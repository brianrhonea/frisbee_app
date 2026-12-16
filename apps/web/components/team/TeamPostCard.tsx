"use client";
import { type PublicTeamPost, type ReactionSummary, summarizeReactions } from "@stall10/shared";
import Link from "next/link";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { CommentsSheet } from "../CommentsSheet";
import { LocalTime } from "../LocalTime";
import { type PhotoSource, PostPhotoGrid } from "../PostPhotoGrid";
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
  const [heroSrc, setHeroSrc] = useState<PhotoSource[]>([null]);
  const [restSrc, setRestSrc] = useState<PhotoSource[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const onHero = useCallback((s: PhotoSource[]) => setHeroSrc(s), []);
  const onRest = useCallback((s: PhotoSource[]) => setRestSrc(s), []);
  return (
    <>
      <div className="team-hero" data-testid="team-hero">
        {/* The headline comes first in the DOM (reading order: headline, then photos); CSS lays it over the photo's bottom. */}
        <div className="team-hero-caption">
          {/* A fade, then a solid scrim behind the text (as the app); the headline is cut to 4 lines by CSS, the text stays whole. */}
          <div className="team-hero-fade" aria-hidden="true" />
          <div className="team-hero-text">
            <span className="team-hero-label">Team update</span>
            {headline && <h3 className="team-headline">{headline}</h3>}
          </div>
        </div>
        <PostPhotoGrid images={[first]} author={author} labelTotal={total} className="team-hero-grid" onSourcesChange={onHero} onOpen={() => setOpen(0)} />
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
  teamHref,
  commentsSheet = false,
  moderator = false,
}: {
  post: TeamPostView;
  teamName: string;
  /** The team whose post it is: with it, members can react. Without (a tournament's news), only the totals show. */
  teamId?: string;
  /** Where the team name links to (Home, where the post is away from its team page). Without it the name is plain text. */
  teamHref?: string;
  showAudience?: boolean;
  /** Edit, delete and pin, for the team's admins. */
  actions?: ReactNode;
  pinned?: boolean;
  comments?: () => ReactNode;
  /** Home: a team member's Comment button and count open the thread in a dialog (CommentsSheet), not inline. Needs [teamId]. */
  commentsSheet?: boolean;
  /** The viewer manages the team (manageTeam): they may delete anyone's comment in the dialog, as on the team page. */
  moderator?: boolean;
}) {
  const images = post.images ?? [];
  const links = (post.links ?? []).filter(isWebLink);
  const shown = images.slice(0, MAX_PHOTOS);
  const hero = shown.length > 0;
  const headline = post.title?.trim() || undefined;
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const inSheet = commentsSheet && !!teamId;
  const closeSheet = useCallback(() => {
    setSheet(false);
    // Safari does not focus a clicked button: go back to it explicitly.
    const back = opener.current;
    if (back) requestAnimationFrame(() => back.isConnected && back.focus());
  }, []);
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
          {teamHref ? (
            <Link className="team-post-name-link" href={teamHref}>
              <b>{teamName}</b>
            </Link>
          ) : (
            <b>{teamName}</b>
          )}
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
          {headline && <h3 className="team-headline team-headline-plain">{headline}</h3>}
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
        <TeamPostReactions
          teamId={teamId}
          post={post}
          onComment={
            inSheet
              ? (from) => {
                  opener.current = from ?? null;
                  setSheet(true);
                }
              : comments
                ? () => setOpen((o) => !o)
                : undefined
          }
          commentsOpen={comments && !inSheet ? open : undefined}
          commentsDialog={inSheet}
        />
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
      {comments && !inSheet && open && comments()}
      {sheet && inSheet && <CommentsSheet postId={post.id} onClose={closeSheet} team={{ teamId: teamId!, moderator }} />}
    </article>
  );
}
