import 'dart:async';

import 'json_cache.dart';

/// Keeps one user's cached data from outliving their session on the device.
///
/// On the first resolved sign-in state of a launch it removes every user's
/// cache except the signed-in one's (all of them when signed out), which
/// covers a sign-out, deletion or account switch from an earlier launch. On
/// later changes of account it clears everything for the new state too.
///
/// Map tiles aren't kept per user, so all of them go, through [clearTiles]:
/// on a change of account, and at a start with nobody signed in.
class UserCacheGuard {
  UserCacheGuard(this._cache, {Future<void> Function()? clearTiles})
    : _clearTiles = clearTiles;

  final JsonCache _cache;
  final Future<void> Function()? _clearTiles;
  bool _resolved = false;
  String? _uid;

  /// Call on every auth change. Nothing happens until [ready] is true, since
  /// a signed-out value before then is only "not known yet".
  void onAuth({required bool ready, required String? uid}) {
    if (!ready) return;
    if (!_resolved || uid != _uid) {
      if (_clearTiles case final clear? when _resolved || uid == null) {
        unawaited(clear());
      }
      _resolved = true;
      _uid = uid;
      unawaited(_cache.clearUsers(except: uid));
    }
  }
}
