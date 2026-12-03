"use client";
// A hosted tournament or league (HostedTournamentScreen): its overview and
// the host's checklist, the teams entered, the schedule, results and news.
// Reads are Firestore listeners; every change goes through the API.
import {
  entryFitProblem,
  type CreateTeamResponse,
  divisionLabel,
  effectiveDeadline,
  effectiveMinRoster,
  entryStatusLabels,
  feeLabel,
  hostedTypeLabels,
  hostedType,
  inviteExpired,
  inviteExpiredMessage,
  mixedEntry,
  type SearchPage,
  spotFee,
  takesPlayers,
  takesTeams,
  type HostedStatus,
} from "@stall10/shared";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FollowButton } from "@/components/FollowButton";
import { LocalTime } from "@/components/LocalTime";
import { ShareButton, tournamentUrl } from "@/components/ShareButton";
import { usePayments } from "@/components/drafts/data";
import { HostPaymentControls, PayOnline, PayoutsCard } from "@/components/payments/Payments";
import { inChats, OrganizerChats, TeamChatButton } from "./TournamentChats";
import { limit } from "firebase/firestore";
import { callApi } from "@/lib/client";
import { useLiveQuery } from "@/lib/live";
import { useClientId } from "@/lib/useClientId";
import { dayKey, useRenderZone } from "@/lib/renderZone";
import { SignupsSlot } from "./SignupsSlot";
import { DivisionPicker, NoDivisions, planFor, ResultsTab, ScheduleTab, TeamMark } from "./TournamentGames";
import { TournamentNews } from "./TournamentNews";
import { JoinToTakePart, PublicNews } from "./VisitorParts";
import { datesLabel, StatusBadge } from "./TournamentLists";
import { type TournamentState, divisionPath, tournamentPath, useAction, useTournament } from "./useTournament";
import { useNow } from "./useLiveScores";
import { eventIsLive, shownStatus } from "@/lib/tournamentDashboard";
import "./tournaments.css";
import { StatusPill } from "../ui/StatusPill";
import { entryTone } from "./tones";
import { NotEligibleLines } from "./EnterTeam";
import { enterHref, HeaderAction, respondTeamOf } from "./HeaderAction";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/StatusViews";
import { DirectorCard } from "./DirectorCard";
import { RegistrationDashboard } from "./RegistrationDashboard";
import { showsRegistrationDashboard } from "@/lib/registrationDashboard";
import { showsLiveDashboard } from "@/lib/liveDashboard";
import { LiveDashboard } from "./LiveDashboard";
import { HostManage } from "./HostManage";
import { manageMode, statusActions } from "@/lib/hostManage";

type Tab = "manage" | "overview" | "players" | "teams" | "schedule" | "results" | "news";

/** [fallbackHostId] (a group, from ?host=) opens that group's tournament [tournamentId] when no hosted one has the id, as the app does. */
export function TournamentPage({ tournamentId, fallbackHostId }: { tournamentId: string; fallbackHostId?: string }) {
  const s = useTournament(tournamentId);
  const router = useRouter();
  // Only a real id: `..` would otherwise climb out of /teams/.
  const host = fallbackHostId && /^[A-Za-z0-9_-]{1,128}$/.test(fallbackHostId) ? fallbackHostId : undefined;
  const fallback = s.loaded && !s.t && host ? `/teams/${encodeURIComponent(host)}/tournaments/${encodeURIComponent(tournamentId)}` : null;
  useEffect(() => {
    if (fallback) router.replace(fallback);
  }, [fallback, router]);
  useReconcile(s);
  // After creating an event whose host team fit no division: show the note once, then drop the flag so a reload doesn't show it again.
  const hostNote = useHostNotEntered();
  const params = useSearchParams();
  // ?game= (with ?division=) opens on that game, as Report score on a
  // tournament-day card does; ?tab= picks the tab.
  const open = { tab: params.get("tab") ?? undefined, game: params.get("game") ?? undefined, division: params.get("division") ?? undefined };
  if (!s.loaded || fallback) return <p className="muted" aria-busy="true">Loading…</p>;
  if (!s.t) return <p className="empty">This event isn&apos;t here: it may have been removed, or it hasn&apos;t been published yet.</p>;
  return (
    <>
      {hostNote && s.manager && <HostNotEnteredNote />}
      <TournamentView s={s} open={open} />
    </>
  );
}

/**
 * The page itself, for a member's live state or a visitor's read-only one
 * (s.visitor: no Players or News tabs, and a sign-up prompt in place of
 * Follow, entering a team and signing up).
 */
