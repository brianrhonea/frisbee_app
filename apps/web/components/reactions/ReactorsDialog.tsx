"use client";
import { type Reactor, type ReactorPage, type ReactionSummary, type ReactionType, reactionEmoji, reactionLabel, reactionTypes } from "@stall10/shared";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { footerTimeoutMs } from "@/lib/footerTimeout";
import { offlineRetryText, useOnline } from "@/lib/online";
import { Dialog } from "../Dialog";
import { useAuth } from "../AuthProvider";
import { Avatar } from "../Avatar";
import { Button } from "../ui/Button";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import "./reactions.css";

type Tab = "all" | ReactionType;

interface Column {
  reactors: Reactor[];
  next: string | null;
  loading: boolean;
  error: string | null;
  /** The first page has been asked for. */
  asked: boolean;
}
const blank: Column = { reactors: [], next: null, loading: false, error: null, asked: false };

/**
 * Who reacted (`GET …/reactions?type=&after=`, newest first, 50 a page): an
 * "All" tab, then a tab for each reaction that has people, "Show more"
 * under a full page. Each person links to their profile. [path] is the item's
 * API path ("/v1/posts/abc", "/v1/teams/t/posts/p/comments/c"); [summary]
 * says which tabs there are and how many people each has.
 */
export function ReactorsDialog({ path, summary, onClose }: { path: string; summary: ReactionSummary; onClose: () => void }) {
  const { user } = useAuth();
  const online = useOnline();
  const [tab, setTab] = useState<Tab>("all");
  const [columns, setColumns] = useState<Partial<Record<Tab, Column>>>({});
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  const types = reactionTypes.filter((t) => (summary.counts[t] ?? 0) > 0);
  const col = columns[tab] ?? blank;

  const load = useCallback(
    async (which: Tab, after?: string | null) => {
      if (!user) return;
      setColumns((all) => ({ ...all, [which]: { ...(all[which] ?? blank), asked: true, loading: true, error: null } }));
      const qs = new URLSearchParams();
      if (which !== "all") qs.set("type", which);
      if (after) qs.set("after", after);
      try {
        const page = await callApi<ReactorPage>(user, `${path}/reactions${qs.size ? `?${qs}` : ""}`, { timeoutMs: footerTimeoutMs });
        setColumns((all) => {
          const prev = all[which] ?? blank;
          // A page asked twice (a double click) adds each person once.
          const have = new Set((after ? prev.reactors : []).map((r) => r.uid));
          const added = page.reactors.filter((r) => !have.has(r.uid));
          return { ...all, [which]: { reactors: after ? [...prev.reactors, ...added] : added, next: page.next ?? null, loading: false, error: null, asked: true } };
        });
      } catch (e) {
        setColumns((all) => ({ ...all, [which]: { ...(all[which] ?? blank), loading: false, error: problem(e, "Couldn't load who reacted. Try again."), asked: true } }));
      }
    },
    [user, path],
  );

  // Each tab reads its first page when it is first opened.
  useEffect(() => {
    if (!columnsRef.current[tab]?.asked) void load(tab);
  }, [tab, load]);

  const panel = `reactors-panel`;
  return (
    <Dialog label="Who reacted" onClose={onClose} className="card reactors-dialog" dismissOnBackdrop>
      <div className="reactors-head">
        <h2 className="card-title">Who reacted</h2>
        <Button onClick={onClose} aria-label="Close who reacted">
          Close
        </Button>
      </div>
      <SegmentedTabs
        variant="underline"
        label="Reactions"
        value={tab}
        onChange={(t) => setTab(t as Tab)}
        items={[
          { id: "all", label: (
            <>
              <span aria-hidden="true">All {summary.total}</span>
              <span className="sr-only">All reactions, {summary.total}</span>
            </>
          ) },
          ...types.map((t) => ({
            id: t,
            label: (
              <>
                <span aria-hidden="true">{reactionEmoji[t]}</span> {summary.counts[t]}
                <span className="sr-only"> {reactionLabel[t]}</span>
              </>
            ),
          })),
        ]}
        tabId={(t) => `reactors-tab-${t}`}
        panelId={() => panel}
      />
      <div id={panel} role="tabpanel" aria-labelledby={`reactors-tab-${tab}`}>
        {col.reactors.length > 0 && (
          <ul className="reactors-list">
            {col.reactors.map((r) => (
              <li key={r.uid}>
                <Link className="reactors-person" href={`/players/${encodeURIComponent(r.uid)}`} onClick={onClose}>
                  <Avatar name={r.name?.trim() || "Someone"} url={r.photoUrl} size={36} />
                  <span className="name">{r.name?.trim() || "Someone"}</span>
                </Link>
                <span className="reactors-type" role="img" aria-label={reactionLabel[r.type]}>
                  {reactionEmoji[r.type]}
                </span>
              </li>
            ))}
          </ul>
        )}
        {col.loading && col.reactors.length === 0 && <LoadingState label="Loading…" />}
        {col.error && (
          <ErrorState onRetry={() => void load(tab, col.reactors.length > 0 ? col.next : null)}>{online ? col.error : offlineRetryText}</ErrorState>
        )}
        {col.asked && !col.loading && !col.error && col.reactors.length === 0 && <EmptyState quiet>No reactions yet.</EmptyState>}
        {col.next && !col.error && (
          <div className="pager">
            <Button loading={col.loading} onClick={() => void load(tab, col.next)}>
              Show more
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
