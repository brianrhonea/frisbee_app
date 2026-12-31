"use client";
// The host's Manage tab (tournament-dashboard H1 registration, H2 live): the first tab for the host's managers
// (s.manager, the page's existing check; nobody else gets the tab, and the API checks every write again). Before
// the first game it is the registration view: a "You're hosting" badge and the stage bar, the actions (Close
// registration, Invite teams, Post an update, Format & divisions), the counts, what needs the host (applications:
// Accept, Waitlist, Decline, on the existing entry status route), the divisions, recent activity, the Run your
// event checklist, the chats and the registration link. From the first game it is the live view (HostManageLive).
// Everything here is the existing actions in a new layout: Run your event, Invite a team and the chats are the
// existing components, passed in. No fee shows (payments aren't in the beta). The app mirrors the labels, order
// and conditions (lib/hostManage.ts).
import { divisionLabel, takesTeams, mixedEntry } from "@stall10/shared";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Loading, ErrorNote } from "@/components/StatusViews";
import { tournamentUrl } from "@/components/ShareButton";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatDate } from "@/lib/dates";
import { activityText, agoText, applicationDetail, closeRegistrationConfirm, divisionRow, hostStages, manageLabels, manageMode, statusActions } from "@/lib/hostManage";
import { localeFor, useRenderZone } from "@/lib/renderZone";
import { activityOf, countsOf, fillOf, keyDatesOf, registrationNeedsYou, stageOf } from "@/lib/tournamentDashboard";
import { DashCard } from "./dashboard/DashCard";
import { DivisionsTable } from "./dashboard/DivisionsTable";
import { NeedsYouList, NeedsYouRow } from "./dashboard/NeedsYouRow";
import { HostBadge } from "./dashboard/Pills";
import { StageBar } from "./dashboard/StageBar";
import { StatTile } from "./dashboard/StatTile";
import "./dashboard/dashboard.css";
import { ActionRow, PostUpdate, useCopyLink } from "./HostManageParts";
import { HostManageLive } from "./HostManageLive";
import { DivisionPicker } from "./TournamentGames";
import { OrganizerChats } from "./TournamentChats";
import { type TournamentState, tournamentPath, useAction } from "./useTournament";

export interface ManageSlots {
  /** The existing Run your event checklist (TournamentPage's RunEvent). */
  runEvent: ReactNode;
  /** The existing Invite a team search for a division (TournamentPage's InviteTeams). */
  invite: (divisionId: string) => ReactNode;
}

/** The Manage tab: the view for the event's stage, or nothing for who may not (and for a finished event). */
export function HostManage({ s, now, onTab, slots }: { s: TournamentState; now: number; onTab: (tab: "teams" | "schedule" | "news") => void; slots: ManageSlots }) {
  const t = s.t;
  if (!t) return null;
  const mode = manageMode(t, { manager: s.manager, now });
  if (mode === "live") return <HostManageLive s={s} now={now} onTab={onTab} />;
  if (mode === "registration") return <HostManageRegistration s={s} now={now} onTab={onTab} slots={slots} />;
  return null;
}