export function TournamentView({ s, open }: { s: TournamentState; open?: { tab?: string; game?: string; division?: string } }) {
  // A game to open or an asked-for tab first; else Manage for the host's managers (before it ends), else the Overview (on a live event, for a viewer, the live dashboard).
  // The tab the user chose (or the link asked for) is kept; until then the first view is derived, so Manage is chosen as soon as
  // the host's manager status is known (the host's team doc can arrive after the tournament's).
  const asked: Tab | null = open?.game ? "schedule" : open?.tab === "schedule" || open?.tab === "results" ? open.tab : null;
  const [picked, setTab] = useState<Tab | null>(asked);
  const [focusGame, setFocusGame] = useState<string | undefined>(undefined);
  // A link to a game on this page (a score row in the live dashboard) opens it on the Schedule tab, once per game.
  const lastGame = useRef(open?.game);
  useEffect(() => {
    if (open?.game && open.game !== lastGame.current) {
      setTab("schedule");
      setFocusGame(undefined);
    }
    lastGame.current = open?.game;
  }, [open?.game]);
  const now = useNow();
  const tab: Tab = picked ?? (s.t && manageMode(s.t, { manager: s.manager, now }) ? "manage" : "overview");
  // The header action opens the reserve form (under the bar, on any tab) or the Players tab's signup form.
  const [reserveOpen, setReserveOpen] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  // The linked division, once the divisions are in.
  const pickedDivision = useRef<string | null>(null);
  const hasDivision = !!open?.division && s.divisions.some((d) => d.id === open.division);
  useEffect(() => {
    if (pickedDivision.current === open?.division || !hasDivision || !open?.division) return;
    pickedDivision.current = open.division;
    s.selectDivision(open.division);
  }, [hasDivision, open?.division, s]);
  const zone = useRenderZone();
  const tournamentId = s.id;
  const t = s.t;
  if (!t) return null;
  // LIVE shows only from the event's first game; before it the date shows (shownStatus).
  const shown = shownStatus(t, now);
  const league = t.kind === "league";
  // A viewer's first view of a live event is the live dashboard (its tab says Live).
  const liveDash = showsLiveDashboard(t, { manager: s.manager, now });
  // The host's managers get Manage first (registration before the first game, live from it; not once it has finished).
  const manage = manageMode(t, { manager: s.manager, now }) !== null;
  const tabs: Array<[Tab, string]> = [
    ...(manage ? ([["manage", "Manage"]] as Array<[Tab, string]>) : []),
    ["overview", liveDash ? "Live" : "Overview"],
    // Who signed up is for members (and only the host sees the list).
    ...(takesPlayers(t) && !s.visitor ? ([["players", "Players"]] as Array<[Tab, string]>) : []),
    ...(takesTeams(t) ? ([["teams", "Teams"]] as Array<[Tab, string]>) : []),
    ["schedule", "Schedule"],
    ["results", league ? "Standings" : "Results"],
    ["news", "News"],
  ];
  const current = tabs.some(([k]) => k === tab) ? tab : "overview";
  const board = boardStatus(t, zone, shown);
  const host = (
    <>
      {hostedTypeLabels[hostedType(t)]} · hosted by <Link href={`/teams/${encodeURIComponent(t.hostId)}`}>{t.hostName}</Link>
    </>
  );
  const where = `${datesLabel(t.startsOn, t.endsOn, zone)}${t.location ? ` · ${t.location}` : ""}`;
  return (
    <div className="stack hosted-page">
      <header className={`hosted-head${board ? " hosted-board" : ""}`}>
        <div className="hosted-head-main">
          {board ? (
            <div className="hosted-head-tags">
              {shown === "live" ? (
                <span className="hosted-live-pill">
                  <i aria-hidden />
                  {board}
                </span>
              ) : (
                <span className="hosted-today-pill">{board}</span>
              )}
              <small className="hosted-eyebrow">{host}</small>
            </div>
          ) : (
            <div className="hosted-head-tags">
              <StatusBadge status={shown} />
              <small className="muted">{host}</small>
            </div>
          )}
          <h1>{t.name}</h1>
          <p className="hosted-meta">{where}</p>
          {board && <LiveHeadline s={s} />}
        </div>
        <div className="home-actions hosted-head-actions">
          {t.status !== "draft" && !s.visitor && <FollowButton type="tournament" targetId={tournamentId} groupId={t.hostId} />}
          {/* A draft has no public page to link to yet. */}
          {t.status !== "draft" && <ShareButton url={tournamentUrl(tournamentId)} title={`${t.name} on Hylite`} className="btn btn-small btn-quiet" />}
          {s.manager && <ManagerMenu s={s} />}
        </div>
        <div className="hosted-head-action">
          <HeaderAction
            s={s}
            onReserve={() => setReserveOpen(true)}
            onSignUp={() => {
              setTab("players");
              setSignupOpen(true);
            }}
          />
          {reserveOpen && !s.myActiveEntry && <ReserveSpot s={s} onClose={() => setReserveOpen(false)} />}
        </div>
      </header>
      {s.visitor && <JoinToTakePart next={s.visitorNext ?? `/tournaments/${encodeURIComponent(tournamentId)}`} />}
      <nav className="hosted-tabs" aria-label="Sections">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" className={k === current ? "on" : ""} aria-pressed={k === current} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>
      {current === "manage" && <HostManage s={s} now={now} onTab={setTab} slots={{ runEvent: <RunEvent s={s} onTab={setTab} hideStatus />, invite: (divisionId) => <InviteTeams s={s} divisionId={divisionId} /> }} />}
      {current === "overview" &&
        (liveDash ? (
          <LiveDashboard s={s} onGame={(id) => { setFocusGame(id); setTab("schedule"); }} onSchedule={() => setTab("schedule")} onResults={() => setTab("results")} onNews={() => setTab("news")} />
        ) : showsRegistrationDashboard(t, { manager: s.manager, now }) ? (
          <RegistrationDashboard s={s} onTeams={() => setTab("teams")} onNews={() => setTab("news")} />
        ) : (
          <Overview s={s} onTab={setTab} manageTab={manage} />
        ))}
      {current === "players" && (
        <SignupsSlot
          tournamentId={tournamentId}
          tournament={t}
          divisions={s.divisions}
          divisionId={s.divisionId}
          manager={s.manager}
          openSignup={signupOpen}
          onSignupOpened={() => setSignupOpen(false)}
        />
      )}
      {current === "teams" && <TeamsTab s={s} />}
      {current === "schedule" && <ScheduleTab s={s} focusGame={focusGame ?? open?.game} />}
      {current === "results" && <ResultsTab s={s} />}
      {current === "news" && (s.visitor ? <PublicNews s={s} /> : <TournamentNews s={s} />)}
    </div>
  );
}

/**
 * The game being played, on the navy header: "nameA 7–5 nameB · +2 more
 * live", the viewer's own game first, else the first on the schedule;
 * nothing when none is live.
 */
