"use client";
// An automatic final-score post as a card (tournament-dashboard G3): the score row (W1 ScorePostRow), the
// event's name and when, all one link to the event (and its game: ?division= and ?game=). Used by the
// tournament's News, the Home feed and a post page. Not for a post whose score is malformed: scoreViewOf is
// null for it and the caller shows its body as plain text.
import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { type ScoreView } from "@/lib/scorePosts";
import { ScorePostRow } from "./dashboard/Games";

export function ScorePostCard({ view, tournamentName, createdAt }: { view: ScoreView; tournamentName?: string; createdAt?: string }) {
  return (
    <article className="post post-score">
      <Link href={view.href} className="post-score-link" aria-label={`Final score: ${view.teamA} ${view.scoreA}, ${view.teamB} ${view.scoreB}. Open the game`}>
        <ScorePostRow teamA={view.teamA} teamB={view.teamB} scoreA={view.scoreA} scoreB={view.scoreB} meta={view.meta || undefined} />
        {tournamentName || createdAt ? (
          <small className="muted post-score-when">
            {tournamentName}
            {tournamentName && createdAt ? " · " : ""}
            {createdAt ? <LocalTime iso={createdAt} style="relative" /> : null}
          </small>
        ) : null}
      </Link>
    </article>
  );
}
