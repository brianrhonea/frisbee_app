// Host an event, Option A: mirrors the website's HostEvent tests
// (apps/web/tests/unit/HostEvent.test.tsx): three equal type cards, one
// "Host as" row that opens a picker, Continue to the form.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/tournaments/view_models/host_event_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/host_event_screen.dart';
import 'package:frisbee_app/ui/core/ui/skeleton.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

class _MapPrefs implements SharedPreferencesService {
  final values = <String, String>{};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;

  @override
  Future<void> remove(String key) async => values.remove(key);
}

Team _team(
  String id,
  String name, {
  TeamKind kind = TeamKind.team,
  bool official = false,
  CompetitionLevel level = CompetitionLevel.club,
  Division division = Division.open,
}) => Team.fromMap(id, {
  'name': name,
  'kind': kind.name,
  'level': level.name,
  'division': division.name,
  'ownerId': 'me',
  'members': {'me': 'owner'},
  'official': official,
});

/// The website test's hosts: Hylite Events (official), Atlas, Brick,
/// Lincoln High, Sunday Pickup.
final _all = [
  _team('hy', 'Hylite Events', kind: TeamKind.organization, official: true),
  _team('a', 'Atlas'),
  _team('b', 'Brick'),
  _team('s', 'Lincoln High', kind: TeamKind.organization),
  _team('c', 'Sunday Pickup', kind: TeamKind.community),
];

/// go_router resolves its first route a frame late: pump past it, then settle.
Future<void> settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pumpAndSettle();
}

