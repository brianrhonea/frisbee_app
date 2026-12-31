"use client";
// Home's one feed (the app's HomeScreen, tabs gone: owner 2026-12-09) and the
// new-member checklist it shows while empty.
import { interleaveSuggested, type Placed, type SuggestedItem, suggestedFeedKey, teamFeedKey, userFeedKey } from "@stall10/shared";
import Link from "next/link";
import { PostCard } from "@/components/PostCard";
import { TeamPostCard } from "@/components/team/TeamPostCard";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { offlineRetryText, useOnline } from "@/lib/online";
import { memberViewer } from "../team/TeamContext";
import { useMyTeams } from "../useMyTeams";
import { StartOrJoinButton } from "./StartOrJoin";
import { FeedPager } from "./useInfiniteFeed";
import { type UserPages, useForYou } from "./useForYou";
import "./home_feed.css";

type Feed = ReturnType<typeof useForYou>;
type FeedItem = Feed["items"][number];

/** The key a post goes by in the mixed feed (shared with the app), so a suggested post that is also in the feed shows once. */
const itemKey = (item: FeedItem) => (item.kind === "user" ? userFeedKey(item.post.id) : teamFeedKey(item.teamId, item.post.id));

/** A feed post: a player's, or a team's under its name. */
function FeedPost({ item, manages }: { item: FeedItem; manages: (teamId: string) => boolean }) {
  if (item.kind === "user") return <PostCard post={item.post} commentsIn="sheet" />;
  return (
    <TeamPostCard post={item.post} teamName={item.teamName} teamId={item.teamId} teamHref={`/teams/${encodeURIComponent(item.teamId)}`} showAudience={item.member} commentsSheet={item.member} moderator={item.member && manages(item.teamId)} />
  );
}

/** A suggested post, under its label: popular in the community, from someone the member doesn't follow. */
function SuggestedPost({ item }: { item: SuggestedItem }) {
  return (
    <div className="feed-suggested">
      <p className="feed-suggested-label">
        <b>Suggested</b> · Popular in the community
      </p>
      {item.kind === "user" ? (
        <PostCard post={item.post} commentsIn="sheet" />
      ) : (
        <TeamPostCard post={item.post} teamName={item.teamName} teamId={item.teamId} teamHref={`/teams/${encodeURIComponent(item.teamId)}`} showAudience={false} />
      )}
    </div>
  );
}

/** One suggested post after every few of the feed's own, the rest once the feed has ended (shared interleaveSuggested). */
function mixed(feed: Feed, suggested: SuggestedItem[]): Placed<FeedItem, SuggestedItem>[] {
  return interleaveSuggested(feed.items, suggested, { main: itemKey, suggested: suggestedFeedKey }, { mainEnded: feed.loaded && !feed.hasMore && !feed.loadingMore });
}

/** The feed's posts, newest first, with suggestions mixed in, ending in the pager. */
function FeedList({ feed, suggested, busy, error, manages }: { feed: Feed; suggested: SuggestedItem[]; busy: boolean; error: boolean; manages: (teamId: string) => boolean }) {
  return (
    <>
      <div className="stack">
        {mixed(feed, suggested).map((p) =>
          p.suggested ? <SuggestedPost key={`s:${suggestedFeedKey(p.item)}`} item={p.item} /> : <FeedPost key={p.item.id} item={p.item} manages={manages} />,
        )}
      </div>
      <FeedPager hasMore={feed.hasMore} busy={feed.loadingMore || busy} error={error} count={feed.items.length} loadMore={feed.loadMore} />
      {/* The end of the feed: everyone's posts are one step on, as this feed is only what the member follows. */}
      {!feed.hasMore && (
        <p className="feed-end">
          <Link href="/community">See more from the community</Link>
        </p>
      )}
    </>
  );
}

const loading = <LoadingState label="Loading posts…" />;

