// Reactions on team posts and their comments (contract
// docs/specifications/contracts/reactions-and-home-feed.md sections 3.1 and 3.3).
// Team posts and comments keep no `likedBy`. Who sees what follows
// firestore.rules: a team's members see its posts, anyone signed in sees a
// post marked public while the team shows a public page (showsPublic), and
// only members read a post's comments, so only members react to them.
import {
  type MyCommentReactions,
  type ReactionResult,
  type ReactionType,
  summarizeReactions,
  teamPostRef,
  teamPostStateLimit,
  type TeamPostState,
  type TeamPostStates,
} from "@stall10/shared";
import type { Caller } from "../auth.js";
import { ApiError } from "../errors.js";
import { docIdParam, isDocId } from "../ids.js";
import { isDraftedLeagueTeam, isPrivateHost, isYouthHost } from "../browse/visibility.js";
import { refuseBlocked } from "../moderation/blocks.js";
import { checkNotMuted } from "../posts/author.js";
import { countsOf, currentReaction, reactionTransact, reactTx } from "../reactions/core.js";
import type { Data, DocStore } from "../store.js";
import { isMember, isPrivateGroup } from "../teams/access.js";
import { commentsRead } from "../posts/service.js";

const p = {
  team: (t: string) => `teams/${t}`,
  post: (t: string, id: string) => `teams/${t}/posts/${id}`,
  comment: (t: string, id: string, c: string) => `teams/${t}/posts/${id}/comments/${c}`,
};

const noPost = () => new ApiError("not_found", "This post was deleted.");
const noComment = () => new ApiError("not_found", "This comment was deleted.");

/** showsPublic(team) in firestore.rules, for a non-member. */
const showsPublicPage = (team: Data) => !isPrivateGroup(team) && team.publicPage !== false;

/** The post is readable by [uid]: a member, or public on a team that shows a public page. */
export const canSeeTeamPost = (team: Data, post: Data, uid: string) =>
  isMember(team, uid) || (post.public === true && showsPublicPage(team));

/**
 * May [uid] open the "who reacted" list of a post on [teamId] they can already see (S1, contract 8b)?
 * Members always; anyone else only on an open, adult team: not youth, not private, not drafted-league.
 * One rule for `postParent` (which refuses) and `states` (which reports `canListReactors`), so they can't drift.
 */
export async function mayListReactors(teamId: string, team: Data, uid: string, listing: () => Promise<Data | null>): Promise<boolean> {
  if (isMember(team, uid)) return true;
  if (isDraftedLeagueTeam(teamId)) return false;
  const l = await listing();
  return !(isPrivateHost(l, team) || isYouthHost(l, team));
}

export class TeamReactionService {
  constructor(
    private readonly store: DocStore,
    private readonly now: () => number = Date.now,
  ) {}

  /** `PUT|DELETE /v1/teams/:teamId/posts/:postId/reaction`. A post the caller can't see is a 404. */
  async reactPost(caller: Caller, rawTeam: unknown, rawPost: unknown, to: ReactionType | null): Promise<ReactionResult> {
    const teamId = docIdParam(rawTeam);
    const postId = docIdParam(rawPost);
    if (to !== null) await checkNotMuted(this.store, caller.uid, this.now());
    const path = p.post(teamId, postId);
    return reactionTransact(this.store, path, async (tx) => {
      if (to === null && (await tx.get(`${path}/reactions/${caller.uid}`))) {
        // Taking back a reaction you have is allowed whatever changed since (S3, narrowed by the owner): only the post must exist.
        // Without one the checks below run as for a reaction, so a stranger gets the same 404 and no totals.
        const post = await tx.get(path);
        if (!post) throw noPost();
        return reactTx(tx, { parentPath: path, parent: post, reactionPath: `${path}/reactions/${caller.uid}`, uid: caller.uid, to, keepLikedBy: false, noun: "post" });
      }
      const [team, post] = await Promise.all([tx.get(p.team(teamId)), tx.get(path)]);
      if (!team || !post || !canSeeTeamPost(team, post, caller.uid)) throw noPost();
      // A score post has no author.
      await refuseBlocked(tx, caller.uid, post.authorId);
      return reactTx(tx, { parentPath: path, parent: post, reactionPath: `${path}/reactions/${caller.uid}`, uid: caller.uid, to, keepLikedBy: false, noun: "post" });
    });
  }

  /** `PUT|DELETE /v1/teams/:teamId/posts/:postId/comments/:commentId/reaction`: members only, as they alone read the comments. */
  async reactComment(caller: Caller, rawTeam: unknown, rawPost: unknown, rawComment: unknown, to: ReactionType | null): Promise<ReactionResult> {
    const teamId = docIdParam(rawTeam);
    const postId = docIdParam(rawPost);
    const path = p.comment(teamId, postId, docIdParam(rawComment));
    if (to !== null) await checkNotMuted(this.store, caller.uid, this.now());
    return reactionTransact(this.store, path, async (tx) => {
      if (to === null && (await tx.get(`${path}/reactions/${caller.uid}`))) {
        // Taking back a reaction you have is allowed even after leaving the team (S3, narrowed by the owner); without one, the checks below run.
        const [comment, post] = await Promise.all([tx.get(path), tx.get(p.post(teamId, postId))]);
        if (!comment || !post) throw noComment(); // as the player-post comment route: an orphaned comment is a 404
        return reactTx(tx, { parentPath: path, parent: comment, reactionPath: `${path}/reactions/${caller.uid}`, uid: caller.uid, to, keepLikedBy: false, noun: "comment" });
      }
      const [team, post, comment] = await Promise.all([tx.get(p.team(teamId)), tx.get(p.post(teamId, postId)), tx.get(path)]);
      if (!team || !isMember(team, caller.uid)) throw noComment();
      if (!post || !comment) throw noComment();
      await refuseBlocked(tx, caller.uid, comment.authorId);
      await refuseBlocked(tx, caller.uid, post.authorId);
      return reactTx(tx, { parentPath: path, parent: comment, reactionPath: `${path}/reactions/${caller.uid}`, uid: caller.uid, to, keepLikedBy: false, noun: "comment" });
    });
  }

