"use client";
import { type FollowPerson, type FollowRelation, type FollowResult, followKey, followListSearchMax, followListSearchMin } from "@stall10/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { type FollowListKind, followListHref } from "@/lib/followList";
import { useOnline } from "@/lib/online";
import { useAuth } from "../AuthProvider";
import { Dialog } from "../Dialog";
import { useFollowCounts } from "../ProfileStats";
import { Button } from "../ui/Button";
import { useConfirm } from "../ui/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { FollowRow } from "./FollowRow";
import { useFollowPage } from "./useFollowPage";
import "./follows.css";

const searchDelayMs = 400;

export interface FollowListDialogProps {
  uid: string;
  kind: FollowListKind;
  name: string;
  username?: string | null;
  isMe: boolean;
  /** The profile is private (changes what removing a follower means). */
  isPrivate: boolean;
  /** Blocked either way: nothing to read or count, only the way back. */
  blocked?: boolean;
  onClose: () => void;
}

/**
 * A player's Followers or Following over their profile: a dialog on wide screens, the whole screen on a
 * phone. The server decides who may read it (403 for a private profile the member doesn't follow).
 */
export function FollowListDialog({ uid, kind, name, username, isMe, isPrivate, blocked = false, onClose }: FollowListDialogProps) {
  const counts = useFollowCounts(uid, !blocked);
  const title = isMe ? "Your followers" : name;
  const tab = (to: FollowListKind, label: string) => (
    <Link
      href={followListHref(uid, to, isMe)}
      // Between the two lists back still returns to the profile; your own Following is another page.
      replace={!(isMe && to === "following")}
      scroll={false}
      aria-current={kind === to ? "page" : undefined}
    >
      {label}
    </Link>
  );
  return (
    <Dialog label={isMe ? "Your followers" : `${name}, ${kind}`} onClose={onClose} dialogClassName="follow-dialog" className="follow-box" dismissOnBackdrop>
      <header className="follow-head">
        <button type="button" className="follow-nav follow-back" aria-label="Back" onClick={onClose}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div className="follow-title">
          <h2>{title}</h2>
          {!isMe && username && <p>@{username}</p>}
        </div>
        <button type="button" className="follow-nav follow-close" aria-label="Close" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      {blocked ? (
        <div className="follow-body">
          <Unavailable onClose={onClose} />
        </div>
      ) : (
        <>
          <nav className="follow-tabs" aria-label="Followers and following">
            {tab("followers", `${counts.followers} ${counts.followers === 1 ? "Follower" : "Followers"}`)}
            {tab("following", `${counts.following} Following`)}
          </nav>
          {/* Keyed: each list starts with its own search and rows. */}
          <FollowList key={`${uid}/${kind}`} uid={uid} kind={kind} name={name} isMe={isMe} isPrivate={isPrivate} onClose={onClose} />
        </>
      )}
    </Dialog>
  );
}

/** A block either way, or a server without the lists: say so, with the way back. */
function Unavailable({ onClose }: { onClose: () => void }) {
  return (
    <EmptyState action={<Button onClick={onClose}>Back to profile</Button>}>This list isn&apos;t available.</EmptyState>
  );
}

/** The most one search answers (follow-lists.md). */
const searchCap = 50;

