import { DashStatusPill, LivePill } from "./Pills";
import "./dashboard.css";

export interface GameScoreProps {
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  /** e.g. "Field 3 · Pool A". */
  meta?: string;
}

/** A game in progress: Live pill, teams and a large score (Barlow Condensed via --font-score). */
export function LiveGameCard({ teamA, teamB, scoreA, scoreB, meta, onOpen }: GameScoreProps & { onOpen?: () => void }) {
  const label = `Live: ${teamA} ${scoreA}, ${teamB} ${scoreB}`;
  const body = (
    <>
      <div className="dash-game-top">
        <LivePill />
        {meta ? <span className="dash-team-sub">{meta}</span> : null}
      </div>
      <div className="dash-game-teams">
        <span className="dash-game-team">{teamA}</span>
        <span className="dash-score" aria-hidden="true">
          {scoreA}–{scoreB}
        </span>
        <span className="dash-game-team dash-game-team-b">{teamB}</span>
      </div>
    </>
  );
  // Tapping the card opens the game (the Schedule tab on it).
  return onOpen ? (
    <button type="button" className="dash-game dash-game-btn" aria-label={`${label}. Open the game`} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <article className="dash-game" aria-label={label}>
      {body}
    </article>
  );
}

/** One final score, as it appears in the News tab or a recent-results list. */
export function ScorePostRow({ teamA, teamB, scoreA, scoreB, meta }: GameScoreProps) {
  return (
    <div className="dash-scorepost">
      <DashStatusPill>Final</DashStatusPill>
      <strong className="dash-scorepost-line">
        {teamA} {scoreA}–{scoreB} {teamB}
      </strong>
      {meta ? <span className="dash-team-sub">{meta}</span> : null}
    </div>
  );
}