  /**
   * The post's path for `GET …/reactions`, once the caller may see it. Members
   * see the list; anyone else (a public post's reader) only when the host is an
   * open, adult team (S1, contract section 8b): not youth, not private, not a
   * drafted league team, as the visitor pages treat them. Otherwise a 404.
   */
  async postParent(caller: Caller, rawTeam: unknown, rawPost: unknown): Promise<string> {
    const teamId = docIdParam(rawTeam);
    const postId = docIdParam(rawPost);
    const [team, post] = await Promise.all([this.store.get(p.team(teamId)), this.store.get(p.post(teamId, postId))]);
    if (!team || !post || !canSeeTeamPost(team, post, caller.uid)) throw noPost();
    if (!(await mayListReactors(teamId, team, caller.uid, () => this.store.get(`teamDirectory/${teamId}`)))) throw noPost();
    return p.post(teamId, postId);
  }

  /** The comment's path for `GET …/reactions` (members only). */
  async commentParent(caller: Caller, rawTeam: unknown, rawPost: unknown, rawComment: unknown): Promise<string> {
    const teamId = docIdParam(rawTeam);
    const postId = docIdParam(rawPost);
    const path = p.comment(teamId, postId, docIdParam(rawComment));
    const [team, post, comment] = await Promise.all([this.store.get(p.team(teamId)), this.store.get(p.post(teamId, postId)), this.store.get(path)]);
    if (!team || !isMember(team, caller.uid) || !post || !comment) throw noComment();
    return path;
  }

  /**
   * `GET /v1/teams/posts/state?refs=teamId/postId,…`: the caller's reaction
   * and the totals of up to 50 team posts; ones they can't see, or that are
   * gone, are left out.
   */
  async states(caller: Caller, rawRefs: unknown): Promise<TeamPostStates> {
    const refs = [...new Set(typeof rawRefs === "string" ? rawRefs.split(",") : [])].flatMap((r) => {
      const [teamId, postId, ...rest] = r.split("/");
      return rest.length === 0 && isDocId(teamId) && isDocId(postId) ? [{ teamId, postId }] : [];
    });
    if (refs.length > teamPostStateLimit) {
      throw new ApiError("invalid_argument", `Ask about at most ${teamPostStateLimit} posts at a time.`);
    }
    const teams = new Map<string, Promise<Data | null>>();
    const team = (id: string) => {
      if (!teams.has(id)) teams.set(id, this.store.get(p.team(id)));
      return teams.get(id)!;
    };
    const listings = new Map<string, Promise<Data | null>>();
    const listing = (id: string) => {
      if (!listings.has(id)) listings.set(id, this.store.get(`teamDirectory/${id}`));
      return listings.get(id)!;
    };
    const found = await Promise.all(
      refs.map(async ({ teamId, postId }) => {
        const [t, post, mine] = await Promise.all([team(teamId), this.store.get(p.post(teamId, postId)), this.store.get(`${p.post(teamId, postId)}/reactions/${caller.uid}`)]);
        if (!t || !post || !canSeeTeamPost(t, post, caller.uid)) return null;
        const state: TeamPostState = {
          myReaction: currentReaction(mine, post, caller.uid, false),
          reactions: summarizeReactions(countsOf(post, false)),
          canListReactors: await mayListReactors(teamId, t, caller.uid, () => listing(teamId)),
        };
        return [teamPostRef(teamId, postId), state] as const;
      }),
    );
    return Object.fromEntries(found.filter((f) => f !== null));
  }

  /** `GET /v1/teams/:teamId/posts/:postId/comments/reactions/mine`: members only. */
  async commentReactions(caller: Caller, rawTeam: unknown, rawPost: unknown): Promise<MyCommentReactions> {
    const teamId = docIdParam(rawTeam);
    const postId = docIdParam(rawPost);
    const [team, post] = await Promise.all([this.store.get(p.team(teamId)), this.store.get(p.post(teamId, postId))]);
    if (!team || !isMember(team, caller.uid) || !post) throw noPost();
    const base = p.post(teamId, postId);
    const comments = await this.store.list(`${base}/comments`, commentsRead);
    const mine = await this.store.getAll(comments.map((c) => `${base}/comments/${c.id}/reactions/${caller.uid}`), ["type"]);
    const out: MyCommentReactions = {};
    comments.forEach((c, i) => {
      const type = currentReaction(mine[i] ?? null, c.data, caller.uid, false);
      if (type) out[c.id] = type;
    });
    return out;
  }
}
