"use client";
// The one action under the event info, on every tab, for viewers and organizers alike (tournament-dashboard
// A). shared primaryAction() decides it (through the W0 adapter); this maps each answer onto the flow that
// already does the work: the enter page (EnterTeam, which also answers an invite), the reserve-a-spot form,
// the Players tab's signup form, or Log in with a way back. It shows no fee.
import { type OtherAction, type PrimaryAction, takesPlayers } from "@stall10/shared";
import { useAuth } from "@/components/AuthProvider";
import { primaryActionOf } from "@/lib/tournamentDashboard";
import { useMySignup } from "../drafts/data";
import { PrimaryActionBar, type PrimaryActionState } from "./dashboard/PrimaryActionBar";
import type { ActionSpec } from "./dashboard/ActionButton";
import { useNow } from "./useLiveScores";
import type { TournamentState } from "./useTournament";

/** Entering a team, or answering an invite for [teamId], is the enter page (EnterTeam). */
export const enterHref = (tournamentId: string, teamId?: string) =>
  `/tournaments/${encodeURIComponent(tournamentId)}/enter${teamId ? `?team=${encodeURIComponent(teamId)}` : ""}`;

export const applyLabel = "Apply with a team";
export const reserveLabel = "Reserve a spot";
export const signUpLabel = "Sign up to play";
export const respondLabel = "Respond to invite";
export const logInLabel = "Log in to apply";

export interface HeaderActionProps {
  s: TournamentState;
  /** Open the reserve-a-spot form (it shows under the bar, whatever tab is open). */
  onReserve: () => void;
  /** Open the signup form (the Players tab). */
  onSignUp: () => void;
}

/** Where Log in returns to: the page being read (visitors carry it as visitorNext). */
const returnTo = (s: TournamentState) => s.visitorNext ?? `/tournaments/${encodeURIComponent(s.id)}`;

/** The shared action for the page's state. [signup] is the viewer's own player signup status, or null. */
export function headerActionOf(s: TournamentState, signup: string | null, now: Date): PrimaryAction | null {
  if (!s.t) return null;
  return primaryActionOf(
    { t: s.t, divisions: s.divisions, entries: s.entries, myAdminTeams: s.myAdminTeams, myTeams: s.myTeams },
    { signedIn: !s.visitor && !!s.user, signup, now },
  );
}

/** The team whose invite the header answers (so Your teams doesn't repeat its Respond button), or null. */
export function respondTeamOf(s: TournamentState): string | null {
  const a = s.visitor ? null : headerActionOf(s, null, new Date());
  return a?.kind === "respond" ? a.teamId : null;
}

/** [open] options the bar offers besides its main one, as its secondary actions. */
function others(s: TournamentState, list: OtherAction[], h: Pick<HeaderActionProps, "onReserve" | "onSignUp">): ActionSpec[] {
  return list.map((o) =>
    o === "apply"
      ? { label: applyLabel, href: enterHref(s.id) }
      : o === "reserve"
        ? { label: reserveLabel, onClick: h.onReserve }
        : { label: signUpLabel, onClick: h.onSignUp },
  );
}

/** The bar's props for [a] (exported for the tests that check each state). */
export function barFor(s: TournamentState, a: PrimaryAction, h: Pick<HeaderActionProps, "onReserve" | "onSignUp">) {
  const secondaries = others(s, a.others, h);
  const state: PrimaryActionState = a.kind;
  switch (a.kind) {
    case "logIn":
      return { state, action: { label: logInLabel, href: `/sign-in?next=${encodeURIComponent(returnTo(s))}` }, secondaries };
    case "respond":
      return { state, action: { label: respondLabel, href: enterHref(s.id, a.teamId) }, caption: `${a.teamName} is invited.`, secondaries };
    case "apply":
      return { state, action: { label: applyLabel, href: enterHref(s.id) }, secondaries };
    case "notEligible":
      return { state, action: { label: applyLabel, disabled: true }, reasons: a.reasons, secondaries };
    case "reserve":
      return { state, action: { label: reserveLabel, onClick: h.onReserve }, secondaries };
    case "signUp":
      return { state, action: { label: signUpLabel, onClick: h.onSignUp }, secondaries };
    case "none":
      return { state, secondaries };
  }
}

export function HeaderAction({ s, onReserve, onSignUp }: HeaderActionProps) {
  const { user } = useAuth();
  const now = useNow();
  const t = s.t;
  const signedIn = !s.visitor && !!user;
  // The viewer's own player signup, read only for a signed-in member of an event that takes players.
  const signup = useMySignup(s.id, signedIn && t && takesPlayers(t) ? user!.uid : null);
  if (!t) return null;
  // Nothing until what the answer rests on is in, so Apply doesn't flash for someone already entered.
  const waiting = !s.visitor && (!s.entriesLoaded || (signedIn && takesPlayers(t) && signup.data === undefined && !signup.error));
  if (waiting) return null;
  const status = signup.data?.status ?? null;
  const a = headerActionOf(s, status, new Date(now));
  if (!a) return null;
  return <PrimaryActionBar {...barFor(s, a, { onReserve, onSignUp })} />;
}
