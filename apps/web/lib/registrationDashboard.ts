// What the viewer registration dashboard says (tournament-dashboard D1), as plain data: which events and
// viewers get it, its key-detail tiles, key dates and a team's words. Pure (pass `now`); the numbers come from
// the shared selectors through lib/tournamentDashboard.ts. No fee anywhere: payments aren't in the beta. The
// app mirrors these labels, this order and these conditions.
import { type DivisionDoc, type EntryStatus, effectiveMinRoster, formatOf, scoreLabel, tournamentFormatLabels, type TournamentDoc } from "@stall10/shared";
import { type GateTournament, shownStatus } from "./tournamentDashboard";

/** The statuses the registration dashboard is for: before the first game. A live or finished event keeps its page. */
const registrationStages = ["registration", "seeding", "scheduled"] as const;

/** Whether the Overview is the registration dashboard: a viewer (not the host's managers, who have the manage page) of an event before its first game. */
export function showsRegistrationDashboard(t: GateTournament & { status: string }, o: { manager: boolean; now: Date | number }): boolean {
  if (o.manager) return false;
  return (registrationStages as readonly string[]).includes(shownStatus(t, o.now));
}

/** Where Directions goes: Google Maps' directions to the location text (no map is embedded). */
export const directionsUrl = (location: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location.trim())}`;

export interface Tile {
  label: string;
  value: string;
  sub?: string;
}

/** The Format tile: the format every division plays (else "Varies by division"; a league's follows its season) and how long a game is; null without a division. */
export function formatTile(t: Pick<TournamentDoc, "kind" | "season">, divisions: ReadonlyArray<{ settings?: DivisionDoc["settings"] | null }>): Tile | null {
  // A division whose format this build does not know is left out rather than breaking the page.
  const ds = divisions.filter((d): d is { settings: DivisionDoc["settings"] } => !!d.settings && !!tournamentFormatLabels[formatOf(t, d as { settings: DivisionDoc["settings"] })]);
  if (ds.length === 0) return null;
  const names = new Set(ds.map((d) => tournamentFormatLabels[formatOf(t, d)].label));
  const lengths = new Set(ds.map((d) => scoreLabel(d.settings)));
  const st = ds[0].settings;
  return {
    label: "Format",
    value: names.size === 1 ? [...names][0] : "Varies by division",
    sub: lengths.size === 1 ? (st.scoring === "time" ? `Games ${st.gameMinutes} min, timed` : `Games ${scoreLabel(st)}`) : undefined,
  };
}

/** The Roster tile: the smallest roster a division asks for; null without a division. */
export function rosterTile(divisions: ReadonlyArray<{ minRoster?: number | null }>, closes: Date | null, fmt: (d: Date) => string): Tile | null {
  if (divisions.length === 0) return null;
  const min = Math.min(...divisions.map((d) => effectiveMinRoster(d)));
  return { label: "Roster", value: `At least ${min} players`, sub: closes ? `Named by ${fmt(closes)}` : undefined };
}

export interface KeyDateRow {
  kind: "closes" | "schedule" | "firstGame";
  label: string;
  /** The date, when there is one (the schedule row has none: it says Posted or Not posted yet). */
  at: Date | null;
  note?: string;
}

/** The Key dates card's rows, in order: registration closes, schedule posted, first game (goes live). Empty without a deadline and a first game. */
export function keyDateRows(k: { registrationCloses: Date | null; schedulePosted: boolean; firstGame: Date | null }): KeyDateRow[] {
  if (!k.registrationCloses && !k.firstGame) return [];
  return [
    ...(k.registrationCloses ? [{ kind: "closes" as const, label: "Registration closes", at: k.registrationCloses, note: "Rosters due" }] : []),
    { kind: "schedule" as const, label: "Schedule posted", at: null, note: k.schedulePosted ? "Posted" : "Not posted yet" },
    ...(k.firstGame ? [{ kind: "firstGame" as const, label: "First game · goes live", at: k.firstGame }] : []),
  ];
}

/** The id of the first dated row still ahead of [now] (marked "next"), or null. */
export function nextKeyDate(rows: readonly KeyDateRow[], now: Date | number): KeyDateRow["kind"] | null {
  const t = typeof now === "number" ? now : now.getTime();
  return rows.find((r) => r.at && r.at.getTime() > t)?.kind ?? null;
}

/** What a team's pill says on the strip (the words of its entry status). */
export function teamStatusText(status: EntryStatus | string): string {
  switch (status) {
    case "applied":
      return "Applied · waiting for the host";
    case "accepted":
      return "Accepted";
    case "waitlisted":
      return "Waitlist";
    case "invited":
      return "Invited";
    default:
      return status;
  }
}

/** The entry statuses that show a team strip and checklist: a team that is in, or waiting. (An invite shows its strip and Respond only.) */
export const activeEntryStatuses = ["applied", "accepted", "waitlisted"] as const;