function LiveHeadline({ s }: { s: TournamentState }) {
  const live = s.liveGames;
  if (live.length === 0) return null;
  const g = live.find((x) => s.myTeamIds.has(x.teamA ?? "") || s.myTeamIds.has(x.teamB ?? "")) ?? live[0];
  const l = s.liveOf(g);
  if (!l) return null;
  return (
    <p className="hosted-live-line">
      <i aria-hidden />
      <span>
        <b>{s.teamName(g.teamA)}</b> <span className="hosted-live-score">{l.scoreA}–{l.scoreB}</span> <b>{s.teamName(g.teamB)}</b>
        {live.length > 1 && <span className="hosted-live-more"> · +{live.length - 1} more live</span>}
      </span>
    </p>
  );
}

/**
 * What the scoreboard-navy header says, or null for the plain one (onBoard
 * in the app): "Live" while it's live, "Today" on a scheduled event's days,
 * with "· Week 3 of 8" in a league's season. Days are in [zone]
 * (useRenderZone), so the server's HTML and the first render agree.
 */
function boardStatus(t: NonNullable<TournamentState["t"]>, zone: string | undefined, status: HostedStatus = t.status): string | null {
  if (!t.startsOn || (status !== "live" && status !== "scheduled")) return status === "live" ? "Live" : null;
  const today = dayKey(new Date(), zone);
  const start = dayKey(new Date(t.startsOn), zone);
  const end = dayKey(new Date(t.endsOn ?? t.startsOn), zone);
  if (status !== "live" && (today < start || today > end)) return null;
  const label = status === "live" ? "Live" : "Today";
  const weeks = t.kind === "league" ? t.season?.weeks : undefined;
  if (!weeks) return label;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return `${label} · Week ${Math.min(Math.max(Math.floor(days / 7) + 1, 1), weeks)} of ${weeks}`;
}

/**
 * The app's manager-only background writes (catching up the bracket,
 * going live, recording places and finishing, dropping withdrawn teams,
 * syncing captains): the host's open page asks the API to do whatever is
 * due for the selected division whenever its games or entries change.
 */
