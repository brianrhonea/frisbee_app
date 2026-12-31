"use client";
import type { SuggestedItem, SuggestedPage } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { callApi } from "@/lib/client";

/**
 * The posts suggested for Home (`GET /v1/me/suggested`: popular public
 * posts from people and teams the member doesn't follow, best first, one
 * batch). They are an extra: when the read fails (or an API older than
 * suggestions answers 404) Home shows its feed alone, with no error. [reload]
 * reads them again (Home clicked again). A late answer for another member or
 * an older read is dropped.
 */
export function useSuggested(user: User): { items: SuggestedItem[]; reload: () => Promise<void> } {
  const [items, setItems] = useState<SuggestedItem[]>([]);
  const seq = useRef(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const page = await callApi<SuggestedPage>(user, "/v1/me/suggested");
      if (live.current && mine === seq.current) setItems(Array.isArray(page?.items) ? page.items : []);
    } catch {
      // Suggestions are optional: keep what is shown (the first read shows none).
    }
  }, [user]);

  useEffect(() => {
    setItems([]);
    void reload();
  }, [reload]);

  return { items, reload };
}
