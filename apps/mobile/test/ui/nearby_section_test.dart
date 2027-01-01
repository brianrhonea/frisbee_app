import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/nearby.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/layout.dart' show PageScroll;
import 'package:frisbee_app/ui/explore/view_models/location_picker_viewmodel.dart';
import 'package:frisbee_app/ui/explore/view_models/nearby_viewmodel.dart';
import 'package:frisbee_app/ui/explore/widgets/choose_location_sheet.dart';
import 'package:frisbee_app/ui/explore/widgets/nearby_cards.dart';
import 'package:frisbee_app/ui/explore/widgets/nearby_section.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';
import '../testing/nearby_fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

class _Teams extends FakeTeamRepository {
  Exception? refuse;

  @override
  Future<Result<void>> joinGroup(String teamId, AppUser user) async =>
      refuse == null ? const Result.ok(null) : Result.error(refuse!);

  @override
  Future<Result<void>> requestToJoin(String teamId, AppUser user) =>
      joinGroup(teamId, user);
}

/// A position that is a while coming.
class _SlowLocation extends FakeNearbyLocation {
  final gate = Completer<void>();

  @override
  Future<LocationFix?> currentCoarse({
    Duration timeLimit = const Duration(seconds: 10),
  }) async {
    await gate.future;
    return super.currentCoarse(timeLimit: timeLimit);
  }
}

const _offline = ApiException(
  'unavailable',
  "Couldn't reach the server. Check your connection and try again.",
);

