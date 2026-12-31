import 'dart:async';

import '../../../domain/models/discover.dart';
import '../../../utils/result.dart';
import '../../services/api_client.dart';
import '../../services/json_cache.dart';

/// What Discover reads from the API's public lists, as the website does:
/// public team events (pickup games) and team spots left on tournaments.
abstract class DiscoverRepository {
  /// Upcoming public team events across teams and communities, soonest
  /// first (`GET /v1/public/events`).
  Future<Result<List<PublicTeamEvent>>> upcomingEvents();

  /// Team spots left by tournament id, for events open for registration
  /// (`GET /v1/public/tournaments`' `spots`). Events without any are left
  /// out.
  Future<Result<Map<String, TournamentSpots>>> tournamentSpots();

  /// The last [upcomingEvents] answer kept on the device, for showing at
  /// once while the fresh one loads: null when there is none (never loaded,
  /// older than 7 days, damaged). Events already over are left out.
  Future<List<PublicTeamEvent>?> cachedEvents() async => null;

  /// The last [tournamentSpots] answer kept on the device; null when none.
  Future<Map<String, TournamentSpots>?> cachedSpots() async => null;
}

/// Reads them through the API. Builds without `API_BASE_URL` get no
/// public lists: no events and no spots (nothing to fall back to).
class DiscoverRepositoryApi implements DiscoverRepository {
  DiscoverRepositoryApi({required ApiClient? api, JsonCache? cache})
    : _api = api,
      _cache = cache;

  final ApiClient? _api;
  final JsonCache? _cache;

  // Public lists: the same for everyone, so one shared (not per-user) entry.
  static const eventsKey = 'discover.events';
  static const spotsKey = 'discover.spots';

  DateTime Function() now = DateTime.now;

  /// One read of each list is reused this long (the API caches them for
  /// 30 to 60 seconds anyway).
  static const fresh = Duration(minutes: 1);

  // Reads in flight are shared too, so two view models asking at once
  // (Discover has two) cost one request. A failure isn't kept.
  (DateTime, Future<Result<List<PublicTeamEvent>>>)? _events;
  (DateTime, Future<Result<Map<String, TournamentSpots>>>)? _spots;

  static bool _isFresh(DateTime at) => DateTime.now().difference(at) < fresh;

  @override
  Future<Result<List<PublicTeamEvent>>> upcomingEvents() {
    final api = _api;
    if (api == null) return Future.value(const Result.ok([]));
    if (_events case (final at, final read) when _isFresh(at)) return read;
    final read = guard(() async {
      final json = await api.send('GET', '/v1/public/events');
      final raw = (json['events'] as List?) ?? const [];
      unawaited(_cache?.write(eventsKey, raw) ?? Future<void>.value());
      return _parseEvents(raw);
    });
    final entry = (DateTime.now(), read);
    _events = entry;
    read.then((r) {
      if (r is Error && identical(_events, entry)) _events = null;
    });
    return read;
  }

  @override
  Future<Result<Map<String, TournamentSpots>>> tournamentSpots() {
    final api = _api;
    if (api == null) return Future.value(const Result.ok({}));
    if (_spots case (final at, final read) when _isFresh(at)) return read;
    final read = guard(() async {
      final json = await api.send('GET', '/v1/public/tournaments');
      final raw = {
        for (final t in (json['tournaments'] as List?) ?? const [])
          if (t is Map && t['id'] is String) t['id'] as String: t['spots'],
      };
      unawaited(_cache?.write(spotsKey, raw) ?? Future<void>.value());
      return _parseSpots(raw);
    });
    final entry = (DateTime.now(), read);
    _spots = entry;
    read.then((r) {
      if (r is Error && identical(_spots, entry)) _spots = null;
    });
    return read;
  }

  static List<PublicTeamEvent> _parseEvents(List<Object?> raw) => [
    for (final e in raw) ?PublicTeamEvent.fromJson(e),
  ];

  static Map<String, TournamentSpots> _parseSpots(Map<Object?, Object?> raw) =>
      {
        for (final MapEntry(:key, :value) in raw.entries)
          if (key is String) key: ?TournamentSpots.fromJson(value),
      };

  @override
  Future<List<PublicTeamEvent>?> cachedEvents() async {
    if (_api == null) return null;
    try {
      final raw = await _cache?.read(eventsKey);
      if (raw is! List) return null;
      final at = now();
      // A game that is over is not "upcoming", however old the cache is.
      return [
        for (final e in _parseEvents(raw))
          if ((e.endsAt ?? e.startsAt)?.isAfter(at) ?? true) e,
      ];
    } on Object {
      return null;
    }
  }

  @override
  Future<Map<String, TournamentSpots>?> cachedSpots() async {
    if (_api == null) return null;
    try {
      final raw = await _cache?.read(spotsKey);
      return raw is Map ? _parseSpots(raw) : null;
    } on Object {
      return null;
    }
  }
}
