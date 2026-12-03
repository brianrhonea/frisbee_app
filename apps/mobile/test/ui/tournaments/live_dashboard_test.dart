// D2: the viewer's live dashboard on the tournament page's Overview tab,
// once the first game's time has come. Web counterpart: the TournamentPage
// live view. No fees; the registration dashboard until the first game.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/group_tournaments/widgets/tournament_widgets.dart'
    show gameTime;
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/live_game_card.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/team_strip.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_live_dashboard.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_overview.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';

import '../../ui_harness/harness.dart';
import 'dashboard/page_kit.dart';

void main() {
  late PageKit kit;

  setUp(() => kit = PageKit());

  // Overview, Teams, Schedule, Results, News (no Players, no Manage).
  const scheduleTab = 2;
  const newsTab = 4;
  final nine30 = DateTime(2027, 1, 16, 9, 30);
  final eleven30 = DateTime(2027, 1, 16, 11, 30);

  /// Club Women: Northside Flyers (the user's) is playing Women 0 now; the
  /// next game is at 11:30. Club Mixed has two games on, one with a long
  /// team name.
  void liveEvent({DateTime? nextAt, bool withTeam = true}) {
    kit.event();
    if (withTeam) kit.myTeam();
    kit.games('w', [
      kit.game(
        'g1',
        'w3',
        'w0',
        order: 0,
        field: 2,
        startsAt: nine30,
        live: kit.running(9, 7),
      ),
      kit.game(
        'g2',
        'w1',
        'w2',
        order: 1,
        field: 4,
        startsAt: DateTime(2027, 1, 16, 8, 30),
        status: GameStatus.done,
        scoreA: 13,
        scoreB: 11,
      ),
      kit.game(
        'g3',
        withTeam ? 'mine' : 'w3',
        'w1',
        order: 2,
        round: 2,
        field: 4,
        startsAt: nextAt ?? eleven30,
      ),
      kit.game(
        'g4',
        'w0',
        'w2',
        order: 3,
        round: 2,
        field: 5,
        startsAt: eleven30,
      ),
      kit.game(
        'g6',
        'w1',
        'wl',
        order: 5,
        field: 5,
        startsAt: nine30,
        live: kit.running(5, 5),
      ),
      if (withTeam)
        kit.game(
          'g5',
          'mine',
          'w2',
          order: 4,
          startsAt: DateTime(2027, 1, 16, 8),
          status: GameStatus.done,
          scoreA: 13,
          scoreB: 8,
        ),
    ]);
    kit.repo.entries[PageKit.id]!['wl'] = TournamentEntry(
      teamId: 'wl',
      teamName: 'Mixed Ultimate Club of the Greater Metropolitan Area',
      divisionId: 'w',
      status: EntryStatus.accepted,
    );
    kit.games('m', [
      kit.game(
        'g1',
        'm0',
        'm1',
        field: 5,
        startsAt: nine30,
        live: kit.running(5, 5),
        pool: 'B',
      ),
    ]);
  }

  Future<HostedTournamentViewModel> show(WidgetTester tester, String uid) =>
      kit.showPage(tester, uid);

  group('startTab', () {
    test('a live event opens on the first tab (Overview, or Manage)', () {
      kit.event();
      final t = kit.repo.tournaments[PageKit.id]!;
      expect(startTab(t), isNull);
      expect(startTab(t, openGameId: 'g1'), EventTab.schedule);
      expect(startTab(t, initialTab: 'results'), EventTab.results);
    });
  });

  group('the first view', () {
    testWidgets('is the live dashboard once the first game has started', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byType(HostedLiveDashboard), findsOneWidget);
      expect(find.byType(HostedTournamentOverview), findsNothing);
      expect(find.text('Live now · 2 games'), findsOneWidget);
      expect(find.text('Scores & posts'), findsOneWidget);
      expect(find.text('Up next'), findsOneWidget);
      expect(find.text('Fields & info'), findsOneWidget);
    });

    testWidgets('is the registration dashboard before the first game', (
      tester,
    ) async {
      // Status live, but the first game is an hour away.
      kit.event(firstGameAt: DateTime(2027, 1, 16, 11));
      await show(tester, 'viewer');
      expect(find.byType(HostedLiveDashboard), findsNothing);
      expect(find.byType(HostedTournamentOverview), findsOneWidget);
      expect(find.text('Live now'), findsNothing);
    });

    testWidgets('is the registration dashboard while registration is on', (
      tester,
    ) async {
      kit.event(status: HostedStatus.registration);
      await show(tester, 'viewer');
      expect(find.byType(HostedLiveDashboard), findsNothing);
      expect(find.byType(HostedTournamentOverview), findsOneWidget);
    });
  });

  group('Live now', () {
    testWidgets('lists the selected division games being played; the '
        'picker switches division', (tester) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byType(LiveGameCard), findsNWidgets(2));
      expect(find.text('Club Women · Pool A'), findsNWidgets(2));
      expect(find.text('Field 2'), findsOneWidget);
      expect(find.text('Field 5'), findsOneWidget);
      expect(find.text('Women 3'), findsWidgets);
      expect(find.text('Live now · 2 games'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Club Mixed'));
      await tester.pumpAndSettle();
      expect(find.byType(LiveGameCard), findsOneWidget);
      expect(find.text('Club Mixed · Pool B'), findsOneWidget);
      expect(find.text('Live now · 1 game'), findsOneWidget);
    });

    testWidgets('says so when nothing is live', (tester) async {
      kit.event();
      kit.games('w', [
        kit.game('g1', 'w0', 'w1', startsAt: nine30),
        kit.game('g2', 'w2', 'w3', order: 1, startsAt: eleven30),
      ]);
      await show(tester, 'viewer');
      expect(find.text('No games live right now'), findsOneWidget);
      expect(find.byType(LiveGameCard), findsNothing);
    });

    testWidgets('a stale running score is not live', (tester) async {
      kit.event();
      kit.games('w', [
        kit.game(
          'g1',
          'w0',
          'w1',
          startsAt: DateTime(2027, 1, 16, 8),
          live: LiveScore(
            scoreA: 3,
            scoreB: 2,
            updatedAt: kit.now.subtract(const Duration(hours: 4)),
          ),
        ),
      ]);
      await show(tester, 'viewer');
      expect(find.text('No games live right now'), findsOneWidget);
    });

    testWidgets('cards in a row are as tall as the tallest, long names '
        'stop at two lines', (tester) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      final heights = [
        for (final e in tester.widgetList<LiveGameCard>(
          find.byType(LiveGameCard),
        ))
          tester.getSize(find.byWidget(e)).height,
      ];
      expect(heights, hasLength(2));
      expect(heights[0], heights[1]);
      // The long name is cut at two lines: no overflow was thrown.
      expect(tester.takeException(), isNull);
      expect(
        find.text('Mixed Ultimate Club of the Greater Metropolitan Area'),
        findsWidgets,
      );
    });

    testWidgets('a tap opens the game', (tester) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      await tester.tap(find.byType(LiveGameCard).first);
      await tester.pumpAndSettle();
      expect(find.textContaining('Game 1 · Pool A · Round 1'), findsOneWidget);
    });
  });

  group('Scores & posts', () {
    testWidgets('score posts and the host\'s posts, newest first', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      kit.posts.posts['host'] = [
        kit.scorePost(
          's1',
          a: 'Sirens',
          sa: 13,
          b: 'Kestrel',
          sb: 11,
          ago: const Duration(minutes: 18),
        ),
        kit.hostPost(
          'h1',
          'Round 3 is pushed 15 minutes for the wind.',
          ago: const Duration(minutes: 25),
        ),
        kit.scorePost(
          's2',
          a: 'Lantern',
          sa: 13,
          b: 'Harbor',
          sb: 9,
          ago: const Duration(minutes: 41),
        ),
      ];
      await show(tester, 'viewer');
      expect(find.text('Final'), findsNWidgets(2));
      expect(find.text('Club Women · Pool A · 18 min ago'), findsOneWidget);
      expect(find.textContaining('Round 3 is pushed'), findsOneWidget);
      double y(String key) => tester.getTopLeft(find.byKey(ValueKey(key))).dy;
      expect(y('post-s1'), lessThan(y('post-h1')));
      expect(y('post-h1'), lessThan(y('post-s2')));
    });

    testWidgets('says final scores post automatically when there are none', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byKey(const Key('scores-empty')), findsOneWidget);
      expect(
        find.text(
          'No scores or posts yet. Final scores post here automatically.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('All news goes to the News tab', (tester) async {
      liveEvent(withTeam: false);
      kit.posts.posts['host'] = [kit.hostPost('h1', 'Water is refilled.')];
      await show(tester, 'viewer');
      await tester.tap(find.text('All news'));
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      expect(tabs.index, newsTab);
    });
  });

  group('Up next', () {
    testWidgets('the next scheduled games, soonest first, not the live ones', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byKey(const ValueKey('next-w/g3')), findsOneWidget);
      expect(find.byKey(const ValueKey('next-w/g4')), findsOneWidget);
      // Live (g1) and final (g2) games aren't up next.
      expect(find.byKey(const ValueKey('next-w/g1')), findsNothing);
      expect(find.byKey(const ValueKey('next-w/g2')), findsNothing);
      expect(find.textContaining('Women 0 vs Women 2'), findsOneWidget);
    });

    testWidgets('says so with nothing to play', (tester) async {
      kit.event();
      kit.games('w', [
        kit.game(
          'g1',
          'w0',
          'w1',
          startsAt: nine30,
          status: GameStatus.done,
          scoreA: 13,
          scoreB: 5,
        ),
      ]);
      await show(tester, 'viewer');
      expect(find.text('No more games to play.'), findsOneWidget);
    });

    testWidgets('Schedule goes to the Schedule tab', (tester) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      await tester.tap(find.text('Schedule').first);
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      expect(tabs.index, scheduleTab);
    });
  });

  group('the standings snapshot', () {
    testWidgets('is the viewer\'s own pool, with their team in bold', (
      tester,
    ) async {
      liveEvent();
      await show(tester, 'cap');
      expect(find.byKey(const Key('standings-snapshot')), findsOneWidget);
      expect(find.text('Club Women'), findsWidgets);
      expect(find.text('W–L'), findsOneWidget);
      expect(find.text('Full standings'), findsOneWidget);
      // Women 1 beat Women 2 13-11 (+2), Northside Flyers beat it 13-8
      // (+5), so Women 2 is 0-2 and 7 down.
      expect(find.text('1–0'), findsNWidgets(2));
      expect(find.text('+2'), findsOneWidget);
      expect(find.text('+5'), findsOneWidget);
      expect(find.text('−7'), findsNothing);
    });

    testWidgets('a viewer without a team sees the first division', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byKey(const Key('standings-snapshot')), findsOneWidget);
    });

    testWidgets('is left out before any pool exists', (tester) async {
      kit.event();
      await show(tester, 'viewer');
      expect(find.byKey(const Key('standings-snapshot')), findsNothing);
    });
  });

  group('Fields & info', () {
    testWidgets('the location with Directions, and the director', (
      tester,
    ) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.text('Riverside Fields'), findsWidgets);
      expect(find.text('Directions'), findsOneWidget);
    });
  });

  group('the user\'s team', () {
    testWidgets('a team admin sees their next game and the actions', (
      tester,
    ) async {
      liveEvent();
      await show(tester, 'cap');
      expect(find.byType(TeamStrip), findsOneWidget);
      expect(find.text('YOUR TEAM · NORTHSIDE FLYERS'), findsOneWidget);
      // gameTime puts a narrow no-break space before AM.
      expect(
        find.text('Next: vs Women 1 · ${gameTime(eleven30)} · Field 4'),
        findsOneWidget,
      );
      expect(find.text('Report score'), findsOneWidget);
      expect(find.text('Captains chat'), findsOneWidget);
      expect(find.text('Our games'), findsOneWidget);
    });

    testWidgets('Report score is off before the game starts, and says why', (
      tester,
    ) async {
      liveEvent();
      await show(tester, 'cap');
      final report = tester.widget<AppButton>(
        find.widgetWithText(AppButton, 'Report score'),
      );
      expect(report.onPressed, isNull);
      expect(find.text("This game hasn't started yet."), findsOneWidget);
    });

    testWidgets('Report score opens the game once it has started', (
      tester,
    ) async {
      liveEvent(nextAt: DateTime(2027, 1, 16, 9, 50));
      await show(tester, 'cap');
      expect(find.text("This game hasn't started yet."), findsNothing);
      await tester.tap(find.widgetWithText(AppButton, 'Report score'));
      await tester.pumpAndSettle();
      // The existing game sheet, with its own Report score.
      expect(find.textContaining('Game 3 · Pool A · Round 2'), findsOneWidget);
      // The strip's button and the sheet's own.
      expect(find.text('Report score'), findsNWidgets(2));
    });

    testWidgets('Captains chat opens the captains\' channel', (tester) async {
      liveEvent();
      await show(tester, 'cap');
      await tester.tap(find.widgetWithText(AppButton, 'Captains chat'));
      await tester.pumpAndSettle();
      expect(kit.chats.opened, ['captains']);
      expect(kit.visited, ['/messages/c']);
    });

    testWidgets('Our games goes to the Schedule tab', (tester) async {
      liveEvent();
      await show(tester, 'cap');
      await tester.tap(find.widgetWithText(AppButton, 'Our games'));
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      expect(tabs.index, scheduleTab);
    });

    testWidgets('a viewer without a team has no strip', (tester) async {
      liveEvent(withTeam: false);
      await show(tester, 'viewer');
      expect(find.byType(TeamStrip), findsNothing);
      expect(find.text('Report score'), findsNothing);
    });

    testWidgets('with no game left it says so', (tester) async {
      liveEvent();
      kit.games('w', [
        kit.game(
          'g1',
          'mine',
          'w0',
          startsAt: nine30,
          status: GameStatus.done,
          scoreA: 13,
          scoreB: 3,
        ),
      ]);
      await show(tester, 'cap');
      expect(find.text('No game coming up'), findsOneWidget);
    });
  });

  group('the page shows no fees', () {
    testWidgets('with a fee set, the live dashboard shows no money', (
      tester,
    ) async {
      kit.event(spotFee: true);
      kit.games('w', [
        kit.game('g1', 'w1', 'w0', startsAt: nine30, live: kit.running(1, 0)),
      ]);
      await show(tester, 'viewer');
      final dash = find.byType(HostedLiveDashboard);
      expect(dash, findsOneWidget);
      expect(
        find.descendant(of: dash, matching: find.textContaining(r'$')),
        findsNothing,
      );
      expect(
        find.descendant(of: dash, matching: find.textContaining('fee')),
        findsNothing,
      );
    });
  });

  group('score actions on the team strip (parity)', () {
    /// Northside Flyers' next game, with the given report, already started.
    void nextGame({ScoreReport? report, String? captain}) {
      liveEvent(nextAt: DateTime(2027, 1, 16, 9, 50));
      if (captain != null) {
        final w = kit.repo.divisions[PageKit.id]!['w']!;
        kit.repo.divisions[PageKit.id]!['w'] = w.copyWith(
          captains: {
            'mine': [captain],
          },
        );
      }
      if (report != null) {
        kit.games('w', [
          kit.game(
            'g3',
            'mine',
            'w1',
            order: 2,
            round: 2,
            field: 4,
            startsAt: DateTime(2027, 1, 16, 9, 50),
            status: GameStatus.reported,
            report: report,
          ),
        ]);
      }
    }

    testWidgets('a non-captain sees no score button', (tester) async {
      nextGame(captain: 'someone-else');
      await show(tester, 'cap');
      expect(find.byType(TeamStrip), findsOneWidget);
      expect(find.text('Report score'), findsNothing);
      expect(find.text('Confirm score'), findsNothing);
      expect(
        find.text('Only a team captain can report a score.'),
        findsNothing,
      );
      expect(find.text('Our games'), findsOneWidget);
    });

    testWidgets("the other captain's report reads Confirm score", (
      tester,
    ) async {
      nextGame(
        report: const ScoreReport(scoreA: 13, scoreB: 9, byTeamId: 'w1'),
      );
      await show(tester, 'cap');
      final b = tester.widget<AppButton>(
        find.widgetWithText(AppButton, 'Confirm score'),
      );
      expect(b.onPressed, isNotNull);
      expect(find.text('Report score'), findsNothing);
      // The game sheet's own flow: the report, Confirm 13–9, "That's not right".
      await tester.tap(find.widgetWithText(AppButton, 'Confirm score'));
      await tester.pumpAndSettle();
      expect(find.text('Confirm 13–9'), findsOneWidget);
      expect(find.text("That's not right"), findsOneWidget);
    });

    testWidgets('after our own report it waits, disabled, with why', (
      tester,
    ) async {
      nextGame(
        report: const ScoreReport(scoreA: 13, scoreB: 9, byTeamId: 'mine'),
      );
      await show(tester, 'cap');
      final b = tester.widget<AppButton>(
        find.widgetWithText(AppButton, 'Report score'),
      );
      expect(b.onPressed, isNull);
      expect(
        find.text('Waiting for the other captain to confirm.'),
        findsOneWidget,
      );
    });
  });

  group('the live dashboard, as decided (parity)', () {
    testWidgets('an untimed game says "Time to come"', (tester) async {
      kit.event();
      kit.games('w', [
        kit.game('g1', 'w0', 'w1', startsAt: nine30, live: kit.running(1, 0)),
        kit.game('g9', 'w2', 'w3', order: 5),
      ]);
      await show(tester, 'viewer');
      expect(find.text('Time to come'), findsOneWidget);
    });

    testWidgets('Fields & info is left out with nothing to show', (
      tester,
    ) async {
      kit.event(location: '');
      kit.games('w', [kit.game('g1', 'w0', 'w1', startsAt: nine30)]);
      await show(tester, 'viewer');
      expect(find.text('Fields & info'), findsNothing);
    });

    testWidgets('a score row opens its game', (tester) async {
      liveEvent(withTeam: false);
      kit.posts.posts['host'] = [
        kit.scorePost('g2', a: 'Women 1', sa: 13, b: 'Women 2', sb: 11),
      ];
      await show(tester, 'viewer');
      await tester.tap(find.byKey(const ValueKey('post-g2')));
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsOneWidget);
    });

    testWidgets('an invite on the live page is a strip, not an entry card', (
      tester,
    ) async {
      liveEvent();
      kit.repo.entries[PageKit.id]!['inv'] = TournamentEntry(
        teamId: 'inv',
        teamName: 'Invited Team',
        divisionId: 'w',
        status: EntryStatus.invited,
        replyBy: DateTime(2027, 1, 20),
      );
      kit.teams.teams['inv'] = kit.team('inv', 'cap');
      await show(tester, 'cap');
      expect(find.byKey(const ValueKey('team-strip-inv')), findsOneWidget);
      expect(find.text('Invited'), findsOneWidget);
    });
  });

  group('the dashboard card by card', () {
    Widget dash(HostedTournamentViewModel vm) => SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: HostedLiveDashboard(
        viewModel: vm,
        onMessageOrganizers: (_) {},
        onCaptainsChat: (_) {},
        onOpenGame: (_, _) {},
        onSchedule: () {},
        onStandings: () {},
        onAllNews: () {},
        onDirections: (_) {},
      ),
    );

    Future<HostedTournamentViewModel> full(WidgetTester tester) async {
      liveEvent();
      kit.posts.posts['host'] = [
        kit.scorePost('s1', a: 'Sirens', sa: 13, b: 'Kestrel', sb: 11),
        kit.hostPost(
          'h1',
          'Round 3 is pushed 15 minutes to 11:30 for the wind. Water is '
              'refilled at the main tent.',
          ago: const Duration(minutes: 25),
        ),
      ];
      return kit.vmFor(tester, 'cap');
    }

    testWidgets('fits at text scale 2.0 without overflow', (tester) async {
      final vm = await full(tester);
      await expectNoOverflowWithLargeText(tester, dash(vm), height: 3600);
    });

    testWidgets('meets accessibility guidelines', (tester) async {
      final vm = await full(tester);
      for (final theme in GoldenTheme.values) {
        await pumpInApp(tester, dash(vm), theme: theme, height: 3000);
        await expectAccessible(tester);
      }
    });
  });

  testWidgets('golden: the live dashboard, 360, light and dark', (
    tester,
  ) async {
    liveEvent();
    kit.posts.posts['host'] = [
      kit.scorePost('s1', a: 'Sirens', sa: 13, b: 'Kestrel', sb: 11),
      kit.hostPost(
        'h1',
        'Round 3 is pushed 15 minutes to 11:30 for the wind.',
        ago: const Duration(minutes: 25),
      ),
    ];
    final vm = await kit.vmFor(tester, 'cap');
    await expectGoldens(
      tester,
      SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: HostedLiveDashboard(
          viewModel: vm,
          onMessageOrganizers: (_) {},
          onCaptainsChat: (_) {},
          onOpenGame: (_, _) {},
          onSchedule: () {},
          onStandings: () {},
          onAllNews: () {},
          onDirections: (_) {},
        ),
      ),
      'live_dashboard',
      height: 1480,
    );
  }, skip: goldenSkip != null);
}
