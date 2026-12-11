import '../../../domain/models/reactions.dart';
import '../../../utils/result.dart';

/// Reads and writes reactions through the Stall 10 API (the only writer:
/// firestore.rules lets no client touch them). One backend serves every
/// kind of [ReactionTarget]; the post, team post and comment repositories
/// each hand out the same one.
abstract class ReactionBackend {
  /// The signed-in user's reaction and the totals for a post or team post,
  /// batched with the other asks made at the same moment. Null data when
  /// the post is gone or not visible to the user.
  Future<Result<ReactionState?>> state(ReactionTarget item);

  /// The user's reaction on each comment of [post] they reacted to (the
  /// rest are left out). [post] is a [PostTarget] or [TeamPostTarget].
  Future<Result<Map<String, ReactionType>>> myCommentReactions(
    ReactionTarget post,
  );

  /// Sets the user's reaction on [item], or removes it with null.
  Future<Result<ReactionResult>> set(ReactionTarget item, ReactionType? type);

  /// Who reacted to [item], newest first; [type] narrows to one reaction and
  /// [after] is a page's `next`.
  Future<Result<ReactorPage>> reactors(
    ReactionTarget item, {
    ReactionType? type,
    String? after,
  });
}
