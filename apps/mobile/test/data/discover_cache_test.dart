import 'dart:convert';
import 'dart:io';

import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/discover/discover_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/json_cache.dart';
import 'package:frisbee_app/domain/models/discover.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late Directory dir;
  late JsonCache cache;
  var offline = false;
  var reads = 0;
  final soon = DateTime.now().add(const Duration(days: 2)).toUtc();
  final past = DateTime.now().subtract(const Duration(days: 2)).toUtc();

  Map<String, Object?> ev(String id, DateTime at) => {
    'id': id,
    'teamId': 't$id',
    'teamName': 'Team',
    'title': 'Game $id',
    'type': 'pickup',
    'startsAt': at.toIso8601String(),
    'location': 'Park',
  };

  DiscoverRepositoryApi repo() => DiscoverRepositoryApi(
    api: ApiClient(
      baseUrl: Uri.parse('https://api.test'),
      auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'u1')),
      client: MockClient((req) async {
        reads++;
        if (offline) throw http.ClientException('offline');
        final body = req.url.path.endsWith('events')
            ? {
                'events': [ev('a', soon), ev('old', past)],
              }
            : {
                'tournaments': [
                  {
                    'id': 'x',
                    'spots': {'left': 2, 'cap': 8},
                  },
                ],
              };
        return http.Response(
          jsonEncode(body),
          200,
          headers: {'content-type': 'application/json'},
        );
      }),
    ),
    cache: cache,
  );

  /// The cache writes in the background; waits for the files to land.
  Future<void> settled() async {
    for (var i = 0; i < 100; i++) {
      final f = File('${dir.path}/cache/public/discover.events.json');
      final g = File('${dir.path}/cache/public/discover.spots.json');
      if (f.existsSync() && (g.existsSync() || i > 20)) return;
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }
  }

  setUp(() {
    dir = Directory.systemTemp.createTempSync('discover_cache_test');
    cache = JsonCache(root: () async => dir);
    offline = false;
    reads = 0;
  });
  tearDown(() => dir.deleteSync(recursive: true));

  test('nothing cached before the first load', () async {
    final r = repo();
    expect(await r.cachedEvents(), isNull);
    expect(await r.cachedSpots(), isNull);
  });

  test('a good load is kept; a new repository (restart) reads it first, '
      'dropping events that are over', () async {
    final first = repo();
    expect(await first.upcomingEvents(), isA<Ok<List<PublicTeamEvent>>>());
    await first.tournamentSpots();
    await settled();
    expect(reads, 2);

    final restarted = repo();
    final events = await restarted.cachedEvents();
    expect(events!.map((e) => e.id), ['a']);
    expect(await restarted.cachedSpots(), {
      'x': const TournamentSpots(left: 2, cap: 8),
    });
    expect(reads, 2, reason: 'reading the cache makes no request');
  });

  test('a failed network read leaves the cache usable', () async {
    await repo().upcomingEvents();
    await settled();
    offline = true;
    final r = repo();
    expect(await r.upcomingEvents(), isA<Error<List<PublicTeamEvent>>>());
    expect((await r.cachedEvents())!.map((e) => e.id), ['a']);
  });

  test('a damaged cache file reads as nothing', () async {
    final f = File('${dir.path}/cache/public/discover.events.json')
      ..createSync(recursive: true)
      ..writeAsStringSync('oops');
    expect(await repo().cachedEvents(), isNull);
    expect(f.existsSync(), isFalse);
  });

  test('a cache of the wrong shape reads as nothing', () async {
    await cache.write('discover.events', {'not': 'a list'});
    await cache.write('discover.spots', [1, 2]);
    expect(await repo().cachedEvents(), isNull);
    expect(await repo().cachedSpots(), isNull);
  });

  test('builds without an API have no cache', () async {
    await cache.write('discover.events', [ev('a', soon)]);
    final none = DiscoverRepositoryApi(api: null, cache: cache);
    expect(await none.cachedEvents(), isNull);
  });
}
