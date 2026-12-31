import 'dart:async';

import '../../../domain/models/reactions.dart';
import '../../../utils/result.dart';
import '../../services/api_client.dart';
import 'reaction_backend.dart';

/// [ReactionBackend] over the API. State asks made within [batchWindow] go
/// out as one `GET /v1/posts/state` (and one `GET /v1/teams/posts/state`),
/// up to [reactionStateLimit] each, like the website's `postState.ts`.
class ReactionBackendApi implements ReactionBackend {
  ReactionBackendApi({
    ApiClient? api,
    this.batchWindow = const Duration(milliseconds: 50),
  }) : _api = api;

  final ApiClient? _api;
  final Duration batchWindow;

  // Asks waiting for the window to close, by key.
  final _waiting = <String, List<Completer<Result<ReactionState?>>>>{};
  final _targets = <String, ReactionTarget>{};
  Timer? _timer;

  ApiClient get _client =>
      _api ??
      (throw const ApiException(
        'unavailable',
        "Reactions aren't available in this build.",
      ));

  static String _enc(String s) => Uri.encodeComponent(s);

  /// The route of a post, team post or comment, without `/reaction`.
  static String itemPath(ReactionTarget t) => switch (t) {
    PostTarget(:final postId) => '/v1/posts/${_enc(postId)}',
    TeamPostTarget(:final teamId, :final postId) =>
      '/v1/teams/${_enc(teamId)}/posts/${_enc(postId)}',
    CommentTarget(:final postId, :final commentId) =>
      '/v1/posts/${_enc(postId)}/comments/${_enc(commentId)}',
    TeamCommentTarget(:final teamId, :final postId, :final commentId) =>
      '/v1/teams/${_enc(teamId)}/posts/${_enc(postId)}/comments/${_enc(commentId)}',
  };

  @override
  Future<Result<ReactionState?>> state(ReactionTarget item) {
    if (item.isComment) {
      return Future.value(
        Result.error(Exception('Comments have no batched state')),
      );
    }
    final done = Completer<Result<ReactionState?>>();
    (_waiting[item.key] ??= []).add(done);
    _targets[item.key] = item;
    _timer ??= Timer(batchWindow, _flush);
    return done.future;
  }

  void _flush() {
    _timer = null;
    final waiting = Map.of(_waiting);
    final targets = Map.of(_targets);
    _waiting.clear();
    _targets.clear();
    final posts = [
      for (final t in targets.values)
        if (t is PostTarget) t,
    ];
    final teamPosts = [
      for (final t in targets.values)
        if (t is TeamPostTarget) t,
    ];
    for (var i = 0; i < posts.length; i += reactionStateLimit) {
      final chunk = posts.skip(i).take(reactionStateLimit).toList();
      unawaited(
        _fetch(
          '/v1/posts/state?ids=${chunk.map((t) => _enc(t.postId)).join(',')}',
          {for (final t in chunk) t.postId: waiting[t.key]!},
        ),
      );
    }
    for (var i = 0; i < teamPosts.length; i += reactionStateLimit) {
      final chunk = teamPosts.skip(i).take(reactionStateLimit).toList();
      final refs = [for (final t in chunk) teamPostRef(t.teamId, t.postId)];
      unawaited(
        _fetch('/v1/teams/posts/state?refs=${refs.map(_enc).join(',')}', {
          for (var j = 0; j < chunk.length; j++)
            refs[j]: waiting[chunk[j].key]!,
        }),
      );
    }
  }

  Future<void> _fetch(
    String path,
    Map<String, List<Completer<Result<ReactionState?>>>> askers,
  ) async {
    Result<Map<String, Object?>> answer;
    try {
      answer = Result.ok(await _client.send('GET', path));
    } on Exception catch (e) {
      answer = Result.error(e);
    }
    for (final MapEntry(:key, value: completers) in askers.entries) {
      final result = switch (answer) {
        Ok(:final value) => Result<ReactionState?>.ok(switch (value[key]) {
          final Map m => ReactionState.fromJson(m.cast<String, Object?>()),
          _ => null,
        }),
        Error(:final error) => Result<ReactionState?>.error(error),
      };
      for (final c in completers) {
        c.complete(result);
      }
    }
  }

  @override
  Future<Result<Map<String, ReactionType>>> myCommentReactions(
    ReactionTarget post,
  ) => guard(() async {
    final json = await _client.send(
      'GET',
      '${itemPath(post)}/comments/reactions/mine',
    );
    return {for (final e in json.entries) e.key: ?ReactionType.parse(e.value)};
  });

  @override
  Future<Result<ReactionResult>> set(ReactionTarget item, ReactionType? type) =>
      guard(() async {
        final path = '${itemPath(item)}/reaction';
        final json = type == null
            ? await _client.send('DELETE', path)
            : await _client.send('PUT', path, {'type': type.wire});
        return ReactionResult.fromJson(json);
      });

  @override
  Future<Result<ReactorPage>> reactors(
    ReactionTarget item, {
    ReactionType? type,
    String? after,
  }) => guard(() async {
    final query = [
      if (type != null) 'type=${type.wire}',
      if (after != null) 'after=${_enc(after)}',
    ].join('&');
    final json = await _client.send(
      'GET',
      '${itemPath(item)}/reactions${query.isEmpty ? '' : '?$query'}',
    );
    return ReactorPage.fromJson(json);
  });
}
