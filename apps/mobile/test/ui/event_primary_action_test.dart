import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/view_models/player_signups_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';

/// The one primary action under the event info, on every tab of the
/// tournament page (tournament-dashboard task A). Its states come from the
/// Dart port of the shared primaryAction selector; these tests check what
/// the page shows and starts for each. Web counterpart: the TournamentPage
/// header action tests.
void main() {
  late FakeTeamRepository teams;
  late FakeHostedTournamentRepository repo;
  const id = 'e1';
  const div = 'd1';

  Team team(
    String tid,
    String owner, {
    TeamKind kind = TeamKind.team,
    Division division = Division.mixed,
    CompetitionLevel level = CompetitionLevel.club,
  }) => Team(
    id: tid,
    name: 'Team $tid',
    division: division,
    level: level,
    ownerId: owner,
    members: {owner: TeamRole.owner},
    memberNames: {owner: 'Name $owner'},
    kind: kind,
  );

  setUp(() {
    teams = FakeTeamRepository();
    repo = FakeHostedTournamentRepository();
    teams.teams['host'] = team('host', 'director', kind: TeamKind.organization);
  });

  /// An event with one Club Mixed division.
  void event({
    HostedStatus status = HostedStatus.registration,
    TournamentEntryType entry = TournamentEntryType.teams,
    TournamentVisibility visibility = TournamentVisibility.public,
    bool teamEntry = false,
  }) {
    final d = TournamentDivision(
      id: div,
      division: Division.mixed,
      level: CompetitionLevel.club,
      settings: TournamentSettings(startsAt: DateTime(2027, 6, 3, 19)),
    );
    repo.tournaments[id] = HostedTournament(
      id: id,
      hostId: 'host',
      hostName: 'Stall 10',
      name: 'Thursday Night',
      startsOn: DateTime(2027, 6, 3),
      status: status,
      entryType: entry,
      visibility: visibility,
      teamEntry: teamEntry,
      divisions: [d.summary],
    );
    repo.divisions[id] = {div: d};
  }

  GoRouter? router;

  /// Pumps the tournament page as [uid].
  Future<void> show(WidgetTester tester, String uid) async {
    tester.view.physicalSize = const Size(500, 1800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final auth = FakeAuthRepository(
      user: AppUser(uid: uid, email: '$uid@x.com', displayName: uid),
    );
    late HostedTournamentViewModel vm;
    late PlayerSignupsViewModel signups;
    await tester.runAsync(() async {
      vm = HostedTournamentViewModel(
        tournamentId: id,
        tournamentRepository: repo,
        teamRepository: teams,
        authRepository: auth,
      );
      signups = PlayerSignupsViewModel(
        tournamentId: id,
        tournamentRepository: repo,
        authRepository: auth,
      );
      await pumpEventQueue();
      signups.setManager(vm.isManager);
      await pumpEventQueue();
    });
    addTearDown(vm.dispose);
    addTearDown(signups.dispose);
    router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => HostedTournamentScreen(
            viewModel: vm,
            signups: vm.tournament?.takesPlayers ?? false ? signups : null,
          ),
        ),
        GoRoute(
          path: '/tournaments/:id/respond',
          builder: (_, s) => Scaffold(body: Text('respond ${s.uri}')),
        ),
      ],
    );
    addTearDown(() => router = null);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light, routerConfig: router!),
    );
    await tester.pumpAndSettle();
  }

  final bar = find.byKey(const Key('event-primary-action'));
  Finder inBar(Finder f) => find.descendant(of: bar, matching: f);

  /// The tab titles on the page's tab bar.
  List<String> tabTitles(WidgetTester tester) => [
    for (final t in tester.widgetList<Tab>(find.byType(Tab))) t.text!,
  ];

  group('the primary action states', () {
    testWidgets('apply: a team admin whose team fits', (tester) async {
      event();
      teams.teams['mine'] = team('mine', 'cap');
      await show(tester, 'cap');
      expect(bar, findsOneWidget);
      expect(inBar(find.text('Apply with a team')), findsOneWidget);
      // No fee text anywhere in the action.
      expect(inBar(find.textContaining(r'$')), findsNothing);

      await tester.tap(inBar(find.text('Apply with a team')));
      await tester.pumpAndSettle();
      // The existing respond flow opens.
      expect(
        find.textContaining('respond /tournaments/e1/respond'),
        findsOneWidget,
      );
    });

    testWidgets('notEligible: greyed with the reasons, nothing to press', (
      tester,
    ) async {
      event();
      teams.teams['sirens'] = team(
        'sirens',
        'cap',
        division: Division.women,
        level: CompetitionLevel.college,
      );
      await show(tester, 'cap');
      expect(inBar(find.text(notEligibleLabel)), findsOneWidget);
      expect(
        inBar(find.text('College Women · this event has Club Mixed')),
        findsOneWidget,
      );
      expect(inBar(find.byType(ButtonStyleButton)), findsNothing);
      expect(find.text('Apply with a team'), findsNothing);
    });

    testWidgets(
      'reserve: signed up on their own in a players-and-teams event',
      (tester) async {
        event(entry: TournamentEntryType.players, teamEntry: true);
        repo.signups[id] = {
          'pat': PlayerSignup(
            uid: 'pat',
            name: 'Pat',
            divisionId: div,
            status: SignupStatus.applied,
          ),
        };
        await show(tester, 'pat');
        expect(inBar(find.text('Reserve a spot')), findsOneWidget);
        expect(inBar(find.text('Sign up to play')), findsNothing);
        expect(inBar(find.textContaining(r'$')), findsNothing);

        // The existing flow answers: they sign up on their own, so it asks
        // them to withdraw first.
        await tester.tap(inBar(find.text('Reserve a spot')));
        await tester.pumpAndSettle();
        expect(
          find.textContaining('Withdraw first to bring a team'),
          findsOneWidget,
        );
      },
    );

    testWidgets('signUp: a player on an event that takes players', (
      tester,
    ) async {
      event(entry: TournamentEntryType.players);
      await show(tester, 'pat');
      expect(inBar(find.text('Sign up to play')), findsOneWidget);
      expect(inBar(find.text('Reserve a spot')), findsNothing);

      await tester.tap(inBar(find.text('Sign up to play')));
      await tester.pumpAndSettle();
      // The existing signup dialog opens.
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('Sign up'),
        ),
        findsWidgets,
      );
    });

    testWidgets('signUp with reserve as the secondary action', (tester) async {
      event(entry: TournamentEntryType.players, teamEntry: true);
      await show(tester, 'pat');
      expect(inBar(find.text('Sign up to play')), findsOneWidget);
      expect(inBar(find.text('Reserve a spot')), findsOneWidget);

      await tester.tap(inBar(find.text('Reserve a spot')));
      await tester.pumpAndSettle();
      expect(find.text('Reserve a team spot'), findsOneWidget);
    });

    testWidgets('respond: a team admin with an open invite', (tester) async {
      event();
      teams.teams['mine'] = team('mine', 'cap');
      repo.entries[id] = {
        'mine': TournamentEntry(
          teamId: 'mine',
          teamName: 'Team mine',
          divisionId: div,
          status: EntryStatus.invited,
          captainIds: const ['cap'],
          replyBy: DateTime.now().add(const Duration(days: 7)),
        ),
      };
      await show(tester, 'cap');
      expect(inBar(find.text('Respond to invite')), findsOneWidget);
      expect(find.text('Apply with a team'), findsNothing);

      await tester.tap(inBar(find.text('Respond to invite')));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('respond /tournaments/e1/respond?team=mine'),
        findsOneWidget,
      );
    });

    testWidgets('none: nothing to do shows no action', (tester) async {
      // Registration is over.
      event(status: HostedStatus.seeding);
      teams.teams['mine'] = team('mine', 'cap');
      await show(tester, 'cap');
      expect(bar, findsNothing);

      // Invite only, and not invited.
      event(visibility: TournamentVisibility.inviteOnly);
      await show(tester, 'cap');
      expect(bar, findsNothing);
    });

    testWidgets('none: a team that has already applied', (tester) async {
      event();
      teams.teams['mine'] = team('mine', 'cap');
      repo.entries[id] = {
        'mine': const TournamentEntry(
          teamId: 'mine',
          teamName: 'Team mine',
          divisionId: div,
          status: EntryStatus.applied,
        ),
      };
      await show(tester, 'cap');
      expect(bar, findsNothing);
      expect(find.text('Apply with a team'), findsNothing);
    });

    testWidgets('an organizer gets what a viewer in their position gets', (
      tester,
    ) async {
      event();
      // The organizer also runs a team that fits.
      teams.teams['dteam'] = team('dteam', 'director');
      await show(tester, 'director');
      expect(inBar(find.text('Apply with a team')), findsOneWidget);
    });

    testWidgets('an organizer with no team to enter sees no action', (
      tester,
    ) async {
      event();
      await show(tester, 'director');
      expect(bar, findsNothing);
    });
  });

  group('on every tab', () {
    testWidgets('apply stays under the event info on each tab, once', (
      tester,
    ) async {
      event(entry: TournamentEntryType.players, teamEntry: true);
      teams.teams['mine'] = team('mine', 'cap');
      await show(tester, 'cap');
      final titles = tabTitles(tester);
      expect(titles, containsAll(['Overview', 'Players']));
      for (final title in titles) {
        await tester.tap(find.widgetWithText(Tab, title));
        await tester.pumpAndSettle();
        expect(bar, findsOneWidget, reason: 'the action on $title');
        expect(inBar(find.text('Apply with a team')), findsOneWidget);
        // No other apply or sign-up button anywhere on the page.
        expect(find.text('Apply with a team'), findsOneWidget, reason: title);
        expect(
          find.text('Use a team you already run'),
          findsNothing,
          reason: title,
        );
        expect(find.text('Reserve a team spot'), findsNothing, reason: title);
        expect(find.text('Sign up'), findsNothing, reason: title);
      }
    });

    testWidgets('sign up is on every tab once, not on the Players tab', (
      tester,
    ) async {
      event(entry: TournamentEntryType.players);
      await show(tester, 'pat');
      for (final title in tabTitles(tester)) {
        await tester.tap(find.widgetWithText(Tab, title));
        await tester.pumpAndSettle();
        expect(bar, findsOneWidget, reason: 'the action on $title');
        // The overview's guide card also says "Sign up to play" (its title),
        // but only the action offers the button.
        expect(inBar(find.text('Sign up to play')), findsOneWidget);
        expect(find.text('Sign up'), findsNothing, reason: title);
      }
    });

    testWidgets('the overview has no duplicate apply or reserve button', (
      tester,
    ) async {
      event(entry: TournamentEntryType.teams);
      teams.teams['mine'] = team('mine', 'cap');
      await show(tester, 'cap');
      // The registration overview has no guide card, and no button of its own.
      expect(find.text('Bring your team'), findsNothing);
      expect(find.text('Apply with a team'), findsOneWidget);
      expect(find.text('Your teams'), findsNothing);
    });
  });
}
