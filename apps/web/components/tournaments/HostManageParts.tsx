"use client";
// Pieces the host's Manage tab shares between its registration and live views (tournament-dashboard H1, H2): the
// actions that are the existing ones (Post an update is the News tab's composer, Message all captains is the
// existing Captains' channel), and the copy-to-clipboard of the registration link. The page decides who sees Manage
// (its existing `manager` check); the API checks every write again.
import { tournamentChatPaths, tournamentFollowKey } from "@stall10/shared";
import { useRef, useState } from "react";
import { manageLabels } from "@/lib/hostManage";
import { NewsComposer } from "./TournamentNews";
import { useOpenChat } from "./TournamentChats";
import { canOn, type TournamentState } from "./useTournament";

/** The Manage tab's row of actions (wraps; the post form takes a row of its own when it opens). */
export function ActionRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="dash-actions" role="group" aria-label="Actions">
      {children}
    </div>
  );
}

/** Post an update: the News tab's composer (public on the host's page, tagged with the event), for who may post there (manageTeam on the host) once the event is published. */
export function PostUpdate({ s }: { s: TournamentState }) {
  const t = s.t;
  if (!t || t.status === "draft" || !canOn(s.host, s.uid, "manageTeam")) return null;
  return <NewsComposer compact hostId={t.hostId} tournamentKey={tournamentFollowKey(t.hostId, s.id)} hostName={t.hostName ?? "The host"} />;
}

/** Message all captains: opens the existing Captains' channel (where every entered team's captains and the organizers talk). Null for a draft or without a user. */
export function useMessageCaptains(s: TournamentState) {
  const { busy, error, open } = useOpenChat(s.user ?? null);
  const available = !!s.user && !!s.t && s.t.status !== "draft";
  return { available, busy, error, messageAll: () => void open(tournamentChatPaths.captains(encodeURIComponent(s.id))) };
}

/** Copies [text] to the clipboard (navigator.clipboard, else a selected hidden field and execCommand); false when neither works. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fall through to the older way (an insecure page, or the permission was refused).
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

/** A copy-link control: the button's state and the status line to show ("Link copied", or why not), cleared after a few seconds. */
export function useCopyLink(url: string) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  async function copy() {
    const ok = await copyText(url);
    setMessage(ok ? manageLabels.copied : manageLabels.copyFailed);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 4000);
  }
  return { message, copy };
}
