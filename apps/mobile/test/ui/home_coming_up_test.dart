// Home's "Coming up": the 3 soonest events on the person's schedule, team,
// personal and shared calendars together, strictly by start time. Parity:
// the website has the same rule in its own lane.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/event_card.dart';
import 'package:frisbee_app/ui/core/ui/summary_tiles.dart';
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';
import '../testing/social_fakes.dart';

void main() {
  // Monday 30 November 2026.
  final now = DateTime(2026, 11, 30, 9);

  late FakeTeamRepository teams;
  late FakeEventRepository events;
  late FakeHostedTournamentRepository tournaments;

  setUp(() {
    teams = FakeTeamRepository();
    events = FakeEventRepository();
    tournaments = FakeHostedTournamentRepository();
    teams.teams['t1'] = Team(
      id: 't1',
      name: 'Northside Flyers',
      division: Division.mixed,
      level: CompetitionLevel.club,
      city: 'Denver',
      ownerId: testUser.uid,
      members: {testUser.uid: TeamRole.owner},
    );
  });

  TeamEvent ev(String id, DateTime at, {String? tournamentId}) => TeamEvent(
    id: id,
    title: 'Event $id',
    startsAt: at,
    tournamentId: tournamentId,
  );

  void team(TeamEvent e) => events.events[e.id] = e;
  void personal(TeamEvent e) => (events.mine[testUser.uid] ??= {})[e.id] = e;

  Future<HomeViewModel> load({bool withTournaments = false}) async {
    final vm = HomeViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      eventRepository: events,
      teamPostRepository: FakeTeamPostRepository(),
      followRepository: FakeFollowRepository(),
      userPostRepository: FakeUserPostRepository(),
      filePicker: FakeFilePickerService(),
      tournamentRepository: withTournaments ? tournaments : null,
      clock: () => now,
    );
    await pumpEventQueue();
    return vm;
  }

  List<String> ids(HomeViewModel vm) =>
      vm.comingUp.map((e) => e.event.id).toList();

  group('HomeViewModel.comingUp', () {
    test('a far team game does not outrank nearer personal events', () async {
      team(ev('game', DateTime(2027, 1, 17, 10)));
      personal(ev('d7', DateTime(2026, 12, 7, 18)));
      personal(ev('d8', DateTime(2026, 12, 8, 18)));
      personal(ev('d9', DateTime(2026, 12, 9, 18)));
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['d7', 'd8', 'd9']);
      expect(vm.comingUpCount, 3);
    });

    test('a team event that is nearest shows first', () async {
      team(ev('prac', DateTime(2026, 12, 1, 18)));
      personal(ev('run', DateTime(2026, 12, 2, 7)));
      personal(ev('lift', DateTime(2026, 12, 3, 7)));
      team(ev('later', DateTime(2026, 12, 4, 18)));
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['prac', 'run', 'lift']);
      expect(vm.comingUp.first.team?.id, 't1');
    });

    test('no team-first ordering within a day: strictly by start', () async {
      team(ev('team-pm', DateTime(2026, 12, 1, 18)));
      personal(ev('mine-am', DateTime(2026, 12, 1, 7)));
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['mine-am', 'team-pm']);
    });

    test('the event id breaks a tie on the same start time', () async {
      final at = DateTime(2026, 12, 1, 18);
      team(ev('b', at));
      personal(ev('c', at));
      team(ev('a', at));
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['a', 'b', 'c']);
    });

    test('shows at most 3', () async {
      for (var d = 1; d <= 6; d++) {
        personal(ev('e$d', DateTime(2026, 12, d, 9)));
      }
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['e1', 'e2', 'e3']);
      expect(vm.comingUpCount, 3);
    });

    test('leaves out events that have ended', () async {
      team(ev('old', DateTime(2026, 11, 29, 9)));
      personal(ev('soon', DateTime(2026, 12, 1, 9)));
      final vm = await load();
      addTearDown(vm.dispose);
      expect(ids(vm), ['soon']);
    });

    test('nothing scheduled is an empty list', () async {
      final vm = await load();
      addTearDown(vm.dispose);
      expect(vm.comingUp, isEmpty);
      expect(vm.comingUpCount, 0);
    });

    test('on a tournament day its card comes first, then up to 2 events, '
        'without the tournament\'s own', () async {
      seedLiveTournament(tournaments, now: now);
      team(ev('mine-game', DateTime(2026, 11, 30, 12), tournamentId: 'x9'));
      personal(ev('p1', DateTime(2026, 11, 30, 20)));
      personal(ev('p2', DateTime(2026, 12, 1, 7)));
      personal(ev('p3', DateTime(2026, 12, 2, 7)));
      final vm = await load(withTournaments: true);
      addTearDown(vm.dispose);
      expect(vm.tournamentDays, hasLength(1));
      // 1 tournament card + 2 events = 3 cards.
      expect(ids(vm), ['p1', 'p2']);
      expect(vm.comingUpCount, 3);
    });
  });

  group('Home layouts use the same list', () {
    Future<void> pumpHome(WidgetTester tester, double width) async {
      tester.view.physicalSize = Size(width, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      team(ev('game', DateTime(2027, 1, 17, 10)));
      for (var d = 7; d <= 10; d++) {
        personal(ev('d$d', DateTime(2026, 12, d, 18)));
      }
      final vm = (await tester.runAsync(load))!;
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: HomeScreen(viewModel: vm),
        ),
      );
      await tester.pump();
    }

    testWidgets('phone: three cards in date order, count 3', (tester) async {
      await pumpHome(tester, 390);
      expect(find.byType(EventCard), findsNWidgets(3));
      expect(find.text('Event d7'), findsOneWidget);
      expect(find.text('Event d8'), findsOneWidget);
      expect(find.text('Event d9'), findsOneWidget);
      expect(find.text('Event game'), findsNothing);
      expect(find.text('Event d10'), findsNothing);
      final top = [
        for (final d in ['d7', 'd8', 'd9'])
          tester.getTopLeft(find.text('Event $d')).dy,
      ];
      expect(top, orderedEquals([...top]..sort()));
      final tiles = tester.widget<SummaryTiles>(find.byType(SummaryTiles));
      expect(tiles.tiles.first.value, '3');
    });

    testWidgets('wide: the up-next card is the first of the 3', (tester) async {
      await pumpHome(tester, 1440);
      // Up next is d7; the list below holds d8 and d9: 3 in all.
      expect(find.text('UP NEXT · YOU'), findsOneWidget);
      expect(find.text('Event d7'), findsOneWidget);
      expect(find.byType(EventCard), findsNWidgets(2));
      expect(find.text('Event d8'), findsOneWidget);
      expect(find.text('Event d9'), findsOneWidget);
      expect(find.text('Event game'), findsNothing);
      expect(find.text('Event d10'), findsNothing);
      final tiles = tester.widget<SummaryTiles>(find.byType(SummaryTiles));
      expect(tiles.tiles.first.value, '3');
    });

    testWidgets('empty state and the Add action stay', (tester) async {
      tester.view.physicalSize = const Size(390, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final vm = (await tester.runAsync(load))!;
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: HomeScreen(viewModel: vm),
        ),
      );
      await tester.pump();
      expect(find.text('Nothing else on the calendar.'), findsOneWidget);
      expect(find.text('Add event'), findsOneWidget);
      expect(find.text('Schedule'), findsWidgets);
    });
  });
}
