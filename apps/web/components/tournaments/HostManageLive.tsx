"use client";
// The host's Manage tab while the event is live (H2): added in its own commit.
import type { TournamentState } from "./useTournament";

export function HostManageLive(_props: { s: TournamentState; now: number; onTab: (tab: "teams" | "schedule" | "news") => void }) {
  return null;
}
