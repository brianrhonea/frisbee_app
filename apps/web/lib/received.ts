"use client";
// Tells the API this browser has a conversation's newest message
// (POST /v1/conversations/:id/received), which is the sender's "Delivered".
// Only while the tab is visible, once per newest message, a moment after it
// arrives so a burst is one call. A failure is silent; the next change to
// the conversations tries again.
import { useEffect, useSyncExternalStore } from "react";
import { type Conversation, ms } from "@/components/conversations";
import { callApi } from "./client";
import { firebaseAuth } from "./firebase";

export const receivedDelayMs = 500;

/** Per member and conversation: the newest message time reported or about to be. */
const reported = new Map<string, number>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** The newest message's time when [uid]'s receipt for it is still owed, else null. */
export function receiptOwed(c: Conversation & { id?: string }, uid: string): number | null {
  // Only one-to-one chats show "Delivered".
  if (c.kind === "group" || c.kind === "tournament" || c.id?.startsWith("g-")) return null;
  const last = ms(c.lastMessageAt);
  if (Number.isNaN(last) || !c.lastSenderId || c.lastSenderId === uid) return null;
  // A request waiting on them (or one they turned down) tells the sender nothing.
  if (c.requestedOf === uid && c.status !== "accepted") return null;
  return ms(c.deliveredAt?.[uid]) >= last ? null : last;
}

const visible = () => typeof document !== "undefined" && document.visibilityState === "visible";

function onVisibility(listener: () => void): () => void {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

function report(uid: string, id: string, last: number) {
  const key = `${uid}/${id}`;
  if ((reported.get(key) ?? 0) >= last) return;
  reported.set(key, last);
  clearTimeout(timers.get(key));
  const forget = () => {
    if (reported.get(key) === last) reported.delete(key);
  };
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      const user = firebaseAuth()?.currentUser;
      if (!user || user.uid !== uid || !visible()) return forget();
      void callApi(user, `/v1/conversations/${encodeURIComponent(id)}/received`, { method: "POST" }).catch(forget);
    }, receivedDelayMs),
  );
}

/** Reports what [uid]'s listened-to [conversations] have brought to this tab. */
export function useReceived(uid: string | null | undefined, conversations: (Conversation & { id: string })[] | null | undefined) {
  const shown = useSyncExternalStore(onVisibility, visible, () => false);
  useEffect(() => {
    if (!uid || !shown) return;
    for (const c of conversations ?? []) {
      const last = receiptOwed(c, uid);
      if (last !== null) report(uid, c.id, last);
    }
  }, [uid, shown, conversations]);
}
