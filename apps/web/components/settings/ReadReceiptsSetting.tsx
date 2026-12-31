"use client";
import { useEffect, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useLiveDoc } from "@/lib/live";
import { useAuth } from "../AuthProvider";
import { ErrorNote } from "@/components/StatusViews";

/** The receipts settings on users/{uid}. */
interface ReceiptsDoc {
  readReceipts?: boolean;
  receiptsOff?: Record<string, boolean>;
}

/**
 * One receipts switch, read from users/{uid} and saved through the API at
 * [path]. [on] is what's saved; [wanted] is what a switch shows, ahead of
 * the save and back again if it fails.
 */
function useReceiptsSwitch(read: (mine: ReceiptsDoc) => boolean, path: string) {
  const { user } = useAuth();
  const doc = useLiveDoc<ReceiptsDoc>(user ? `users/${user.uid}` : null);
  const [asked, setAsked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loaded = !!user && doc.data !== undefined;
  const on = read(doc.data ?? {});
  // Saved: follow the stored value again.
  useEffect(() => {
    if (loaded && !busy && asked === on) setAsked(null);
  }, [loaded, busy, asked, on]);
  async function set(next: boolean) {
    if (!user) return;
    setAsked(next);
    setBusy(true);
    setError("");
    try {
      await callApi(user, path, { method: "PUT", body: { on: next } });
    } catch (e) {
      setAsked(null);
      setError(problem(e, "Couldn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return { loaded, on, wanted: asked ?? on, busy, error, set };
}

/** The account's read receipts setting (on unless turned off), for every chat. */
export function useReadReceipts() {
  return useReceiptsSwitch((mine) => mine.readReceipts !== false, "/v1/me/read-receipts");
}

/** This direct conversation's own setting (on unless turned off); the account's wins when off. */
export function useChatReceipts(conversationId: string) {
  return useReceiptsSwitch((mine) => mine.receiptsOff?.[conversationId] !== true, `/v1/conversations/${encodeURIComponent(conversationId)}/read-receipts`);
}

/** Whether others see "Seen" when the member has read their messages. */
export function ReadReceiptsSetting() {
  const { loaded, on, busy, error, set } = useReadReceipts();
  if (!loaded) return null;
  return (
    <div className="card">
      <label className="switch-row">
        <span>
          <b>Read receipts</b>
          <small className="muted">
            Let people see when you&apos;ve read their messages. With it off you don&apos;t see when they&apos;ve read yours either. Group chats always show them.
          </small>
        </span>
        <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => void set(e.target.checked)} />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