function useReconcile(s: TournamentState) {
  const last = useRef("");
  const { user } = s;
  const sig =
    s.manager && s.division && s.t && s.gamesLoaded && s.t.status !== "draft"
      ? JSON.stringify([s.divisionId, s.t.status, s.division.seeds, s.division.captains, s.division.placements, s.games.map((g) => [g.id, g.status, g.scoreA, g.scoreB, g.teamA, g.teamB]), s.entries.map((e) => [e.id, e.status, e.captainIds])])
      : "";
  useEffect(() => {
    if (!sig || !user || sig === last.current) return;
    const timer = setTimeout(() => {
      last.current = sig;
      void callApi(user, `${divisionPath(s.id, s.divisionId ?? "")}/reconcile`, { method: "POST" }).catch(() => {
        last.current = "";
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [sig, user, s.id, s.divisionId]);
}

function ManagerMenu({ s }: { s: TournamentState }) {
  const askConfirm = useConfirm();
  const router = useRouter();
  const { busy, error, run } = useAction();
  async function remove() {
    if (!(await askConfirm({ message: `Delete ${s.t?.name}? Its divisions, entries, schedule, scores and captains' chats are deleted too. This can't be undone.`, confirmLabel: "Delete", destructive: true }))) return;
    const r = await run(tournamentPath(s.id), "DELETE");
    if (r.ok) router.push(`/teams/${encodeURIComponent(s.t?.hostId ?? "")}`);
  }
  return (
    <>
      <Link className="btn btn-small" href={`${`/tournaments/${encodeURIComponent(s.id)}`}/edit`}>
        Edit details
      </Link>
      <button type="button" className="btn btn-small" disabled={busy} onClick={() => void remove()}>
        Delete
      </button>
      {error && <ErrorNote>{error}</ErrorNote>}
    </>
  );
}

type RunStep = { title: string; done: boolean; detail: React.ReactNode; action?: React.ReactNode };

/** A division's schedule as the API takes it (PUT /schedule). */
function gamesBody(plan: NonNullable<ReturnType<typeof planFor>["plan"]>) {
  return plan.games.map((g) => ({
    id: g.id,
    order: g.order,
    stage: g.stage,
    round: g.round,
    label: g.label,
    pool: g.pool,
    field: g.field,
    startsAt: g.startsAt?.toISOString() ?? null,
    teamA: g.teamA,
    teamB: g.teamB,
    sourceA: g.sourceA,
    sourceB: g.sourceB,
    ifNeeded: g.ifNeeded,
    ...(g.place != null && { place: g.place }),
  }));
}

/**
 * "Run your event" (RunSheet in the app): the host's steps in order, each
 * with what to do there: open registration, accept teams (with how many
 * are missing a roster or fee), confirm each division's seeds, publish
 * every division's schedule at once (PUT /schedule), then play (the
 * server finishes the event once every place is set).
 */
/** A division of a scheduled event that has no games yet, with Publish (else nothing). */
function UnpublishedDivision({ tournamentId, divisionId, label, onOpen }: { tournamentId: string; divisionId: string; label: string; onOpen: () => void }) {
  const games = useLiveQuery(`tournaments/${tournamentId}/divisions/${divisionId}/games`, [limit(1)], `published-${divisionId}`).data;
  if (games === undefined || games.length > 0) return null;
  return (
    <li>
      <span>{label} · no schedule yet</span>
      <button type="button" className="btn btn-small btn-primary" onClick={onOpen}>
        Publish
      </button>
    </li>
  );
}

/** [hideStatus]: inside Manage, the open, close and reopen buttons are the Manage action row's alone (no duplicates). */
export function RunEvent({ s, onTab, hideStatus = false }: { s: TournamentState; onTab: (tab: Tab) => void; hideStatus?: boolean }) {
  const askConfirm = useConfirm();
  const { busy, error, setError, run } = useAction();
  const payments = usePayments(s.id, s.manager).data ?? [];
  const t = s.t;
  if (!t) return null;
  const teams = takesTeams(t);
  const fee = spotFee(t);
  const deadline = effectiveDeadline(t);
  const accepted = s.entriesWith("accepted");
  const waiting = s.entriesWith("applied").length;
  const paid = new Set(payments.filter((x) => x.paid === true).map((x) => x.id));
  const mixed = mixedEntry(t);
  const minOf = (div: string) => effectiveMinRoster(s.divisions.find((d) => d.id === div) ?? { minRoster: null });
  const noRoster = mixed || t.status === "live" || t.status === "finished" ? 0 : accepted.filter((e) => (e.roster?.length ?? 0) < minOf(e.divisionId)).length;
  const unpaid = fee && fee.amountCents > 0 ? accepted.filter((e) => !paid.has(e.id)).length : 0;
  const before = ["draft", "registration", "seeding"].includes(t.status);
  const confirmed = s.divisions.filter((d) => d.seedsConfirmedAt && d.seeds.length >= 2);
  const allConfirmed = s.divisions.length > 0 && confirmed.length === s.divisions.length;

  async function publishAll() {
    const divisions = [];
    for (const d of s.divisions) {
      const { plan, problem } = planFor(t, d);
      if (!plan) {
        setError(`${divisionLabel(d)}: ${problem}`);
        return;
      }
      divisions.push({ divisionId: d.id, games: gamesBody(plan) });
    }
    const what = s.divisions.length === 1 ? "the schedule" : `the schedule for all ${s.divisions.length} divisions`;
    if (!(await askConfirm({ message: `Publish ${what}? Teams are notified, and seeds lock.`, confirmLabel: "Publish" }))) return;
    await run(`${tournamentPath(s.id)}/schedule`, "PUT", { divisions });
  }

  const statusButtons = (hideStatus ? [] : (statusActions[t.status] ?? [])).map((x) => (
    <button
      key={x.to}
      type="button"
      className={`btn btn-small ${x.quiet ? "" : "btn-primary"}`}
      disabled={busy || (x.to === "registration" && t.status === "draft" && !s.divisions.length)}
      onClick={() => void run(`${tournamentPath(s.id)}/status`, "PUT", { status: x.to })}
    >
      {x.label}
    </button>
  ));
  const steps: RunStep[] = [
    {
      title: "Set up",
      done: s.divisions.length > 0,
      detail: s.divisions.length ? (
        <>
          {s.divisions.length} {s.divisions.length === 1 ? "division" : "divisions"}
          {deadline && (
            <>
              {" "}
              · {fee ? "roster and fees due" : "rosters due"} <LocalTime iso={deadline.toISOString()} />
            </>
          )}
        </>
      ) : (
        "Open a division under Edit details."
      ),
    },
    {
      title: "Registration",
      done: !["draft", "registration"].includes(t.status),
      detail:
        t.status === "draft"
          ? "Only your managers can see it until you publish."
          : teams
            ? `${accepted.length} ${accepted.length === 1 ? "team" : "teams"} in${waiting ? `, ${waiting} waiting on you` : ""}${noRoster ? ` · ${noRoster} missing a roster` : ""}${unpaid ? ` · ${unpaid} unpaid` : ""}`
            : t.status === "registration"
              ? "Registration is open."
              : "Registration is closed.",
      action: (
        <>
          {statusButtons}
          {teams && (waiting > 0 || noRoster > 0 || unpaid > 0) && (
            <button type="button" className="btn btn-small" onClick={() => onTab("teams")}>
              See teams
            </button>
          )}
        </>
      ),
    },
    {
      title: "Seeds",
      done: !before || allConfirmed,
      detail: before ? `${confirmed.length} of ${s.divisions.length} ${s.divisions.length === 1 ? "division" : "divisions"} confirmed` : "Locked with the schedule.",
      action: before && t.status !== "draft" && (
        <ul className="run-divisions">
          {s.divisions.map((d) => (
            <li key={d.id}>
              <span>
                {divisionLabel(d)} · {d.seeds.length} {d.seeds.length === 1 ? "team" : "teams"}
              </span>
              {d.seedsConfirmedAt ? (
                <StatusPill tone="success" icon="check">Confirmed</StatusPill>
              ) : (
                <span className="home-actions">
                  {teams && (
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        s.selectDivision(d.id);
                        onTab("teams");
                      }}
                    >
                      Change order
                    </button>
                  )}
                  <button type="button" className="btn btn-small btn-primary" disabled={busy || d.seeds.length < 2} onClick={() => void run(`${divisionPath(s.id, d.id)}/seeds`, "PUT", { seeds: d.seeds, confirm: true })}>
                    Confirm seeds
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: "Schedule",
      done: !before,
      detail: !before ? "Published. Teams were notified." : allConfirmed ? "Every division is confirmed: publish when you're ready." : "Confirm every division's seeds first.",
      action: before ? (
        <>
          <button type="button" className="btn btn-small btn-primary" disabled={busy || !allConfirmed} onClick={() => void publishAll()}>
            Publish schedule
          </button>
          <button type="button" className="btn btn-small" onClick={() => onTab("schedule")}>
            Preview
          </button>
        </>
      ) : (
        // Already scheduled: a division still without games (published one
        // at a time from the Schedule tab) is published on its own; the
        // app's guide does the same.
        t.status !== "finished" && (
          <ul className="run-divisions">
            {s.divisions.map((d) => (
              <UnpublishedDivision
                key={d.id}
                tournamentId={s.id}
                divisionId={d.id}
                label={divisionLabel(d)}
                onOpen={() => {
                  s.selectDivision(d.id);
                  onTab("schedule");
                }}
              />
            ))}
          </ul>
        )
      ),
    },
    {
      title: "Play",
      done: t.status === "finished",
      detail:
        t.status === "finished"
          ? "Finished. Results are final."
          : t.status === "live"
            ? "Live. Captains keep scores; it finishes once every place is set."
            : "Captains keep live scores and report finals. It finishes by itself once every place is set.",
      action: !before && t.status !== "finished" && (
        <button type="button" className="btn btn-small" onClick={() => onTab("schedule")}>
          Schedule
        </button>
      ),
    },
  ];
  const done = steps.filter((x) => x.done).length;
  const current = steps.findIndex((x) => !x.done);
  // Registration stays open (and its buttons showing) while seeds are confirmed.
  const showAction = (x: RunStep, i: number) => i === current || (x.title === "Registration" && t.status === "registration" && current > i) || (x.title === "Registration" && t.status === "seeding");
  return (
    <section className="card hosted-steps">
      <div className="card-head">
        <h2 className="card-title">Run your event</h2>
        <small className="muted">
          {done} of {steps.length} done
        </small>
      </div>
      <div className="hosted-steps-bar" aria-hidden>
        <i style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="hosted-checklist run-steps">
        {steps.map((x, i) => (
          <li key={x.title} className={x.done ? "done" : i === current ? "current" : ""}>
            <span className="hosted-step-mark" aria-hidden>
              {x.done ? "✓" : i + 1}
            </span>
            <span className="run-step-body">
              <b>{x.title}</b>
              {x.done && <span className="sr-only"> (done)</span>}
              <small className="muted">{x.detail}</small>
              {showAction(x, i) && x.action && <span className="home-actions">{x.action}</span>}
            </span>
          </li>
        ))}
      </ol>
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}

// [manageTab]: the host's Run your event and chats are on the Manage tab (H1), so the Overview leaves them out.
function Overview({ s, onTab, manageTab = false }: { s: TournamentState; onTab: (tab: Tab) => void; manageTab?: boolean }) {
  const askConfirm = useConfirm();
  const t = s.t!;
  const fee = spotFee(t);
  const zone = useRenderZone();
  const { busy, error, run } = useAction();
  return (
    <div className="stack">
      {s.manager && !manageTab && <RunEvent s={s} onTab={onTab} />}
      {/* The host's owner connects Stripe here (hidden for others). */}
      {s.manager && s.user && (fee || (t.entryType === "players" && t.bidFee)) && <PayoutsCard user={s.user} teamId={t.hostId} amountCents={(fee ?? t.bidFee)?.amountCents} />}
      {/* An organizer who also runs a team sees its entry and fee too. */}
      {!s.visitor && takesTeams(t) && <YourTeams s={s} />}
      {/* Captains ask the organizers; organizers answer everyone at once. */}
      {!s.visitor && takesTeams(t) && !(s.manager && manageTab) && <OrganizerChats s={s} />}
      {t.description && (
        <section className="card">
          <p className="hosted-description">{t.description}</p>
        </section>
      )}
      <section className="card">
        <h2 className="card-title">Details</h2>
        <dl className="hosted-facts">
          <dt>When</dt>
          <dd>{datesLabel(t.startsOn, t.endsOn, zone)}</dd>
          {t.location && (
            <>
              <dt>Where</dt>
              <dd>{t.location}</dd>
            </>
          )}
          {t.kind === "league" && t.season && (
            <>
              <dt>Season</dt>
              <dd>
                {t.season.weeks} weeks{t.season.playoffTeams ? `, then playoffs for the top ${t.season.playoffTeams}` : ""}
              </dd>
            </>
          )}
          {effectiveDeadline(t) && takesTeams(t) && (
            <>
              <dt>Rosters and fees due</dt>
              <dd>
                <LocalTime iso={effectiveDeadline(t)!.toISOString()} />
              </dd>
            </>
          )}
          <dt>Who can play</dt>
          <dd>{mixedEntry(t) ? "Players sign up, and teams can reserve a spot" : takesPlayers(t) ? "Players sign up and are drafted onto teams" : t.visibility === "inviteOnly" ? "Teams the host invites" : "Teams apply; the host accepts them"}</dd>
          {t.bidFee && (
            <>
              <dt>{takesPlayers(t) ? "Player fee" : "Team fee"}</dt>
              <dd>{feeLabel(t.bidFee)}{t.bidFee.instructions ? ` · ${t.bidFee.instructions}` : ""}</dd>
            </>
          )}
          {mixedEntry(t) && fee && t.teamFee && (
            <>
              <dt>Team spot fee</dt>
              <dd>{feeLabel(t.teamFee)}</dd>
            </>
          )}
        </dl>
      </section>
      {t.director?.name && <DirectorCard s={s} />}
      <section className="card">
        <h2 className="card-title">Divisions</h2>
        {s.divisions.length === 0 && <NoDivisions s={s} />}
        <div className="stack">
          {s.divisions.map((d) => {
            const accepted = s.entriesIn(d.id, "accepted").length;
            return (
              <div key={d.id} className="row-card hosted-division-row">
                <div>
                  <b>{divisionLabel(d)}</b>
                  <br />
                  <small className="muted">
                    {takesTeams(t) ? `${accepted} of ${d.maxTeams} teams` : `Up to ${d.maxTeams} teams`} · rosters of {effectiveMinRoster(d)}+
                  </small>
                </div>
                {s.manager && accepted === 0 && d.seeds.length === 0 && (
                  <button
                    type="button"
                    className="text-btn"
                    disabled={busy}
                    onClick={async () => {
                      if ((await askConfirm({ message: `Remove the ${divisionLabel(d)} division?`, confirmLabel: "Remove", destructive: true }))) void run(`${divisionPath(s.id, d.id)}`, "DELETE");
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </section>
    </div>
  );
}

// Entering a team, accepting an invite or changing captains happens on its own page (EnterTeam): enterHref.

/**
 * An invite's answer: its reply-by time and Respond (the respond flow:
 * accept or decline, then roster and payment), or Expired once that time
 * has passed.
 */
export function InviteAnswer({ entry, href, hideRespond }: { entry: { status: string; replyBy?: string | null }; href: string; hideRespond?: boolean }) {
  if (inviteExpired(entry, new Date())) {
    return (
      <div className="stack">
        <StatusPill>Expired</StatusPill>
        <small className="muted">{inviteExpiredMessage}</small>
      </div>
    );
  }
  return (
    <div className="stack">
      {entry.replyBy && (
        <small className="muted">
          Reply by <LocalTime iso={entry.replyBy} />
        </small>
      )}
      {/* The header's action answers the invite it names; a second invite keeps its own button. */}
      {!hideRespond && (
        <div className="home-actions">
          <Link className="btn btn-primary btn-small" href={href}>
            Respond
          </Link>
        </div>
      )}
    </div>
  );
}

/** "Your teams" (EventGuide, team side): entries of teams the viewer runs. */
export function YourTeams({ s }: { s: TournamentState }) {
  const askConfirm = useConfirm();
  const t = s.t!;
  const { busy, error, run } = useAction();
  const open = t.status === "registration";
  const fee = spotFee(t);
  // Entering, reserving and answering an invite are the header's action (HeaderAction); this lists the entries.
  const answeredAbove = respondTeamOf(s);
  if (!s.myEntries.length && !s.myAdminTeams.length) return null;
  return (
    <section className="card">
      <h2 className="card-title">Your teams</h2>
      <div className="stack">
        {s.myEntries
          .filter((e) => e.status !== "withdrawn")
          .map((e) => {
            const team = s.myAdminTeams.find((m) => m.id === e.id);
            const d = s.divisions.find((x) => x.id === e.divisionId);
            return (
              <div key={e.id} className="row-card hosted-entry">
                <div>
                  <b>{e.teamName}</b> <StatusPill tone={entryTone(e.status)}>{entryStatusLabels[e.status]}</StatusPill>
                  <br />
                  <small className="muted">
                    {d ? divisionLabel(d) : ""} · captains: {e.captainIds.map((c) => team?.memberNames?.[c] ?? "a member").join(", ")}
                  </small>
                  {fee && e.id !== t.hostId && s.user && ["applied", "accepted", "waitlisted"].includes(e.status) && (
                    <PayOnline user={s.user} tournamentId={s.id} teamId={e.id} withStatus />
                  )}
                </div>
                {e.status === "invited" ? (
                  <InviteAnswer entry={e} href={enterHref(s.id, e.id)} hideRespond={e.id === answeredAbove} />
                ) : (
                  e.status !== "declined" && (
                    <div className="home-actions">
                      <Link className="text-btn" href={enterHref(s.id, e.id)}>
                        Roster &amp; fee
                      </Link>
                      <Link className="text-btn" href={`${enterHref(s.id, e.id)}&step=captains`}>
                        Captains
                      </Link>
                      <button
                        type="button"
                        className="text-btn"
                        disabled={busy}
                        onClick={async () => {
                          if ((await askConfirm({ message: `Withdraw ${e.teamName}?`, confirmLabel: "Withdraw", destructive: true }))) void run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(e.id)}/status`, "PUT", { status: "withdrawn" });
                        }}
                      >
                        Withdraw
                      </button>
                    </div>
                  )
                )}
              </div>
            );
          })}
        {!open && !s.myEntries.length && <p className="muted">Registration isn&apos;t open.</p>}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}

/** The note after creating an event whose host team fit no division (POST /v1/tournaments hostEntered false). */
export const hostNotEnteredNote = "Your team wasn't entered: no division fits it.";

/** True when the page opened with ?hostEntered=0; the flag leaves the URL at once so a reload doesn't show the note again. */
export function useHostNotEntered(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [flagged] = useState(() => params.get("hostEntered") === "0");
  useEffect(() => {
    if (!flagged || params.get("hostEntered") !== "0") return;
    const rest = new URLSearchParams(params.toString());
    rest.delete("hostEntered");
    const q = rest.toString();
    router.replace(q ? `${pathname}?${q}` : pathname);
  }, [flagged, params, pathname, router]);
  return flagged;
}

export function HostNotEnteredNote() {
  return (
    <p className="empty" role="status">
      {hostNotEnteredNote}
    </p>
  );
}

/** Start a team for this event and reserve it a spot (canReserve). Opened by the header's Reserve a spot. */
function ReserveSpot({ s, onClose }: { s: TournamentState; onClose: () => void }) {
  const [name, setName] = useState("");
  const [div, setDiv] = useState(s.divisions[0]?.id ?? "");
  const { busy: actionBusy, error, setError, run } = useAction();
  // The new team's id: made once, sent on every try. The API answers a replay by the same person with the same
  // id (201), so a 409 here is a real name clash and is not treated as done. `submitting` covers both steps (the
  // team, then its spot), which `busy` alone doesn't between them.
  const newTeamId = useClientId();
  const submitting = useRef(false);
  const [working, setWorking] = useState(false);
  const busy = actionBusy || working;
  const fee = s.t ? spotFee(s.t) : null;
  return (
    <form
      className="settings-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (submitting.current) return;
        const d = s.divisions.find((x) => x.id === div);
        if (!d || !s.uid) return setError("Pick a division.");
        if (!name.trim()) return setError("Name your team.");
        submitting.current = true;
        setWorking(true);
        try {
          const made = await run<CreateTeamResponse>("/v1/teams", "POST", { name: name.trim(), division: d.division, level: d.level, leagueId: s.id, id: newTeamId.current });
          if (!made.ok) return;
          const entered = await run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(made.value.id)}`, "PUT", { divisionId: d.id, captainIds: [s.uid] });
          if (entered.ok) onClose();
        } finally {
          submitting.current = false;
          setWorking(false);
        }
      }}
    >
      <b>Reserve a spot for your team{fee ? ` · ${feeLabel(fee)}` : ""}</b>
      <div className="form-grid">
        <label>
          Team name
          <input value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {s.divisions.length > 1 && (
          <label>
            Division
            <select value={div} onChange={(e) => setDiv(e.target.value)}>
              {s.divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {divisionLabel(d)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="home-actions">
        <button className="btn btn-primary btn-small" disabled={busy}>
          Start a team and reserve a spot
        </button>
        <button type="button" className="btn btn-small" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The Teams tab: seeds, entries waiting on the host, inviting teams. */
function TeamsTab({ s }: { s: TournamentState }) {
  const askConfirm = useConfirm();
  const d = s.division;
  const { busy, error, run } = useAction();
  // The host marks each team's bid or spot fee here, as in the app.
  const payments = usePayments(s.id, s.manager).data ?? [];
  const [order, setOrder] = useState<string[] | null>(null);
  if (!d || !s.t) return <NoDivisions s={s} />;
  const fee = spotFee(s.t);
  const paymentById = new Map(payments.map((x) => [x.id, x]));
  // Drafted teams' players pay one by one, not as a team.
  // The host's own team has no fee (teamFee).
  const owes = (id: string) => !!fee && fee.amountCents > 0 && id !== s.t?.hostId && !(d.teams ?? []).some((x) => x.id === id);
  const deadline = effectiveDeadline(s.t);
  const overdue = (id: string) => !!deadline && Date.now() > deadline.getTime() && paymentById.get(id)?.paid !== true;
  const mixed = mixedEntry(s.t);
  const rosterMissing = (id: string) => {
    const e = s.entryOf(id);
    // Rosters lock once play starts: nothing left to flag.
    const playing = s.t?.status === "live" || s.t?.status === "finished";
    return !!e && !mixed && !playing && (e.roster?.length ?? 0) < effectiveMinRoster(d);
  };
  const seedable = s.manager && !s.published;
  // Reordered here, then saved once (Save order / Confirm seeds).
  const seeds = order && order.length === d.seeds.length && order.every((x) => d.seeds.includes(x)) ? order : d.seeds;
  const changed = seeds.join() !== d.seeds.join();
  const move = (i: number, by: number) => {
    const next = [...seeds];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    setOrder(next);
  };
  const saveSeeds = async (confirm: boolean) => {
    const r = await run(`${divisionPath(s.id, d.id)}/seeds`, "PUT", { seeds, ...(confirm && { confirm: true }) });
    if (r.ok) setOrder(null);
  };
  const decide = (teamId: string, status: string) => void run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(teamId)}/status`, "PUT", { status });
  const waiting = s.entriesIn(d.id).filter((e) => e.status === "applied" || e.status === "waitlisted");
  const applied = waiting.filter((e) => e.status === "applied").length;
  const others = s.entriesIn(d.id).filter((e) => e.status === "invited" || e.status === "declined" || e.status === "withdrawn");
  return (
    <div className="stack">
      <DivisionPicker s={s} />
      {!s.visitor && <YourTeams s={s} />}
      <div className="hosted-stats">
        <div className="hosted-stat">
          <b>
            {d.seeds.length}
            <small>/{d.maxTeams}</small>
          </b>
          <span>Accepted</span>
        </div>
        {/* A visitor's public page has only the accepted teams. */}
        {!s.visitor && (
          <>
            <div className="hosted-stat">
              <b>{waiting.length - applied}</b>
              <span>Waitlist</span>
            </div>
            <div className={`hosted-stat${s.manager && applied > 0 ? " hosted-stat-due" : ""}`}>
              <b>{applied}</b>
              <span>Applied</span>
            </div>
          </>
        )}
      </div>
      {s.manager && waiting.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Waiting</h2>
            {applied > 0 && <small className="hosted-due-note">Waiting on you</small>}
          </div>
          <div className="stack">
            {waiting.map((e) => (
              <div key={e.id} className={`row-card${e.status === "applied" ? " hosted-row-due" : ""}`}>
                <span>
                  <b>{e.teamName}</b> <StatusPill tone={e.status === "applied" ? "attention" : entryTone(e.status)}>{entryStatusLabels[e.status]}</StatusPill>
                </span>
                <span className="home-actions">
                  <button type="button" className="btn btn-primary btn-small" disabled={busy || d.seeds.length >= d.maxTeams} onClick={() => decide(e.id, "accepted")}>
                    Accept
                  </button>
                  {e.status !== "waitlisted" && (
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => decide(e.id, "waitlisted")}>
                      Waitlist
                    </button>
                  )}
                  <button type="button" className="text-btn" disabled={busy} onClick={() => decide(e.id, "declined")}>
                    Decline
                  </button>
                  {s.user && s.t?.status !== "draft" && <TeamChatButton user={s.user} tournamentId={s.id} teamId={e.id} teamName={e.teamName} />}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="card">
        <h2 className="card-title">
          {d.seeds.length} of {d.maxTeams} teams
        </h2>
        {d.seeds.length === 0 && <p className="muted">{s.manager ? "No teams yet. Accept applications above or invite teams." : "No teams accepted yet."}</p>}
        <ol className="hosted-seeds">
          {seeds.map((id, i) => (
            <li key={id} className="row-card">
              <span className="hosted-seed">
                <b className="hosted-seed-n">{i + 1}</b>
                <TeamMark name={s.teamName(id)} />
                <span>
                  {s.teamName(id)}
                  {s.manager && (rosterMissing(id) || (owes(id) && paymentById.get(id)?.paid !== true)) && (
                    <span className="entry-flags">
                      {rosterMissing(id) && <StatusPill tone={deadline && Date.now() > deadline.getTime() ? "attention" : "neutral"}>Roster missing</StatusPill>}
                      {owes(id) && paymentById.get(id)?.paid !== true && <StatusPill tone={overdue(id) ? "attention" : "neutral"}>Unpaid</StatusPill>}
                    </span>
                  )}
                  {s.manager && fee && fee.amountCents > 0 && id === s.t?.hostId && <small className="muted"> Host · no fee</small>}
                </span>
              </span>
              {s.manager && s.user && owes(id) && (
                <HostPaymentControls user={s.user} tournamentId={s.id} payerId={id} payment={paymentById.get(id)} overdue={overdue(id)} payerName={s.teamName(id)} amountCents={fee?.amountCents} />
              )}
              {s.manager && s.user && s.t?.status !== "draft" && inChats(s.entries.find((e) => e.id === id)) && <TeamChatButton user={s.user} tournamentId={s.id} teamId={id} teamName={s.teamName(id)} />}
              {seedable && (
                <span className="home-actions">
                  <button type="button" className="text-btn" aria-label="Move up" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button type="button" className="text-btn" aria-label="Move down" disabled={busy || i === seeds.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  {s.entryOf(id) && (
                    <button type="button" className="text-btn" disabled={busy} onClick={async () => (await askConfirm({ message: `Withdraw ${s.teamName(id)}?`, confirmLabel: "Withdraw", destructive: true })) && decide(id, "withdrawn")}>
                      Withdraw
                    </button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ol>
        {seedable && seeds.length >= 2 && (
          <div className="stack hosted-seed-confirm">
            <small className="muted">
              {d.seedsConfirmedAt && !changed ? "Seeds confirmed. Publish the schedule when every division is confirmed." : "Put the teams in seed order, then confirm. Changing the order later needs a new confirm."}
            </small>
            <div className="home-actions">
              {changed && (
                <button type="button" className="btn btn-small" disabled={busy} onClick={() => void saveSeeds(false)}>
                  Save order
                </button>
              )}
              {(changed || !d.seedsConfirmedAt) && (
                <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void saveSeeds(true)}>
                  Confirm seeds
                </button>
              )}
              {d.seedsConfirmedAt && !changed && <StatusPill tone="success" icon="check">Seeds confirmed</StatusPill>}
            </div>
          </div>
        )}
        {s.manager && s.published && <small className="muted">Seeds are locked once the schedule is published.</small>}
      </section>
      {s.manager && others.length > 0 && (
        <section className="card">
          <h2 className="card-title">Invited and others</h2>
          {others.map((e) => {
            const expired = inviteExpired(e, new Date());
            return (
              <div key={e.id} className="row-card">
                <span>
                  {e.teamName}
                  {e.status === "invited" && e.replyBy && !expired && (
                    <>
                      <br />
                      <small className="muted">
                        Reply by <LocalTime iso={e.replyBy} />
                      </small>
                    </>
                  )}
                </span>
                <span className="home-actions">
                  <StatusPill tone={expired ? "neutral" : entryTone(e.status)}>{expired ? "Expired" : entryStatusLabels[e.status]}</StatusPill>
                  {expired && ["draft", "registration", "seeding"].includes(s.t!.status) && (
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => void run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(e.id)}/invite`, "POST", { divisionId: e.divisionId })}>
                      Invite again
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </section>
      )}
      {s.manager && ["draft", "registration", "seeding"].includes(s.t.status) && <InviteTeams s={s} divisionId={d.id} />}
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

export function InviteTeams({ s, divisionId }: { s: TournamentState; divisionId: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchPage["teams"] | null>(null);
  const { busy, error, run } = useAction();
  const { user } = s;
  const division = s.divisions.find((x) => x.id === divisionId);
  useEffect(() => {
    const term = q.trim();
    if (!user || term.length < 2) {
      setResults(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      callApi<SearchPage>(user, `/v1/public/search?q=${encodeURIComponent(term)}`)
        .then((page) => live && setResults(page.teams.filter((x) => (x.kind ?? "team") === "team")))
        .catch(() => live && setResults([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, user]);
  return (
    <section className="card">
      <h2 className="card-title">Invite a team</h2>
      <input type="search" placeholder="Search teams" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="stack">
        {results?.length === 0 && <p className="muted">No teams found.</p>}
        {results?.map((x) => {
          const e = s.entryOf(x.id);
          const taken = !!e && e.status !== "withdrawn";
          // A team that doesn't fit the division can't be invited to it (division and level must match).
          const unfit = taken ? null : entryFitProblem({ name: x.name ?? "", division: x.division, level: x.level }, division ?? null, s.t?.kind ?? "tournament");
          return (
            <div key={x.id} className={`row-card${unfit ? " not-eligible-row" : ""}`}>
              <span>
                {x.name}
                {x.city ? <small className="muted"> · {x.city}</small> : null}
                {unfit && (
                  <small className="muted">
                    <NotEligibleLines reasons={[unfit]} />
                  </small>
                )}
              </span>
              {taken ? (
                <StatusPill tone={entryTone(e.status)}>{entryStatusLabels[e.status]}</StatusPill>
              ) : unfit ? null : (
                <button type="button" className="btn btn-small" disabled={busy} onClick={() => void run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(x.id)}/invite`, "POST", { divisionId })}>
                  Invite
                </button>
              )}
            </div>
          );
        })}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}
