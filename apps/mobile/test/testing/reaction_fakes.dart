import 'dart:async';

import 'package:frisbee_app/data/repositories/reaction/reaction_backend.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/utils/result.dart';

/// A [ReactionBackend] that keeps reactions in memory: the user's own
/// ([mine]), everyone's counts ([counts]) and who reacted ([people]).
/// Every call is recorded. [onCounts] hears each change (a test wires it to
/// the fake post repository, standing in for the Cloud Function's counts
/// reaching the live document).
class FakeReactionBackend implements ReactionBackend {
  /// The user's reaction, by [ReactionTarget.key].
  final mine = <String, ReactionType>{};

  /// Counts by key, as the API would answer.
  final counts = <String, ReactionCounts>{};

  /// Keys whose state says `canListReactors: false` (a team post the user
  /// may not see the reactors of).
  final cannotList = <String>{};

  /// Who reacted, by key (newest first).
  final people = <String, List<Reactor>>{};

  /// The user's reactions on one post's comments, by the post's key, then
  /// the comment's id.
  final commentMine = <String, Map<String, ReactionType>>{};

  /// Each state request as sent (batched like the real thing: one entry per
  /// call of [state]).
  final stateRequests = <String>[];
  final setCalls = <(String key, ReactionType? type)>[];
  final reactorCalls = <(String key, ReactionType? type, String? after)>[];
  final commentRequests = <String>[];

  /// Holds [reactors] until the completer is completed.
  Completer<void>? reactorGate;

  /// Fails [state] / [set] / [myCommentReactions] / [reactors] while set.
  Exception? failState;
  Exception? failSet;
  Exception? failComments;
  Exception? failReactors;

  /// Holds [set] until the completer is completed (by key).
  final gates = <String, Completer<void>>{};

  /// Heard on each successful change: the key and the new counts.
  void Function(String key, ReactionCounts counts)? onCounts;

  /// The pages [reactors] gives, by `type?|after` (see [pageKey]).
  final pages = <String, ReactorPage>{};
  static String pageKey(ReactionType? type, String? after) =>
      '${type?.wire ?? ''}|${after ?? ''}';

  @override
  Future<Result<ReactionState?>> state(ReactionTarget item) async {
    stateRequests.add(item.key);
    if (failState case final e?) return Result.error(e);
    return Result.ok(
      ReactionState(
        myReaction: mine[item.key],
        reactions: summarizeReactions(counts[item.key] ?? const {}),
        canListReactors: !cannotList.contains(item.key),
      ),
    );
  }

  @override
  Future<Result<Map<String, ReactionType>>> myCommentReactions(
    ReactionTarget post,
  ) async {
    commentRequests.add(post.key);
    if (failComments case final e?) return Result.error(e);
    return Result.ok(commentMine[post.key] ?? const {});
  }

  @override
  Future<Result<ReactionResult>> set(
    ReactionTarget item,
    ReactionType? type,
  ) async {
    setCalls.add((item.key, type));
    if (gates[item.key] case final gate?) await gate.future;
    if (failSet case final e?) return Result.error(e);
    final before = mine[item.key];
    final next = applyReaction(counts[item.key] ?? const {}, before, type);
    counts[item.key] = next;
    if (type == null) {
      mine.remove(item.key);
    } else {
      mine[item.key] = type;
    }
    onCounts?.call(item.key, next);
    return Result.ok(
      ReactionResult(reaction: type, reactions: summarizeReactions(next)),
    );
  }

  @override
  Future<Result<ReactorPage>> reactors(
    ReactionTarget item, {
    ReactionType? type,
    String? after,
  }) async {
    reactorCalls.add((item.key, type, after));
    if (reactorGate case final g?) await g.future;
    if (failReactors case final e?) return Result.error(e);
    final page = pages[pageKey(type, after)];
    if (page != null) return Result.ok(page);
    return Result.ok(
      ReactorPage(
        reactors: [
          for (final r in people[item.key] ?? const <Reactor>[])
            if (type == null || r.type == type) r,
        ],
      ),
    );
  }
}
