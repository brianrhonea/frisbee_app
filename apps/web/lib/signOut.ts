"use client";
// The one way every Log out and Sign out button signs out (owner, 2026-12-31):
// with messages or anything else still waiting to send, it asks first, and
// deletes them if the member says so. With nothing waiting it just signs out.
// A session that ends by itself doesn't come through here, so the queue stays.
import { signOut } from "firebase/auth";
import { useCallback, useRef } from "react";
import { type ConfirmOptions, useConfirm } from "@/components/ui/ConfirmDialog";
import { firebaseAuth } from "./firebase";
import { purgeOutbox, unsentOutbox } from "./outbox";

/** The question, worded as the app's: "messages" only when that is all there is. */
export function unsentQuestion({ messages, total }: { messages: number; total: number }): ConfirmOptions {
  const what = messages === total ? "message" : "item";
  return {
    title: `Sign out and delete unsent ${what}s?`,
    message: `You have ${total} unsent ${what}${total === 1 ? ". It" : "s. They"}'ll be deleted from this device.`,
    cancelLabel: "Stay signed in",
    confirmLabel: "Sign out and delete",
    destructive: true,
  };
}

export function useSignOut(): () => Promise<void> {
  const askConfirm = useConfirm();
  const busy = useRef(false);
  return useCallback(async () => {
    const auth = firebaseAuth();
    if (!auth || busy.current) return;
    busy.current = true;
    try {
      const member = auth.currentUser?.uid;
      if (!member) return await signOut(auth);
      const unsent = await unsentOutbox(member).catch(() => ({ messages: 0, total: 0 }));
      if (unsent.total === 0) return await signOut(auth);
      if (!(await askConfirm(unsentQuestion(unsent)))) return;
      // Someone else signed in (another tab) while the question was up: leave them be.
      if (auth.currentUser && auth.currentUser.uid !== member) return;
      // Sign out even if the clean-up fails: what's left of theirs is never sent (purgeOutbox).
      try {
        await purgeOutbox(member);
      } finally {
        await signOut(auth);
      }
      // Anything queued between the two.
      await purgeOutbox(member);
    } finally {
      busy.current = false;
    }
  }, [askConfirm]);
}
