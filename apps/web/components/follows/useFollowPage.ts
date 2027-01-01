"use client";
import type { FollowListPage, FollowPerson } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { ApiError, callApi } from "@/lib/client";
import type { FollowListKind } from "@/lib/followList";

export interface FollowPageState {
  /** The pages read so far as one; undefined until the first arrives. */
  page?: FollowListPage;
  /** Why the first page failed. */
  error?: ApiError;
  loadingMore: boolean;
  /** Why the last "Show more" failed. */
  moreError?: ApiError;
  retry: () => void;
  loadMore: () => void;
}

const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("Something went wrong. Try again.", 0));

/** Nobody already shown, on either side or in an earlier page, is added again. */
export function appendPeople(page: FollowListPage, more: FollowPerson[]): FollowPerson[] {
  const seen = new Set([...page.mutual, ...page.people].map((p) => p.uid));
  return [...page.people, ...more.filter((p) => !seen.has(p.uid) && seen.add(p.uid))];
}

/**
 * One follow list (or one search of it, when [q] is set), a page at a time. Answers for a list or search
 * no longer asked for are ignored. Pass null for [user] to read nothing.
 */
export function useFollowPage(user: User | null | undefined, uid: string, kind: FollowListKind, q: string): FollowPageState {
  const [attempt, setAttempt] = useState(0);
  const key = user ? `${user.uid}|${uid}|${kind}|${q}|${attempt}` : "";
  const [state, setState] = useState<{ key: string; page?: FollowListPage; error?: ApiError; loadingMore?: boolean; moreError?: ApiError }>({ key: "" });
  const current = useRef(key);
  current.current = key;
  const reading = useRef("");

  const path = (after?: string) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (after) query.set("after", after);
    const s = query.toString();
    return `/v1/players/${encodeURIComponent(uid)}/${kind}${s ? `?${s}` : ""}`;
  };

  useEffect(() => {
    if (!user) return;
    let live = true;
    setState({ key });
    callApi<FollowListPage>(user, path()).then(
      (page) => live && setState({ key, page }),
      (e) => live && setState({ key, error: asApiError(e) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- [key] stands for the member, list, search and attempt.
  }, [key]);

  const now = state.key === key ? state : { key };
  function loadMore() {
    const after = now.page?.next;
    if (!user || !after || reading.current === `${key}|${after}`) return;
    reading.current = `${key}|${after}`;
    setState((s) => ({ ...s, loadingMore: true, moreError: undefined }));
    callApi<FollowListPage>(user, path(after)).then(
      (more) => {
        reading.current = "";
        if (current.current !== key) return;
        // An empty page is the end, whatever cursor it names.
        setState((s) => (s.page ? { key, page: { ...s.page, people: appendPeople(s.page, more.people), next: more.people.length ? more.next : null } } : s));
      },
      (e) => {
        reading.current = "";
        if (current.current === key) setState((s) => ({ ...s, loadingMore: false, moreError: asApiError(e) }));
      },
    );
  }

  return {
    page: now.page,
    error: now.error,
    loadingMore: now.loadingMore === true,
    moreError: now.moreError,
    retry: () => setAttempt((n) => n + 1),
    loadMore,
  };
}