void main() {
  late FakeTeamRepository teams;
  late _MapPrefs prefs;
  String? pushed;

  setUp(() {
    teams = FakeTeamRepository();
    prefs = _MapPrefs();
    pushed = null;
  });

  FakeAuthRepository me() => FakeAuthRepository(
    user: const AppUser(uid: 'me', email: 'me@x.com', displayName: 'Me'),
  );

  HostEventViewModel makeVm() => HostEventViewModel(
    teamRepository: teams,
    authRepository: me(),
    prefs: prefs,
  );

  Widget app(HostEventViewModel vm) => MaterialApp.router(
    theme: AppTheme.light,
    routerConfig: GoRouter(
      initialLocation: "/",
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => HostEventScreen(viewModel: vm),
        ),
        GoRoute(
          path: '/tournaments/new',
          builder: (_, state) {
            pushed = state.uri.toString();
            return const Scaffold(body: Text('The form'));
          },
        ),
      ],
    ),
  );

  Future<HostEventViewModel> open(
    WidgetTester tester,
    List<Team> hosts, {
    double width = 360,
    double height = 1800,
  }) async {
    tester.view.physicalSize = Size(width, height);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    for (final t in hosts) {
      teams.teams[t.id] = t;
    }
    final vm = makeVm();
    addTearDown(vm.dispose);
    await tester.pumpWidget(app(vm));
    await settle(tester);
    return vm;
  }

  Future<void> openSheet(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('host-as-row')));
    await settle(tester);
  }

  Future<void> goContinue(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('host-continue')));
    await settle(tester);
  }

  Finder inSheet(Finder f) =>
      find.descendant(of: find.byType(BottomSheet), matching: f);

  group('type cards', () {
    testWidgets('three cards, each with its one-line description', (
      tester,
    ) async {
      await open(tester, _all);
      expect(find.text('What are you hosting?'), findsOneWidget);
      expect(find.text('Tournament'), findsOneWidget);
      expect(find.text('League'), findsOneWidget);
      expect(find.text('Hat tournament'), findsOneWidget);
      expect(
        find.text('One or two days. Teams apply, you seed pools and brackets.'),
        findsOneWidget,
      );
      expect(
        find.text('A weekly season with standings and optional playoffs.'),
        findsOneWidget,
      );
      expect(
        find.text('Players sign up alone and you draft balanced teams.'),
        findsOneWidget,
      );
    });

    testWidgets('phone: full-width cards of equal height, at least 84', (
      tester,
    ) async {
      await open(tester, _all);
      final sizes = [
        for (final t in ['tournament', 'league', 'hat'])
          tester.getSize(find.byKey(ValueKey('host-type-$t'))),
      ];
      expect(sizes.map((s) => s.height).toSet(), hasLength(1));
      expect(sizes.first.height, greaterThanOrEqualTo(84));
      // Full width of the page less its 16 px edges.
      expect(sizes.map((s) => s.width), everyElement(360 - 32));
      // The icon tile is 44.
      expect(
        tester.getSize(find.byKey(const ValueKey('host-type-icon-league'))),
        const Size(44, 44),
      );
      // Stacked, in the app's order.
      final tops = [
        for (final t in ['tournament', 'league', 'hat'])
          tester.getTopLeft(find.byKey(ValueKey('host-type-$t'))).dy,
      ];
      expect(tops, [...tops]..sort());
    });

    testWidgets('equal height holds when a description wraps (large text)', (
      tester,
    ) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.6;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await open(tester, _all);
      final heights = {
        for (final t in ['tournament', 'league', 'hat'])
          tester.getSize(find.byKey(ValueKey('host-type-$t'))).height,
      };
      expect(heights, hasLength(1));
      expect(tester.takeException(), isNull);
    });

    testWidgets('tablet: three equal cards side by side', (tester) async {
      await open(tester, _all, width: 768);
      final boxes = [
        for (final t in ['tournament', 'league', 'hat'])
          tester.getRect(find.byKey(ValueKey('host-type-$t'))),
      ];
      expect(boxes.map((r) => r.top).toSet(), hasLength(1));
      expect(boxes.map((r) => r.height).toSet(), hasLength(1));
      expect(boxes.map((r) => r.width.round()).toSet(), hasLength(1));
      expect(boxes[0].right, lessThan(boxes[1].left));
      expect(boxes[1].right, lessThan(boxes[2].left));
    });

    testWidgets('League is selected to start; picking a card moves it', (
      tester,
    ) async {
      final vm = await open(tester, _all);
      expect(vm.type, HostedType.league);
      await tester.tap(find.text('Tournament'));
      await settle(tester);
      expect(vm.type, HostedType.tournament);
      // Selected: the card reads as checked, the others do not.
      final handle = tester.ensureSemantics();
      expect(
        tester.getSemantics(find.byKey(const ValueKey('host-type-tournament'))),
        matchesSemantics(
          label:
              'Tournament. One or two days. Teams apply, you seed pools and '
              'brackets.',
          isInMutuallyExclusiveGroup: true,
          hasCheckedState: true,
          isChecked: true,
          hasTapAction: true,
        ),
      );
      handle.dispose();
    });
  });

  group('default host', () {
    testWidgets('the first official host', (tester) async {
      final vm = await open(tester, _all);
      expect(vm.host!.id, 'hy');
      expect(find.text('Hylite Events'), findsOneWidget);
      expect(find.text('Official event'), findsOneWidget);
    });

    testWidgets('else the first team alphabetically', (tester) async {
      final vm = await open(tester, _all.where((t) => !t.official).toList());
      expect(vm.host!.id, 'a');
      expect(find.text('Atlas'), findsOneWidget);
    });

    test('else the first host when there is no team', () {
      expect(
        HostEventViewModel.defaultHost([
          _team('s', 'Lincoln', kind: TeamKind.organization),
          _team('c', 'Pickup', kind: TeamKind.community),
        ])!.id,
        's',
      );
      expect(HostEventViewModel.defaultHost([]), isNull);
    });

    testWidgets('uses the remembered host when it is still valid', (
      tester,
    ) async {
      prefs.values[HostEventViewModel.hostAsKey] = 'b';
      final vm = await open(tester, _all);
      expect(vm.host!.id, 'b');
      expect(find.text('Brick'), findsOneWidget);
      await goContinue(tester);
      expect(pushed, '/tournaments/new?host=b&type=league');
    });

    testWidgets('ignores a remembered host that is no longer there', (
      tester,
    ) async {
      prefs.values[HostEventViewModel.hostAsKey] = 'gone';
      final vm = await open(tester, _all);
      expect(vm.host!.id, 'hy');
    });

    testWidgets('the row shows name, subtitle, Change and the hint', (
      tester,
    ) async {
      await open(tester, _all.where((t) => !t.official).toList());
      expect(find.text('Host as'), findsOneWidget);
      expect(find.text('Atlas'), findsOneWidget);
      expect(find.text('Club team · Open'), findsOneWidget);
      expect(find.text('Change'), findsOneWidget);
      expect(
        find.text(
          'You can host as any team, school, club or community where you '
          'manage events.',
        ),
        findsOneWidget,
      );
    });

    test('subtitles say what each host is', () {
      expect(
        HostEventViewModel.subtitleOf(_team('a', 'A')),
        'Club team · Open',
      );
      expect(
        HostEventViewModel.subtitleOf(
          _team(
            'a',
            'A',
            level: CompetitionLevel.college,
            division: Division.women,
          ),
        ),
        'College team · Women',
      );
      expect(
        HostEventViewModel.subtitleOf(
          _team('o', 'O', kind: TeamKind.organization),
        ),
        'School or club',
      );
      expect(
        HostEventViewModel.subtitleOf(
          _team('c', 'C', kind: TeamKind.community),
        ),
        'Pickup community',
      );
      expect(
        HostEventViewModel.subtitleOf(
          _team('h', 'H', kind: TeamKind.organization, official: true),
        ),
        'Official event',
      );
    });
  });

  group('the Host as sheet', () {
    testWidgets(
      'titled, with a close button; official first in the staff box',
      (tester) async {
        await open(tester, _all);
        await openSheet(tester);
        expect(inSheet(find.text('Host as')), findsOneWidget);
        expect(inSheet(find.byTooltip('Close')), findsOneWidget);
        final staff = find.byKey(const Key('host-staff'));
        expect(staff, findsOneWidget);
        expect(
          find.descendant(of: staff, matching: find.text('HYLITE STAFF')),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: staff,
            matching: find.text('Official event · verified badge'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(of: staff, matching: find.text('Verified')),
          findsOneWidget,
        );
        expect(
          find.descendant(of: staff, matching: find.text('Hylite Events')),
          findsOneWidget,
        );
        // Then Teams, Schools and clubs, Communities, in that order.
        double y(String text) => tester.getTopLeft(inSheet(find.text(text))).dy;
        expect(y('HYLITE STAFF'), lessThan(y('Teams')));
        expect(y('Teams'), lessThan(y('Schools and clubs')));
        expect(y('Schools and clubs'), lessThan(y('Communities')));
        for (final id in ['hy', 'a', 'b', 's', 'c']) {
          expect(find.byKey(ValueKey('host-pick-$id')), findsOneWidget);
        }
      },
    );

    testWidgets('no staff box without an official host; empty groups hide', (
      tester,
    ) async {
      await open(tester, [
        _team('a', 'Atlas'),
        _team('c', 'Pickup', kind: TeamKind.community),
      ]);
      await openSheet(tester);
      expect(find.byKey(const Key('host-staff')), findsNothing);
      expect(find.text('HYLITE STAFF'), findsNothing);
      expect(inSheet(find.text('Teams')), findsOneWidget);
      expect(inSheet(find.text('Communities')), findsOneWidget);
      expect(find.text('Schools and clubs'), findsNothing);
    });

    testWidgets('picking a host updates the row, closes the sheet, is saved', (
      tester,
    ) async {
      final vm = await open(tester, _all);
      await openSheet(tester);
      await tester.tap(find.byKey(const ValueKey('host-pick-c')));
      await settle(tester);
      expect(find.byType(BottomSheet), findsNothing);
      expect(vm.host!.id, 'c');
      expect(find.text('Sunday Pickup'), findsOneWidget);
      expect(find.text('Pickup community'), findsOneWidget);
      expect(prefs.values[HostEventViewModel.hostAsKey], 'c');
      await tester.tap(find.text('Hat tournament'));
      await settle(tester);
      await goContinue(tester);
      expect(pushed, '/tournaments/new?host=c&type=hat');
    });

    testWidgets('the close button closes it and changes nothing', (
      tester,
    ) async {
      final vm = await open(tester, _all);
      await openSheet(tester);
      await tester.tap(inSheet(find.byTooltip('Close')));
      await settle(tester);
      expect(find.byType(BottomSheet), findsNothing);
      expect(vm.host!.id, 'hy');
      expect(prefs.values, isEmpty);
    });

    testWidgets('the current host is the checked row', (tester) async {
      await open(tester, _all);
      await openSheet(tester);
      final handle = tester.ensureSemantics();
      expect(
        tester.getSemantics(find.byKey(const ValueKey('host-pick-hy'))),
        matchesSemantics(
          label: 'Hylite Events, Official event',
          isInMutuallyExclusiveGroup: true,
          hasCheckedState: true,
          isChecked: true,
          hasTapAction: true,
        ),
      );
      handle.dispose();
    });
  });

  group('Continue', () {
    testWidgets('opens the form with the host and each type', (tester) async {
      await open(tester, _all.where((t) => !t.official).toList());
      expect(find.text('Continue'), findsOneWidget);
      // Full width, pinned at the bottom.
      expect(
        tester.getSize(find.byKey(const Key('host-continue'))).width,
        360 - 32,
      );
      expect(
        tester.getBottomLeft(find.byKey(const Key('host-continue'))).dy,
        closeTo(1800 - 16, 0.5),
      );
      await goContinue(tester);
      expect(pushed, '/tournaments/new?host=a&type=league');
    });

    testWidgets('carries the chosen type', (tester) async {
      await open(tester, _all.where((t) => !t.official).toList());
      await tester.tap(find.text('Tournament'));
      await settle(tester);
      await goContinue(tester);
      expect(pushed, '/tournaments/new?host=a&type=tournament');
    });

    testWidgets('encodes the host id', (tester) async {
      await open(tester, [_team('a b/c', 'Odd')]);
      await goContinue(tester);
      expect(pushed, '/tournaments/new?host=a+b%2Fc&type=league');
    });
  });

  group('states', () {
    testWidgets('loading, before the teams arrive', (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final vm = HostEventViewModel(
        teamRepository: _NeverRepo(),
        authRepository: me(),
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(vm));
      await tester.pump();
      expect(find.byType(SkeletonList), findsOneWidget);
      expect(find.byKey(const Key('host-continue')), findsNothing);
    });

    testWidgets('with nowhere to host: the cards and how to start one', (
      tester,
    ) async {
      // Someone else's team: the user only plays on it.
      final other = Team.fromMap('o', {
        'name': 'Not mine',
        'ownerId': 'x',
        'members': {'x': 'owner', 'me': 'player'},
      });
      await open(tester, [other]);
      expect(find.text('Tournament'), findsOneWidget);
      expect(find.text("Not mine"), findsNothing);
      expect(find.textContaining("You don't run"), findsOneWidget);
      expect(find.text('Start a school or club'), findsOneWidget);
      expect(find.text('Start a pickup community'), findsOneWidget);
      expect(find.text('Start a team'), findsOneWidget);
      expect(find.byKey(const Key('host-continue')), findsNothing);
      expect(find.text('Change'), findsNothing);
    });

    testWidgets('only where the user can manage events is a host', (
      tester,
    ) async {
      final perm = Team.fromMap('p', {
        'name': 'Perm',
        'ownerId': 'x',
        'members': {'x': 'owner', 'me': 'player'},
        'memberPerms': {
          'me': ['manageEvents'],
        },
      });
      final plain = Team.fromMap('n', {
        'name': 'Plain',
        'ownerId': 'x',
        'members': {'x': 'owner', 'me': 'player'},
      });
      final vm = await open(tester, [perm, plain]);
      expect(vm.hosts.map((t) => t.id), ['p']);
    });

    testWidgets('an error from the teams shows the error state', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final vm = HostEventViewModel(
        teamRepository: _FailingRepo(),
        authRepository: me(),
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(vm));
      await settle(tester);
      expect(find.byKey(const Key('host-continue')), findsNothing);
      expect(find.text('Tournament'), findsNothing);
    });

    testWidgets('a storage failure leaves the default host', (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      teams.teams['a'] = _team('a', 'Atlas');
      final vm = HostEventViewModel(
        teamRepository: teams,
        authRepository: me(),
        prefs: _BrokenPrefs(),
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(vm));
      await settle(tester);
      expect(vm.host!.id, 'a');
      vm.pickHost(teams.teams['a']!);
      await settle(tester);
      expect(tester.takeException(), isNull);
    });
  });

  group('goldens', () {
    Future<void> shot(
      WidgetTester tester,
      String name, {
      required GoldenTheme theme,
      required double width,
      required double height,
      bool sheet = false,
    }) async {
      await loadAppFonts(tester);
      tester.view.physicalSize = Size(width, height);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      for (final t in _all) {
        teams.teams[t.id] = t;
      }
      final vm = makeVm();
      addTearDown(vm.dispose);
      final key = UniqueKey();
      await tester.pumpWidget(
        MaterialApp.router(
          debugShowCheckedModeBanner: false,
          theme: theme == GoldenTheme.dark ? AppTheme.dark : AppTheme.light,
          routerConfig: GoRouter(
            initialLocation: "/",
            routes: [
              GoRoute(
                path: '/',
                builder: (_, _) => RepaintBoundary(
                  key: key,
                  child: HostEventScreen(viewModel: vm),
                ),
              ),
            ],
          ),
        ),
      );
      await settle(tester);
      if (sheet) await openSheet(tester);
      await expectLater(
        sheet ? find.byType(MaterialApp) : find.byKey(key),
        matchesGoldenFile('goldens/$name.${theme.name}.${width.toInt()}.png'),
      );
    }

    for (final theme in GoldenTheme.values) {
      testWidgets(
        'page, phone and tablet, ${theme.name}',
        skip: goldenSkip != null,
        (tester) async {
          await shot(
            tester,
            'host_event',
            theme: theme,
            width: 360,
            height: 900,
          );
          await shot(
            tester,
            'host_event',
            theme: theme,
            width: 768,
            height: 900,
          );
        },
      );

      testWidgets(
        'the Host as sheet, ${theme.name}',
        skip: goldenSkip != null,
        (tester) async {
          await shot(
            tester,
            'host_event_sheet',
            theme: theme,
            width: 360,
            height: 800,
            sheet: true,
          );
        },
      );
    }
  });
}

class _BrokenPrefs implements SharedPreferencesService {
  @override
  Future<String?> getString(String key) async => throw StateError('no storage');

  @override
  Future<void> setString(String key, String value) async =>
      throw StateError('no storage');

  @override
  Future<void> remove(String key) async => throw StateError('no storage');
}

class _NeverRepo extends FakeTeamRepository {
  @override
  Stream<List<Team>> watchMyTeams(String uid) => const Stream.empty();
}

class _FailingRepo extends FakeTeamRepository {
  @override
  Stream<List<Team>> watchMyTeams(String uid) =>
      Stream.error(Exception('offline'));
}
