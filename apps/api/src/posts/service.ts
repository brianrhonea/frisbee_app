import {
  defaultReaction,
  type LikeResult,
  type MyCommentReactions,
  type PostState,
  type PostStates,
  postReactionMax,
  postStateLimit,
  type RepostResult,
  repostId,
  type ReactionResult,
  type ReactionType,
  repostRequestSchema,
  summarizeReactions,
} from "@stall10/shared";
import type { TagTournaments } from "@stall10/shared";
import type { Caller, UserLookup } from "../auth.js";
import { ApiError, fromZod } from "../errors.js";
import { docIdParam, isDocId } from "../ids.js";
import { type Data, type DocStore, serverTime, type Tx } from "../store.js";
import { authorOf, checkNotMuted, nameMax, text, checkSeesPost } from "./author.js";
import { clip } from "../teams/access.js";
import { refuseBlocked } from "../moderation/blocks.js";
import { countsOf, currentReaction, likeResult, people, reactionTransact, reactTx } from "../reactions/core.js";
import { tagTournaments } from "./tags.js";

/** Comments one `…/comments/reactions/mine` looks through. */
export const commentsRead = 500;

const p = {
  post: (id: string) => `posts/${id}`,
};

export { people };

export const noPost = () => new ApiError("not_found", "This post was deleted.");

/** A post and the one its likes and reposts count toward. */
interface Target {
  id: string;
  data: Data;
}

type Reader = Pick<Tx, "get">;

/**
 * Likes and reposts of players' posts (`posts/{id}`). The Admin SDK skips
 * firestore.rules, so this checks what the posts rule's like/repost update
 * and repost create check: anyone signed in adds or removes only
 * themselves, at most 20,000 a post; a repost is someone else's original
 * (never a repost), not muted, stored as `r_{original}_{uid}` and written
 * together with the original's repostedBy. Liking or reposting a repost
 * acts on its original, as the app's PostActions does. The repost document
 * has the fields the app writes (UserPost.repost + toEditableMap).
 */
export class PostService {
  constructor(
    private readonly store: DocStore,
    private readonly users: UserLookup,
    private readonly now: () => number = Date.now,
  ) {}

  /** `GET /v1/me/tag-tournaments`: what the composer's "At a tournament" offers. */
  async tagTournaments(caller: Caller): Promise<TagTournaments> {
    return tagTournaments(this.store, caller.uid, new Date(this.now()));
  }

  /** [id] itself, or its original when it's a repost. */
  private async target(tx: Reader, id: string): Promise<Target> {
    const data = await tx.get(p.post(id));
    if (!data) throw noPost();
    const r = data.repostOf;
    if (!r || typeof r !== "object") return { id, data };
    const originalId = (r as Data).postId;
    if (!isDocId(originalId)) throw noPost();
    const original = await tx.get(p.post(originalId));
    if (!original) throw noPost();
    return { id: originalId, data: original };
  }

  /** The caller may see [id] (a repost, maybe) and its target (S1). */
  private async checkSees(tx: Reader, uid: string, id: string, t: Target) {
    if (t.id !== id) {
      const repost = await tx.get(p.post(id));
      if (repost) await checkSeesPost(tx, uid, repost);
    }
    await checkSeesPost(tx, uid, t.data);
  }

  /**
   * Sets the caller's reaction on the post (its original, for a repost), or
   * with [to] null takes it back (contract sections 3.1 and 8b S3). Reacting needs a
   * visible post (a private profile's: the author and their followers),
   * nobody blocked either way with its author, and an account that isn't
   * muted or suspended; taking one back needs only that the post exists. With [hide],
   * a post the caller can't see is a 404 (the reaction routes); the old
   * like routes keep their 403.
   */
  async react(caller: Caller, rawId: unknown, to: ReactionType | null, hide = true): Promise<ReactionResult> {
    const id = docIdParam(rawId);
    if (to !== null) await checkNotMuted(this.store, caller.uid, this.now());
    return reactionTransact(this.store, p.post(id), async (tx) => {
      const t = await this.target(tx, id);
      // Taking your own reaction back is allowed once you have one (S3, narrowed by the owner): after a
      // block, a profile going private or a team change. Without one, the checks run as for a reaction.
      const mine = to === null && (await this.hasReaction(tx, caller.uid, t));
      if (!mine) {
        try {
          await this.checkSees(tx, caller.uid, id, t);
        } catch (e) {
          if (hide && e instanceof ApiError && e.code === "permission_denied") throw noPost();
          throw e;
        }
        await refuseBlocked(tx, caller.uid, t.data.authorId);
      }
      return reactTx(tx, {
        parentPath: p.post(t.id),
        parent: t.data,
        reactionPath: `${p.post(t.id)}/reactions/${caller.uid}`,
        uid: caller.uid,
        to,
        keepLikedBy: true,
        noun: "post",
      });
    });
  }

