// The ticks in a member's own message bubble, in direct and group conversations.

/** sent: the server has it. delivered: everyone else's app has it. read: everyone else has read it. */
export type DeliveryState = "sent" | "delivered" | "read";
export type TickState = "sending" | DeliveryState;

const rank: DeliveryState[] = ["sent", "delivered", "read"];
const reaches = (at: string | undefined, sent: number) => Date.parse(at ?? "") >= sent;

/** How many of [others] have a read time at or after [createdAt]. */
export function readCount(readAt: Record<string, string> | undefined, others: string[], createdAt: string | null | undefined): number {
  const sent = createdAt ? Date.parse(createdAt) : Number.NaN;
  return others.filter((u) => reaches(readAt?.[u], sent)).length;
}

/** What the conversation's times say about a message, whatever any setting. */
export function deliveryState(
  conv: { readAt?: Record<string, string>; deliveredAt?: Record<string, string> },
  others: string[],
  createdAt: string | null | undefined,
): DeliveryState {
  const sent = createdAt ? Date.parse(createdAt) : Number.NaN;
  if (others.length === 0 || Number.isNaN(sent)) return "sent";
  if (others.every((u) => reaches(conv.readAt?.[u], sent))) return "read";
  return others.every((u) => reaches(conv.deliveredAt?.[u], sent) || reaches(conv.readAt?.[u], sent)) ? "delivered" : "sent";
}

/** The furthest each message has been seen to get, so a stale snapshot never takes a tick back. */
const reached = new Map<string, number>();

/**
 * The state to draw for the message [key]: the furthest [state] so far, held
 * at "delivered" unless [readsShown] (read receipts apply to it).
 */
export function shownState(key: string, state: DeliveryState, readsShown: boolean): DeliveryState {
  const furthest = Math.max(reached.get(key) ?? 0, rank.indexOf(state));
  reached.set(key, furthest);
  return rank[readsShown ? furthest : Math.min(furthest, 1)];
}
