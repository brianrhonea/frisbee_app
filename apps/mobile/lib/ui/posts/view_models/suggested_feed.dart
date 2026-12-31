import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/team_post/team_post_repository.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../domain/models/feed_item.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/models/user_post.dart';
import '../../../utils/result.dart';

/// The posts suggested to the user on Home: popular public posts the API
/// picks (`GET /v1/me/suggested`, best first), each then watched live in
/// Firestore, so reactions, edits and deletions show as they happen.
///
/// Suggestions are never an error: if the API fails the feed is simply
/// empty ([failed] says so, for tests and logs) and Home shows the main
/// feed alone. A post that has been deleted, or that the user may not read,
/// drops out. [refresh] asks again; what's shown stays until the new list's
/// posts arrive.
class SuggestedFeed extends ChangeNotifier {
  SuggestedFeed({
    required UserPostRepository userPostRepository,
    required TeamPostRepository teamPostRepository,
  }) : _users = userPostRepository,
       _teams = teamPostRepository;

  final UserPostRepository _users;
  final TeamPostRepository _teams;

  List<SuggestedRef> _refs = const [];
  final _userPosts = <String, UserPost>{};
  final _teamPosts = <String, TeamPost>{};
  StreamSubscription<List<UserPost>>? _userSub;
  final _teamSubs = <StreamSubscription<TeamPost?>>[];
  int _generation = 0;
  bool _loaded = false;
  bool _failed = false;
  bool _disposed = false;

  /// The first ask has finished (well or not).
  bool get loaded => _loaded;

  /// The last ask failed.
  bool get failed => _failed;

  /// The suggested posts that are loaded and readable, in the API's order.
  List<FeedItem> get items {
    final out = <FeedItem>[];
    for (final ref in _refs) {
      final teamId = ref.teamId;
      if (teamId == null) {
        if (_userPosts[ref.postId] case final post?) {
          out.add(UserPostItem(post));
        }
      } else if (_teamPosts[ref.key] case final post?) {
        out.add(
          TeamPostItem(teamId: teamId, teamName: ref.teamName, post: post),
        );
      }
    }
    return out;
  }

  /// Asks the API, then watches what it named. Safe to call again: it
  /// starts over from the newest suggestions.
  Future<void> refresh() async {
    if (_disposed) return;
    final generation = ++_generation;
    final result = await _users.fetchSuggested();
    if (_disposed || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        _failed = false;
        _watch(value);
      case Error():
        // What's shown stays; with nothing shown, nothing is.
        _failed = true;
    }
    _loaded = true;
    notifyListeners();
  }

  void _watch(List<SuggestedRef> refs) {
    _stop();
    final seen = <String>{};
    _refs = [
      for (final ref in refs)
        if (seen.add(ref.key)) ref,
    ].take(suggestedMax).toList();
    final keep = {for (final r in _refs) r.key};
    _userPosts.removeWhere((id, _) => !keep.contains(userFeedKey(id)));
    _teamPosts.removeWhere((key, _) => !keep.contains(key));
    final userIds = [
      for (final r in _refs)
        if (!r.isTeam) r.postId,
    ];
    if (userIds.isNotEmpty) {
      _userSub = _users.watchPostsByIds(userIds).listen(
        (posts) {
          _userPosts
            ..removeWhere((id, _) => userIds.contains(id))
            ..addAll({for (final p in posts) p.id: p});
          _changed();
        },
        // A post that can't be read just isn't shown.
        onError: (Object _) => _changed(),
      );
    }
    for (final ref in _refs.where((r) => r.isTeam)) {
      _teamSubs.add(
        _teams
            .watchPostById(ref.teamId!, ref.postId)
            .listen(
              (post) {
                if (post == null || !post.isPublic) {
                  _teamPosts.remove(ref.key);
                } else {
                  _teamPosts[ref.key] = post;
                }
                _changed();
              },
              onError: (Object _) {
                _teamPosts.remove(ref.key);
                _changed();
              },
            ),
      );
    }
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  void _stop() {
    _userSub?.cancel();
    _userSub = null;
    for (final s in _teamSubs) {
      s.cancel();
    }
    _teamSubs.clear();
  }

  @override
  void dispose() {
    _disposed = true;
    _stop();
    super.dispose();
  }
}
