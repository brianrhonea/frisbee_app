// `GET /v1/players/:uid/followers`, `/following` and `/followed-by`
// (docs/specifications/contracts/follow-lists.md). The Admin SDK skips
// firestore.rules (a member can read only their own follows there), so who may
// see a list is decided here: the same check as the player's page
// (MeService.access) plus the block check, on every call, before any list read.
//
// People blocked either way with the caller, accounts with no profile and
// accounts not confirmed as adults are left out of every answer, and never
// show in a count or a cursor.
import {
  type FollowedBy,
  followedByPostsCap,
  type FollowListPage,
  followListQuerySchema,
  followKey,
  type FollowPerson,
  type FollowRelation,
} from "@stall10/shared";
import type { AdultVisibility } from "../account/adult_visibility.js";
import type { Caller } from "../auth.js";
import { validId as validPath } from "../browse/model.js";
import { ApiError, fromZod } from "../errors.js";
import { isDocId } from "../ids.js";
import { trustedProfilePhoto } from "../media/photo_url.js";
import type { MeRepository } from "../me/repository.js";
import type { MeService } from "../me/service.js";
import type { BlockLookup } from "../moderation/block_lookup.js";
import { text } from "../posts/author.js";
import type { DocQueries } from "../queries.js";
import type { Data, DocStore } from "../store.js";
import { clip } from "../teams/access.js";
import { TtlCache } from "../ttl_cache.js";
import type { FollowerQueries } from "./list_queries.js";

export type FollowList = "followers" | "following";

/** People in a page's `people`. */
export const followPageSize = 50;
/** Most follows one call reads to fill a page, or to search. */
export const followScanMax = 500;
/** Most people a search answers with: type more to narrow it. */
export const followSearchMax = 50;
/** Follows read at a time (each batch is checked with one batched read a kind). */
const followBatch = 100;
/** Faces on a "Followed by" line. */
const followedByShown = 3;
/** How long the ids behind "Followed by" are reused, and for how many viewer and player pairs. */
export const followedByCacheMs = 60_000;
const followedByCacheMax = 1000;
/** Longest name shown, as on a follow. */
const nameMax = 100;

const p = {
  profile: (uid: string) => `profiles/${uid}`,
  follow: (follower: string, followed: string) => `users/${follower}/follows/${followKey("user", followed)}`,
  request: (owner: string, uid: string) => `profiles/${owner}/followRequests/${uid}`,
};

/** An id that can stand in a document path (Firestore refuses `__x__`). */
const validId = (v: unknown): v is string => validPath(v) && isDocId(v);

const noPlayer = () => new ApiError("not_found", "No such player.");

/** Someone who may be shown: a FollowPerson before the caller's relation to them. */
type Card = Omit<FollowPerson, "relation">;

/** One follow read: where to carry on from, and the person on it (null if it isn't a member's follow). */
interface Row {
  at: string;
  uid: string | null;
}

