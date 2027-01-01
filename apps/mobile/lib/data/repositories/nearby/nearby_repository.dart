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

  /// The city a profile's Location text means, or null when it isn't clear
  /// (never guessed).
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
      Ok(:final value) => Result.ok(matchPlace(q, value)),
      Error(:final error) => Result.error(error),
    };
  }

  /// The one place in [matches] that [text] clearly means: a ZIP code's own
  /// city; the city in the state or country [text] names; or, with neither,
  /// the only city of that name.
  static Place? matchPlace(String text, List<PlaceMatch> matches) {
    String plain(String s) => s
        .toLowerCase()
        .replaceAll('.', '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    var wanted = plain(
      text,
    ).replaceFirst(RegExp(r',? (usa|us|united states)$'), '');
    if (RegExp(r'^\d{5}$').hasMatch(wanted)) {
      return matches
          .where((m) => m.detail == 'ZIP code $wanted')
          .firstOrNull
          ?.place;
    }
    String city;
    String? region;
    if (wanted.contains(',')) {
      final parts = wanted.split(',');
      city = parts.first.trim();
      region = parts.sublist(1).join(',').trim();
    } else {
      // "Denver CO".
      final words = wanted.split(' ');
      if (words.length > 1 && _states.containsValue(words.last)) {
        city = words.sublist(0, words.length - 1).join(' ');
        region = words.last;
      } else {
        city = wanted;
      }
    }
    if (region != null) region = _states[region] ?? region;
    final found = [
      for (final m in matches)
        if (plain(m.place.label).split(', ') case [
          final c,
          ...final rest,
        ] when c == city && (region == null || rest.join(', ') == region))
          m.place,
    ];
    return found.length == 1 ? found.single : null;
  }

  static const _states = {
    'alabama': 'al',
    'alaska': 'ak',
    'arizona': 'az',
    'arkansas': 'ar',
    'california': 'ca',
    'colorado': 'co',
    'connecticut': 'ct',
    'delaware': 'de',
    'district of columbia': 'dc',
    'florida': 'fl',
    'georgia': 'ga',
    'hawaii': 'hi',
    'idaho': 'id',
    'illinois': 'il',
    'indiana': 'in',
    'iowa': 'ia',
    'kansas': 'ks',
    'kentucky': 'ky',
    'louisiana': 'la',
    'maine': 'me',
    'maryland': 'md',
    'massachusetts': 'ma',
    'michigan': 'mi',
    'minnesota': 'mn',
    'mississippi': 'ms',
    'missouri': 'mo',
    'montana': 'mt',
    'nebraska': 'ne',
    'nevada': 'nv',
    'new hampshire': 'nh',
    'new jersey': 'nj',
    'new mexico': 'nm',
    'new york': 'ny',
    'north carolina': 'nc',
    'north dakota': 'nd',
    'ohio': 'oh',
    'oklahoma': 'ok',
    'oregon': 'or',
    'pennsylvania': 'pa',
    'rhode island': 'ri',
    'south carolina': 'sc',
    'south dakota': 'sd',
    'tennessee': 'tn',
    'texas': 'tx',
    'utah': 'ut',
    'vermont': 'vt',
    'virginia': 'va',
    'washington': 'wa',
    'west virginia': 'wv',
    'wisconsin': 'wi',
    'wyoming': 'wy',
  };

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
