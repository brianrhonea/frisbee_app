import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../domain/models/workout_route.dart';
import '../../../utils/result.dart';

/// The routes of workout posts that keep them apart
/// (`posts/{id}/private/route`, docs/specifications/contracts/
/// workout-routes.md): read once per post for the signed-in member, kept in
/// memory only and forgotten when the account changes. One for the app.
class PostRoutesViewModel extends ChangeNotifier {
  PostRoutesViewModel({
    required UserPostRepository userPostRepository,
    required AuthRepository authRepository,
  }) : _posts = userPostRepository,
       _auth = authRepository,
       _uid = authRepository.currentUser?.uid {
    _auth.addListener(_onAuth);
  }

  final UserPostRepository _posts;
  final AuthRepository _auth;

  /// Whose routes these are.
  String? _uid;

  /// Goes up with every change of account, so that an answer still on its way
  /// for the last one is dropped.
  int _session = 0;
  bool _disposed = false;

  /// By post id; a null value is a post found to have no route document.
  final _routes = <String, WorkoutRoute?>{};
  final _loading = <String>{};

  WorkoutRoute? routeFor(String postId) => _routes[postId];

  bool isLoading(String postId) => _loading.contains(postId);

  /// Reads [postId]'s route, unless it is known or on its way. A read that
  /// fails (refused, offline) isn't kept, so the next call tries again.
  ///
  /// Listeners hear only when it ends: a card calls this while it is being
  /// built, and reads [isLoading] itself straight after.
  Future<void> load(String postId) async {
    if (_uid == null || postId.isEmpty || _routes.containsKey(postId)) return;
    if (!_loading.add(postId)) return;
    final session = _session;
    final result = await _posts.fetchRoute(postId);
    if (_disposed || session != _session) return;
    _loading.remove(postId);
    if (result case Ok(:final value)) _routes[postId] = value;
    notifyListeners();
  }

  void _onAuth() {
    final uid = _auth.currentUser?.uid;
    if (uid == _uid) return;
    _uid = uid;
    _session++;
    _routes.clear();
    _loading.clear();
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _auth.removeListener(_onAuth);
    super.dispose();
  }
}
