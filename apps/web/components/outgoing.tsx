"use client";
// The member's own chat messages that aren't in a thread's live list yet, for
// conversations (Messages.tsx) and team rooms (TeamChat.tsx): shown in the
// list at once under the id they'll keep, sent by the outbox (sendMessage),
// and marked while sending, waiting or failed.
import { type ReactNode, useEffect } from "react";
import { useOnline } from "@/lib/online";
import { discardOutbox, forgetSent, type MessageKind, retryOutbox, useThreadOutbox, type WebOutboxJob } from "@/lib/outbox";
import { prefersReducedMotion } from "@/lib/motion";
import { removeUpload } from "@/lib/upload";
import { useAuth } from "./AuthProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import "./outgoing.css";

/** What a queued message shows in a thread. */
interface OutgoingFields {
  id: string;
  authorId?: string;
  authorName?: string;
  text?: string;
  createdAt?: string;
  replyTo?: { authorName?: string; text?: string };
}

/** One line of a thread: a message, or one of the member's own still in the outbox ([job]). */
export type ThreadRow<M> = { m: M & OutgoingFields; job: WebOutboxJob | undefined };

/**
 * [shown] (the thread's messages) and then the member's own not in [live]
 * yet, as one list keyed by id, so a pending row becomes the real one in
 * place. [scrollTo] changes whenever a newer line arrives.
 */
export function useOutgoing<M>(
  kind: MessageKind,
  target: string,
  { live, shown, me, myName }: { live: { id: string }[] | undefined; shown: (M & OutgoingFields)[]; me: string; myName: string | undefined },
) {
  const outbox = useThreadOutbox(kind, target);
  const there = new Set((live ?? []).map((m) => m.id));
  const pending = outbox.filter((j) => !there.has(j.id));
  useEffect(() => {
    if (outbox.length && live) forgetSent(live.map((m) => m.id));
  });
  const rows: ThreadRow<M>[] = [
    ...shown.map((m) => ({ m, job: undefined })),
    ...pending.map((job) => ({
      job,
      m: {
        id: job.id,
        authorId: me,
        authorName: myName,
        text: (job.body.text as string | undefined) ?? job.preview,
        createdAt: job.createdAt,
        replyTo: job.replyTo ?? undefined,
      } as M & OutgoingFields,
    })),
  ];
  const newestPending = pending.filter((j) => j.state !== "failed").at(-1)?.id;
  const newest = shown.at(-1)?.id;
  return { rows, scrollTo: newest || newestPending ? `${newest ?? ""}|${newestPending ?? ""}` : undefined };
}

/** A message just sent slides up, once (not one seen again on coming back, and not under reduced motion). */
export function outgoingClass(job: WebOutboxJob): string {
  const justSent = Date.now() - Date.parse(job.createdAt) < 1000 && !prefersReducedMotion();
  return `${justSent ? " message-sent-in" : ""}${job.state === "failed" ? " message-failed" : ""}`;
}

/** The files a queued message carries. */
export function PendingFiles({ job }: { job: WebOutboxJob }) {
  if (job.files === 0) return null;
  return <p className="muted small">📎 {job.fileNames?.join(", ") || (job.files === 1 ? "1 attachment" : `${job.files} attachments`)}</p>;
}

/** A failed message's words and files, with the red "!" beside them that tries again. */
export function FailedContent({ job, children }: { job: WebOutboxJob; children: ReactNode }) {
  return (
    <div className="send-failed-row">
      <button type="button" className="send-failed-btn" aria-label="Failed to send. Try again" title="Try again" onClick={() => void retryOutbox(job.id)}>
        <span className="send-failed-mark" aria-hidden="true">
          !
        </span>
      </button>
      <div className="send-failed-content">{children}</div>
    </div>
  );
}

/** A clock while the message is on its way. */
export function SendingClock() {
  return (
    <span className="msg-status is-sending send-clock" role="img" aria-label="Sending" title="Sending" aria-live="off">
      <svg width={11} height={11} viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="5.5" cy="5.5" r="4.5" />
        <path d="M5.5 3v2.7l1.8 1" />
      </svg>
    </span>
  );
}

/** Under a queued message: "Waiting to send", or why it failed and Delete. */
export function OutgoingState({ job }: { job: WebOutboxJob }) {
  const online = useOnline();
  const askConfirm = useConfirm();
  const { user } = useAuth();
  if (job.state !== "failed") {
    return !job.accepted && (!job.fresh || !online) ? <p className="muted small send-waiting">Waiting to send</p> : null;
  }
  // A message that never went: it, and the files stored for it.
  async function remove() {
    if (!user || !(await askConfirm({ message: "Delete this message?", confirmLabel: "Delete", destructive: true }))) return;
    await discardOutbox(job.id);
    for (const id of (job.body.uploadIds as string[] | undefined) ?? []) void removeUpload(user, id);
  }
  return (
    <p className="small send-failed">
      <b>Failed to send</b> {job.error && <span className="muted">{job.error}</span>}{" "}
      <button type="button" className="text-btn send-failed-delete" onClick={() => void remove()}>
        Delete
      </button>
    </p>
  );
}
