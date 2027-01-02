import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/nearby.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/explore/view_models/nearby_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/nearby_fakes.dart';
import '../testing/social_fakes.dart';

class _Teams extends FakeTeamRepository {
  Exception? refuse;
  final joins = <String>[];
  final requests = <String>[];

  @override
  Future<Result<void>> joinGroup(String teamId, AppUser user) async {
    joins.add(teamId);
    return refuse == null ? const Result.ok(null) : Result.error(refuse!);
  }

  @override
  Future<Result<void>> requestToJoin(String teamId, AppUser user) async {
    requests.add(teamId);
    return refuse == null ? const Result.ok(null) : Result.error(refuse!);
  }
}

class _Follows extends FakeFollowRepository {
  Exception? refuse;
  final followed = <String>[];

  @override
  Future<Result<void>> follow(
    String uid,
    FollowTarget target, {
    bool notify = false,
  }) async {
    if (refuse case final e?) return Result.error(e);
    followed.add(target.key);
    return const Result.ok(null);
  }
}

const notFound = ApiException('not_found', 'No such endpoint.');
const offline = ApiException('unavailable', "Couldn't reach the server.");

void main() {
  late FakeNearbyRepository repo;
  late FakeNearbyLocation location;
  late FakeAuthRepository auth;
  late FakeProfileRepository profiles;
  late _Teams teams;
  late _Follows follows;
  late DateTime now;

  setUp(() {
    repo = FakeNearbyRepository();
    location = FakeNearbyLocation();
    auth = FakeAuthRepository(user: testUser);
    profiles = FakeProfileRepository();
    teams = _Teams();
    follows = _Follows();
    now = DateTime(2027, 1, 1, 12);
  });

  NearbyViewModel build() {
    final vm = NearbyViewModel(
      nearbyRepository: repo,
      locationService: location,
      authRepository: auth,
      teamRepository: teams,
      followRepository: follows,
      profileRepository: profiles,
      clock: () => now,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  void hometown(String text) => profiles.put(
    PlayerProfile(
      uid: testUser.uid,
      name: 'Me',
      details: ProfileDetails(hometown: text),
    ),
  );

  group('current location', () {
    test('allowed: the device city, kept without the position', () async {
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.mode, NearbyMode.current);
      expect(vm.place, denver);
      expect(vm.miles, 25);
      expect(repo.loads, [('p-denver', 25)]);
      expect(location.requests, 0, reason: 'never asks by itself');
      final saved = repo.saved[testUser.uid]!;
      expect(saved.place, denver);
      expect(saved.toJson().toString(), isNot(contains('39.7')));
    });

    test('is worked out again at most every 10 minutes', () async {
      final vm = build();
      await vm.opened();
      now = now.add(const Duration(minutes: 9));
      await vm.opened();
      expect(location.readings, 1);
      expect(repo.loads, hasLength(1));

      repo.nearest = boulder;
      now = now.add(const Duration(minutes: 2));
      await vm.opened();
      expect(location.readings, 2);
      expect(vm.place, boulder);
      expect(repo.loads.last, ('p-boulder', 25));
    });

    test('the 10 minutes outlast the view model', () async {
      await build().opened();
      await build().opened();
      expect(location.readings, 1);
    });

    test('a reading that times out keeps the last city', () async {
      repo.saved[testUser.uid] = NearbyChoice(
        place: boulder,
        locatedAt: now.subtract(const Duration(hours: 1)),
      );
      location.fix = null;
      final vm = build();
      await vm.opened();
      expect(vm.place, boulder);
      expect(repo.positions, isEmpty);
    });

    test('timing out with no city before falls back to the profile', () async {
      location.fix = null;
      hometown('Alamosa, CO');
      repo.resolutions['Alamosa, CO'] = alamosa;
      final vm = build();
      await vm.opened();
      expect(vm.place, alamosa);
      await vm.opened();
      expect(location.readings, 1, reason: 'not again within 10 minutes');
    });

    test('a position with no city near falls back', () async {
      repo.nearest = null;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.firstVisit);
    });

    for (final access in [
      LocationAccess.denied,
      LocationAccess.deniedForever,
      LocationAccess.serviceOff,
    ]) {
      test('$access: the profile Location, without asking', () async {
        location.access = access;
        hometown('Boulder, CO');
        repo.resolutions['Boulder, CO'] = boulder;
        final vm = build();
        await vm.opened();
        await vm.opened();
        expect(vm.status, NearbyStatus.ready);
        expect(vm.place, boulder);
        expect(location.requests, 0);
        expect(location.readings, 0);
        // Not saved: looked up again each visit.
        expect(repo.resolved, ['Boulder, CO', 'Boulder, CO']);
        expect(repo.saved[testUser.uid]?.place, isNull);
        expect(repo.loads, hasLength(1));
      });
    }

    test('denied and no Location: the first-visit card', () async {
      location.access = LocationAccess.denied;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.firstVisit);
      expect(vm.place, isNull);
      expect(repo.loads, isEmpty);
    });

    test('an unresolved Location: the first-visit card', () async {
      location.access = LocationAccess.denied;
      hometown('Somewhere');
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.firstVisit);
    });
  });

  group('a chosen city', () {
    test('stays until changed and never reads the position', () async {
      final vm = build();
      await vm.choose(boulder, 50);
      expect(vm.mode, NearbyMode.chosen);
      expect(repo.saved[testUser.uid]!.place, boulder);
      now = now.add(const Duration(days: 30));
      await vm.opened();
      expect(vm.place, boulder);
      expect(vm.miles, 50);
      expect(location.readings, 0);
    });

    test('a new distance is kept and read again', () async {
      final vm = build();
      await vm.opened();
      await vm.setMiles(100);
      expect(repo.loads.last, ('p-denver', 100));
      expect(repo.saved[testUser.uid]!.miles, 100);
      expect(vm.mode, NearbyMode.current);
    });

    test('an older answer is dropped', () async {
      final gate = repo.gates['p-denver'] = Completer<void>();
      final vm = build();
      final first = vm.choose(denver, 25);
      await pumpEventQueue();
      await vm.choose(boulder, 25);
      gate.complete();
      await first;
      expect(vm.place, boulder);
      expect(vm.page!.place, boulder);
    });

    test('chosen while the device is still being read wins', () async {
      final gate = repo.gates['p-denver'] = Completer<void>();
      final vm = build();
      final opening = vm.opened();
      await pumpEventQueue();
      await vm.choose(boulder, 10);
      gate.complete();
      await opening;
      expect(vm.place, boulder);
      expect(vm.mode, NearbyMode.chosen);
    });
  });

  group('Use my current location', () {
    test('switches back to the device', () async {
      repo.saved[testUser.uid] = const NearbyChoice(
        mode: NearbyMode.chosen,
        place: boulder,
      );
      location.access = LocationAccess.denied;
      final vm = build();
      expect(await vm.useCurrentLocation(50), LocateOutcome.found);
      expect(location.requests, 1);
      expect(vm.mode, NearbyMode.current);
      expect(vm.place, denver);
      expect(vm.miles, 50);
      expect(repo.asked, isTrue);
    });

    for (final access in [
      LocationAccess.denied,
      LocationAccess.deniedForever,
      LocationAccess.serviceOff,
    ]) {
      test('$access: says it is off and changes nothing', () async {
        location
          ..access = access
          ..onRequest = access;
        final vm = build();
        await vm.choose(boulder, 25);
        expect(await vm.useCurrentLocation(25), LocateOutcome.off);
        expect(vm.mode, NearbyMode.chosen);
        expect(vm.place, boulder);
        await vm.openLocationSettings();
        expect(location.opened, [
          access == LocationAccess.serviceOff
              ? LocationAccess.serviceOff
              : LocationAccess.deniedForever,
        ]);
      });
    }

    test('a timeout keeps what was chosen', () async {
      location.fix = null;
      final vm = build();
      await vm.choose(boulder, 25);
      expect(await vm.useCurrentLocation(25), LocateOutcome.failed);
      expect(vm.place, boulder);
      expect(vm.mode, NearbyMode.chosen);
    });
  });

  test('a city that cannot be found or asked for is told apart', () async {
    final vm = build();
    repo.nearest = null;
    expect(await vm.useCurrentLocation(25), LocateOutcome.noCity);
    repo.nearestError = offline;
    expect(await vm.useCurrentLocation(25), LocateOutcome.failed);
  });

  test('only communities can be waiting on a request', () async {
    repo.pageFor = (_, miles) => NearbyPage(
      place: denver,
      miles: miles,
      teams: [team('t9', 'Asked Team', requested: true)],
      farther: [community('c9', 'Asked Club', requested: true)],
    );
    final vm = build();
    await vm.opened();
    expect(vm.doneFor('t9'), isNull);
    expect(vm.doneFor('c9'), NearbyDone.requested);
  });

  group('errors', () {
    test('a 404 hides the section', () async {
      repo.nearbyError = notFound;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.hidden);
      await vm.opened();
      expect(repo.loads, hasLength(1), reason: 'not asked again at once');
    });

    test('a 404 from the place lookup hides it too', () async {
      repo.nearestError = notFound;
      final vm = build();
      await vm.opened();
      await vm.opened();
      expect(vm.status, NearbyStatus.hidden);
      expect(location.readings, 1, reason: 'not read again at once');
      expect(repo.positions, hasLength(1));
      now = now.add(const Duration(minutes: 11));
      await vm.opened();
      expect(repo.positions, hasLength(2));
    });

    test('a 404 from Use my current location hides it', () async {
      location.access = LocationAccess.denied;
      final vm = build();
      await vm.choose(boulder, 25);
      location.access = LocationAccess.granted;
      repo.nearestError = notFound;
      await vm.useCurrentLocation(25);
      expect(vm.status, NearbyStatus.hidden);
      expect(vm.page, isNull);
      await vm.opened();
      expect(repo.positions, hasLength(1), reason: 'not asked again at once');
    });

    const unknown = ApiException(unknownPlaceCode, 'Choose a place again.');

    test('an unknown chosen place is forgotten: back to the device', () async {
      repo.saved[testUser.uid] = const NearbyChoice(
        mode: NearbyMode.chosen,
        place: boulder,
        miles: 50,
      );
      repo.errorFor['p-boulder'] = unknown;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.mode, NearbyMode.current);
      expect(vm.place, denver);
      expect(vm.miles, 50);
      expect(repo.saved[testUser.uid]!.place, denver);
      expect(repo.loads, [('p-boulder', 50), ('p-denver', 50)]);
    });

    test('an unknown place with nothing else: the first-visit card', () async {
      location.access = LocationAccess.denied;
      repo.errorFor['p-boulder'] = unknown;
      final vm = build();
      await vm.choose(boulder, 25);
      expect(vm.status, NearbyStatus.firstVisit);
      expect(vm.place, isNull);
      expect(repo.saved[testUser.uid]!.place, isNull);
      expect(repo.saved[testUser.uid]!.mode, NearbyMode.current);
    });

    test('a place refused again and again stops there', () async {
      repo.errorFor['p-denver'] = unknown;
      final vm = build();
      await vm.opened().timeout(const Duration(seconds: 2));
      expect(vm.status, NearbyStatus.firstVisit);
      expect(repo.loads, hasLength(2));
    });

    test('offline, then Retry', () async {
      repo.nearbyError = offline;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.offline);
      repo.nearbyError = null;
      await vm.retry();
      expect(vm.status, NearbyStatus.ready);
    });

    test('Retry with results showing and the server still unreachable keeps '
        'them', () async {
      final vm = build();
      await vm.opened();
      repo.nearbyError = offline;
      now = now.add(const Duration(hours: 1));
      await vm.opened();
      expect(vm.offline, isTrue);
      // The place is known, and reading it again fails.
      final statuses = <NearbyStatus>[];
      vm.addListener(() => statuses.add(vm.status));
      await vm.retry();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.page, isNotNull);
      expect(vm.offline, isTrue);
      expect(statuses, isNot(contains(NearbyStatus.loading)));
    });

    test('Retry with results showing, when the place itself can\'t be found '
        'again', () async {
      location.access = LocationAccess.denied;
      hometown('Denver');
      repo.resolutions['Denver'] = denver;
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.ready);
      repo.resolveError = offline;
      await vm.retry();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.page, isNotNull);
      expect(vm.offline, isTrue);
    });

    test('a server error', () async {
      repo.nearbyError = const ApiException('internal', 'Broken.');
      final vm = build();
      await vm.opened();
      expect(vm.status, NearbyStatus.error);
      expect(vm.error.toString(), 'Broken.');
    });

    test('a failed re-read keeps the page', () async {
      final vm = build();
      await vm.opened();
      repo.nearbyError = offline;
      now = now.add(const Duration(hours: 1));
      await vm.opened();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.page, isNotNull);
    });

    test('a failed re-read of the place keeps the page', () async {
      location.access = LocationAccess.denied;
      hometown('Boulder, CO');
      repo.resolutions['Boulder, CO'] = boulder;
      final vm = build();
      await vm.opened();
      repo.resolveError = offline;
      hometown('Golden, CO');
      await vm.opened();
      expect(vm.status, NearbyStatus.ready);
      expect(vm.place, boulder);
    });

    test('no API: nothing at all', () async {
      repo.available = false;
      final vm = build();
      expect(vm.status, NearbyStatus.hidden);
      await vm.opened();
      expect(location.checks, 0);
    });
  });

  test('after sign-out nothing is saved or changed', () async {
    final gate = repo.gates['p-denver'] = Completer<void>();
    final vm = NearbyViewModel(
      nearbyRepository: repo,
      locationService: location,
      authRepository: auth,
      teamRepository: teams,
      followRepository: follows,
    );
    final loading = vm.opened();
    await pumpEventQueue();
    await auth.signOut();
    repo.saved.clear();
    await vm.choose(boulder, 50);
    expect(repo.saved, isEmpty);
    vm.dispose();
    gate.complete();
    await loading;
    expect(vm.page?.place, isNot(denver));
  });

  group('the cards', () {
    late NearbyViewModel vm;

    setUp(() async {
      vm = build();
      await vm.opened();
    });

    TeamListing listing(String id) => [
      ...vm.page!.communities,
      ...vm.page!.teams,
    ].firstWhere((l) => l.listing.id == id).listing;

    test('join, ask and follow', () async {
      expect(await vm.join(listing('c1')), isA<Ok<void>>());
      expect(vm.doneFor('c1'), NearbyDone.joined);
      await vm.join(listing('c2'));
      expect(vm.doneFor('c2'), NearbyDone.requested);
      await vm.followTeam(listing('t1'));
      expect(vm.doneFor('t1'), NearbyDone.following);
      await vm.followAthlete(sam);
      expect(vm.doneFor('a1'), NearbyDone.following);
      expect(teams.joins, ['c1']);
      expect(teams.requests, ['c2']);
      expect(follows.followed, ['team_t1', 'user_a1']);
      // Twice sends once.
      await vm.join(listing('c1'));
      expect(teams.joins, ['c1']);
    });

    test('a request already waiting shows, and sends nothing', () async {
      repo.pageFor = (_, miles) => NearbyPage(
        place: denver,
        miles: miles,
        communities: [
          community('c9', 'Asked Club', approval: true, requested: true),
        ],
      );
      await vm.setMiles(50);
      expect(vm.doneFor('c9'), NearbyDone.requested);
      await vm.join(listing('c9'));
      expect(teams.requests, isEmpty);
    });

    test('a private athlete is requested', () async {
      follows.privateOwners.add('a2');
      await vm.followAthlete(priya);
      expect(vm.doneFor('a2'), NearbyDone.requested);
    });

    test('a refusal leaves the button as it was', () async {
      teams.refuse = const ApiException('failed_precondition', 'Blocked.');
      follows.refuse = const ApiException('permission_denied', 'No.');
      follows.actionError = const ApiException('permission_denied', 'No.');
      for (final result in [
        await vm.join(listing('c1')),
        await vm.join(listing('c2')),
        await vm.followTeam(listing('t1')),
        await vm.followAthlete(sam),
      ]) {
        expect(result, isA<Error<void>>());
      }
      expect(['c1', 'c2', 't1', 'a1'].map(vm.doneFor), everyElement(isNull));
      expect(vm.busy('c1'), isFalse);
    });

    test('the next load starts the buttons afresh', () async {
      await vm.join(listing('c1'));
      await vm.setMiles(50);
      expect(vm.doneFor('c1'), isNull);
    });
  });
}
