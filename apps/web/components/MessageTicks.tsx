import { useState } from "react";
import type { TickState } from "@/lib/messageStatus";
import { prefersReducedMotion } from "@/lib/motion";
import { LocalTime } from "./LocalTime";
import { SendingClock } from "./outgoing";

const labels = { sent: "Sent", delivered: "Delivered", read: "Read" } as const;

/**
 * A clock while sending, then one tick (sent), two (delivered) and two in
 * blue (read). Never announced as it changes (the thread is a live region).
 */
export function MessageTicks({ state }: { state: TickState }) {
  const two = state === "delivered" || state === "read";
  // The second tick animates in only when it arrives while on screen.
  const [mountedShort] = useState(!two);
  if (state === "sending") return <SendingClock />;
  const arriving = mountedShort && !prefersReducedMotion();
  return (
    <span className={`msg-status is-${state}`} role="img" aria-label={labels[state]} title={labels[state]} aria-live="off">
      <svg className="msg-ticks" width={17} height={11} viewBox="0 0 17 11" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={two ? "M1 6l3 3 6.5-7.5" : "M6 6l3 3 6.5-7.5"} />
        {two && <path className={arriving ? "tick-second" : undefined} d="M7.5 8.5l.5.5 7.5-7.5" />}
      </svg>
    </span>
  );
}

/** The tiny time in a message's bubble, with the ticks on the member's own. */
export function MessageStamp({ iso, state }: { iso?: string; state?: TickState | null }) {
  return (
    <span className="message-stamp">
      <LocalTime iso={iso} style="time" />
      {state && <MessageTicks state={state} />}
    </span>
  );
}
