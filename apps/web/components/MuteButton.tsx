"use client";
import { mutedConversationKey, mutedRoomKey } from "@stall10/shared";
import { useState } from "react";
import { useNotify } from "./ui/ConfirmDialog";
import { callApi } from "@/lib/client";
import { useLiveDoc } from "@/lib/live";
import { useAuth } from "./AuthProvider";
import { NavIcon } from "./NavIcons";

type Target = { teamId: string; roomId: string } | { conversationId: string };

/** Mutes or unmutes notifications from one team chat room or conversation: a bell, or a slashed bell on a tint while muted. */
export function MuteButton({ target }: { target: Target }) {
  const { user } = useAuth();
  const notify = useNotify();
  const prefs = useLiveDoc<{ mutedRooms?: string[] }>(user ? `users/${user.uid}/settings/notifications` : null);
  const [busy, setBusy] = useState(false);
  if (!user || prefs.data === undefined) return null;
  const me = user;
  const key = "conversationId" in target ? mutedConversationKey(target.conversationId) : mutedRoomKey(target.teamId, target.roomId);
  const muted = (prefs.data?.mutedRooms ?? []).includes(key);

  async function toggle() {
    setBusy(true);
    try {
      await callApi(me, "/v1/me/notification-settings/mute", { method: "PUT", body: { ...target, muted: !muted } });
    } catch {
      notify("Couldn't change that. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const label = muted ? "Unmute notifications" : "Mute notifications";
  return (
    <button
      type="button"
      className={`mute-btn${muted ? " on" : ""}`}
      disabled={busy}
      aria-pressed={muted}
      aria-label={label}
      title={muted ? "Muted. Unmute notifications" : label}
      onClick={() => void toggle()}
    >
      <NavIcon name={muted ? "bellOff" : "bellLine"} size={22} />
    </button>
  );
}
