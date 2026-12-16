// `GET /v1/me/suggested` (docs/specifications/contracts/reactions-and-home-feed.md
// section 3.5): popular public posts from people and teams the member doesn't follow,
// for the single Home feed to mix in. Candidates are the last 7 days' public player
// posts and public team posts; each is scored (suggestedScore: reactions, comments and
// reposts over age) and the best 30 that pass every exclusion are returned, best first.
// Not personalised beyond follows: no location or division matching.
import {
  type PublicPost,
  type PublicTeamPost,
  summarizeReactions,
  type SuggestedItem,
  type SuggestedPage,
  suggestedMax,
  suggestedScore,
  suggestedWindowDays,
  type PublicImage,
} from "@stall10/shared";
import type { AdultVisibility } from "../account/adult_visibility.js";
import type { Caller } from "../auth.js";
import { postView, teamPostView } from "../browse/model.js";
import type { Data, Doc } from "../browse/repository.js";
import { hostFields, isDraftedLeagueTeam, isPrivateHost, isYouthHost, draftedLeagueTeamName } from "../browse/visibility.js";
import { BlockLookup } from "../moderation/block_lookup.js";
import type { DocStore } from "../store.js";
import { TtlCache } from "../ttl_cache.js";

/** Candidates read of each kind. */
export const candidateLimit = 300;
/** Candidates checked against the profiles and teams at a time (every check is a batched read). */
const chunkSize = 60;
/** How long one member's suggestions are reused, and for how many members (contract section 8b). */
export const suggestedCacheMs = 60_000;
const suggestedCacheMax = 500;

/** A public team post found by the collection-group query, with the team it is in. */
export interface TeamPostDoc extends Doc {
  teamId: string;
}

/** The queries a store can't do (ordered, filtered, collection-group). Firestore: me/suggested_repository.ts. */
export interface SuggestedQueries {
  /** Player posts with `private == false` created at or after [since] ms, newest first. */
  recentPosts(since: number, limit: number): Promise<Doc[]>;
  /** Team posts with `public == true` created at or after [since] ms, newest first (collection group). */
  recentTeamPosts(since: number, limit: number): Promise<TeamPostDoc[]>;
  /** Who, and which teams and tournaments (follow keys), [uid] follows. */
  follows(uid: string): Promise<{ users: string[]; teams: string[]; tournaments: string[] }>;
  /** Ids of the teams [uid] is a member of. */
  memberTeams(uid: string): Promise<string[]>;
}

const p = {
  profile: (uid: string) => `profiles/${uid}`,
  limits: (uid: string) => `limits/${uid}`,
  listing: (teamId: string) => `teamDirectory/${teamId}`,
  team: (teamId: string) => `teams/${teamId}`,
};

const ms = (v: unknown): number | null => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const listLength = (v: unknown) => (Array.isArray(v) ? v.length : 0);

/** Everyone who reacted to a post: its `reactionCount`, else its by-type totals. */
function reactionCountOf(d: Data): number {
  if (typeof d.reactionCount === "number") return count(d.reactionCount);
  if (d.reactionCounts && typeof d.reactionCounts === "object") return summarizeReactions(d.reactionCounts).total;
  return 0;
}

/** The team of the event a player post shares, if it shares one of a team's. */
function sharedEventTeam(d: Data): string | undefined {
  const e = d.event;
  const t = e && typeof e === "object" ? (e as Data).teamId : undefined;
  return typeof t === "string" && t ? t : undefined;
}

interface Candidate {
  kind: "user" | "team";
  doc: Doc;
  teamId?: string;
  score: number;
  createdAt: number;
}

export class SuggestedService {
  private readonly cache: TtlCache<SuggestedPage>;

  constructor(
    private readonly store: DocStore,
    private readonly queries: SuggestedQueries,
    private readonly adults: AdultVisibility | undefined,
    private readonly imageUrl: (path: string) => string,
    private readonly now: () => number = Date.now,
    private readonly blocks: BlockLookup = new BlockLookup(store, undefined, undefined, now),
  ) {
    this.cache = new TtlCache(suggestedCacheMs, suggestedCacheMax, now);
  }

