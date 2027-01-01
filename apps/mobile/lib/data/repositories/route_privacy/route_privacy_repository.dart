import 'dart:convert';
import 'dart:math';

import '../../services/shared_preferences_service.dart';

/// The secret that places a person's hidden circles (see
/// `domain/models/route_privacy.dart`): one per account on this phone, made
/// once and kept across sign-outs, so the same place keeps the same circle.
/// It is never sent, logged or reported.
class RoutePrivacyRepository {
  RoutePrivacyRepository(this._prefs, {Random? random})
    : _random = random ?? Random.secure();

  final SharedPreferencesService _prefs;
  final Random _random;
  final _reading = <String, Future<List<int>>>{};

  static const _length = 32;

  static String keyFor(String uid) => 'routeHideSecret_$uid';

  /// A secret for one use, not kept.
  static List<int> fresh([Random? random]) {
    final r = random ?? Random.secure();
    return List.generate(_length, (_) => r.nextInt(256));
  }

  /// [uid]'s secret. When it can't be read or saved, a fresh one: the route
  /// is still hidden.
  Future<List<int>> secretFor(String uid) =>
      _reading[uid] ??= _load(uid).whenComplete(() {
        // Not returned: whenComplete would wait for it, which is itself.
        _reading.remove(uid);
      });

  Future<List<int>> _load(String uid) async {
    final made = fresh(_random);
    try {
      final stored = await _prefs.getString(keyFor(uid));
      if (stored != null) {
        if (_decode(stored) case final secret?) return secret;
      }
      await _prefs.setString(keyFor(uid), base64Encode(made));
    } on Object {
      // Nothing is logged: an error here could carry the stored value.
    }
    return made;
  }

  static List<int>? _decode(String stored) {
    try {
      final bytes = base64Decode(stored);
      return bytes.length == _length ? bytes : null;
    } on FormatException {
      return null;
    }
  }
}
