"use client";
// The host's Manage tab while the event is live (tournament-dashboard H2): where the round stands (RoundProgress),
// the actions (Post an update, Message all captains, Edit schedule), what needs the host (scores that differ, and
// games with no score 20 minutes after their scheduled end: Set final score or Enter score, and Message captains),
// the round's games with Settle, Enter or Edit, the Next step (seed the bracket when the pools are final) and
// today's counts. Every score action is the existing dialog (the host's score form, the live-score dialog) and
// obeys the score gate (nothing before the game starts, with its reason). Everything is the selected division's
// (the page's state holds one division's games; the division picker changes it). No fee shows. The app mirrors
// the labels, order and conditions (lib/hostManage.ts).
import type { EngineGame } from "@stall10/shared";
import { hasTeams, isDone, laterGamesPlayed } from "@stall10/shared";
import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ErrorNote } from "@/components/StatusViews";
import { currentRoundGames, endedAgoText, manageLabels, nextStep, roundGameAction, roundGameState, roundGameStateLabel, roundText } from "@/lib/hostManage";
import { liveNeedsYou, progressOf, scoreBlockedReason, todayOf } from "@/lib/tournamentDashboard";
import { ActionButton, type ActionSpec } from "./dashboard/ActionButton";
import { DashCard } from "./dashboard/DashCard";
import { NeedsYouList, NeedsYouRow } from "./dashboard/NeedsYouRow";
import { DashStatusPill, HostBadge, LivePill } from "./dashboard/Pills";
import { RoundProgress } from "./dashboard/RoundProgress";
import { StatTile } from "./dashboard/StatTile";
import "./dashboard/dashboard.css";
import { ActionRow, PostUpdate, useMessageCaptains } from "./HostManageParts";
import { LiveScoreDialog, DivisionPicker, ScoreForm } from "./TournamentGames";
import { OrganizerChats } from "./TournamentChats";
import { useEventNews } from "./useEventNews";
import { divisionPath, type TournamentState, useAction } from "./useTournament";

type Scoring = { gameId: string; mode: "final" | "live" };

