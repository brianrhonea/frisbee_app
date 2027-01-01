import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/nearby/nearby_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/json_cache.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/data/services/user_cache_guard.dart';
import 'package:frisbee_app/domain/models/nearby.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/api_fakes.dart';
import '../testing/nearby_fakes.dart';

/// Device settings held in memory.
class _Prefs implements SharedPreferencesService {
  final values = <String, String>{};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;

  @override
  Future<void> remove(String key) async => values.remove(key);
}

void main() {
  late _Prefs prefs;
  late FakeApi api;
  late Directory dir;
  late DateTime now;

  setUp(() {
    prefs = _Prefs();
    api = FakeApi();
    dir = Directory.systemTemp.createTempSync('nearby_repository_test');
    now = DateTime(2027, 1, 1, 12);
  });
  tearDown(() => dir.deleteSync(recursive: true));

  NearbyRepositoryApi repo({Stream<Object?> Function(String)? field}) =>
      NearbyRepositoryApi(
        api: api.client(),
        cache: JsonCache(
          root: () async => dir,
          now: () => now,
          maxAge: const Duration(days: 3650),
        ),
        prefs: prefs,
        suggestField: field,
      );

  T ok<T>(Result<T> r) => (r as Ok<T>).value;

  test('searches places by name or ZIP code', () async {
    api.on('POST /v1/places/search', {
      'places': [
        {'id': 'p1', 'label': 'Boulder, CO', 'detail': 'ZIP code 80302'},
        {'id': 7, 'label': 'broken'},
      ],
    });
    final found = ok(await repo().searchPlaces(' 80302 '));
    expect(found.single.place, const Place(id: 'p1', label: 'Boulder, CO'));
    expect(found.single.detail, 'ZIP code 80302');
    expect(api.sent.single.method, 'POST');
    // Nothing typed is in the address.
    expect(api.sent.single.path, '/v1/places/search');
    expect(api.bodyOf('POST /v1/places/search'), {'q': '80302'});
  });

  test('a query too short to search sends nothing', () async {
    for (final q in ['B', '  ', 'B.', "-'", ', CO', 'a, Colorado']) {
      expect(ok(await repo().searchPlaces(q)), isEmpty, reason: q);
      expect(ok(await repo().resolveText(q)), isNull, reason: q);
    }
    expect(api.sent, isEmpty);
  });

  test('a query is cut to what the API takes', () async {
    await repo().searchPlaces('a' * 90);
    expect(api.bodyOf('POST /v1/places/search'), {'q': 'a' * 60});
  });

  test('a position leaves rounded to two decimals, in a POST body', () async {
    api.on('POST /v1/places/nearest', {
      'place': {'id': 'p1', 'label': 'Denver, CO'},
    });
    final place = ok(
      await repo().nearestPlace(lat: 39.739236, lng: -104.990251),
    );
    expect(place?.label, 'Denver, CO');
    expect(api.bodyOf('POST /v1/places/nearest'), {
      'lat': 39.74,
      'lng': -104.99,
    });
    // Nothing of it is in the address.
    expect(api.sent.single.path, '/v1/places/nearest');
  });

  test('no city near answers null', () async {
    api.on('POST /v1/places/nearest', {'place': null});
    expect(ok(await repo().nearestPlace(lat: 0, lng: 0)), isNull);
  });

  test('reads what is nearby', () async {
    api.on('POST /v1/me/nearby', {
      'place': {'id': 'p1', 'label': 'Denver, CO'},
      'miles': 50,
      'communities': [
        {
          'listing': {
            'id': 'c1',
            'name': 'Denver Open Pickup',
            'kind': 'community',
            'requiresApproval': true,
            'coverPreset': 'dawn',
          },
          'place': 'Boulder, CO',
          'miles': 24,
        },
        {'listing': {}, 'place': 'x'},
      ],
      'teams': [
        {
          'listing': {
            'id': 't1',
            'name': 'Altitude',
            'kind': 'team',
            'division': 'open',
            'level': 'college',
          },
          'place': 'Denver, CO',
          'miles': null,
        },
      ],
      'athletes': [
        {'uid': 'a1', 'name': 'Sam', 'username': 'sam', 'place': 'Denver, CO'},
      ],
      'farther': [],
    });
    final page = ok(await repo().nearby('p1', 50));
    expect(api.sent.single.method, 'POST');
    expect(api.sent.single.path, '/v1/me/nearby');
    expect(api.bodyOf('POST /v1/me/nearby'), {'place': 'p1', 'miles': 50});
    expect(page.miles, 50);
    final c = page.communities.single;
    expect(c.placeLine, 'Boulder, CO · 24 mi');
    expect(c.listing.requiresApproval, isTrue);
    expect(c.listing.coverPreset, 'dawn');
    final t = page.teams.single;
    expect(t.placeLine, 'Denver, CO');
    expect(t.listing.details, 'Open · College');
    expect(t.listing.kind, TeamKind.team);
    expect(page.athletes.single.username, 'sam');
    expect(page.farther, isEmpty);
    expect(page.nothingFound, isFalse);
  });

  test('a server without the endpoint answers not_found', () async {
    api.on('POST /v1/me/nearby', apiError(404, 'not_found', 'No such.'));
    final r = await repo().nearby('p1', 25);
    expect((r as Error).error, isA<ApiException>());
    expect((r as Error<NearbyPage>).error.toString(), 'No such.');
  });

  test('without an API there is nothing', () {
    final none = NearbyRepositoryApi(
      api: null,
      cache: JsonCache(root: () async => dir),
      prefs: prefs,
    );
    expect(none.available, isFalse);
  });

  group('the profile Location, through the place search', () {
    Map<String, Object> place(String id, String label) => {
      'id': id,
      'label': label,
      'detail': 'United States',
    };

    test('one answer is the place', () async {
      api.on('POST /v1/places/search', {
        'places': [place('p1', 'Denver, CO')],
      });
      expect(ok(await repo().resolveText(' Denver, CO '))?.id, 'p1');
      expect(api.sent.single.path, '/v1/places/search');
      expect(api.bodyOf('POST /v1/places/search'), {'q': 'Denver, CO'});
    });

    test('none or several are not', () async {
      api.on('POST /v1/places/search', [
        {'places': <Object>[]},
        {
          'places': [place('p1', 'Portland, OR'), place('p2', 'Portland, ME')],
        },
      ]);
      final r = repo();
      expect(ok(await r.resolveText('Nowhere')), isNull);
      expect(ok(await r.resolveText('Portland')), isNull);
    });

    test('no text asks nothing', () async {
      expect(ok(await repo().resolveText(' ')), isNull);
      expect(api.sent, isEmpty);
    });

    test('a failed search is an error', () async {
      api.offline = true;
      expect(await repo().resolveText('Denver'), isA<Error<Place?>>());
    });
  });

  test('an unknown place keeps its own code', () async {
    api.on(
      'POST /v1/me/nearby',
      apiError(400, unknownPlaceCode, 'Choose a place again.'),
    );
    final r = await repo().nearby('gone', 25);
    expect(((r as Error).error as ApiException).code, 'unknown_place');
  });

  test('too many requests is an error, sent once', () async {
    api.on(
      'POST /v1/me/nearby',
      apiError(429, 'resource_exhausted', 'Too many. Wait a minute.'),
    );
    final r = await repo().nearby('p1', 25);
    expect((r as Error).error.toString(), 'Too many. Wait a minute.');
    expect(api.sent, hasLength(1));
  });

  test('a listing says when the member has already asked', () {
    final listing = {'id': 'c1', 'name': 'Club'};
    expect(
      NearbyListing.fromJson({
        'listing': listing,
        'place': 'Denver, CO',
        'requested': true,
      })!.requested,
      isTrue,
    );
    expect(
      NearbyListing.fromJson({
        'listing': listing,
        'place': 'Denver, CO',
      })!.requested,
      isFalse,
    );
  });

  group('kept on the device', () {
    const choice = NearbyChoice(
      mode: NearbyMode.chosen,
      place: boulder,
      miles: 50,
    );

    test('per account, and a chosen city outlasts a week', () async {
      await repo().saveChoice('u1', choice);
      now = now.add(const Duration(days: 300));
      final kept = await repo().savedChoice('u1');
      expect(kept.mode, NearbyMode.chosen);
      expect(kept.place, boulder);
      expect(kept.miles, 50);
      final other = await repo().savedChoice('u2');
      expect(other.place, isNull);
      expect(other.miles, 25);
    });

    test('and cleared at sign-out, but the ask is remembered', () async {
      final r = repo();
      await r.saveChoice('u1', choice);
      await r.markLocationAsked();
      // The app's own clean-up, with its usual cache over the same folder.
      UserCacheGuard(
        JsonCache(root: () async => dir),
      ).onAuth(ready: true, uid: null);
      await Future<void>.delayed(const Duration(milliseconds: 100));
      expect((await repo().savedChoice('u1')).place, isNull);
      expect(await repo().locationAsked(), isTrue);
    });

    test('no position is ever written', () async {
      api.on('POST /v1/places/nearest', {
        'place': {'id': 'p1', 'label': 'Denver, CO'},
      });
      final r = repo();
      final place = ok(await r.nearestPlace(lat: 39.739236, lng: -104.990251));
      await r.saveChoice('u1', NearbyChoice(place: place, locatedAt: now));
      final written = [
        for (final f in dir.listSync(recursive: true).whereType<File>())
          f.readAsStringSync(),
      ].join();
      expect(written, contains('Denver, CO'));
      expect(written, isNot(contains('39.7')));
      expect(written, isNot(contains('104.9')));
    });

    test('nothing asked yet on a new device', () async {
      expect(await repo().locationAsked(), isFalse);
    });
  });

  test('suggest me is on only when the field is true', () async {
    final r = repo(
      field: (_) => Stream.fromIterable([null, 'true', true, false]),
    );
    expect(await r.watchSuggestNearby('u1').toList(), [
      false,
      false,
      true,
      false,
    ]);
  });

  test('turning it on is written through the API', () async {
    await repo().setSuggestNearby(true);
    expect(api.sent.single.method, 'PUT');
    expect(api.bodyOf('PUT /v1/me/suggest-nearby'), {'on': true});
  });
}