  /** The caller has a reaction document on [t], or a legacy like in its likedBy. */
  private async hasReaction(tx: Reader, uid: string, t: Target): Promise<boolean> {
    return Boolean(await tx.get(`${p.post(t.id)}/reactions/${uid}`)) || people(t.data.likedBy).includes(uid);
  }

  /**
   * The path of the post whose reactions [rawId] shows (its original, for a
   * repost), once the caller may see it: a 404 when they may not (`GET …/reactions`).
   */
  async reactionParent(caller: Caller, rawId: unknown): Promise<string> {
    const id = docIdParam(rawId);
    const reader: Reader = { get: (path) => this.store.get(path) };
    const t = await this.target(reader, id);
    try {
      await this.checkSees(reader, caller.uid, id, t);
    } catch (e) {
      if (e instanceof ApiError && e.code === "permission_denied") throw noPost();
      throw e;
    }
    return p.post(t.id);
  }

  /**
   * `GET /v1/posts/:id/comments/reactions/mine`: the caller's reaction on each
   * comment of the post (a repost shows its original's) that they reacted to.
   * Looks at the first [commentsRead] comments.
   */
  async commentReactions(caller: Caller, rawId: unknown): Promise<MyCommentReactions> {
    const parent = await this.reactionParent(caller, rawId);
    const comments = await this.store.list(`${parent}/comments`, commentsRead);
    const mine = await this.store.getAll(comments.map((c) => `${parent}/comments/${c.id}/reactions/${caller.uid}`), ["type"]);
    const out: MyCommentReactions = {};
    comments.forEach((c, i) => {
      const type = currentReaction(mine[i] ?? null, c.data, caller.uid, true);
      if (type) out[c.id] = type;
    });
    return out;
  }

  /** `PUT|DELETE /v1/posts/:id/like`, for older builds: a "like" reaction, or taking back whatever the caller had. */
  async setLiked(caller: Caller, rawId: unknown, liked: boolean): Promise<LikeResult> {
    return likeResult(await this.react(caller, rawId, liked ? defaultReaction : null, false));
  }

  /** Reposts the post (its original, for a repost) with an optional note. Again is a no-op. */
  async repost(caller: Caller, rawId: unknown, body: unknown): Promise<RepostResult> {
    const id = docIdParam(rawId);
    const parsed = repostRequestSchema.safeParse(body ?? {});
    if (!parsed.success) throw fromZod(parsed.error);
    const note = parsed.data.note?.trim() ?? "";
    await checkNotMuted(this.store, caller.uid, this.now());
    const me = await authorOf(this.store, this.users, caller);
    return this.store.transact(async (tx) => {
      const t = await this.target(tx, id);
      await this.checkSees(tx, caller.uid, id, t);
      const authorId = t.data.authorId;
      if (typeof authorId !== "string" || !authorId) throw noPost();
      if (authorId === caller.uid) throw new ApiError("permission_denied", "You can't repost your own post.");
      await refuseBlocked(tx, caller.uid, authorId);
      // It would reach the reposter's followers (validRepost in the rules).
      if (t.data.private === true) {
        throw new ApiError("failed_precondition", "Posts from private profiles can't be reposted.");
      }
      const mine = p.post(repostId(t.id, caller.uid));
      const existing = await tx.get(mine);
      const before = people(t.data.repostedBy);
      if (existing) {
        // Already reposted; keep the count in step with the repost.
        if (!before.includes(caller.uid)) tx.update(p.post(t.id), { repostedBy: [...before, caller.uid] });
        return { reposted: true, repostCount: before.includes(caller.uid) ? before.length : before.length + 1 };
      }
      if (before.length >= postReactionMax) {
        throw new ApiError("failed_precondition", "This post can't take more reposts.");
      }
      tx.create(mine, {
        kind: "repost",
        body: note,
        links: [],
        images: [],
        workout: null,
        event: null,
        repostOf: { postId: t.id, authorId, authorName: clip(text(t.data.authorName), nameMax) },
        tournamentKey: null,
        tournamentName: null,
        authorId: caller.uid,
        authorName: me.name,
        authorPhotoUrl: me.photoUrl,
        private: me.private,
        createdAt: serverTime,
        updatedAt: serverTime,
      });
      const after = [...before.filter((u) => u !== caller.uid), caller.uid];
      tx.update(p.post(t.id), { repostedBy: after });
      return { reposted: true, repostCount: after.length };
    });
  }

