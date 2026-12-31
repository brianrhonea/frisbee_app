"use client";
// The viewer live dashboard (tournament-dashboard D2): the first view of a live event (its status is live and its
// first game's time has come) for everyone but the host's managers, who have Manage. Under the header (status,
// name, host, Follow, Share and the one primary action stay as they are): a team strip for each team the viewer
// manages that is in (Next game, Report score, Captains chat, Our games), then Live now, Scores & posts, and
// beside them Up next, a Standings snapshot and Fields & info. Everything is the selected division's (the page's
// state holds one division's games; the division picker changes it). No fee shows. The app mirrors the labels,
// the order and the conditions (lib/liveDashboard.ts).
import { type EngineGame, divisionLabel, poolTeams, pointDiff, standings, tournamentChatPaths } from "@stall10/shared";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Dialog } from "@/components/Dialog";
import { LocalTime } from "@/components/LocalTime";
import { ErrorNote, Loading } from "@/components/StatusViews";
import { formatDateTime } from "@/lib/dates";
import { liveLabels, liveNowTitle, nextGameText, scoresPostsLimit, upNext } from "@/lib/liveDashboard";
import { directionsUrl } from "@/lib/registrationDashboard";
import { localeFor, useRenderZone } from "@/lib/renderZone";
import { scoreBlockedReason, standingsPickOf } from "@/lib/tournamentDashboard";
import { scoreViewOf } from "@/lib/scorePosts";
import { DashCard } from "./dashboard/DashCard";
import { DirectionsRow } from "./dashboard/DashboardSection";
import { LiveGameCard } from "./dashboard/Games";
import { TeamStrip, type TeamLink } from "./dashboard/TeamStrip";
import "./dashboard/dashboard.css";
import { DirectorCard } from "./DirectorCard";
import { ScorePostCard } from "./ScorePostCard";
import { actionFor, DivisionPicker, ScoreForm } from "./TournamentGames";
import { inCaptainsChannel, inChats, useOpenChat } from "./TournamentChats";
import { useEventNews } from "./useEventNews";
import { useNow } from "./useLiveScores";
import { nextGameOf } from "@/lib/tournamentDashboard";
import { divisionPath, useAction, type TournamentState } from "./useTournament";
import type { ActionSpec } from "./dashboard/ActionButton";

