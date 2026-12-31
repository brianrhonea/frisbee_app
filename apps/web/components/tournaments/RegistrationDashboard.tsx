"use client";
// The viewer registration dashboard (tournament-dashboard D1): the Overview of an event before its first game,
// for everyone but the host's managers. Under the header (its status, name, dates, host, Follow, Share and the
// one primary action stay as they are): "Your team" strips for the viewer's entered teams (status, Captains
// chat, Roster, Withdraw), then key-detail tiles, divisions with their spots, the latest host posts, and beside
// them each team's checklist, the key dates, where and the director. Every card hides when it has no data.
// Visitors see no team, no checklist and no captains chat; no fee shows (payments aren't in the beta; an event
// that does charge keeps its existing Pay button under the team's strip). The app mirrors the labels, the order
// and the conditions (lib/registrationDashboard.ts).
import { divisionLabel, effectiveMinRoster, inviteExpired, mixedEntry, spotFee, takesPlayers, takesTeams, tournamentChatPaths } from "@stall10/shared";
import { Avatar } from "@/components/Avatar";
import { LocalTime } from "@/components/LocalTime";
import { PayOnline } from "@/components/payments/Payments";
import { ErrorNote, Loading } from "@/components/StatusViews";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatDate, formatDateTime } from "@/lib/dates";
import { directionsUrl, formatTile, keyDateRows, nextKeyDate, rosterTile, teamStatusText } from "@/lib/registrationDashboard";
import { checklistOf, fillOf, firstGameOf, keyDatesOf } from "@/lib/tournamentDashboard";
import { localeFor, useRenderZone } from "@/lib/renderZone";
import { ActionButton } from "./dashboard/ActionButton";
import { ChecklistCard } from "./dashboard/ChecklistCard";
import { DashCard } from "./dashboard/DashCard";
import { DirectionsRow } from "./dashboard/DashboardSection";
import { FillBar } from "./dashboard/FillBar";
import { KeyDatesTimeline } from "./dashboard/KeyDatesTimeline";
import { StatTile } from "./dashboard/StatTile";
import { TeamStrip, type TeamLink } from "./dashboard/TeamStrip";
import "./dashboard/dashboard.css";
import { DirectorCard } from "./DirectorCard";
import { enterHref, respondTeamOf } from "./HeaderAction";
import { inCaptainsChannel, inChats, useOpenChat } from "./TournamentChats";
import { useNow } from "./useLiveScores";
import { useEventNews } from "./useEventNews";
import { tournamentPath, useAction, type TournamentState } from "./useTournament";
import type { StatusTone } from "../ui/StatusPill";

type Entry = TournamentState["entries"][number];

const stripTone = (status: string): StatusTone => (status === "accepted" ? "success" : status === "applied" ? "attention" : status === "invited" ? "accent" : "neutral");

/** The entries that get a team strip: the viewer's own teams' entries, unless withdrawn or declined. */
function stripEntries(s: TournamentState): Entry[] {
  if (s.visitor || !takesTeams(s.t!)) return [];
  return s.myEntries.filter((e) => e.status !== "withdrawn" && e.status !== "declined");
}

const isActive = (e: Entry) => e.status === "applied" || e.status === "accepted" || e.status === "waitlisted";

const Card = DashCard;