export function ForYouFeed({
  uid,
  users,
  needsUsername,
  suggested = [],
}: {
  uid: string;
  users: UserPages & { busy: boolean; error: boolean };
  /** Popular posts to mix in (useSuggested); none when there are none or the read failed. */
  suggested?: SuggestedItem[];
  /** The member hasn't picked a username yet (Home shows that step above). */
  needsUsername: boolean;
}) {
  const online = useOnline();
  const teams = useMyTeams(uid);
  const feed = useForYou(uid, teams.data ?? (teams.error ? [] : undefined), users);

  if (feed.items.length > 0) {
    return (
      <>
        {/* No team yet (as the app's For you): the checklist covers it on an empty feed. */}
        {teams.data?.length === 0 && <JoinCard />}
        <FeedList
          feed={feed}
          suggested={suggested}
          busy={users.busy}
          error={users.error}
          // The team docs the feed already listens to say who manages which (the same rule as the team page's manageTeam).
          manages={(id) => {
            const t = teams.data?.find((x) => x.id === id);
            return !!t && memberViewer(t, uid).can("manageTeam");
          }}
        />
      </>
    );
  }
  if (!feed.loaded || users.busy) return loading;
  if (users.error) return <ErrorState onRetry={() => void users.loadMore()}>{online ? "Couldn't load posts." : offlineRetryText}</ErrorState>;
  const steps = onboardingSteps({ needsUsername, onTeam: (teams.data ?? []).length > 0, followsAnything: feed.followsAnything });
  const note = steps.some((s) => !s.done) ? (
    <GetStarted steps={steps} />
  ) : (
    <div className="card">
      <p className="muted small">
        No posts yet. News you follow shows up here.{" "}
        <Link href="/community">See what the community is posting</Link> or <Link href="/explore">find people and teams to follow</Link>.
      </p>
    </div>
  );
  // An empty feed still shows what is popular, under the note.
  const extras = mixed(feed, suggested);
  return (
    <>
      {note}
      {extras.length > 0 && (
        <div className="stack">
          {extras.map((p) => (p.suggested ? <SuggestedPost key={`s:${suggestedFeedKey(p.item)}`} item={p.item} /> : null))}
        </div>
      )}
    </>
  );
}

/** No team yet: join with a code, find a group, or start one (the app's _JoinCard). */
function JoinCard() {
  return (
    <div className="card promo-card join-card">
      <small>No team yet</small>
      <b>Join your team.</b>
      <p>Get the schedule, playbook and stats your team shares. Ask a coach for the invite code, find a pickup community, or start your own.</p>
      <div className="join-card-actions">
        <StartOrJoinButton className="btn btn-primary btn-small" join>
          Join with code
        </StartOrJoinButton>
        <Link className="btn btn-small" href="/explore?only=groups">
          Find a group
        </Link>
        <Link className="btn btn-small" href="/teams/new">
          Create team
        </Link>
      </div>
    </div>
  );
}

export interface OnboardingStep {
  id: "username" | "join" | "find" | "follow";
  label: string;
  done: boolean;
}

/**
 * The new-member checklist's steps (the app's onboardingSteps, same order
 * and rules): a username; joining or creating a team and finding one are
 * done once they're on any team (by code, by finding it or by creating it);
 * following once they follow anything.
 */
export function onboardingSteps({ needsUsername, onTeam, followsAnything }: { needsUsername: boolean; onTeam: boolean; followsAnything: boolean }): OnboardingStep[] {
  return [
    { id: "username", label: "Pick a username", done: !needsUsername },
    { id: "join", label: "Join or create a team", done: onTeam },
    { id: "find", label: "Find a team or community near you", done: onTeam },
    { id: "follow", label: "Follow people", done: followsAnything },
  ];
}

/** "Get started": the checklist on an empty For you feed. */
function GetStarted({ steps }: { steps: OnboardingStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const action = (s: OnboardingStep) => {
    if (s.done) return null;
    switch (s.id) {
      case "username":
        return (
          <a className="btn btn-small" href="#username">
            Pick one
          </a>
        );
      case "join":
        return (
          <StartOrJoinButton className="btn btn-small">Join or create</StartOrJoinButton>
        );
      case "find":
        return (
          <Link className="btn btn-small" href="/explore?only=teams">
            Find
          </Link>
        );
      case "follow":
        return (
          <Link className="btn btn-small" href="/explore?only=players">
            Find people
          </Link>
        );
    }
  };
  return (
    <section className="card get-started" aria-labelledby="get-started-title">
      <div className="card-head">
        <h2 className="card-title" id="get-started-title">
          Get started
        </h2>
        <span className="muted small">
          {done} of {steps.length} done
        </span>
      </div>
      <p className="muted small">Your feed fills up with news from your teams and the people you follow.</p>
      <ol className="get-started-list">
        {steps.map((s) => (
          <li key={s.id} className={s.done ? "done" : undefined}>
            <span className="get-started-check" aria-hidden="true">
              {s.done ? "✓" : ""}
            </span>
            <span className="get-started-label">
              {s.label}
              {s.done && <span className="sr-only"> (done)</span>}
            </span>
            {action(s)}
          </li>
        ))}
      </ol>
    </section>
  );
}
