import 'dart:typed_data';

import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/team_post.dart';
import '../../../utils/result.dart';
import '../reaction/reaction_backend.dart';

abstract class TeamPostRepository {
  /// Reactions on team posts and their comments (through the API).
  ReactionBackend get reactions;

  /// The team's posts, newest first. Members see every post; pass
  /// [publicOnly] for everyone else, who may read only public ones. With
  /// [limit], only that many of the newest.
  Stream<List<TeamPost>> watchPosts(
    String teamId, {
    bool publicOnly = false,
    int? limit,
  });

  /// One post, kept up to date; null once it's deleted, or when the user may
  /// no longer read it (a post made members-only).
  Stream<TeamPost?> watchPostById(String teamId, String postId);

  /// One page of older posts: up to [limit] made before [before], newest
  /// first ([publicOnly] as for [watchPosts]).
  Future<Result<List<TeamPost>>> fetchPostsBefore(
    String teamId, {
    bool publicOnly = false,
    required DateTime before,
    int limit = 20,
  });

  /// Public posts about one of the group's tournaments ([tournamentKey] is
  /// a FollowTarget key), for people following it from outside the group.
  Stream<List<TeamPost>> watchTournamentPosts(
    String groupId,
    String tournamentKey,
  );

  /// Creates the post when [TeamPost.isNew], otherwise updates its editable
  /// fields. Uploads [PostDraft.newImages] and deletes photos dropped from
  /// the saved post. Owners, coaches and captains only.
  Future<Result<void>> savePost(String teamId, PostDraft draft, AppUser author);

  /// Deletes the post and its photos.
  Future<Result<void>> deletePost(String teamId, String postId);

  /// A post photo's bytes.
  Future<Result<Uint8List>> downloadImage(ChatAttachment image);

  // Pins and comments (redesign F24): written through the API only.

  /// Whether pins and comments can be written (the app has the API).
  bool get canUseFeedExtras;

  /// The team's pinned posts, newest pin first (at most
  /// [TeamPost.pinsMax]); [publicOnly] as for [watchPosts].
  Stream<List<TeamPost>> watchPinnedPosts(
    String teamId, {
    bool publicOnly = false,
  });

  /// Pins [postId]. A feed with [TeamPost.pinsMax] pins refuses
  /// (`failed_precondition`) unless [unpin] names one to take down.
  Future<Result<void>> pinPost(String teamId, String postId, {String? unpin});

  Future<Result<void>> unpinPost(String teamId, String postId);

  /// A post's comments, oldest first (the newest [TeamPostComment.shown]).
  Stream<List<TeamPostComment>> watchComments(String teamId, String postId);

  /// Posts a comment. [id] is this comment's one id: the same id again (a
  /// retry or a double tap) is the same comment.
  Future<Result<void>> addComment(
    String teamId,
    String postId,
    String body, {
    String? id,
  });

  Future<Result<void>> deleteComment(
    String teamId,
    String postId,
    String commentId,
  );
}