/** One entered team: its status and the three things a captain does here. */
function TeamEntryStrip({ s, e, replyBy }: { s: TournamentState; e: Entry; replyBy: (iso: string) => string }) {
  const askConfirm = useConfirm();
  const chat = useOpenChat(s.user ?? null);
  const { busy, error, run } = useAction();
  const t = s.t!;
  const division = s.divisions.find((d) => d.id === e.divisionId);
  const fee = spotFee(t);
  const links: TeamLink[] = [];
  let status = teamStatusText(e.status);
  let tone = stripTone(e.status);
  if (e.status === "invited") {
    const expired = inviteExpired(e, new Date());
    if (expired) {
      status = "Invite expired";
      tone = "neutral";
    }
    // The header's action answers the invite it names (no second Respond); any other live invite keeps its
    // own link. An expired invite can't be answered, so it has none (parity doc; matches the app).
    if (!expired && respondTeamOf(s) !== e.id) links.push({ label: "Respond", href: enterHref(s.id, e.id) });
  } else {
    if (t.status !== "draft" && inChats(e) && inCaptainsChannel(s)) {
      links.push({ label: "Captains chat", onClick: () => void chat.open(tournamentChatPaths.captains(encodeURIComponent(s.id))) });
    }
    // The team's private thread with the organizers (visitors have no strip, so they never get it).
    if (t.status !== "draft" && inChats(e)) {
      links.push({ label: "Message organizers", onClick: () => void chat.open(tournamentChatPaths.team(encodeURIComponent(s.id), encodeURIComponent(e.id))) });
    }
    links.push({ label: "Roster", href: enterHref(s.id, e.id) });
    links.push({
      label: "Withdraw",
      onClick: () => {
        if (busy) return;
        void (async () => {
          if (await askConfirm({ message: `Withdraw ${e.teamName}?`, confirmLabel: "Withdraw", destructive: true })) {
            await run(`${tournamentPath(s.id)}/entries/${encodeURIComponent(e.id)}/status`, "PUT", { status: "withdrawn" });
          }
        })();
      },
    });
  }
  return (
    <>
      <TeamStrip
        variant="registration"
        team={e.teamName}
        status={status}
        statusTone={tone}
        subtitle={
          [
            division ? divisionLabel(division) : "",
            e.status === "invited" ? (e.replyBy && status === "Invited" ? `Reply by ${replyBy(e.replyBy)}` : "") : (e.roster?.length ?? 0) > 0 ? `roster ${e.roster!.length}` : "no roster yet",
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        links={links}
      />
      {fee && e.id !== t.hostId && s.user && isActive(e) && <PayOnline user={s.user} tournamentId={s.id} teamId={e.id} withStatus />}
      {(error || chat.error) && <ErrorNote>{error ?? chat.error}</ErrorNote>}
    </>
  );
}

/** [text] cut to [max] characters on a word, with an ellipsis. */
function excerpt(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

export function RegistrationDashboard({ s, onTeams, onNews }: { s: TournamentState; onTeams: () => void; onNews: () => void }) {
  const t = s.t!;
  const zone = useRenderZone();
  const now = useNow();
  const news = useEventNews(s);
  const teams = takesTeams(t);
  const locale = localeFor(zone);
  const day = (d: Date) => formatDate(d, { weekday: "short", month: "short", day: "numeric", timeZone: zone }, locale);
  const dayTime = (d: Date) => formatDateTime(d, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone }, locale);
  const time = (d: Date) => formatDateTime(d, { hour: "numeric", minute: "2-digit", timeZone: zone }, locale);

  const strips = stripEntries(s);
  const checklists = strips.filter(isActive);
  const dates = keyDatesOf(t, [{ gameCount: s.games.length }]);
  const first = firstGameOf(t);
  const closes = dates.registrationCloses;
  const format = formatTile(t, s.divisions);
  const roster = teams ? rosterTile(s.divisions, closes, day) : null;
  const rows = keyDateRows(dates);
  const nextRow = nextKeyDate(rows, now);
  const hostName = t.hostName || "The host";
  const latest = news.posts.slice(0, 3);
  const who = mixedEntry(t)
    ? "Players sign up, and teams can reserve a spot."
    : takesPlayers(t)
      ? "Players sign up and are drafted onto teams."
      : t.visibility === "inviteOnly"
        ? "Teams the host invites."
        : "Teams apply; the host accepts them.";

  return (
    <div className="stack reg-dash">
      {strips.map((e) => (
        <TeamEntryStrip key={e.id} s={s} e={e} replyBy={(iso) => dayTime(new Date(iso))} />
      ))}
      <div className="dash-layout">
        <div className="dash-main">
          <Card title="About" label="About this event">
            {t.description && <p className="hosted-description">{t.description}</p>}
            <p className="muted small">{who}</p>
            {t.kind === "league" && t.season && (
              <p className="muted small">
                {t.season.weeks} weeks{t.season.playoffTeams ? `, then playoffs for the top ${t.season.playoffTeams}` : ""}.
              </p>
            )}
          </Card>

          <section className="dash-stats" aria-label="Key details">
            {first && <StatTile label="First game" value={t.firstGameAt ? dayTime(first) : day(first)} sub={t.firstGameAt ? undefined : "Start time to come"} />}
            {format && <StatTile label={format.label} value={format.value} sub={format.sub} />}
            {closes && <StatTile label="Registration closes" value={closes.getTime() <= now ? "Closed" : day(closes)} sub={closes.getTime() <= now ? undefined : time(closes)} />}
            {roster && <StatTile label={roster.label} value={roster.value} sub={roster.sub} />}
          </section>

          {s.divisions.length > 0 && (
            <Card title="Divisions" action={teams ? { label: "See all teams", onClick: onTeams } : undefined}>
              {teams && !s.entriesLoaded ? (
                <Loading label="Loading divisions…" />
              ) : (
                <ul className="dash-divisions">
                  {s.divisions.map((d) => {
                    const fill = fillOf(d, s.entries);
                    const name = divisionLabel(d);
                    return (
                      <li key={d.id} className="dash-division">
                        <b>{name}</b>
                        {teams ? (
                          <div>
                            <FillBar accepted={fill.accepted} capacity={fill.capacity} label={name} />
                            {fill.waitlist > 0 && <span className="dash-caption">{fill.waitlist} on the waitlist</span>}
                          </div>
                        ) : (
                          <span className="dash-caption">
                            Up to {d.maxTeams} teams, rosters of {effectiveMinRoster(d)}+
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}

          {news.error ? (
            <Card title="Latest from the host" action={{ label: "All news", onClick: onNews }}>
              <ErrorNote>{news.error}</ErrorNote>
            </Card>
          ) : !news.loaded ? (
            <Card title="Latest from the host">
              <Loading label="Loading news…" />
            </Card>
          ) : latest.length > 0 ? (
            <Card title="Latest from the host" action={{ label: "All news", onClick: onNews }}>
              <div className="dash-posts">
                {latest.map((p) => (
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
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <aside className="dash-aside" aria-label="At a glance">
          {checklists.map((e) => {
            const d = s.divisions.find((x) => x.id === e.divisionId);
            const c = checklistOf(e, d ?? { minRoster: null });
            const team = s.myAdminTeams.find((m) => m.id === e.id);
            const names = e.captainIds.map((id) => team?.memberNames?.[id] ?? "a member").join(", ");
            return (
              <ChecklistCard
                key={e.id}
                title={`${e.teamName}'s checklist`}
                items={[
                  { label: "Roster named", state: c.rosterReady ? "done" : "current", detail: c.rosterReady ? `${c.rosterCount} players` : `${c.rosterCount} of ${c.rosterMin} players` },
                  { label: "Captains", state: c.captains > 0 ? "done" : "current", detail: names || "Name your captains" },
                ]}
              >
                <ActionButton action={{ label: c.rosterReady ? "Edit roster" : "Name your roster", href: enterHref(s.id, e.id) }} variant={c.rosterReady ? "secondary" : "primary"} />
              </ChecklistCard>
            );
          })}

          {rows.length > 0 && (
            <KeyDatesTimeline
              dates={rows.map((r) => ({
                label: r.label,
                when: r.at ? dayTime(r.at) : (r.note ?? ""),
                note: r.at ? r.note : undefined,
                next: r.kind === nextRow,
                past: !!r.at && r.at.getTime() <= now,
              }))}
            />
          )}

          {t.location && <DirectionsRow location={t.location} directionsHref={directionsUrl(t.location)} />}

          {t.director?.name && <DirectorCard s={s} />}
        </aside>
      </div>
    </div>
  );
}
