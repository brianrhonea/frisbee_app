// Reaction routes for team posts and comments, who-reacted lists, and the team post
// state and "my comment reactions" reads (contract sections 3.1 to 3.3). The player
// post and comment reaction routes are in posts/routes.ts.
import type { FastifyInstance } from "fastify";
import { requireCaller } from "../auth.js";
import type { TeamReactionService } from "../hub/team_reactions.js";
import type { MemoryRateLimiter } from "../limits/memory.js";
import { readCaller } from "../limits/reads.js";
import { parseReaction } from "../posts/routes.js";
import type { PostEditor } from "../posts/editor.js";
import type { PostService } from "../posts/service.js";
import type { ReactorService } from "./reactors.js";

type Post = { Params: { id: string }; Querystring: Record<string, string> };
type PostComment = { Params: { id: string; commentId: string }; Querystring: Record<string, string> };
type Team = { Params: { teamId: string; postId: string }; Querystring: Record<string, string> };
type TeamComment = { Params: { teamId: string; postId: string; commentId: string }; Querystring: Record<string, string> };

const noStore = "private, no-store";

export function reactionRoutes(
  app: FastifyInstance,
  deps: { posts: PostService; editor: PostEditor; team: TeamReactionService; reactors: ReactorService },
  limiter?: MemoryRateLimiter,
) {
  const reader = readCaller(limiter);
  const { posts, editor, team, reactors } = deps;

  // Team posts and their comments: react, remove.
  app.put<Team>("/v1/teams/:teamId/posts/:postId/reaction", async (req) =>
    team.reactPost(requireCaller(req), req.params.teamId, req.params.postId, parseReaction(req.body)),
  );
  app.delete<Team>("/v1/teams/:teamId/posts/:postId/reaction", async (req) =>
    team.reactPost(requireCaller(req), req.params.teamId, req.params.postId, null),
  );
  app.put<TeamComment>("/v1/teams/:teamId/posts/:postId/comments/:commentId/reaction", async (req) =>
    team.reactComment(requireCaller(req), req.params.teamId, req.params.postId, req.params.commentId, parseReaction(req.body)),
  );
  app.delete<TeamComment>("/v1/teams/:teamId/posts/:postId/comments/:commentId/reaction", async (req) =>
    team.reactComment(requireCaller(req), req.params.teamId, req.params.postId, req.params.commentId, null),
  );

  // My reactions: team post states, and the caller's reactions on one post's comments.
  app.get<{ Querystring: { refs?: string } }>("/v1/teams/posts/state", async (req, reply) =>
    reply.header("cache-control", noStore).send(await team.states(reader(req, "postStates"), req.query.refs)),
  );
  app.get<Post>("/v1/posts/:id/comments/reactions/mine", async (req, reply) =>
    reply.header("cache-control", noStore).send(await posts.commentReactions(reader(req, "reactionsMine"), req.params.id)),
  );
  app.get<Team>("/v1/teams/:teamId/posts/:postId/comments/reactions/mine", async (req, reply) =>
    reply.header("cache-control", noStore).send(await team.commentReactions(reader(req, "reactionsMine"), req.params.teamId, req.params.postId)),
  );

  // Who reacted.
  app.get<Post>("/v1/posts/:id/reactions", async (req, reply) => {
    const c = reader(req, "reactors");
    return reply.header("cache-control", noStore).send(await reactors.page(c, await posts.reactionParent(c, req.params.id), req.query));
  });
  app.get<PostComment>("/v1/posts/:id/comments/:commentId/reactions", async (req, reply) => {
    const c = reader(req, "reactors");
    return reply.header("cache-control", noStore).send(await reactors.page(c, await editor.reactionParent(c, req.params.id, req.params.commentId), req.query));
  });
  app.get<Team>("/v1/teams/:teamId/posts/:postId/reactions", async (req, reply) => {
    const c = reader(req, "reactors");
    return reply.header("cache-control", noStore).send(await reactors.page(c, await team.postParent(c, req.params.teamId, req.params.postId), req.query));
  });
  app.get<TeamComment>("/v1/teams/:teamId/posts/:postId/comments/:commentId/reactions", async (req, reply) => {
    const c = reader(req, "reactors");
    return reply.header("cache-control", noStore).send(
      await reactors.page(c, await team.commentParent(c, req.params.teamId, req.params.postId, req.params.commentId), req.query),
    );
  });
}
