import 'dart:async';

import 'json_cache.dart';

/// Keeps one user's cached data from outliving their session on the device.
///
/// On the first resolved sign-in state of a launch it removes every user's
/// cache except the signed-in one's (all of them when signed out), which
/// covers a sign-out, deletion or account switch from an earlier launch. On
/// later changes of account it clears everything for the new state too.
class UserCacheGuard {
  UserCacheGuard(this._cache);

  final JsonCache _cache;
  bool _resolved = false;
  String? _uid;

  /// Call on every auth change. Nothing happens until [ready] is true, since
  /// a signed-out value before then is only "not known yet".
  void onAuth({required bool ready, required String? uid}) {
    if (!ready) return;
    if (!_resolved || uid != _uid) {
      _resolved = true;
      _uid = uid;
      unawaited(_cache.clearUsers(except: uid));
    }
  }
}