export function HostManageLive({ s, now, onTab }: { s: TournamentState; now: number; onTab: (tab: "teams" | "schedule" | "news") => void }) {
  const t = s.t!;
  const msg = useMessageCaptains(s);
  const seed = useAction();
  const news = useEventNews(s);
  const [scoring, setScoring] = useState<Scoring | null>(null);
  const d = s.division;
  const gameMinutes = d?.settings.gameMinutes;
  const games = s.games;
  const name = (id: string | null | undefined) => s.teamName(id);
  const vs = (g: EngineGame) => `${name(g.teamA)} vs ${name(g.teamB)}`;

  const progress = progressOf(games);
  const needs = liveNeedsYou(games, s.liveById, now, gameMinutes);
  const needOf = new Map(needs.map((n) => [n.gameId, n.kind]));
  const today = todayOf(games, s.liveById, new Date(now));
  const round = currentRoundGames(games);
  const step = nextStep(games);
  const lastUpdate = news.posts[0];
  const gameOf = (id: string) => games.find((g) => g.id === id) ?? null;
  const open = scoring ? gameOf(scoring.gameId) : null;
  const messageCaptains: ActionSpec | undefined = msg.available ? { label: manageLabels.messageTeamCaptains, onClick: msg.messageAll } : undefined;

  /** The score button of a game's row (the existing host rule: both teams known, no later game played from it; and the score gate). */
  function scoreAction(g: EngineGame, label: string, mode: Scoring["mode"], locked = false): ActionSpec | undefined {
    if (!hasTeams(g)) return undefined;
    // Settle or Enter on a game a later game depends on: shown, disabled, with the reason (an Edit of a final one stays hidden).
    if (locked) return { label, disabled: true, reason: manageLabels.locked };
    if (laterGamesPlayed(g, games)) return undefined;
    const reason = scoreBlockedReason(g, t, now);
    return { label, disabled: !!reason, reason: reason ?? undefined, onClick: () => setScoring({ gameId: g.id, mode }) };
  }

  return (
    <div className="stack reg-dash manage">
      <section className="dash-card manage-head" aria-label="Event status">
        <div className="dash-team-head">
          <div>
            <HostBadge label={manageLabels.hosting} />
            {progress.total > 0 && <RoundProgress round={roundText(progress)} done={progress.final} total={progress.total} />}
          </div>
        </div>
        <ActionRow>
          <PostUpdate s={s} />
          {msg.available && (
            <button type="button" className="btn btn-small" disabled={msg.busy} onClick={msg.messageAll}>
              {manageLabels.messageCaptains}
            </button>
          )}
          <button type="button" className="btn btn-small" onClick={() => onTab("schedule")}>
            {manageLabels.editSchedule}
          </button>
        </ActionRow>
        {msg.error && <ErrorNote>{msg.error}</ErrorNote>}
      </section>

      {s.divisions.length > 1 && <DivisionPicker s={s} />}

      <div className="dash-layout">
        <div className="dash-main">
          {needs.length > 0 && (
          <DashCard title={`${manageLabels.needsYou} · ${needs.length}`} label={manageLabels.needsYou}>
            {(
              <NeedsYouList>
                {needs.map((n) => {
                  const g = gameOf(n.gameId);
                  if (!g) return null;
                  const differs = n.kind === "scoresDiffer";
                  const r = g.report;
                  const running = s.liveById?.get(g.id) as { scoreA?: number; scoreB?: number } | null | undefined;
                  const detail = differs
                    ? [r ? `${name(r.byTeam)} reported ${name(g.teamA)} ${r.scoreA}, ${name(g.teamB)} ${r.scoreB}` : "", running && typeof running.scoreA === "number" && typeof running.scoreB === "number" ? `Live count ${running.scoreA}–${running.scoreB}` : ""].filter(Boolean).join(" · ")
                    : endedAgoText(g, gameMinutes ?? 40, now);
                  return (
                    <NeedsYouRow
                      key={g.id}
                      variant="score"
                      kind={n.kind}
                      title={`${vs(g)} · Field ${g.field}`}
                      detail={detail || undefined}
                      primary={scoreAction(g, differs ? manageLabels.setFinal : manageLabels.enterScore, "final", laterGamesPlayed(g, games))}
                      secondary={messageCaptains}
                    />
                  );
                })}
              </NeedsYouList>
            )}
          </DashCard>
          )}

          <DashCard title={manageLabels.roundGames} action={{ label: manageLabels.fullSchedule, onClick: () => onTab("schedule") }}>
            {round.length === 0 ? (
              <p className="muted">No games yet.</p>
            ) : (
              <div className="dash-table-wrap" role="region" aria-label={manageLabels.roundGames} tabIndex={0}>
                <table className="dash-table dash-round-table">
                  <caption className="dash-sr">{manageLabels.roundGames}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Field</th>
                      <th scope="col">Game</th>
                      <th scope="col">Score</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {round.map((g) => {
                      const live = s.liveOf(g);
                      const state = roundGameState({ g, live: !!live, needs: needOf.get(g.id) ?? null });
                      const act = roundGameAction({ g, state, games });
                      const spec = act ? scoreAction(g, act.label, act.kind === "live" ? "live" : "final", act.locked) : undefined;
                      const lockedId = `locked-${g.id}`;
                      const score = isDone(g) ? `${g.scoreA}–${g.scoreB}` : live ? `${live.scoreA}–${live.scoreB}` : "—";
                      return (
                        <tr key={g.id}>
                          <td>F{g.field}</td>
                          <th scope="row">{vs(g)}</th>
                          <td>{score}</td>
                          <td>{state === "live" ? <LivePill /> : <DashStatusPill tone={state === "scoresDiffer" || state === "noScore" ? "attention" : "neutral"}>{roundGameStateLabel[state]}</DashStatusPill>}</td>
                          <td>
                            {spec ? (
                              <>
                                <ActionButton action={spec} variant={state === "scoresDiffer" || state === "noScore" ? "primary" : "secondary"} describedBy={spec.disabled && spec.reason ? lockedId : undefined}>
                                  {spec.label}
                                  <span className="dash-sr"> {vs(g)}</span>
                                </ActionButton>
                                {spec.disabled && spec.reason ? (
                                  <span id={lockedId} className="dash-caption">
                                    {spec.reason}
                                  </span>
                                ) : null}
                              </>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </DashCard>

          {step && d && (
            <DashCard title="Next: seed the bracket" label={manageLabels.nextStep}>
              <p id="seed-bracket-reason" className="muted">
                {manageLabels.seedBracketReason}
              </p>
              <div className="dash-actions">
                <ActionButton
                  action={{ label: manageLabels.seedBracket, disabled: !step.enabled || seed.busy, reason: step.reason ?? undefined, onClick: () => void seed.run(`${divisionPath(s.id, d.id)}/seed-bracket`, "POST") }}
                  variant="primary"
                  describedBy="seed-bracket-reason"
                />
              </div>
              {seed.error && <ErrorNote>{seed.error}</ErrorNote>}
            </DashCard>
          )}
        </div>

        <aside className="dash-aside" aria-label="Today">
          <DashCard title={manageLabels.today}>
            <div className="dash-stats">
              <StatTile label="Final" value={today.final} />
              <StatTile label="Live" value={today.live} />
              <StatTile label="To settle" value={needs.length} emphasis={needs.length > 0 ? "attention" : undefined} />
              <StatTile label="Left today" value={today.upcoming} />
            </div>
          </DashCard>
          <OrganizerChats s={s} />
          <DashCard title="Scores & posts" action={{ label: "All news", onClick: () => onTab("news") }}>
            <p className="muted small">Final scores post automatically.</p>
            {lastUpdate ? (
              <p className="dash-post-body">
                Your last update: {lastUpdate.title ? <strong>{lastUpdate.title}. </strong> : null}
                {lastUpdate.body}
              </p>
            ) : (
              <p className="muted small">{manageLabels.noUpdates}</p>
            )}
          </DashCard>
        </aside>
      </div>

      {open && scoring?.mode === "final" && (
        <Dialog label={isDone(open) ? "Correct the score" : manageLabels.setFinal} onClose={() => setScoring(null)} className="card live-dialog" dismissOnBackdrop>
          <h2 className="card-title">{isDone(open) ? "Correct the score" : manageLabels.setFinal}</h2>
          <small className="muted">{vs(open)}</small>
          <ScoreForm s={s} g={open} mode="final" onDone={() => setScoring(null)} />
        </Dialog>
      )}
      {open && scoring?.mode === "live" && <LiveScoreDialog s={s} g={open} onClose={() => setScoring(null)} />}
    </div>
  );
}