/** Lower case without accents, for search. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const byName = (a: Card, b: Card) => a.name.localeCompare(b.name) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);

export class FollowListService {
  private readonly followedByIds: TtlCache<string[]>;

  constructor(
    private readonly store: DocStore,
    private readonly me: MeService,
    private readonly repo: MeRepository,
    private readonly queries: DocQueries,
    private readonly followers: FollowerQueries,
    private readonly adults: AdultVisibility | undefined,
    private readonly blocks: BlockLookup,
    now: () => number = Date.now,
  ) {
    this.followedByIds = new TtlCache(followedByCacheMs, followedByCacheMax, now);
  }

  /**
   * [rawUid] as a player the caller has no block with, or a 404. An account
   * the adult-only gate hides from browsing keeps its lists to itself.
   */
  private async unblocked(caller: Caller, rawUid: unknown): Promise<string> {
    if (!validId(rawUid)) throw noPlayer();
    const [blocked, hidden] = await Promise.all([
      this.blocks.among(caller.uid, [rawUid]),
      rawUid !== caller.uid && this.adults ? this.adults.hidden([rawUid]) : new Set<string>(),
    ]);
    if (blocked.size > 0 || hidden.size > 0) throw noPlayer();
    return rawUid;
  }

  /** A page of [uid]'s followers or of the people they follow, or one page of a search of them. */
  async list(caller: Caller, rawUid: unknown, kind: FollowList, rawQuery: unknown): Promise<FollowListPage> {
    const uid = await this.unblocked(caller, rawUid);
    const access = await this.me.access(caller.uid, uid);
    if (!access.sees) throw new ApiError("permission_denied", "This profile is private.");

    const parsed = followListQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) throw fromZod(parsed.error);
    const { after, q } = parsed.data;
    if (after !== undefined && !validId(after)) throw new ApiError("invalid_argument", "Invalid cursor.");
    if (q !== undefined) return this.search(caller.uid, uid, kind, q);

    // The people the caller follows are listed apart, in `mutual`, and never again in `people`.
    // Their own Following list is all people they follow, so it has no such group.
    const apart = new Set(access.follows);
    apart.delete(uid);
    if (kind === "following" && uid === caller.uid) apart.clear();

    const [mutual, rest] = await Promise.all([
      after === undefined ? this.mutual(caller.uid, uid, kind, [...apart]) : Promise.resolve([] as Card[]),
      this.page(caller.uid, uid, kind, after ?? null, apart),
    ]);
    const relations = await this.relations(caller.uid, rest.cards.map((c) => c.uid));
    return {
      // Each is from the caller's follows, read for this call.
      mutual: mutual.map((c) => ({ ...c, relation: "following" as const })),
      mutualCount: mutual.length,
      people: rest.cards.map((c) => ({ ...c, relation: relations.get(c.uid)! })),
      next: rest.next,
    };
  }

  /** `GET …/followed-by`: the people the caller follows who follow [uid]. Answered for a private profile too. */
  async followedBy(caller: Caller, rawUid: unknown): Promise<FollowedBy> {
    const uid = await this.unblocked(caller, rawUid);
    const [profile] = await this.store.getAll([p.profile(uid)], ["private"]);
    if (!profile) throw noPlayer();
    if (uid === caller.uid) return { people: [], count: 0, posts: null };
    // Only the ids are reused: who of them may be shown is checked on every call.
    const ids = await this.followedByIds.get(`${caller.uid}/${uid}`, async () => {
      const follows = (await this.repo.followedUsers(caller.uid)).filter((v) => v !== uid && validId(v));
      return this.existing(follows, (v) => p.follow(v, uid));
    });
    const cards = (await this.cards(caller.uid, ids)).sort(byName);
    const shown = cards.slice(0, followedByShown);
    const relations = await this.relations(caller.uid, shown.map((c) => c.uid));
    // Only how many, for the number on a private profile; a public one's are counted by the viewer.
    const posts = profile.private === true ? (await this.queries.ids("posts", followedByPostsCap, { authorId: uid })).length : null;
    return { people: shown.map((c) => ({ ...c, relation: relations.get(c.uid)! })), count: cards.length, posts };
  }

  /** The ones of [ids] whose document at [path] exists (one batched read). */
  private async existing(ids: string[], path: (id: string) => string): Promise<string[]> {
    if (ids.length === 0) return [];
    const found = await this.store.getAll(ids.map(path), ["type"]);
    return ids.filter((_, i) => found[i] != null);
  }

  /** Those of the caller's follows ([candidates]) who are in the list, by name. */
  private async mutual(viewer: string, uid: string, kind: FollowList, candidates: string[]): Promise<Card[]> {
    const path = kind === "followers" ? (v: string) => p.follow(v, uid) : (v: string) => p.follow(uid, v);
    const listed = await this.existing(candidates.filter(validId), path);
    return (await this.cards(viewer, listed)).sort(byName);
  }

  /**
   * Where the list's reads carry on after the person [uid]'s entry: the follower's document
   * path, or the follow's id. It needn't exist, so any uid is just a place in the order.
   */
  private position(uid: string, kind: FollowList, person: string): string {
    return kind === "followers" ? p.follow(person, uid) : followKey("user", person);
  }

  /** Up to [limit] follows of the list after the position [at], in document order. */
  private async rows(uid: string, kind: FollowList, at: string | null, limit: number): Promise<Row[]> {
    if (kind === "followers") {
      const key = followKey("user", uid);
      const paths = await this.followers.followerPaths(key, at, limit);
      return paths.map((path) => {
        const [root, follower, sub, id, ...deeper] = path.split("/");
        const real = root === "users" && sub === "follows" && id === key && deeper.length === 0 && validId(follower) && follower !== uid;
        // Every document read moves the position on, including one that isn't a member's follow.
        return { at: path, uid: real ? follower : null };
      });
    }
    const docs = await this.queries.fields(`users/${uid}/follows`, ["targetId"], limit, { type: "user" }, at ?? undefined);
    return docs.map((d) => {
      const target = d.data.targetId;
      const real = validId(target) && target !== uid && d.id === followKey("user", target);
      return { at: d.id, uid: real ? target : null };
    });
  }

  /** Reads the list after the person [after] in batches, at most [followScanMax] follows, until [enough] says stop. */
  private async scan(
    uid: string,
    kind: FollowList,
    after: string | null,
    take: (uids: string[]) => Promise<void>,
    enough: () => boolean,
  ): Promise<{ exhausted: boolean }> {
    let read = 0;
    let at = after === null ? null : this.position(uid, kind, after);
    while (read < followScanMax && !enough()) {
      const want = Math.min(followBatch, followScanMax - read);
      const rows = await this.rows(uid, kind, at, want);
      read += rows.length;
      await take(rows.flatMap((r) => (r.uid === null ? [] : [r.uid])));
      if (rows.length < want) return { exhausted: true };
      at = rows[rows.length - 1]!.at;
    }
    return { exhausted: false };
  }

  /**
   * One page of everyone else. `next` is the last person shown, set only when
   * there is another person to show or the read limit stopped the search, so it
   * never says anything about someone left out.
   */
  private async page(viewer: string, uid: string, kind: FollowList, after: string | null, apart: ReadonlySet<string>) {
    const shown: Card[] = [];
    const { exhausted } = await this.scan(
      uid,
      kind,
      after,
      async (uids) => {
        shown.push(...(await this.cards(viewer, uids.filter((u) => !apart.has(u)))));
      },
      // One more than a page, to know whether anyone follows it.
      () => shown.length > followPageSize,
    );
    const cards = shown.slice(0, followPageSize);
    const more = shown.length > followPageSize || !exhausted;
    return { cards, next: more && cards.length > 0 ? cards[cards.length - 1]!.uid : null };
  }

  /** The first [followSearchMax] people in the first [followScanMax] follows whose name or username holds [q]. */
  private async search(viewer: string, uid: string, kind: FollowList, q: string): Promise<FollowListPage> {
    const needle = fold(q);
    const matches = (profile: Data) =>
      needle !== "" && [profile.name, profile.username].some((v) => typeof v === "string" && fold(v).includes(needle));
    const found: Card[] = [];
    await this.scan(
      uid,
      kind,
      null,
      async (uids) => {
        found.push(...(await this.cards(viewer, uids, matches)));
      },
      () => found.length >= followSearchMax,
    );
    found.splice(followSearchMax);
    const relations = await this.relations(viewer, found.map((c) => c.uid));
    return { mutual: [], mutualCount: 0, people: found.map((c) => ({ ...c, relation: relations.get(c.uid)! })), next: null };
  }

  /**
   * The ones of [uids] the viewer may be shown, in order, from their live
   * profiles (with [matches], only those it accepts). Left out: no profile,
   * blocked either way, and anyone not confirmed as an adult (failing closed).
   */
  private async cards(viewer: string, uids: string[], matches?: (profile: Data) => boolean): Promise<Card[]> {
    if (uids.length === 0) return [];
    const profiles = await this.store.getAll(uids.map(p.profile), ["name", "username", "photoUrl", "private"]);
    const byUid = new Map(uids.flatMap((u, i) => (profiles[i] && (!matches || matches(profiles[i])) ? [[u, profiles[i]] as const] : [])));
    const ids = [...byUid.keys()];
    if (ids.length === 0) return [];
    const [blocked, unconfirmed] = await Promise.all([
      this.blocks.among(viewer, ids),
      this.adults ? this.adults.notConfirmed(ids) : Promise.resolve(new Set(ids)),
    ]);
    return ids
      .filter((u) => !blocked.has(u) && !unconfirmed.has(u))
      .map((u) => {
        const d = byUid.get(u)!;
        const username = text(d.username) || null;
        return {
          uid: u,
          name: clip(text(d.name) || (username ? `@${username}` : "Player"), nameMax),
          username,
          photoUrl: trustedProfilePhoto(d.photoUrl, u),
          private: d.private === true,
        };
      });
  }

  /** What the viewer is to each of [uids], read now. */
  private async relations(viewer: string, uids: string[]): Promise<Map<string, FollowRelation>> {
    const out = new Map<string, FollowRelation>(uids.map((u) => [u, u === viewer ? "self" : "none"]));
    const others = uids.filter((u) => u !== viewer);
    const following = new Set(await this.existing(others, (u) => p.follow(viewer, u)));
    for (const u of following) out.set(u, "following");
    const asked = others.filter((u) => !following.has(u));
    for (const u of await this.existing(asked, (u) => p.request(u, viewer))) out.set(u, "requested");
    return out;
  }
}
