// H2: the organizers' Manage tab once the event is live. Web counterpart:
// the TournamentPage Manage tab (live view). Organizers only; every score
// action goes through the existing game sheet and its live gate. No fees.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/needs_you_row.dart';
import 'package:frisbee_app/ui/tournaments/widgets/host_manage_live.dart';
import 'package:frisbee_app/ui/tournaments/widgets/host_manage_registration.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_live_dashboard.dart';

import '../../ui_harness/harness.dart';
import 'dashboard/page_kit.dart';

void main() {
  late PageKit kit;

  setUp(() => kit = PageKit()); // Sat Jan 16 2027, 10:00; first game at 8:00

  DateTime at(int h, [int m = 0]) => DateTime(2027, 1, 16, h, m);

  /// Club Women, round 1 of 2: one running (9-7), one final, one whose
  /// reported score differs from its running one, one that ended long ago
  /// without a score. Round 2 is still ahead.
  void liveEvent({List<GroupGame> extra = const []}) {
    kit.event(women: 7);
    kit.games('w', [
      kit.game(
        'g1',
        'w0',
        'w1',
        order: 0,
        field: 2,
        startsAt: at(9, 30),
        live: kit.running(9, 7),
      ),
      kit.game(
        'g2',
        'w2',
        'w3',
        order: 1,
        field: 4,
        startsAt: at(8),
        status: GameStatus.done,
        scoreA: 13,
        scoreB: 11,
      ),
      kit.game(
        'g3',
        'w4',
        'w5',
        order: 2,
        field: 5,
        startsAt: at(8, 30),
        status: GameStatus.reported,
        report: const ScoreReport(scoreA: 13, scoreB: 11, byTeamId: 'w4'),
        live: LiveScore(
          scoreA: 11,
          scoreB: 13,
          updatedAt: kit.now.subtract(const Duration(minutes: 5)),
        ),
      ),
      kit.game('g4', 'w6', 'w0', order: 3, field: 7, startsAt: at(8)),
      kit.game('g5', 'w1', 'w2', order: 4, round: 2, startsAt: at(11)),
      ...extra,
    ]);
  }

  Future<HostedTournamentViewModel> page(
    WidgetTester tester, {
    String uid = 'director',
  }) => kit.showPage(tester, uid);

  group('who gets it', () {
    testWidgets('an organizer opens on the live view', (tester) async {
      liveEvent();
      await page(tester);
      expect(find.byType(HostManageLive), findsOneWidget);
      expect(find.byType(HostManageRegistration), findsNothing);
      expect(find.widgetWithText(Tab, 'Manage'), findsOneWidget);
      expect(find.text("You're hosting"), findsOneWidget);
    });

    testWidgets('a viewer sees the live dashboard, never Manage', (
      tester,
    ) async {
      liveEvent();
      await page(tester, uid: 'viewer');
      expect(find.byType(HostManageLive), findsNothing);
      expect(find.widgetWithText(Tab, 'Manage'), findsNothing);
      expect(find.byType(HostedLiveDashboard), findsOneWidget);
      expect(find.text('Needs you · 2'), findsNothing);
    });

    testWidgets('a team admin sees no host controls', (tester) async {
      liveEvent();
      kit.teams.teams['mine'] = kit.team('mine', 'cap');
      await page(tester, uid: 'cap');
      expect(find.byType(HostManageLive), findsNothing);
      expect(find.text('Set final score'), findsNothing);
      expect(find.text('Message all captains'), findsNothing);
    });
  });

  group('progress and actions', () {
    testWidgets('round X of Y and the games final', (tester) async {
      liveEvent();
      await page(tester);
      expect(find.text('Round 1 of 2 · 1 of 5 games final'), findsOneWidget);
    });

    testWidgets('Post an update opens its dialog', (tester) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.byKey(const Key('manage-post')));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text('Headline'), findsOneWidget);
    });

    testWidgets('Message all captains opens the captains\' channel', (
      tester,
    ) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.byKey(const Key('manage-captains')));
      await tester.pumpAndSettle();
      expect(kit.chats.opened, ['captains']);
      expect(kit.visited, ['/messages/c']);
    });

    testWidgets('Edit schedule goes to the Schedule tab', (tester) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.byKey(const Key('manage-schedule')));
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      // Manage, Overview, Teams, Schedule.
      expect(tabs.index, 3);
    });
  });

  group('Needs you', () {
    testWidgets('scores that differ and games with no score', (tester) async {
      liveEvent();
      await page(tester);
      expect(find.text('Needs you · 2'), findsOneWidget);
      expect(find.byType(NeedsYouRow), findsNWidgets(2));
      expect(find.text('Scores differ'), findsWidgets);
      expect(find.text('No score yet'), findsOneWidget);
      expect(find.text('Women 4 vs Women 5 · F5'), findsOneWidget);
      expect(
        find.text('Women 4 reported Women 4 13, Women 5 11 · Live count 11–13'),
        findsOneWidget,
      );
      expect(find.text('Women 6 vs Women 0 · F7'), findsOneWidget);
      expect(find.text('Ended about 80 min ago'), findsOneWidget);
      expect(find.text('Set final score'), findsOneWidget);
      expect(find.text('Enter score'), findsOneWidget);
      expect(find.text('Message captains'), findsNWidgets(2));
    });

    testWidgets('Set final score opens the existing game sheet', (
      tester,
    ) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.widgetWithText(AppButton, 'Set final score'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Game 3 · Pool A · Round 1'), findsOneWidget);
      // The sheet's host button, with the same gate and checks as ever.
      expect(find.text('Set final score'), findsWidgets);
      await tester.tap(find.widgetWithText(TextButton, 'Set final score'));
      await tester.pumpAndSettle();
      expect(find.text('Set the final score'), findsOneWidget);
    });

    testWidgets('Enter score opens the sheet of that game', (tester) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.widgetWithText(AppButton, 'Enter score'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Game 4 · Pool A · Round 1'), findsOneWidget);
    });

    testWidgets('Message captains opens the captains\' channel', (
      tester,
    ) async {
      liveEvent();
      await page(tester);
      await tester.tap(
        find.widgetWithText(AppButton, 'Message captains').first,
      );
      await tester.pumpAndSettle();
      expect(kit.chats.opened, ['captains']);
    });

    testWidgets('a game with a later game played is locked, with the reason', (
      tester,
    ) async {
      liveEvent(
        extra: [
          const GroupGame(
            id: 'g9',
            order: 9,
            stage: GameStage.winners,
            round: 1,
            label: 'Semifinal',
            teamA: 'w4',
            teamB: 'w2',
            sourceA: WinnerOf('g3'),
            sourceB: WinnerOf('g2'),
            status: GameStatus.done,
            scoreA: 13,
            scoreB: 5,
          ),
        ],
      );
      await page(tester);
      final button = tester.widget<AppButton>(
        find.widgetWithText(AppButton, 'Set final score'),
      );
      expect(button.onPressed, isNull);
      expect(
        find.text('A later game has been played, so this score is locked.'),
        findsWidgets,
      );
    });

    testWidgets('is left out with nothing to settle', (tester) async {
      kit.event(women: 7);
      kit.games('w', [
        kit.game(
          'g1',
          'w0',
          'w1',
          startsAt: at(9, 30),
          live: kit.running(1, 0),
        ),
      ]);
      await page(tester);
      expect(find.byType(NeedsYouRow), findsNothing);
      expect(find.textContaining('Needs you'), findsNothing);
    });

    testWidgets('a game ended less than 20 minutes ago is not flagged', (
      tester,
    ) async {
      kit.event(women: 7);
      // Starts 9:00, 40 minutes long, ended 9:40: 20 minutes later is 10:00.
      kit.games('w', [kit.game('g1', 'w0', 'w1', startsAt: at(9, 1))]);
      await page(tester);
      expect(find.byType(NeedsYouRow), findsNothing);
    });
  });

  group('the Scores & posts card and wording (parity)', () {
    testWidgets('says final scores post automatically, and no updates yet', (
      tester,
    ) async {
      liveEvent();
      await page(tester);
      expect(find.byKey(const Key('manage-scores-posts')), findsOneWidget);
      expect(find.text('Final scores post automatically.'), findsOneWidget);
      expect(find.text('No updates yet.'), findsOneWidget);
      expect(find.text('Full schedule'), findsOneWidget);
    });

    testWidgets('shows the host\'s last update, never a score post', (
      tester,
    ) async {
      liveEvent();
      kit.posts.posts['host'] = [
        kit.hostPost('p1', 'Lightning delay at 11.'),
        kit.scorePost('g2', a: 'A', sa: 13, b: 'B', sb: 11, ago: Duration.zero),
      ];
      await page(tester);
      expect(
        find.text('Your last update: Lightning delay at 11.'),
        findsOneWidget,
      );
    });

    testWidgets('a division with no games says "No games yet."', (
      tester,
    ) async {
      kit.event();
      await page(tester);
      expect(find.text('No games yet.'), findsOneWidget);
    });
  });

  group('Games this round', () {
    testWidgets('lists the round with its states and links', (tester) async {
      liveEvent();
      await page(tester);
      expect(find.text('Games this round'), findsOneWidget);
      // Round 1: g1 live, g2 final, g3 differs, g4 no score. g5 is round 2.
      expect(find.byKey(const ValueKey('round-g1')), findsOneWidget);
      expect(find.byKey(const ValueKey('round-g5')), findsNothing);
      expect(find.text('9–7'), findsOneWidget);
      expect(find.text('13–11'), findsOneWidget);
      expect(find.text('Settle'), findsOneWidget);
      expect(find.text('Enter'), findsOneWidget);
      // The final game and the live one each have Edit.
      expect(find.text('Edit'), findsNWidgets(2));
    });

    testWidgets('Settle and Enter open the game', (tester) async {
      liveEvent();
      await page(tester);
      await tester.tap(find.text('Settle'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Game 3 · Pool A · Round 1'), findsOneWidget);
    });

    testWidgets('says so with no published games', (tester) async {
      kit.event();
      await page(tester);
      expect(find.byKey(const Key('round-empty')), findsOneWidget);
    });
  });

  group('Next step', () {
    GroupGame bracket(String id, int order) => GroupGame(
      id: id,
      order: order,
      stage: GameStage.winners,
      round: 1,
      label: 'Semifinal',
      sourceA: const PoolRank('A', 1),
      sourceB: const PoolRank('A', 2),
    );

    testWidgets('pools are final: Seed bracket seeds it', (tester) async {
      kit.event(women: 7);
      kit.games('w', [
        kit.game(
          'g1',
          'w0',
          'w1',
          startsAt: at(8),
          status: GameStatus.done,
          scoreA: 13,
          scoreB: 5,
        ),
        bracket('g2', 1),
      ]);
      await page(tester);
      expect(find.text('Next: seed the bracket'), findsOneWidget);
      final seed = tester.widget<AppButton>(
        find.byKey(const Key('manage-seed-bracket')),
      );
      expect(seed.onPressed, isNotNull);
      // The card always says when it is available.
      expect(find.text('Available when pools are final.'), findsOneWidget);
    });

    testWidgets('pools still going: disabled, with why', (tester) async {
      kit.event(women: 7);
      kit.games('w', [
        kit.game(
          'g1',
          'w0',
          'w1',
          startsAt: at(9, 30),
          live: kit.running(1, 0),
        ),
        bracket('g2', 1),
      ]);
      await page(tester);
      final seed = tester.widget<AppButton>(
        find.byKey(const Key('manage-seed-bracket')),
      );
      expect(seed.onPressed, isNull);
      expect(find.text('Available when pools are final.'), findsOneWidget);
    });

    testWidgets('hidden with no bracket waiting', (tester) async {
      liveEvent();
      await page(tester);
      expect(find.byKey(const Key('manage-next-step')), findsNothing);
    });
  });

  group('Today', () {
    testWidgets('final, live, to settle and left', (tester) async {
      liveEvent();
      await page(tester);
      final today = find.byKey(const Key('manage-today'));
      expect(
        find.descendant(of: today, matching: find.text('FINAL')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: today, matching: find.text('LIVE')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: today, matching: find.text('TO SETTLE')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: today, matching: find.text('LEFT TODAY')),
        findsOneWidget,
      );
      // 1 final, 1 live, 2 to settle, 3 left (5 games, 1 + 1 not left).
      expect(
        find.descendant(of: today, matching: find.text('1')),
        findsNWidgets(2),
      );
      expect(
        find.descendant(of: today, matching: find.text('2')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: today, matching: find.text('3')),
        findsOneWidget,
      );
    });
  });

  group('the divisions', () {
    testWidgets('the picker switches the division the view reads', (
      tester,
    ) async {
      liveEvent();
      kit.games('m', [
        kit.game(
          'g1',
          'm0',
          'm1',
          startsAt: at(9, 30),
          live: kit.running(2, 1),
          pool: 'B',
        ),
      ]);
      await page(tester);
      expect(find.text('Needs you · 2'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Club Mixed'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Needs you'), findsNothing);
      expect(find.text('2–1'), findsOneWidget);
    });
  });

  group('no fees', () {
    testWidgets('with a fee set, the live Manage shows no money', (
      tester,
    ) async {
      kit.event(women: 7, spotFee: true);
      kit.games('w', [kit.game('g1', 'w0', 'w1', startsAt: at(8))]);
      await page(tester);
      final view = find.byType(HostManageLive);
      for (final needle in [r'$', 'fee', 'Fee', 'paid']) {
        expect(
          find.descendant(of: view, matching: find.textContaining(needle)),
          findsNothing,
          reason: needle,
        );
      }
    });
  });

  group('the view card by card', () {
    Widget view(HostedTournamentViewModel vm) => SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: HostManageLive(
        viewModel: vm,
        onOpenGame: (_, _) {},
        onPostUpdate: () {},
        onMessageCaptains: () {},
        onEditSchedule: () {},
      ),
    );

    testWidgets('fits at text scale 2.0 without overflow', (tester) async {
      liveEvent();
      final vm = await kit.vmFor(tester, 'director');
      await expectNoOverflowWithLargeText(tester, view(vm), height: 4500);
    });

    testWidgets('meets accessibility guidelines', (tester) async {
      liveEvent();
      final vm = await kit.vmFor(tester, 'director');
      for (final theme in GoldenTheme.values) {
        await pumpInApp(tester, view(vm), theme: theme, height: 3000);
        await expectAccessible(tester);
      }
    });
  });

  testWidgets('golden: Manage, live, 360, light and dark', (tester) async {
    liveEvent();
    final vm = await kit.vmFor(tester, 'director');
    await expectGoldens(
      tester,
      SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: HostManageLive(
          viewModel: vm,
          onOpenGame: (_, _) {},
          onPostUpdate: () {},
          onMessageCaptains: () {},
          onEditSchedule: () {},
        ),
      ),
      'manage_live',
      height: 1250,
    );
  }, skip: goldenSkip != null);
}
