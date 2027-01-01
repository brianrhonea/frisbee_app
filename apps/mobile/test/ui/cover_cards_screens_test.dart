// COV-3 (Discover search results) and COV-5 (Teams tab) cover cards.
// Website counterparts: COV-4 (Explore, TeamFinder) and COV-6 (My teams).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/ui/cover_card.dart';
import 'package:frisbee_app/ui/core/ui/cover_strip.dart';
import 'package:frisbee_app/ui/explore/view_models/explore_viewmodel.dart';
import 'package:frisbee_app/ui/explore/view_models/player_search_viewmodel.dart';
import 'package:frisbee_app/ui/explore/widgets/explore_screen.dart';
import 'package:frisbee_app/ui/teams/view_models/team_search_viewmodel.dart';
import 'package:frisbee_app/ui/teams/view_models/teams_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_card.dart';
import 'package:frisbee_app/ui/teams/widgets/teams_screen.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournaments_viewmodel.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';
import '../ui/explore_test.dart' show FakeRankingRepository;
import '../ui_harness/harness.dart';

void main() {
  group('COV-3 Discover search results', () {
    late FakeTeamRepository teams;
    late FakeProfileRepository profiles;

    Team community(String id, String name, {bool approval = false}) => Team(
      id: id,
      name: name,
      kind: TeamKind.community,
      division: Division.mixed,
      level: CompetitionLevel.pickup,
      ownerId: 'someone',
      requiresApproval: approval,
      members: {'someone': TeamRole.owner},
    );

    setUp(() {
      teams = FakeTeamRepository();
      profiles = FakeProfileRepository();
      for (final t in [
        community('pc', 'Austin Pickup'),
        community('ap', 'Austin Approval', approval: true),
        Team(
          id: 'ft',
          name: 'Austin Flyers',
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: 'someone',
          members: {'someone': TeamRole.owner},
          coverPreset: 'grad-ocean',
        ),
      ]) {
        teams.teams[t.id] = t;
        teams.listings[t.id] = TeamListing.of(t);
      }
      profiles
        ..put(
          const PlayerProfile(
            uid: 'u1',
            name: 'Austin Ames',
            coverPreset: 'solid-teal',
          ),
        )
        ..put(const PlayerProfile(uid: 'u2', name: 'Austin Bell'));
    });

    Future<void> pumpResults(
      WidgetTester tester, {
      GoldenTheme theme = GoldenTheme.light,
      double textScale = 1,
    }) async {
      final auth = FakeAuthRepository(user: testUser);
      final tournaments = FakeHostedTournamentRepository();
      final search = TeamSearchViewModel(
        teamRepository: teams,
        authRepository: auth,
      );
      final players = PlayerSearchViewModel(profileRepository: profiles);
      final events = HostedTournamentsViewModel(
        tournamentRepository: tournaments,
        authRepository: auth,
      );
      final explore = ExploreViewModel(
        tournamentRepository: tournaments,
        rankingRepository: FakeRankingRepository(),
        teamRepository: teams,
        authRepository: auth,
      );
      addTearDown(search.dispose);
      addTearDown(players.dispose);
      addTearDown(events.dispose);
      addTearDown(explore.dispose);
      await pumpInApp(
        tester,
        ExploreScreen(
          viewModel: search,
          players: players,
          explore: explore,
          events: events,
        ),
        theme: theme,
        width: 390,
        height: 1500,
        textScale: textScale,
      );
      await tester.enterText(find.byType(TextField), 'austin');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
    }

    testWidgets('teams, communities and athletes are cover cards', (
      tester,
    ) async {
      await pumpResults(tester);
      // Austin Pickup, Austin Approval, Austin Flyers, Austin Ames, Bell.
      expect(find.byType(CoverCard), findsNWidgets(5));
      // Teams and communities always have a strip; an athlete only when the
      // result carries a cover field (Ames does, Bell doesn't).
      expect(find.byType(CoverStrip), findsNWidgets(4));
      expect(
        find.descendant(
          of: find.ancestor(
            of: find.text('Austin Bell'),
            matching: find.byType(CoverCard),
          ),
          matching: find.byType(CoverStrip),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: find.ancestor(
            of: find.text('Austin Ames'),
            matching: find.byType(CoverCard),
          ),
          matching: find.byType(CoverStrip),
        ),
        findsOneWidget,
      );
    });

    testWidgets('Join on a card joins and shows Joined', (tester) async {
      await pumpResults(tester);
      await tester.tap(find.widgetWithText(FilledButton, 'Join'));
      await tester.pumpAndSettle();
      expect(teams.teams['pc']!.members, contains(testUser.uid));
      expect(find.text('Joined'), findsOneWidget);
    });

    testWidgets('Ask to join shows Requested', (tester) async {
      await pumpResults(tester);
      await tester.tap(find.widgetWithText(FilledButton, 'Ask to join'));
      await tester.pumpAndSettle();
      expect(teams.joinRequests['ap'], isNotEmpty);
      expect(find.text('Requested'), findsOneWidget);
    });

    testWidgets('Join keeps its own 48 px target', (tester) async {
      await pumpResults(tester);
      final join = tester.getSize(find.widgetWithText(FilledButton, 'Join'));
      expect(join.height, greaterThanOrEqualTo(48));
    });

    testWidgets('large text does not overflow', (tester) async {
      await pumpResults(tester, textScale: 2);
      expect(tester.takeException(), isNull);
      expect(find.widgetWithText(FilledButton, 'Join'), findsOneWidget);
    });

    testWidgets(
      'goldens: results page, light and dark',
      skip: goldenSkip != null,
      (tester) async {
        await loadAppFonts(tester);
        for (final theme in GoldenTheme.values) {
          await pumpResults(tester, theme: theme);
          await expectLater(
            find.byType(Scaffold).first,
            matchesGoldenFile('goldens/cover_cards_results.${theme.name}.png'),
          );
        }
      },
    );
  });

  group('COV-5 Teams tab', () {
    late FakeTeamRepository teams;
    late FakeAuthRepository auth;

    setUp(() {
      teams = FakeTeamRepository();
      auth = FakeAuthRepository(user: testUser);
      final me = testUser.uid;
      final all = [
        Team(
          id: 't1',
          name: 'Northside Flyers',
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: me,
          members: {me: TeamRole.owner},
          coverPreset: 'night-game',
        ),
        Team(
          id: 'g1',
          name: 'Denver Pickup',
          kind: TeamKind.community,
          division: Division.mixed,
          level: CompetitionLevel.pickup,
          ownerId: 'someone',
          members: {'someone': TeamRole.owner, me: TeamRole.player},
        ),
        Team(
          id: 'o1',
          name: 'Front Range Ultimate',
          kind: TeamKind.organization,
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: me,
          members: {me: TeamRole.owner},
          linkedTeams: const {
            'x1': LinkedTeam(id: 'x1', name: 'Front Range Fury'),
            'x2': LinkedTeam(id: 'x2', name: 'Front Range Open'),
          },
        ),
        // One of the club's teams, which the user is on.
        Team(
          id: 'x1',
          name: 'Front Range Fury',
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: me,
          members: {me: TeamRole.owner},
          orgId: 'o1',
          orgName: 'Front Range Ultimate',
          orgLinked: true,
        ),
      ];
      for (final t in all) {
        teams.teams[t.id] = t;
        teams.listings[t.id] = TeamListing.of(t);
      }
    });

    Widget screen() {
      final vm = TeamsViewModel(teamRepository: teams, authRepository: auth);
      addTearDown(vm.dispose);
      return MultiProvider(
        providers: [
          Provider<TeamRepository>.value(value: teams),
          ChangeNotifierProvider<AuthRepository>.value(value: auth),
        ],
        child: TeamsScreen(viewModel: vm),
      );
    }

    testWidgets('teams and communities are cards with role and details', (
      tester,
    ) async {
      await pumpInApp(tester, screen(), width: 390, height: 1400);
      await tester.pumpAndSettle();
      // One team, one pickup community, one club.
      expect(find.byType(TeamCard), findsNWidgets(3));
      expect(find.byType(CoverStrip), findsNWidgets(3));
      Finder inCard(String name, String text) => find.descendant(
        of: find.ancestor(of: find.text(name), matching: find.byType(TeamCard)),
        matching: find.textContaining(text, findRichText: true),
      );
      expect(inCard('Northside Flyers', 'Owner'), findsOneWidget);
      expect(inCard('Northside Flyers', 'Mixed · Club'), findsOneWidget);
      expect(inCard('Northside Flyers', '1 member'), findsOneWidget);
      expect(inCard('Denver Pickup', 'Member'), findsOneWidget);
      expect(inCard('Denver Pickup', '2 members'), findsOneWidget);
      // No linked teams, nothing to unfold.
      expect(inCard('Denver Pickup', 'teams'), findsNothing);
    });

    testWidgets("a community's teams start folded and open inside its card", (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, screen(), width: 390, height: 1400);
      await tester.pumpAndSettle();
      const names = ['Front Range Fury', 'Front Range Open'];
      for (final name in names) {
        expect(find.text(name), findsNothing);
      }
      expect(
        tester.getSemantics(find.text('2 teams')),
        isSemantics(isButton: true, hasExpandedState: true, isExpanded: false),
      );
      await tester.tap(find.text('2 teams'));
      await tester.pumpAndSettle();
      expect(
        tester.getSemantics(find.text('2 teams')),
        isSemantics(isButton: true, hasExpandedState: true, isExpanded: true),
      );
      for (final name in names) {
        expect(
          find.ancestor(of: find.text(name), matching: find.byType(TeamCard)),
          findsOneWidget,
        );
        expect(
          tester
              .getSize(
                find
                    .ancestor(
                      of: find.text(name),
                      matching: find.byType(InkWell),
                    )
                    .first,
              )
              .height,
          greaterThanOrEqualTo(48),
        );
      }
      await tester.tap(find.text('2 teams'));
      await tester.pumpAndSettle();
      expect(find.text(names.first), findsNothing);
      handle.dispose();
    });

    testWidgets('the head opens the community, a row opens its team', (
      tester,
    ) async {
      final opened = <String>[];
      var open = false;
      final club = teams.teams['o1']!;
      await pumpInApp(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (context, setState) => TeamCard(
                team: club,
                role: TeamRole.owner,
                teams: club.sortedLinkedTeams,
                isOn: (id) => id == 'x1',
                onOpen: opened.add,
                open: open,
                onToggle: () => setState(() => open = !open),
              ),
            ),
          ),
        ),
        width: 390,
        height: 900,
      );
      await tester.tap(find.text('Front Range Ultimate'));
      await tester.tap(find.text('2 teams'));
      await tester.pumpAndSettle();
      expect(opened, ['o1']);
      // Only the team the user is on says so.
      expect(find.text("You're on it"), findsOneWidget);
      await tester.tap(find.text('Front Range Open'));
      expect(opened, ['o1', 'x2']);
    });

    testWidgets("an opened community stays open when the lists change", (
      tester,
    ) async {
      await pumpInApp(tester, screen(), width: 390, height: 1800);
      await tester.pumpAndSettle();
      await tester.tap(find.text('2 teams'));
      await tester.pumpAndSettle();
      // A community that sorts before it joins the list.
      teams.teams['g0'] = Team(
        id: 'g0',
        name: 'Aurora Pickup',
        kind: TeamKind.community,
        division: Division.mixed,
        level: CompetitionLevel.pickup,
        ownerId: testUser.uid,
        members: {testUser.uid: TeamRole.owner},
      );
      teams.changed();
      await tester.pumpAndSettle();
      expect(find.text('Aurora Pickup'), findsOneWidget);
      expect(find.text('Front Range Fury'), findsOneWidget);
    });

    testWidgets('a tablet puts the cards two across', (tester) async {
      await pumpInApp(tester, screen(), width: 768, height: 1400);
      await tester.pumpAndSettle();
      Rect card(String name) => tester.getRect(
        find.ancestor(of: find.text(name), matching: find.byType(TeamCard)),
      );
      expect(card('Denver Pickup').top, card('Front Range Ultimate').top);
      expect(
        card('Denver Pickup').right,
        lessThan(card('Front Range Ultimate').left),
      );
    });

    testWidgets('a team shows its chosen design, others the default', (
      tester,
    ) async {
      await pumpInApp(tester, screen(), width: 390, height: 1000);
      await tester.pumpAndSettle();
      final strips = tester
          .widgetList<CoverStrip>(find.byType(CoverStrip))
          .toList();
      final byId = {for (final s in strips) s.docId: s};
      expect(byId['t1']!.coverPreset, 'night-game');
      expect(byId['g1']!.coverPreset, isNull);
    });

    testWidgets('large text does not overflow', (tester) async {
      await expectNoOverflowWithLargeText(
        tester,
        screen(),
        width: 390,
        height: 1000,
      );
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('opened teams are accessible, ${theme.name}', (tester) async {
        await pumpInApp(
          tester,
          screen(),
          theme: theme,
          width: 390,
          height: 1400,
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('2 teams'));
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      });
    }

    testWidgets('opened teams fit at 200% text', (tester) async {
      await pumpInApp(tester, screen(), width: 320, height: 2400, textScale: 2);
      await tester.pumpAndSettle();
      await tester.tap(find.text('2 teams'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Front Range Open'), findsOneWidget);
    });

    testWidgets(
      "goldens: a community's teams opened, light and dark",
      skip: goldenSkip != null,
      (tester) async {
        await loadAppFonts(tester);
        for (final theme in GoldenTheme.values) {
          // A fresh tree each time: the card starts folded.
          await tester.pumpWidget(const SizedBox.shrink());
          await pumpInApp(
            tester,
            screen(),
            theme: theme,
            width: 390,
            height: 1100,
          );
          await tester.pumpAndSettle();
          await tester.tap(find.text('2 teams'));
          await tester.pumpAndSettle();
          await expectLater(
            find.byType(Scaffold).first,
            matchesGoldenFile('goldens/teams_tab_opened.${theme.name}.390.png'),
          );
        }
      },
    );

    testWidgets(
      'goldens: Teams tab, light and dark',
      skip: goldenSkip != null,
      (tester) async {
        await expectGoldens(
          tester,
          screen(),
          'cover_cards_teams',
          widths: const [GoldenWidth.phone],
          height: 1000,
        );
      },
    );
  });
}