function HostManageRegistration({ s, now, onTab, slots }: { s: TournamentState; now: number; onTab: (tab: "teams" | "schedule" | "news") => void; slots: ManageSlots }) {
  const t = s.t!;
  const zone = useRenderZone();
  const locale = localeFor(zone);
  const askConfirm = useConfirm();
  const { busy, error, run } = useAction();
  const [inviting, setInviting] = useState(false);
  const day = (d: Date) => formatDate(d, { weekday: "short", month: "short", day: "numeric", timeZone: zone }, locale);
  const teams = takesTeams(t);
  const stage = stageOf(t, now);
  const closes = keyDatesOf(t, []).registrationCloses;
  const counts = countsOf(s);
  const needs = registrationNeedsYou(s);
  const activity = activityOf(s.entries, 5);
  const needsShown = 3;
  const link = tournamentUrl(s.id);
  const copy = useCopyLink(link);
  const status = (statusActions[t.status] ?? [])[0];
  const mixed = mixedEntry(t);
  const beforeStart = ["draft", "registration", "seeding"].includes(t.status);
  const divisionOf = (id: string) => s.divisions.find((d) => d.id === id);
  const labelOf = (id: string) => {
    const d = divisionOf(id);
    return d ? divisionLabel(d) : "";
  };

  async function changeStatus() {
    if (!status || busy) return;
    if (status.to === "seeding" && !(await askConfirm(closeRegistrationConfirm))) return;
    await run(`${tournamentPath(s.id)}/status`, "PUT", { status: status.to });
  }
  // Accept, Waitlist or Decline: the existing entry status route. One at a time (a second click while it is out is ignored).
  const decide = (teamId: string, to: "accepted" | "waitlisted" | "declined") => void run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(teamId)}/status`, "PUT", { status: to });

  return (
    <div className="stack reg-dash manage">
      <section className="dash-card manage-head" aria-label="Event status">
        <div className="dash-team-head">
          <div>
            <HostBadge label={manageLabels.hosting} />
            <strong className="dash-team-name">{stage.label}{stage.stage === "registration" && closes ? ` · closes ${day(closes)}` : ""}</strong>
          </div>
        </div>
        <StageBar stages={hostStages} current={Math.min(stage.index, hostStages.length - 1)} />
        <ActionRow>
          {status && (
            <button type="button" className={`btn btn-small${status.quiet ? "" : " btn-primary"}`} disabled={busy || (t.status === "draft" && s.divisions.length === 0)} onClick={() => void changeStatus()}>
              {status.label}
            </button>
          )}
          {beforeStart && teams && (
            <button type="button" className="btn btn-small" aria-expanded={inviting} disabled={s.divisions.length === 0} onClick={() => setInviting((v) => !v)}>
              {manageLabels.invite}
            </button>
          )}
          <PostUpdate s={s} />
          <Link className="btn btn-small" href={`/tournaments/${encodeURIComponent(s.id)}/edit`}>
            {manageLabels.format}
          </Link>
        </ActionRow>
        {inviting && s.divisionId && (
          <div className="stack">
            {s.divisions.length > 1 && <DivisionPicker s={s} />}
            {slots.invite(s.divisionId)}
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
      </section>

      {teams && (
        <section className="dash-stats" aria-label="Registration counts">
          {!s.entriesLoaded ? (
            <Loading label="Loading entries…" />
          ) : (
            <>
              <StatTile label="Accepted" value={counts.accepted} sub={`of ${counts.capacity}`} />
              <StatTile label="To review" value={counts.toReview} sub={counts.toReview > 0 ? "Waiting on you" : undefined} emphasis={counts.toReview > 0 ? "attention" : undefined} />
              <StatTile label="Waitlist" value={counts.waitlist} />
              {!mixed && <StatTile label="Rosters ready" value={counts.rostersReady} sub={`of ${counts.rostersTotal}`} />}
            </>
          )}
        </section>
      )}

      <div className="dash-layout">
        <div className="dash-main">
          {teams && s.entriesLoaded && needs.length > 0 && (
            <DashCard title={`${manageLabels.needsYou} · ${needs.length} ${needs.length === 1 ? "application" : "applications"}`} label={manageLabels.needsYou} action={{ label: manageLabels.allEntries, onClick: () => onTab("teams") }}>
              <>
                <NeedsYouList>
                  {needs.slice(0, needsShown).map((n) => (
                    <NeedsYouRow
                      key={n.teamId}
                      variant="application"
                      team={n.teamName}
                      detail={applicationDetail({ divisionLabel: n.divisionLabel, entry: s.entries.find((e) => e.id === n.teamId), now })}
                      canAccept={n.canAccept}
                      reason={n.reason ?? undefined}
                      busy={busy}
                      onAccept={() => decide(n.teamId, "accepted")}
                      onWaitlist={() => decide(n.teamId, "waitlisted")}
                      onDecline={() => decide(n.teamId, "declined")}
                    />
                  ))}
                </NeedsYouList>
                {needs.length > needsShown && (
                  <button type="button" className="dash-link dash-tap dash-linkbtn" onClick={() => onTab("teams")}>
                    {manageLabels.seeMore(needs.length - needsShown)}
                  </button>
                )}
              </>
            </DashCard>
          )}

          {teams && s.entriesLoaded && s.divisions.length > 0 && (
            <DashCard title={manageLabels.divisions} action={{ label: manageLabels.allEntries, onClick: () => onTab("teams") }}>
              <DivisionsTable rows={s.divisions.map((d) => divisionRow(d, s.entries, fillOf(d, s.entries)))} />
            </DashCard>
          )}

          {teams && s.entriesLoaded && (
            <DashCard title={manageLabels.activity}>
              {activity.length === 0 ? (
                <p className="muted">{manageLabels.activityEmpty}</p>
              ) : (
                <ul className="dash-divisions">
                  {activity.map((a) => {
                    const entry = s.entries.find((e) => e.id === a.teamId);
                    return (
                      <li key={`${a.teamId}-${a.kind}`} className="dash-division">
                        <b>{a.teamName}</b>
                        <span>
                          {activityText(a.kind, { divisionLabel: labelOf(entry?.divisionId ?? ""), players: entry?.roster?.length ?? 0 })} <span className="dash-caption">· {agoText(a.at, now)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashCard>
          )}
        </div>

        <aside className="dash-aside" aria-label="Run the event">
          {slots.runEvent}
          {teams && <OrganizerChats s={s} />}
          {t.status !== "draft" && (
            <DashCard title={manageLabels.share}>
              <p className="muted small">{manageLabels.shareHint}</p>
              <div className="dash-actions">
                <button type="button" className="btn btn-small" onClick={() => void copy.copy()}>
                  {copy.message === manageLabels.copied ? manageLabels.copied : manageLabels.copyLink}
                </button>
              </div>
              <p className="dash-caption" role="status">
                {copy.message === manageLabels.copied ? "" : (copy.message ?? "")}
              </p>
            </DashCard>
          )}
        </aside>
      </div>
    </div>
  );
}