void main() {
  late FakeNearbyRepository repo;
  late FakeNearbyLocation location;
  late _Teams teams;
  late FakeFollowRepository follows;

  setUp(() {
    repo = FakeNearbyRepository();
    location = FakeNearbyLocation();
    teams = _Teams();
    follows = FakeFollowRepository();
  });

  NearbyViewModel model() {
    final vm = NearbyViewModel(
      nearbyRepository: repo,
      locationService: location,
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      followRepository: follows,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  Widget page(NearbyViewModel vm) =>
      PageScroll(children: [NearbySection(viewModel: vm)]);

  final visited = <String>[];

  /// The section in a router, so that cards and buttons can navigate.
  Future<NearbyViewModel> pump(
    WidgetTester tester, {
    double width = 360,
    double height = 2000,
    bool settle = true,
    NearbyViewModel? viewModel,
  }) async {
    visited.clear();
    await loadAppFonts(tester);
    tester.view.physicalSize = Size(width, height);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = viewModel ?? model();
    Widget there(String where) {
      visited.add(where);
      return Scaffold(body: Text(where));
    }

    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => Scaffold(body: page(vm)),
        ),
        GoRoute(
          path: '/over/teams/:id',
          builder: (_, s) => there('team ${s.pathParameters['id']}'),
        ),
        GoRoute(
          path: '/players/:uid',
          builder: (_, s) => there('player ${s.pathParameters['uid']}'),
        ),
        GoRoute(
          path: '/teams/new',
          builder: (_, s) => there('new ${s.uri.queryParameters['kind']}'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light, routerConfig: router),
    );
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
    return vm;
  }

  Finder labelled(String label) => find.bySemanticsLabel(label);

  Future<void> press(WidgetTester tester, Finder f) async {
    await tester.ensureVisible(f.first);
    await tester.pumpAndSettle();
    await tester.tap(f.first);
    await tester.pumpAndSettle();
  }

  group('states', () {
    testWidgets('the rows, as the mockup', (tester) async {
      await pump(tester);
      for (final text in [
        'Near you',
        'Denver, CO',
        'Within 25 miles',
        'Change',
        'Communities to join',
        'Teams to follow',
        'Athletes to follow',
        'Denver Open Pickup',
        'Mixed · Club',
        'Boulder, CO · 24 mi',
        'Sam Ortiz',
      ]) {
        expect(find.text(text), findsWidgets, reason: text);
      }
      expect(find.text('School or club'), findsOneWidget);
      expect(find.text('Join'), findsOneWidget);
      expect(find.text('Ask to join'), findsNWidgets(2));
      expect(find.text('Follow'), findsNWidgets(4));
      expect(find.text('Farther away'), findsNothing);
    });

    testWidgets('each row is hidden when empty', (tester) async {
      repo.pageFor = (_, miles) => NearbyPage(
        place: denver,
        miles: miles,
        teams: [team('t1', 'Altitude')],
      );
      await pump(tester);
      expect(find.text('Teams to follow'), findsOneWidget);
      expect(find.text('Communities to join'), findsNothing);
      expect(find.text('Athletes to follow'), findsNothing);
      expect(find.text('See all'), findsNothing, reason: 'one card fits');
    });

    testWidgets('loading', (tester) async {
      final gate = repo.gates['p-denver'] = Completer<void>();
      await pump(tester, settle: false);
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Looking nearby…'), findsOneWidget);
      expect(find.text('Near you'), findsOneWidget);
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('first visit', (tester) async {
      location.access = LocationAccess.denied;
      await pump(tester);
      expect(find.text('Find ultimate near you'), findsOneWidget);
      expect(
        find.text(
          'Pick a place to see communities, teams and athletes around it.',
        ),
        findsOneWidget,
      );
      expect(find.text('City or ZIP code'), findsOneWidget);
      expect(find.text('Use my current location'), findsOneWidget);
      expect(find.text(locationPrivacyNote), findsOneWidget);
      expect(find.text('Change'), findsNothing);
      expect(location.requests, 0);
    });

    testWidgets('first visit: refused, with a Settings button', (tester) async {
      location
        ..access = LocationAccess.denied
        ..onRequest = LocationAccess.deniedForever;
      await pump(tester);
      await press(tester, find.text('Use my current location'));
      expect(find.text(locationOffMessage), findsOneWidget);
      await press(tester, find.text('Settings'));
      expect(location.opened, [LocationAccess.deniedForever]);
    });

    testWidgets('first visit: allowed', (tester) async {
      location.access = LocationAccess.denied;
      await pump(tester);
      await press(tester, find.text('Use my current location'));
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('nothing found', (tester) async {
      repo
        ..nearest = alamosa
        ..pageFor = (_, miles) => NearbyPage(
          place: alamosa,
          miles: miles,
          athletes: const [sam],
          farther: [community('c1', 'Denver Open Pickup', miles: 165)],
        );
      await pump(tester);
      expect(find.text('Nothing within 25 miles yet'), findsOneWidget);
      expect(
        find.text(
          'Look a little farther, or start something for players in '
          'Alamosa.',
        ),
        findsOneWidget,
      );
      expect(find.text('Athletes to follow'), findsOneWidget);
      expect(find.text('Farther away'), findsOneWidget);
      expect(find.text('Denver, CO · 165 mi'), findsOneWidget);

      await press(tester, find.text('Search within 100 miles'));
      expect(repo.loads.last, ('p-alamosa', 100));
      expect(find.text('Nothing within 100 miles yet'), findsOneWidget);
      expect(find.text('Search within 100 miles'), findsNothing);

      await press(tester, find.text('Start a pickup community'));
      expect(visited, contains('new community'));
    });

    testWidgets('an error, with Retry', (tester) async {
      repo.nearbyError = const ApiException('internal', 'It broke.');
      await pump(tester);
      expect(find.text('It broke.'), findsOneWidget);
      repo.nearbyError = null;
      await press(tester, find.text('Retry'));
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('an error with no words of its own', (tester) async {
      repo.nearbyError = Exception('boom');
      await pump(tester);
      expect(find.text("Couldn't load what's near you."), findsOneWidget);
    });

    testWidgets('says it is finding the place first', (tester) async {
      final slow = _SlowLocation();
      location = slow;
      await pump(tester, settle: false);
      expect(find.text('Finding your location…'), findsOneWidget);
      slow.gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Finding your location…'), findsNothing);
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('too many requests: Retry, and nothing on its own', (
      tester,
    ) async {
      repo.nearbyError = const ApiException(
        'resource_exhausted',
        'Too many. Wait a minute.',
      );
      await pump(tester);
      expect(find.text('Too many. Wait a minute.'), findsOneWidget);
      await tester.pump(const Duration(minutes: 1));
      expect(repo.loads, hasLength(1));
      await press(tester, find.text('Retry'));
      expect(repo.loads, hasLength(2));
      expect(find.text('Too many. Wait a minute.'), findsOneWidget);
    });

    testWidgets('an unfinished account: its refusal, not asked again', (
      tester,
    ) async {
      repo.nearbyError = const ApiException(
        accountIncompleteCode,
        'Finish setting up your account.',
      );
      await pump(tester);
      expect(find.text('Finish setting up your account.'), findsOneWidget);
      expect(find.text('Finish setting up'), findsOneWidget);
      expect(find.text('Retry'), findsNothing);
      await tester.pump(const Duration(minutes: 1));
      expect(repo.loads, hasLength(1));
    });

    testWidgets('offline', (tester) async {
      repo.nearbyError = _offline;
      await pump(tester);
      expect(find.text("You're offline"), findsOneWidget);
      expect(
        find.text(
          "Couldn't reach Hylite. Check your connection and try again.",
        ),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsOneWidget);
    });

    testWidgets('a server without the endpoint: nothing', (tester) async {
      repo.nearbyError = const ApiException('not_found', 'No such endpoint.');
      await pump(tester);
      expect(find.text('Near you'), findsNothing);
      expect(tester.getSize(find.byType(NearbySection)).height, 0);
    });

    testWidgets('worked out again when Discover shows again', (tester) async {
      var now = DateTime(2027);
      final vm = NearbyViewModel(
        nearbyRepository: repo,
        locationService: location,
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: teams,
        followRepository: follows,
        clock: () => now,
      );
      addTearDown(vm.dispose);
      var showing = true;
      late StateSetter set;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: StatefulBuilder(
            builder: (_, s) {
              set = s;
              return TickerMode(
                enabled: showing,
                child: Scaffold(body: page(vm)),
              );
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(location.readings, 1);
      set(() => showing = false);
      await tester.pumpAndSettle();
      now = now.add(const Duration(minutes: 11));
      set(() => showing = true);
      await tester.pumpAndSettle();
      expect(location.readings, 2);
    });
  });

  group('the buttons', () {
    testWidgets('join, ask and follow', (tester) async {
      await pump(tester);
      await press(tester, labelled('Join: Denver Open Pickup'));
      expect(labelled('Joined: Denver Open Pickup'), findsOneWidget);
      await press(tester, labelled('Ask to join: Mile High Pickup'));
      expect(labelled('Requested: Mile High Pickup'), findsOneWidget);
      await press(tester, labelled('Follow: Altitude'));
      expect(labelled('Following: Altitude'), findsOneWidget);
      await press(tester, labelled('Follow: Sam Ortiz'));
      expect(labelled('Following: Sam Ortiz'), findsOneWidget);
      // The cards stay, and nothing opened.
      expect(find.text('Denver Open Pickup'), findsOneWidget);
      expect(visited, isEmpty);
    });

    testWidgets('a refusal is said and the button stays', (tester) async {
      teams.refuse = const ApiException(
        'failed_precondition',
        'You must be 16 or older.',
      );
      follows.actionError = const ApiException('permission_denied', 'No.');
      await pump(tester);
      await press(tester, labelled('Join: Denver Open Pickup'));
      expect(find.text('You must be 16 or older.'), findsOneWidget);
      expect(labelled('Join: Denver Open Pickup'), findsOneWidget);
      await press(tester, labelled('Ask to join: Mile High Pickup'));
      expect(labelled('Ask to join: Mile High Pickup'), findsOneWidget);
      await press(tester, labelled('Follow: Sam Ortiz'));
      expect(find.text('No.'), findsOneWidget);
      expect(labelled('Follow: Sam Ortiz'), findsOneWidget);
    });

    testWidgets('failures with no words of their own', (tester) async {
      teams.refuse = Exception('boom');
      await pump(tester);
      await press(tester, labelled('Join: Denver Open Pickup'));
      expect(find.text("Couldn't do that. Try again."), findsOneWidget);
    });

    testWidgets('a request already waiting is Requested, disabled', (
      tester,
    ) async {
      repo.pageFor = (_, miles) => NearbyPage(
        place: denver,
        miles: miles,
        communities: [
          community('c9', 'Asked Club', approval: true, requested: true),
        ],
      );
      await pump(tester);
      expect(labelled('Requested: Asked Club'), findsOneWidget);
      expect(find.text('Ask to join'), findsNothing);
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, 'Requested'),
            )
            .onPressed,
        isNull,
      );
    });

    testWidgets('a card opens its page', (tester) async {
      await pump(tester);
      await press(tester, find.text('Denver Open Pickup'));
      expect(visited, contains('team c1'));
    });

    testWidgets('an athlete card opens their profile', (tester) async {
      await pump(tester);
      await press(tester, find.text('Sam Ortiz'));
      expect(visited, contains('player a1'));
    });

    testWidgets('See all lists the same cards, which work', (tester) async {
      await pump(tester);
      await press(tester, find.text('See all'));
      expect(find.byType(NearbyListScreen), findsOneWidget);
      expect(find.text('Communities to join'), findsWidgets);
      await press(tester, labelled('Join: Denver Open Pickup'));
      expect(labelled('Joined: Denver Open Pickup'), findsOneWidget);
      await press(tester, find.text('Front Range Ultimate'));
      expect(visited, contains('team c3'));
    });
  });

  group('Choose a location', () {
    const boulderMatch = PlaceMatch(place: boulder, detail: 'United States');

    Future<void> openSheet(WidgetTester tester) async {
      await press(tester, find.text('Change'));
      expect(find.text('Choose a location'), findsOneWidget);
    }

    Future<void> type(WidgetTester tester, String text) async {
      await tester.enterText(find.byType(TextField), text);
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
    }

    testWidgets('searches after a pause; pick, distance, show', (tester) async {
      repo.places['Boul'] = const [boulderMatch];
      await pump(tester, height: 900);
      await openSheet(tester);
      await tester.enterText(find.byType(TextField), 'Boul');
      await tester.pump(const Duration(milliseconds: 250));
      expect(repo.searches, isEmpty);
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
      expect(repo.searches, ['Boul']);
      await press(tester, find.text('Boulder, CO'));
      await press(tester, find.text('50 mi'));
      await press(tester, find.text("Show what's nearby"));
      expect(find.text('Choose a location'), findsNothing);
      expect(find.text('Boulder, CO'), findsWidgets);
      expect(find.text('Within 50 miles'), findsOneWidget);
      expect(repo.loads.last, ('p-boulder', 50));
      expect(repo.saved[testUser.uid]!.mode, NearbyMode.chosen);
    });

    testWidgets('a distance alone applies to the place showing', (
      tester,
    ) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      await press(tester, find.text('10 mi'));
      await press(tester, find.text("Show what's nearby"));
      expect(repo.loads.last, ('p-denver', 10));
    });

    testWidgets('no matches and a failed search', (tester) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      await type(tester, 'Nowhere');
      expect(find.text('No places found.'), findsOneWidget);
      repo.searchError = _offline;
      await type(tester, 'Elsewhere');
      expect(
        find.text(
          "Couldn't reach Hylite. Check your connection and try again.",
        ),
        findsOneWidget,
      );
      repo.searchError = null;
      final sent = repo.searches.length;
      await press(tester, find.text('Retry'));
      expect(repo.searches, hasLength(sent + 1));
      expect(find.text('No places found.'), findsOneWidget);
    });

    testWidgets('a server without place search: sheet and section go', (
      tester,
    ) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      repo.searchError = const ApiException('not_found', 'No such endpoint.');
      await type(tester, 'Boul');
      expect(find.text('Choose a location'), findsNothing);
      expect(find.text('Near you'), findsNothing);
      expect(find.text('No such endpoint.'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a server without nearest: sheet and section go', (
      tester,
    ) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      repo.nearestError = const ApiException('not_found', 'No such endpoint.');
      // Worked out lately, so only the button asks.
      await press(tester, find.text('Use my current location'));
      expect(find.text('Choose a location'), findsNothing);
      expect(find.text('Near you'), findsNothing);
      expect(find.text(locationFailedMessage), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a server without nearest hides the first-visit card', (
      tester,
    ) async {
      location.access = LocationAccess.denied;
      await pump(tester, height: 900);
      location.onRequest = LocationAccess.granted;
      repo.nearestError = const ApiException('not_found', 'No such endpoint.');
      await press(tester, find.text('Use my current location'));
      expect(find.text('Near you'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    test('a picker with no one to tell keeps a 404 as a failure', () async {
      repo.searchError = const ApiException('not_found', 'No such endpoint.');
      final picker = LocationPickerViewModel(nearbyRepository: repo);
      addTearDown(picker.dispose);
      picker.search('Boul');
      await Future<void>.delayed(LocationPickerViewModel.searchDelay * 2);
      expect(picker.error, isNotNull);
      expect(picker.noMatches, isFalse);
    });

    testWidgets('punctuation alone is not searched', (tester) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      await type(tester, 'a.');
      expect(repo.searches, isEmpty);
      expect(find.text('No places found.'), findsNothing);
    });

    testWidgets('says how many places it found', (tester) async {
      repo.places['Boul'] = const [boulderMatch];
      repo.places['Bo'] = const [
        boulderMatch,
        PlaceMatch(place: denver, detail: 'United States'),
      ];
      await pump(tester, height: 900);
      await openSheet(tester);
      await type(tester, 'Boul');
      expect(labelled('1 place found.'), findsOneWidget);
      await type(tester, 'Bo');
      expect(labelled('2 places found.'), findsOneWidget);
      repo.searchError = Exception('boom');
      await type(tester, 'Elsewhere');
      expect(find.text("Couldn't search. Try again."), findsOneWidget);
    });

    testWidgets('current location: no reading, then no city', (tester) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      location.fix = null;
      await press(tester, find.text('Use my current location'));
      expect(find.text(locationFailedMessage), findsOneWidget);
      location.fix = LocationFix(
        lat: 1,
        lng: 2,
        accuracy: 1500,
        time: DateTime(2027),
      );
      repo.nearest = null;
      await press(tester, find.text('Use my current location'));
      expect(find.text(locationNoCityMessage), findsOneWidget);
    });

    testWidgets('with no place, the button waits for a pick', (tester) async {
      location.access = LocationAccess.denied;
      repo.places['80302'] = const [
        PlaceMatch(place: boulder, detail: 'ZIP code 80302'),
      ];
      await pump(tester, height: 900);
      await press(tester, find.text('City or ZIP code'));
      FilledButton show() => tester.widget(
        find.widgetWithText(FilledButton, "Show what's nearby"),
      );
      expect(show().onPressed, isNull);
      await type(tester, '80302');
      expect(find.text('ZIP code 80302'), findsOneWidget);
      await press(tester, find.text('Boulder, CO'));
      expect(show().onPressed, isNotNull);
    });

    testWidgets('Use my current location closes it', (tester) async {
      await pump(tester, height: 900);
      await openSheet(tester);
      repo.nearest = boulder;
      await press(tester, find.text('Use my current location'));
      expect(find.text('Choose a location'), findsNothing);
      expect(find.text('Boulder, CO'), findsWidgets);
    });

    testWidgets('refused: says so, and offers Settings', (tester) async {
      await pump(tester, height: 900);
      location
        ..access = LocationAccess.denied
        ..onRequest = LocationAccess.denied;
      await openSheet(tester);
      await press(tester, find.text('Use my current location'));
      expect(find.text(locationOffMessage), findsOneWidget);
      expect(find.text('Settings'), findsOneWidget);
    });

    testWidgets('credits GeoNames with a link', (tester) async {
      final opened = <Uri>[];
      final vm = model();
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: ChooseLocationSheet(
              viewModel: vm,
              openLink: (u) async {
                opened.add(u);
                return true;
              },
            ),
          ),
        ),
      );
      await press(tester, find.text('Place data from GeoNames'));
      expect(opened, [Uri.parse('https://www.geonames.org')]);
    });
  });

  group('after the review', () {
    const boulderMatch = PlaceMatch(place: boulder, detail: 'United States');

    List<String> said(WidgetTester tester) => [
      for (final a in tester.takeAnnouncements()) a.message,
    ];

    FilledButton show(WidgetTester tester) =>
        tester.widget(find.widgetWithText(FilledButton, "Show what's nearby"));

    Finder searchBox() => find.byType(TextField);

    testWidgets('Join, Ask to join and Follow say what they did', (
      tester,
    ) async {
      await pump(tester);
      said(tester);
      for (final (button, words) in [
        ('Join: Denver Open Pickup', 'Joined: Denver Open Pickup'),
        ('Ask to join: Mile High Pickup', 'Requested: Mile High Pickup'),
        ('Follow: Altitude', 'Following: Altitude'),
        ('Follow: Sam Ortiz', 'Following: Sam Ortiz'),
      ]) {
        await press(tester, labelled(button));
        expect(said(tester), [words]);
      }
    });

    testWidgets('a refused button announces no success', (tester) async {
      teams.refuse = Exception('boom');
      await pump(tester);
      said(tester);
      await press(tester, labelled('Join: Denver Open Pickup'));
      expect(said(tester), isNot(contains('Joined: Denver Open Pickup')));
    });

    testWidgets('typed text without a pick holds Show back', (tester) async {
      repo.places['Boul'] = const [boulderMatch];
      await pump(tester, height: 900);
      await press(tester, find.text('Change'));
      expect(show(tester).onPressed, isNotNull);
      await tester.enterText(searchBox(), 'Boul');
      await tester.pump();
      expect(show(tester).onPressed, isNull, reason: 'before the answer');
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
      expect(show(tester).onPressed, isNull, reason: 'nothing picked');
      await tester.enterText(searchBox(), '');
      await tester.pumpAndSettle();
      expect(show(tester).onPressed, isNotNull);
    });

    for (final early in [false, true]) {
      testWidgets('the Search key picks the first result, '
          '${early ? 'when it arrives' : 'once listed'}', (tester) async {
        repo.places['Bo'] = const [
          boulderMatch,
          PlaceMatch(place: denver, detail: 'United States'),
        ];
        await pump(tester, height: 900);
        await press(tester, find.text('Change'));
        await tester.enterText(searchBox(), 'Bo');
        if (!early) {
          await tester.pump(const Duration(milliseconds: 350));
          await tester.pumpAndSettle();
        }
        await tester.testTextInput.receiveAction(TextInputAction.search);
        await tester.pump(const Duration(milliseconds: 350));
        await tester.pumpAndSettle();
        expect(repo.searches, ['Bo']);
        await press(tester, find.text("Show what's nearby"));
        expect(repo.loads.last, ('p-boulder', 25));
      });
    }

    testWidgets('the Search key sends a failed search again', (tester) async {
      repo.places['Boul'] = const [boulderMatch];
      repo.searchError = _offline;
      await pump(tester, height: 900);
      await press(tester, find.text('Change'));
      await tester.enterText(searchBox(), 'Boul');
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
      repo.searchError = null;
      await tester.showKeyboard(searchBox());
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(repo.searches, ['Boul', 'Boul']);
      expect(show(tester).onPressed, isNotNull);
    });

    testWidgets('Use my current location shows that it is working', (
      tester,
    ) async {
      final slow = _SlowLocation()..access = LocationAccess.denied;
      location = slow;
      await pump(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      await tester.tap(find.text('Use my current location'));
      await tester.pump();
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(
        tester
            .widget<CircularProgressIndicator>(
              find.byType(CircularProgressIndicator),
            )
            .semanticsLabel,
        'Finding your location…',
      );
      slow.gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('"See all" and "Change" say what they are for', (tester) async {
      await pump(tester);
      expect(labelled('See all: Communities to join'), findsOneWidget);
      expect(labelled('Change location'), findsOneWidget);
      await press(tester, labelled('Change location'));
      expect(find.text('Choose a location'), findsOneWidget);
      expect(
        tester.widget<TextField>(searchBox()).autofocus,
        isFalse,
        reason: 'no keyboard over the sheet when only changing',
      );
    });

    testWidgets("the first visit's field opens the box ready to type", (
      tester,
    ) async {
      location.access = LocationAccess.denied;
      await pump(tester, height: 900);
      await press(tester, find.text('City or ZIP code'));
      expect(
        tester
            .widget<EditableText>(find.byType(EditableText))
            .focusNode
            .hasFocus,
        isTrue,
      );
    });

    testWidgets('the four distances share a line at 360, with no check', (
      tester,
    ) async {
      await pump(tester, height: 900);
      await press(tester, find.text('Change'));
      final tops = {
        for (final m in nearbyMiles) tester.getTopLeft(find.text('$m mi')).dy,
      };
      expect(tops, hasLength(1));
      for (final chip in tester.widgetList<ChoiceChip>(
        find.byType(ChoiceChip),
      )) {
        expect(chip.showCheckmark, isFalse);
      }
      expect(labelled('100 miles'), findsOneWidget);
    });

    testWidgets('rows are spaced the same with and without "See all"', (
      tester,
    ) async {
      repo.pageFor = (_, miles) => NearbyPage(
        place: denver,
        miles: miles,
        communities: denverPage().communities,
        teams: [team('t1', 'Altitude')],
        athletes: const [sam],
      );
      await pump(tester);
      expect(find.text('See all'), findsOneWidget);
      double gap(String title) =>
          tester
              .getTopLeft(
                find
                    .byType(NearbyCardLine)
                    .at(
                      const [
                        'Communities to join',
                        'Teams to follow',
                        'Athletes to follow',
                      ].indexOf(title),
                    ),
              )
              .dy -
          tester.getTopLeft(find.text(title)).dy;
      expect(gap('Teams to follow'), gap('Communities to join'));
      expect(gap('Athletes to follow'), gap('Communities to join'));
    });

    for (final scale in [1.0, 2.0]) {
      testWidgets('buttons sit at the foot of a row, text ${scale}x', (
        tester,
      ) async {
        await loadAppFonts(tester);
        repo.pageFor = (_, miles) => NearbyPage(
          place: denver,
          miles: miles,
          communities: [
            community('c1', 'Denver Open Pickup'),
            community('c2', 'A very long community name that wraps over'),
          ],
        );
        await pumpInApp(
          tester,
          page(model()),
          width: 768,
          height: 2000,
          textScale: scale,
        );
        expect(tester.takeException(), isNull);
        final buttons = find.widgetWithText(FilledButton, 'Join');
        expect(buttons, findsNWidgets(2));
        expect(
          tester.getBottomLeft(buttons.first).dy,
          tester.getBottomLeft(buttons.last).dy,
        );
      });
    }

    testWidgets("cards' sub-text is 14, as on the website", (tester) async {
      await pump(tester);
      for (final text in ['Mixed · Club', 'Boulder, CO · 24 mi']) {
        expect(
          tester.widget<Text>(find.text(text).first).style!.fontSize,
          14,
          reason: text,
        );
      }
    });

    testWidgets('"See all" fits at 200% text', (tester) async {
      await loadAppFonts(tester);
      final vm = model();
      await vm.opened();
      for (final kind in NearbyKind.values) {
        await expectNoOverflowWithLargeText(
          tester,
          NearbyListScreen(viewModel: vm, kind: kind),
          height: 900,
        );
      }
    });

    testWidgets('offline with old results says so above them', (tester) async {
      var now = DateTime(2027);
      final vm = NearbyViewModel(
        nearbyRepository: repo,
        locationService: location,
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: teams,
        followRepository: follows,
        clock: () => now,
      );
      addTearDown(vm.dispose);
      const words =
          "Couldn't reach Hylite. Check your connection and try again.";
      await pump(tester, viewModel: vm);
      expect(find.text(words), findsNothing);

      Future<void> again(Exception? error) async {
        repo.nearbyError = error;
        now = now.add(const Duration(minutes: 11));
        await vm.opened();
        await tester.pumpAndSettle();
      }

      await again(_offline);
      expect(find.text(words), findsOneWidget);
      expect(
        tester.getTopLeft(find.text(words)).dy,
        lessThan(tester.getTopLeft(find.text('Communities to join')).dy),
      );
      await again(null);
      expect(find.text(words), findsNothing);
      await again(const ApiException('internal', 'It broke.'));
      expect(find.text(words), findsNothing);
      expect(find.text('Communities to join'), findsOneWidget);
    });

    testWidgets('nothing within reach: farther away before athletes, '
        'and it fits at 200%', (tester) async {
      await loadAppFonts(tester);
      repo
        ..nearest = alamosa
        ..pageFor = (_, miles) => NearbyPage(
          place: alamosa,
          miles: miles,
          athletes: const [sam],
          farther: [community('c1', 'Denver Open Pickup', miles: 165)],
        );
      await expectNoOverflowWithLargeText(tester, page(model()), height: 3000);
      expect(
        tester.getTopLeft(find.text('Farther away')).dy,
        lessThan(tester.getTopLeft(find.text('Athletes to follow')).dy),
      );
    });
  });

  group('layout and accessibility', () {
    testWidgets('a tablet shows more of each row', (tester) async {
      await pump(tester, width: 768);
      expect(
        tester.getTopRight(find.text('Front Range Ultimate')).dx,
        lessThan(768),
      );
      expect(find.text('See all'), findsNothing);
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('meets the guidelines, ${theme.name}', (tester) async {
        await pumpInApp(
          tester,
          page(model()),
          theme: theme,
          width: 768,
          height: 1600,
        );
        await expectAccessible(tester);
      });
    }

    testWidgets('the first visit and nothing found meet them too', (
      tester,
    ) async {
      location.access = LocationAccess.denied;
      await pumpInApp(tester, page(model()), height: 900);
      await expectAccessible(tester);
      location.access = LocationAccess.granted;
      repo.pageFor = (_, miles) => NearbyPage(place: denver, miles: miles);
      await pumpInApp(tester, page(model()), height: 900, width: 361);
      await expectAccessible(tester);
    });

    testWidgets('the sheet with results meets the guidelines', (tester) async {
      repo.places['Boul'] = const [
        PlaceMatch(place: boulder, detail: 'United States'),
      ];
      final vm = model();
      await vm.opened();
      await pumpInApp(tester, ChooseLocationSheet(viewModel: vm), height: 1000);
      await tester.enterText(find.byType(TextField), 'Boul');
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
      await expectAccessible(tester);
    });

    testWidgets('fits at text scale 2.0: rows', (tester) async {
      await loadAppFonts(tester);
      await expectNoOverflowWithLargeText(tester, page(model()), height: 3000);
    });

    testWidgets('fits at text scale 2.0: first visit, nothing found, sheet', (
      tester,
    ) async {
      await loadAppFonts(tester);
      location.access = LocationAccess.denied;
      await expectNoOverflowWithLargeText(tester, page(model()), height: 1400);
      location.access = LocationAccess.granted;
      repo.pageFor = (_, miles) => NearbyPage(place: denver, miles: miles);
      await expectNoOverflowWithLargeText(
        tester,
        page(model()),
        height: 1400,
        width: 320,
      );
      await expectNoOverflowWithLargeText(
        tester,
        ChooseLocationSheet(viewModel: model()),
      );
    });

    testWidgets('goldens: the rows', skip: goldenSkip != null, (tester) async {
      await expectGoldens(
        tester,
        page(model()),
        'near_you',
        widths: const [GoldenWidth.phone, GoldenWidth.tablet],
        height: 1100,
      );
    });

    testWidgets('goldens: first visit', skip: goldenSkip != null, (
      tester,
    ) async {
      location.access = LocationAccess.denied;
      await expectGoldens(tester, page(model()), 'near_you_first');
    });

    testWidgets('goldens: nothing found', skip: goldenSkip != null, (
      tester,
    ) async {
      repo
        ..nearest = alamosa
        ..pageFor = (_, miles) => NearbyPage(
          place: alamosa,
          miles: miles,
          farther: [community('c1', 'Denver Open Pickup', miles: 165)],
        );
      await expectGoldens(tester, page(model()), 'near_you_empty', height: 700);
    });

    testWidgets('goldens: choose a location', skip: goldenSkip != null, (
      tester,
    ) async {
      final vm = model();
      await vm.opened();
      await expectGoldens(
        tester,
        ChooseLocationSheet(viewModel: vm),
        'near_you_sheet',
      );
    });
  });
}
