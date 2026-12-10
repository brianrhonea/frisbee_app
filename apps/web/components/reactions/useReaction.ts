"use client";
import { emptyReactions, type ReactionResult, type ReactionState, type ReactionSummary, type ReactionType } from "@stall10/shared";
import { useCallback, useRef, useState } from "react";
import { ApiError, problem } from "@/lib/client";
import { footerTimeoutMs } from "@/lib/footerTimeout";
import { optimistic, summaryKey } from "@/lib/reactions";

/**
 * One item's reaction, optimistic: [set] shows the change at once, sends it
 * ([send]: PUT or DELETE …/reaction, `null` removes) and goes back to the
 * last confirmed state when the API refuses. Calls to the same item go one
 * after another, so a quick second pick is never lost and the last one wins.
 * [load] takes the caller's state from the API; [syncLive] takes the totals
 * from a live page (someone else reacted), unless a change of ours is on its way.
 */
export function useReaction(send: (next: ReactionType | null) => Promise<ReactionResult>, initial: ReactionSummary = emptyReactions) {
  const [mine, setMine] = useState<ReactionType | null>(null);
  const [summary, setSummary] = useState<ReactionSummary>(initial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = useRef<ReactionState>({ myReaction: null, reactions: initial });
  const shown = useRef<ReactionState>(confirmed.current);
  const pending = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const sendRef = useRef(send);
  sendRef.current = send;

  const show = useCallback((s: ReactionState) => {
    shown.current = s;
    setMine(s.myReaction);
    setSummary(s.reactions);
  }, []);

  const load = useCallback(
    (s: ReactionState) => {
      confirmed.current = s;
      if (pending.current === 0) show(s);
      setReady(true);
    },
    [show],
  );

  const syncLive = useCallback(
    (live: ReactionSummary) => {
      if (pending.current > 0) return;
      if (summaryKey(live) === summaryKey(shown.current.reactions)) return;
      confirmed.current = { ...confirmed.current, reactions: live };
      show({ myReaction: shown.current.myReaction, reactions: live });
    },
    [show],
  );

  const set = useCallback(
    (next: ReactionType | null) => {
      const cur = shown.current;
      if (next === cur.myReaction) return;
      setError(null);
      show({ myReaction: next, reactions: optimistic(cur.reactions, cur.myReaction, next) });
      pending.current += 1;
      chain.current = chain.current.then(async () => {
        try {
          const r = await withinTime(sendRef.current(next));
          confirmed.current = { myReaction: r.reaction, reactions: { counts: r.counts, total: r.total, top: r.top } };
          if (pending.current === 1) show(confirmed.current);
        } catch (e) {
          setError(problem(e, "Couldn't save your reaction. Try again."));
          // Changes queued after this one were made on top of it: the last answer, or this rollback, decides.
          if (pending.current === 1) show(confirmed.current);
        } finally {
          pending.current -= 1;
        }
      });
    },
    [show],
  );

  return { mine, summary, ready, error, set, load, syncLive };
}

/** [call]'s answer, or a `timeout` error after [footerTimeoutMs]: a hung API must not hold the queue (callApi's own bound aborts the request itself). */
function withinTime<T>(call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError("Hylite took too long to answer. Check your connection and try again.", 0, "timeout")), footerTimeoutMs);
  });
  return Promise.race([call, expired]).finally(() => clearTimeout(timer));
}