  /**
   * The member's suggestions, reused for a minute: each call reads up to 600 candidates and a batch of
   * profiles, teams and reactions, and the Home feed asks on every refresh. A failure isn't kept.
   */
  suggested(caller: Caller): Promise<SuggestedPage> {
    return this.cache.get(caller.uid, () => this.build(caller));
  }

  private async build(caller: Caller): Promise<SuggestedPage> {
    const uid = caller.uid;
    const now = this.now();
    const since = now - suggestedWindowDays * 86_400_000;
    const [posts, teamPosts, follows, memberTeams] = await Promise.all([
      this.queries.recentPosts(since, candidateLimit),
      this.queries.recentTeamPosts(since, candidateLimit),
      this.queries.follows(uid),
      this.queries.memberTeams(uid),
    ]);
    const followedUsers = new Set(follows.users);
    const followedTournaments = new Set(follows.tournaments);
    const ownTeams = new Set([...follows.teams, ...memberTeams]);

    const score = (d: Data, createdAt: number) =>
      suggestedScore({
        reactionCount: reactionCountOf(d),
        commentCount: count(d.commentCount),
        repostCount: listLength(d.repostedBy),
        hoursOld: (now - createdAt) / 3_600_000,
      });

    // The exclusions that need no reads.
    const ranked: Candidate[] = [];
    const consider = (kind: "user" | "team", doc: Doc, teamId?: string) => {
      const d = doc.data;
      const createdAt = ms(d.createdAt);
      if (createdAt === null || createdAt < since) return;
      const author = typeof d.authorId === "string" ? d.authorId : "";
      if (author === uid) return; // their own
      if (author && followedUsers.has(author)) return;
      if (d.kind === "score" || d.kind === "repost" || (d.repostOf && typeof d.repostOf === "object")) return;
      if (d.private === true) return; // a private post (moderation deletes content, so there is no hidden state)
      if (kind === "team" && d.public !== true) return;
      const tournament = typeof d.tournamentKey === "string" ? d.tournamentKey : "";
      if (tournament && followedTournaments.has(tournament)) return; // already in their feed
      if (kind === "team" && teamId && ownTeams.has(teamId)) return;
      const s = score(d, createdAt);
      if (!(s > 0)) return; // no engagement yet
      ranked.push({ kind, doc, teamId, score: s, createdAt });
    };
    for (const d of posts) consider("user", d);
    for (const d of teamPosts) consider("team", d, d.teamId);
    ranked.sort((a, b) => b.score - a.score || b.createdAt - a.createdAt || a.doc.id.localeCompare(b.doc.id));

    // The rest, in rank order a chunk at a time, until there are enough.
    const items: SuggestedItem[] = [];
    for (let i = 0; i < ranked.length && items.length < suggestedMax; i += chunkSize) {
      const kept = await this.passing(uid, ranked.slice(i, i + chunkSize), now, new Set(memberTeams));
      for (const c of kept) {
        if (items.length < suggestedMax) items.push(c);
      }
    }
    return { items };
  }

