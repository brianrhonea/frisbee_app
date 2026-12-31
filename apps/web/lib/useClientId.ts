"use client";
import { useRef } from "react";
import { newId } from "./upload";

/**
 * A client-made id for one thing a form creates (the API's optional `id`, `^[A-Za-z0-9]{1,40}$`). It is made
 * once per mount and reused by every try (a double-click, a retry after a slow or lost answer), so the server
 * can tell a replay from a new thing. Call [reset] after a confirmed success when the form stays open for
 * another item (a chat, a comment), so the next item gets its own id.
 */
export function useClientId(): { current: string; reset: () => void } {
  const ref = useRef<string | null>(null);
  const handle = useRef({
    get current() {
      ref.current ??= newId();
      return ref.current;
    },
    reset() {
      ref.current = null;
    },
  });
  return handle.current;
}