  /**
   * Takes back the caller's repost of the post (or of its original): deletes
   * `r_{original}_{uid}` and removes them from repostedBy together. [rawId]
   * may be their repost itself, even once the original is gone.
   */
  async undoRepost(caller: Caller, rawId: unknown): Promise<RepostResult> {
    const id = docIdParam(rawId);
    return this.store.transact(async (tx) => {
      const data = await tx.get(p.post(id));
      if (!data) throw noPost();
      const r = data.repostOf;
      const originalId = r && typeof r === "object" ? (r as Data).postId : id;
      if (!isDocId(originalId)) throw noPost();
      const original = originalId === id ? data : await tx.get(p.post(originalId));
      const mine = p.post(repostId(originalId, caller.uid));
      const existing = mine === p.post(id) ? data : await tx.get(mine);
      if (existing && existing.authorId === caller.uid) tx.delete(mine);
      if (!original) return { reposted: false, repostCount: 0 };
      const before = people(original.repostedBy);
      const after = before.filter((u) => u !== caller.uid);
      if (after.length !== before.length) tx.update(p.post(originalId), { repostedBy: after });
      return { reposted: false, repostCount: after.length };
    });
  }

  /**
   * The caller's reactions and reposts of up to 50 posts (`ids`: comma-separated).
   * A post the caller can't see (a private profile's, and they don't follow)
   * is left out, as a missing one is.
   */
  async states(caller: Caller, rawIds: unknown): Promise<PostStates> {
    const ids = [...new Set(typeof rawIds === "string" ? rawIds.split(",") : [])].filter(isDocId);
    if (ids.length > postStateLimit) {
      throw new ApiError("invalid_argument", `Ask about at most ${postStateLimit} posts at a time.`);
    }
    const reader: Reader = { get: (path) => this.store.get(path) };
    const found = await Promise.all(
      ids.map(async (id) => {
        try {
          const t = await this.target(reader, id);
          await this.checkSees(reader, caller.uid, id, t);
          const mine = await this.store.get(`${p.post(t.id)}/reactions/${caller.uid}`);
          return [id, t, mine] as const;
        } catch (e) {
          if (e instanceof ApiError && (e.code === "not_found" || e.code === "permission_denied")) return null;
          throw e;
        }
      }),
    );
    const out: PostStates = {};
    for (const entry of found) {
      if (!entry) continue;
      const [id, t, mine] = entry;
      const reposted = people(t.data.repostedBy);
      const myReaction = currentReaction(mine, t.data, caller.uid, true);
      const reactions = summarizeReactions(countsOf(t.data, true));
      out[id] = {
        myReaction,
        reactions,
        liked: myReaction !== null,
        reposted: reposted.includes(caller.uid),
        // Not a private profile's post (one reposted before can be taken back).
        canRepost: t.data.authorId !== caller.uid && (t.data.private !== true || reposted.includes(caller.uid)),
        likeCount: reactions.total,
        repostCount: reposted.length,
      } satisfies PostState;
    }
    return out;
  }
}