function FollowList({ uid, kind, name, isMe, isPrivate, onClose }: { uid: string; kind: FollowListKind; name: string; isMe: boolean; isPrivate: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const askConfirm = useConfirm();
  const online = useOnline();
  const own = isMe && kind === "followers";
  const first = name.split(" ")[0] || name;

  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const trimmed = text.trim();
    // Too short to search: the whole list again, at once.
    if (trimmed.length < followListSearchMin) return setQ("");
    const timer = setTimeout(() => setQ(trimmed), searchDelayMs);
    return () => clearTimeout(timer);
  }, [text]);

  // The whole list stays while searching, so clearing the search shows it again without reading it.
  const whole = useFollowPage(user, uid, kind, "");
  const search = useFollowPage(q ? user : null, uid, kind, q);
  const list = q ? search : whole;

  // What the member changed here, over what the server answered.
  const [relations, setRelations] = useState<Record<string, FollowRelation>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<string | null>(null);
  const busy = useRef(new Set<string>());
  const searchBox = useRef<HTMLInputElement>(null);

  // Back online: read again what didn't arrive.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && list.error) list.retry();
    wasOnline.current = online;
  });

  const relationOf = (p: FollowPerson) => relations[p.uid] ?? p.relation;
  const set = (id: string, to: FollowRelation) => setRelations((r) => ({ ...r, [id]: to }));
  const nameOf = (p: FollowPerson) => p.name || p.username || "Player";

  /** Shows the change at once; [undo] and a line saying so when the server refuses it. */
  async function act(p: FollowPerson, apply: () => void, undo: () => void, send: () => Promise<void>, failure: string) {
    if (busy.current.has(p.uid)) return;
    busy.current.add(p.uid);
    setFailed(null);
    apply();
    try {
      await send();
    } catch (e) {
      undo();
      setFailed(`${failure} ${problem(e, "Try again.")}`);
    } finally {
      busy.current.delete(p.uid);
    }
  }

  function follow(p: FollowPerson) {
    if (!user) return;
    const before = relationOf(p);
    void act(
      p,
      () => set(p.uid, p.private ? "requested" : "following"),
      () => set(p.uid, before),
      async () => {
        const r = await callApi<FollowResult>(user, "/v1/follows", { method: "PUT", body: { type: "user", targetId: p.uid } });
        set(p.uid, r.status);
      },
      `Couldn't follow ${nameOf(p)}.`,
    );
  }

  async function unfollow(p: FollowPerson) {
    if (!user || busy.current.has(p.uid)) return;
    const ok = await askConfirm({
      title: `Unfollow ${nameOf(p)}?`,
      message: p.private ? "Their profile is private, so you'd have to ask to follow again." : "You won't see their posts on Home.",
      confirmLabel: "Unfollow",
    });
    if (!ok) return;
    void act(
      p,
      () => set(p.uid, "none"),
      () => set(p.uid, "following"),
      () => callApi(user, `/v1/follows/${encodeURIComponent(followKey("user", p.uid))}`, { method: "DELETE" }),
      `Couldn't unfollow ${nameOf(p)}.`,
    );
  }

  function cancelRequest(p: FollowPerson) {
    if (!user) return;
    void act(
      p,
      () => set(p.uid, "none"),
      () => set(p.uid, "requested"),
      () => callApi(user, `/v1/follows/requests/${encodeURIComponent(p.uid)}`, { method: "DELETE" }),
      `Couldn't cancel your request to ${nameOf(p)}.`,
    );
  }

  async function remove(p: FollowPerson) {
    if (!user || busy.current.has(p.uid)) return;
    const ok = await askConfirm({
      title: `Remove ${nameOf(p)}?`,
      message: `They'll stop following you. ${isPrivate ? "To follow you again they'd have to ask." : "They can follow you again."}`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    void act(
      p,
      () => {
        setRemoved((r) => new Set(r).add(p.uid));
        // The row (and the button that had the keyboard) is gone.
        setTimeout(() => searchBox.current?.focus({ preventScroll: true }), 0);
      },
      () =>
        setRemoved((r) => {
          const next = new Set(r);
          next.delete(p.uid);
          return next;
        }),
      () => callApi(user, `/v1/me/followers/${encodeURIComponent(p.uid)}`, { method: "DELETE" }),
      `Couldn't remove ${nameOf(p)}.`,
    );
  }

  const page = list.page;
  const mutual = (page?.mutual ?? []).filter((p) => !removed.has(p.uid));
  const people = (page?.people ?? []).filter((p) => !removed.has(p.uid));
  const mutualCount = Math.max(0, (page?.mutualCount ?? 0) - ((page?.mutual.length ?? 0) - mutual.length));
  // Only one group has no headings.
  const grouped = mutual.length > 0 && (people.length > 0 || !!page?.next);
  const [mutualTitle, restTitle] = own
    ? ["You follow each other", "You don't follow them yet"]
    : [kind === "followers" ? "People you follow" : "You both follow", "Everyone else"];

  const rows = (items: FollowPerson[], isMutual: boolean) => (
    <ul className="follow-group">
      {items.map((p) => (
        <FollowRow
          key={p.uid}
          person={p}
          relation={relationOf(p)}
          // In a search there are no groups: the server's relation says which you follow.
          remove={own ? (isMutual || (q && p.relation === "following") ? "button" : "menu") : undefined}
          onFollow={() => follow(p)}
          onUnfollow={() => void unfollow(p)}
          onCancelRequest={() => cancelRequest(p)}
          onRemove={() => void remove(p)}
        />
      ))}
    </ul>
  );

  let content;
  if (list.error?.code === "permission_denied") {
    content = (
      <EmptyState title="This profile is private">
        {first}&apos;s followers and following are only shown to people they approve.
      </EmptyState>
    );
  } else if (list.error && !online) {
    content = <ErrorState title="You're offline" onRetry={list.retry}>Check your connection and try again.</ErrorState>;
  } else if (list.error?.status === 404) {
    content = <Unavailable onClose={onClose} />;
  } else if (list.error) {
    content = <ErrorState onRetry={list.retry}>{list.error.message}</ErrorState>;
  } else if (!page) {
    content = <LoadingState label={q ? "Searching…" : "Loading…"} />;
  } else if (mutual.length === 0 && people.length === 0 && !page.next) {
    content = (
      <EmptyState title={q ? "No matches" : kind === "followers" ? "No followers yet" : "Not following any people yet"}>
        {q
          ? `No one matches “${q}”.`
          : isMe
            ? "People who follow you show here."
            : kind === "followers"
              ? `${first} has no followers to show yet.`
              : `${first} has no one to show here yet.`}
      </EmptyState>
    );
  } else {
    content = (
      <>
        {mutual.length > 0 && (
          <section aria-label={grouped ? mutualTitle : undefined}>
            {grouped && (
              <h3 className="follow-section">
                <span>{mutualTitle}</span> <span>{mutualCount}</span>
              </h3>
            )}
            {rows(mutual, true)}
          </section>
        )}
        {people.length > 0 && (
          <section aria-label={grouped ? restTitle : undefined}>
            {grouped && (
              <h3 className="follow-section">
                <span>{restTitle}</span>
                {/* The API doesn't count this group, so only once every page is in. */}
                {own && !page.next && <> <span>{people.length}</span></>}
              </h3>
            )}
            {rows(people, false)}
          </section>
        )}
        {list.moreError && (
          <p className="follow-failed" role="alert">
            Couldn&apos;t load more. {list.moreError.message}
          </p>
        )}
        {q && page.people.length >= searchCap && <p className="muted small">Showing the first {searchCap}. Type more to narrow it.</p>}
        {page.next && (
          <Button className="follow-more" loading={list.loadingMore} onClick={list.loadMore}>
            Show more
          </Button>
        )}
      </>
    );
  }

  return (
    <div className="follow-body">
      <input
        ref={searchBox}
        className="follow-search"
        type="search"
        aria-label={own ? "Search your followers" : "Search"}
        placeholder={own ? "Search your followers" : "Search"}
        maxLength={followListSearchMax}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {/* In the dialog: the page's banner and notices are behind it. */}
      {!online && !list.error && (
        <p className="follow-offline" role="status">
          You&apos;re offline. Changes won&apos;t be saved until you&apos;re back.
        </p>
      )}
      {failed && (
        <p className="follow-failed" role="alert">
          {failed}
        </p>
      )}
      {content}
    </div>
  );
}