/** [text] cut to [max] characters on a word, with an ellipsis. */
function excerpt(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** A captain's Confirm score: the other team's report, with Confirm (the existing confirm route) and "That's not right" (a report of their own). */
function ConfirmScore({ s, g, onClose }: { s: TournamentState; g: EngineGame; onClose: () => void }) {
  const { busy, error, run } = useAction();
  const [correcting, setCorrecting] = useState(false);
  const r = g.report;
  if (!r) return null;
  const a = s.teamName(g.teamA);
  const b = s.teamName(g.teamB);
  return (
    <Dialog label="Confirm score" onClose={onClose} className="card live-dialog" dismissOnBackdrop>
      <h2 className="card-title">Confirm score</h2>
      <small className="muted">
        {s.teamName(r.byTeam)} reported {a} {r.scoreA}, {b} {r.scoreB}.
      </small>
      {correcting ? (
        <ScoreForm s={s} g={g} mode="report" onDone={onClose} />
      ) : (
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="home-actions">
            <button
              type="button"
              className="btn btn-small hosted-btn-due"
              disabled={busy}
              onClick={() =>
                void (async () => {
                  const done = await run(`${divisionPath(s.id, s.divisionId ?? "")}/games/${encodeURIComponent(g.id)}/confirm`, "POST", { scoreA: r.scoreA, scoreB: r.scoreB });
                  if (done.ok) onClose();
                })()
              }
            >
              Confirm {r.scoreA}–{r.scoreB}
            </button>
            <button type="button" className="btn btn-small" onClick={() => setCorrecting(true)}>
              That&apos;s not right
            </button>
            <button type="button" className="text-btn" onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

export function LiveDashboard({ s, onGame, onSchedule, onResults, onNews }: { s: TournamentState; onGame: (gameId: string) => void; onSchedule: () => void; onResults: () => void; onNews: () => void }) {
  const t = s.t!;
  const zone = useRenderZone();
  const now = useNow();
  const locale = localeFor(zone);
  const chat = useOpenChat(s.user ?? null);
  const news = useEventNews(s, { scores: true });
  const [reporting, setReporting] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const time = (d: Date) => formatDateTime(d, { hour: "numeric", minute: "2-digit", timeZone: zone }, locale);
  const d = s.division;
  const hostName = t.hostName || "The host";

  // The viewer's teams that are in this division (the page holds one division's games).
  const strips = s.visitor ? [] : s.myEntries.filter((e) => e.status === "accepted" && e.divisionId === s.divisionId);
  const live = s.liveGames;
  const liveIds = new Set(live.map((g) => g.id));
  const next = upNext(s.games, liveIds);
  const posts = news.posts.slice(0, scoresPostsLimit);

  // Standings: the viewer's team's pool, else the first (shared standingsPick).
  const pick = d ? standingsPickOf([{ id: d.id, seeds: d.seeds, teams: d.teams, games: s.games }], s.myTeamIds) : null;
  const pools = poolTeams(s.games);
  const pool = pick?.pool && pools.has(pick.pool) ? pick.pool : null;
  const rows = pool ? standings(pools.get(pool) ?? [], s.games.filter((g) => g.pool === pool)) : [];
  // The top 4, plus the viewer's own team when it is below 4th (it keeps its real rank).
  const shownRows = rows.map((r, i) => ({ r, rank: i + 1 })).filter(({ r, rank }) => rank <= 4 || s.myTeamIds.has(r.teamId));

  const reportGame = reporting ? (s.games.find((g) => g.id === reporting) ?? null) : null;
  const confirmGame = confirming ? (s.games.find((g) => g.id === confirming) ?? null) : null;
  const where = (g: { field: number; pool?: string | null }, division?: string) => [`Field ${g.field}`, division, g.pool ? `Pool ${g.pool}` : ""].filter(Boolean).join(" · ");

  return (
    <div className="stack reg-dash">
      {s.divisions.length > 1 && <DivisionPicker s={s} />}
      {strips.map((e) => {
        const ng = nextGameOf(s.games, e.id, now);
        const g = ng?.game ?? null;
        const links: TeamLink[] = [];
        if (inChats(e) && inCaptainsChannel(s)) links.push({ label: liveLabels.captainsChat, onClick: () => void chat.open(tournamentChatPaths.captains(encodeURIComponent(s.id))) });
        if (inChats(e)) links.push({ label: liveLabels.messageOrganizers, onClick: () => void chat.open(tournamentChatPaths.team(encodeURIComponent(s.id), encodeURIComponent(e.id))) });
        links.push({ label: liveLabels.ourGames, onClick: onSchedule });
        // Captains only (actionFor is null for anyone else): Report score before and during the game, Confirm score when the other captain reported.
        const act = g ? actionFor(s, g) : null;
        const blocked = g ? scoreBlockedReason(g, t, now) : null;
        const reportScore: ActionSpec | undefined =
          g && act === "report"
            ? { label: liveLabels.reportScore, disabled: !!blocked, reason: blocked ?? undefined, onClick: () => setReporting(g.id) }
            : g && act === "awaiting"
              ? { label: liveLabels.reportScore, disabled: true, reason: liveLabels.awaitingConfirm }
              : g && act === "confirm"
                ? { label: liveLabels.confirmScore, onClick: () => setConfirming(g.id) }
                : undefined;
        return (
          <TeamStrip
            key={e.id}
            variant="live"
            team={e.teamName}
            next={g ? nextGameText({ opponent: s.teamName(ng?.opponent), startsAt: g.startsAt, field: g.field, time }) : undefined}
            reportScore={reportScore}
            links={links}
          />
        );
      })}
      {chat.error && <ErrorNote>{chat.error}</ErrorNote>}

      <div className="dash-layout">
        <div className="dash-main">
          <DashCard title={liveNowTitle(live.length)} label={liveLabels.liveNow} action={{ label: liveLabels.allGames, onClick: onSchedule }}>
            {live.length === 0 ? (
              <p className="muted">{liveLabels.liveEmpty}</p>
            ) : (
              <div className="dash-posts">
                {live.map((g) => {
                  const l = s.liveOf(g);
                  if (!l) return null;
                  return <LiveGameCard key={g.id} teamA={s.teamName(g.teamA)} teamB={s.teamName(g.teamB)} scoreA={l.scoreA} scoreB={l.scoreB} meta={where(g, d ? divisionLabel(d) : undefined)} onOpen={() => onGame(g.id)} />;
                })}
              </div>
            )}
          </DashCard>

          <DashCard title={liveLabels.scores} action={{ label: liveLabels.allNews, onClick: onNews }}>
            {news.error ? (
              <ErrorNote>{news.error}</ErrorNote>
            ) : !news.loaded ? (
              <Loading label="Loading news…" />
            ) : posts.length === 0 ? (
              <p className="muted">{liveLabels.scoresEmpty}</p>
            ) : (
              <div className="dash-posts">
                {posts.map((p) => {
                  const view = scoreViewOf(p);
                  if (view) return <ScorePostCard key={p.id} view={view} createdAt={p.createdAt} />;
                  return (
                    <article key={p.id} className="dash-post">
                      <Avatar name={p.authorName || hostName} />
                      <div>
                        <span className="dash-post-who">
                          <b>{p.authorName || hostName}</b> <span className="muted">· <LocalTime iso={p.createdAt} style="relative" /></span>
                        </span>
                        {p.title ? <strong className="dash-post-title">{p.title}</strong> : null}
                        {p.body ? <p className="dash-post-body">{excerpt(p.body, 220)}</p> : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </DashCard>
        </div>

        <aside className="dash-aside" aria-label="At a glance">
          <DashCard title={liveLabels.upNext} action={{ label: liveLabels.schedule, onClick: onSchedule }}>
            {next.length === 0 ? (
              <p className="muted">{liveLabels.upNextEmpty}</p>
            ) : (
              <ul className="dash-divisions">
                {next.map((g) => (
                  <li key={g.id} className="dash-division">
                    <b>{g.startsAt ? time(g.startsAt) : "Time to come"}</b>
                    <span>
                      <span className={s.myTeamIds.has(g.teamA ?? "") ? "dash-bold" : undefined}>{s.teamName(g.teamA)}</span> vs <span className={s.myTeamIds.has(g.teamB ?? "") ? "dash-bold" : undefined}>{s.teamName(g.teamB)}</span>
                      <span className="dash-caption"> · F{g.field}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </DashCard>

          {rows.length > 0 && d && (
            <DashCard title={`Pool ${pool}`} label={liveLabels.standings} action={{ label: liveLabels.fullStandings, onClick: onResults }}>
              <p className="dash-caption">{divisionLabel(d)}</p>
              <table className="data-table hosted-standings">
                <thead>
                  <tr>
                    <th className="narrow">#</th>
                    <th>Team</th>
                    <th className="narrow">W–L</th>
                    <th className="narrow">+/−</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map(({ r, rank }) => (
                    <tr key={r.teamId} className={s.myTeamIds.has(r.teamId) ? "hosted-mine" : undefined}>
                      <td className="narrow hosted-rank">{rank}</td>
                      <td>{s.teamName(r.teamId)}</td>
                      <td className="narrow">
                        {r.wins}–{r.losses}
                      </td>
                      <td className="narrow">{pointDiff(r) > 0 ? `+${pointDiff(r)}` : pointDiff(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DashCard>
          )}

          {t.location && <DirectionsRow title={liveLabels.info} location={t.location} directionsHref={directionsUrl(t.location)} />}
          {t.director?.name && <DirectorCard s={s} />}
        </aside>
      </div>

      {confirmGame && <ConfirmScore s={s} g={confirmGame} onClose={() => setConfirming(null)} />}
      {reportGame && (
        <Dialog label="Report score" onClose={() => setReporting(null)} className="card live-dialog" dismissOnBackdrop>
          <h2 className="card-title">Report score</h2>
          <ScoreForm s={s} g={reportGame} mode="report" onDone={() => setReporting(null)} />
        </Dialog>
      )}
    </div>
  );
}
