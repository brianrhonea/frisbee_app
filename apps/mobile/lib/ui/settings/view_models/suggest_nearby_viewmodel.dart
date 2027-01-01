import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/nearby/nearby_repository.dart';
import '../../../data/repositories/profile/profile_repository.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';

/// Settings > Privacy > "Suggest me to players nearby": off until the user
/// turns it on, and what that shows of them.
class SuggestNearbyViewModel extends ChangeNotifier {
  SuggestNearbyViewModel({
    required NearbyRepository nearbyRepository,
    required AuthRepository authRepository,
    ProfileRepository? profileRepository,
  }) : _nearby = nearbyRepository,
       _uid = authRepository.currentUser?.uid {
    set = Command1<void, bool>(_set);
    final uid = _uid;
    if (uid == null) return;
    _watch(uid);
    if (profileRepository != null) {
      _subs.add(
        profileRepository.watchProfile(uid).listen((p) {
          _private = p?.isPrivate ?? false;
          _location = p?.details.hometown.trim() ?? '';
          notifyListeners();
        }, onError: (Object _) {}),
      );
    }
  }

  final NearbyRepository _nearby;
  final String? _uid;
  StreamSubscription<bool>? _setting;
  Object? _readError;

  void _watch(String uid) {
    _setting = _nearby
        .watchSuggestNearby(uid)
        .listen(
          (on) {
            _saved = on;
            _pending = null;
            _readError = null;
            notifyListeners();
          },
          onError: (Object e) {
            _readError = e;
            notifyListeners();
          },
        );
  }

  /// Why the setting couldn't be read, while it still isn't known.
  Object? get loadError => on == null ? _readError : null;

  /// Reads the setting again.
  void retry() {
    final uid = _uid;
    if (uid == null) return;
    _setting?.cancel();
    _readError = null;
    notifyListeners();
    _watch(uid);
  }

  final List<StreamSubscription<Object?>> _subs = [];
  bool _disposed = false;

  bool? _saved;

  /// What was just asked for, shown until the account says otherwise.
  bool? _pending;

  bool? _private;
  String? _location;

  /// Null until the account has been read.
  bool? get on => _pending ?? _saved;

  /// The line under the switch when it is on.
  String? get shownAs {
    if (on != true) return null;
    final private = _private;
    final location = _location;
    if (private == null || location == null) return null;
    if (private) {
      return "Your profile is private, so you won't be suggested.";
    }
    if (location.isEmpty) {
      return 'Add a Location to your profile to be suggested.';
    }
    return 'Shown in $location';
  }

  late final Command1<void, bool> set;

  Future<Result<void>> _set(bool value) async {
    _pending = value;
    notifyListeners();
    final result = await _nearby.setSuggestNearby(value);
    if (_disposed) return result;
    if (result is Error) {
      _pending = null;
    } else {
      _saved = value;
      _pending = null;
    }
    notifyListeners();
    return result;
  }

  @override
  void dispose() {
    _disposed = true;
    set.dispose();
    _setting?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }
}
