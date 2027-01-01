import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../domain/models/nearby.dart';
import '../../../utils/result.dart';
import '../../services/api_client.dart';
import '../../services/json_cache.dart';
import '../../services/shared_preferences_service.dart';

/// What "Near you" on Discover reads and keeps
/// (docs/specifications/contracts/near-you.md).
abstract class NearbyRepository {
  /// False in a build with no API: there is nothing to show.
  bool get available;

  /// Cities and US ZIP codes matching [query] (`GET /v1/places`).
  Future<Result<List<PlaceMatch>>> searchPlaces(String query);

  /// The city around a device's position (`POST /v1/places/nearest`), which
  /// is rounded to about a kilometre before it leaves the device and is
  /// never kept. Null when no known city is near.
  Future<Result<Place?>> nearestPlace({
    required double lat,
    required double lng,
  });

  /// What is around [placeId] (`GET /v1/me/nearby`).
  Future<Result<NearbyPage>> nearby(String placeId, int miles);

  /// The city a profile's Location text means: the place search's answer
  /// when it has exactly one, else null (never guessed).
  Future<Result<Place?>> resolveText(String text);

  /// [uid]'s place, distance and mode on this device.
  Future<NearbyChoice> savedChoice(String uid);

  Future<void> saveChoice(String uid, NearbyChoice choice);

  /// Whether this device has asked for location permission by itself. Kept
  /// for the device, not the account: signing out doesn't ask again.
  Future<bool> locationAsked();

  Future<void> markLocationAsked();

  /// users/{uid}.suggestNearby, live; off unless it is true.
  Stream<bool> watchSuggestNearby(String uid);

  /// `PUT /v1/me/suggest-nearby`: only the API writes the field.
  Future<Result<void>> setSuggestNearby(bool on);
}

class NearbyRepositoryApi implements NearbyRepository {
  NearbyRepositoryApi({
    required ApiClient? api,
    required JsonCache cache,
    required SharedPreferencesService prefs,
    Stream<Object?> Function(String uid)? suggestField,
  }) : _api = api,
       _cache = cache,
       _prefs = prefs,
       _suggestField = suggestField ?? _userSuggestField;

  final ApiClient? _api;

  /// Its entries for a user go with [JsonCache.clearUsers] at sign-out.
  /// Give it a long [JsonCache.maxAge]: a chosen city stays until changed.
  final JsonCache _cache;
  final SharedPreferencesService _prefs;
  final Stream<Object?> Function(String uid) _suggestField;

  static const choiceKey = 'nearby.choice';
  static const askedKey = 'nearby.locationAsked';

  static Stream<Object?> _userSuggestField(String uid) => FirebaseFirestore
      .instance
      .collection('users')
      .doc(uid)
      .snapshots()
      .map((d) => d.data()?['suggestNearby']);

  @override
  bool get available => _api != null;

  @override
  Future<Result<List<PlaceMatch>>> searchPlaces(String query) =>
      guard(() async {
        var q = query.trim();
        if (q.length > placeQueryMax) q = q.substring(0, placeQueryMax).trim();
        if (q.length < placeQueryMin) return const <PlaceMatch>[];
        final json = await _api.required.send(
          'GET',
          Uri(path: '/v1/places', queryParameters: {'q': q}).toString(),
        );
        return [
          for (final m in (json['places'] as List?) ?? const [])
            if (Place.fromJson(m) case final place?)
              PlaceMatch(
                place: place,
                detail: (m as Map)['detail'] is String
                    ? m['detail'] as String
                    : '',
              ),
        ];
      });

  /// Two decimals, about a kilometre: all that leaves the device.
  static double _rounded(double degrees) => (degrees * 100).round() / 100;

  @override
  Future<Result<Place?>> nearestPlace({
    required double lat,
    required double lng,
  }) => guard(() async {
    final json = await _api.required.post('/v1/places/nearest', {
      'lat': _rounded(lat),
      'lng': _rounded(lng),
    });
    return Place.fromJson(json['place']);
  });

  @override
  Future<Result<NearbyPage>> nearby(String placeId, int miles) =>
      guard(() async {
        final json = await _api.required.send(
          'GET',
          Uri(
            path: '/v1/me/nearby',
            queryParameters: {'place': placeId, 'miles': '$miles'},
          ).toString(),
        );
        return NearbyPage.fromJson(json);
      });

  @override
  Future<Result<Place?>> resolveText(String text) async {
    final q = text.trim();
    if (q.length < placeQueryMin) return const Result.ok(null);
    return switch (await searchPlaces(q)) {
      // Only an answer with one place: anything else is unclear.
      Ok(:final value) => Result.ok(
        value.length == 1 ? value.single.place : null,
      ),
      Error(:final error) => Result.error(error),
    };
  }

  @override
  Future<NearbyChoice> savedChoice(String uid) async =>
      NearbyChoice.fromJson(await _cache.read(choiceKey, uid: uid));

  @override
  Future<void> saveChoice(String uid, NearbyChoice choice) =>
      _cache.write(choiceKey, choice.toJson(), uid: uid);

  @override
  Future<bool> locationAsked() async {
    try {
      return await _prefs.getString(askedKey) != null;
    } on Exception {
      // Unreadable: better not to ask at all than to ask every time.
      return true;
    }
  }

  @override
  Future<void> markLocationAsked() => _prefs.setString(askedKey, 'yes');

  @override
  Stream<bool> watchSuggestNearby(String uid) =>
      _suggestField(uid).map((v) => v == true);

  @override
  Future<Result<void>> setSuggestNearby(bool on) =>
      guard(() => _api.required.put('/v1/me/suggest-nearby', {'on': on}));
}