  /** [chunk] without what the author, the team or the member's own reactions rule out, as items, in order. */
  private async passing(uid: string, chunk: Candidate[], now: number, memberOf: Set<string>): Promise<SuggestedItem[]> {
    const authors = [...new Set(chunk.flatMap((c) => (typeof c.doc.data.authorId === "string" && c.doc.data.authorId ? [c.doc.data.authorId] : [])))];
    // A team post's team, and the team of an event a player post shares (it carries the event's location).
    const hostOf = (c: Candidate): string | undefined => (c.kind === "team" ? c.teamId : sharedEventTeam(c.doc.data));
    const teamIds = [...new Set(chunk.flatMap((c) => hostOf(c) ?? []))];
    const reactionPath = (c: Candidate) => (c.kind === "team" ? `${p.team(c.teamId!)}/posts/${c.doc.id}/reactions/${uid}` : `posts/${c.doc.id}/reactions/${uid}`);
    const [profiles, limits, listings, teams, reacted] = await Promise.all([
      this.store.getAll(authors.map(p.profile)),
      this.store.getAll(authors.map(p.limits), ["suspended", "mutedUntil"]),
      this.store.getAll(teamIds.map(p.listing)),
      this.store.getAll(teamIds.map(p.team), [...hostFields, "deletingAt"]),
      this.store.getAll(chunk.map(reactionPath), ["uid"]),
    ]);
    const byAuthor = new Map(authors.map((a, i) => [a, { profile: profiles[i] ?? null, limits: limits[i] ?? null }]));
    const host = new Map(teamIds.map((t, i) => [t, { listing: listings[i] ?? null, team: teams[i] ?? null }]));
    // Blocked either way: one lookup per author (cached for a minute), not a capped list of every block.
    // Not a confirmed adult (no `ageOk`, so also every under 18, and any doubt: report mode, no claim lookup,
    // a failed lookup) and deleted accounts (no profile) are left out: suggestions fail closed.
    const [blocked, unconfirmed] = await Promise.all([
      this.blocks.among(uid, authors),
      this.adults ? this.adults.notConfirmed(authors) : Promise.resolve(new Set(authors)),
    ]);

    const out: SuggestedItem[] = [];
    chunk.forEach((c, i) => {
      const d = c.doc.data;
      if (reacted[i]) return;
      const author = typeof d.authorId === "string" ? d.authorId : "";
      if (author) {
        if (blocked.has(author) || unconfirmed.has(author)) return;
        const a = byAuthor.get(author);
        if (!a?.profile || a.profile.private === true) return; // deleted, or a private profile
        const lim = a.limits;
        if (lim?.suspended === true) return;
        if (lim?.mutedUntil instanceof Date && lim.mutedUntil.getTime() > now) return;
      }
      if (c.kind === "user") {
        // A shared team event is held to the same host checks as a team's own posts (youth, private, drafted league).
        const eventTeam = sharedEventTeam(d);
        // Members of that team already see its events, so the checks are for everyone else.
        if (eventTeam && !memberOf.has(eventTeam)) {
          const eh = host.get(eventTeam);
          if (!eh?.listing || !eh.team || eh.team.deletingAt) return;
          if (isPrivateHost(eh.listing, eh.team) || isYouthHost(eh.listing, eh.team) || isDraftedLeagueTeam(eventTeam)) return;
        }
        out.push({ kind: "user", post: this.userPost(c.doc) });
        return;
      }
      const h = host.get(c.teamId!);
      const listing = h?.listing ?? null;
      const team = h?.team ?? null;
      if (!listing || !team || team.deletingAt) return;
      if (isPrivateHost(listing, team) || isYouthHost(listing, team) || isDraftedLeagueTeam(c.teamId!)) return;
      out.push({
        kind: "team",
        teamId: c.teamId!,
        teamName: isDraftedLeagueTeam(c.teamId!) ? draftedLeagueTeamName : String(listing.name ?? ""),
        post: this.teamPost(c.doc),
      });
    });
    return out;
  }

  private images(raw: unknown): PublicImage[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    return raw.flatMap((i) => {
      const path = (i as Data | null)?.path;
      return typeof path === "string" && path ? [{ ...(i as Data), path, url: this.imageUrl(path) } as PublicImage] : [];
    });
  }

  private userPost(d: Doc): PublicPost {
    const view = postView(d.data);
    return { ...view, id: d.id, images: this.images(view.images) } as PublicPost;
  }

  private teamPost(d: Doc): PublicTeamPost {
    const view = teamPostView(d.data);
    // As the team's public page: never by uid.
    delete view.public;
    delete view.authorId;
    return { ...view, id: d.id, images: this.images(view.images) } as PublicTeamPost;
  }
}
