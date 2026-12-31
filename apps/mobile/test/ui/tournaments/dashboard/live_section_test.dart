import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/dashboard_section.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/live_game_card.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/round_progress.dart';

import '../../../ui_harness/harness.dart';
import 'dashboard_test_helpers.dart';

void main() {
  group('RoundProgress', () {
    testWidgets('text, progress value and semantics', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const RoundProgress(
          round: 3,
          totalRounds: 5,
          finalGames: 6,
          totalGames: 9,
        ),
      );
      expect(find.text('Round 3 of 5 · 6 of 9 games final'), findsOneWidget);
      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, closeTo(6 / 9, 1e-9));
      final node = tester.getSemantics(find.byType(RoundProgress));
      expect(node.label, 'Round 3 of 5 · 6 of 9 games final');
      expect(node.value, '67 percent');
      handle.dispose();
    });

    testWidgets('zero games is 0 and does not throw', (tester) async {
      await pumpDash(
        tester,
        const RoundProgress(
          round: 1,
          totalRounds: 1,
          finalGames: 0,
          totalGames: 0,
        ),
      );
      expect(
        tester
            .widget<LinearProgressIndicator>(
              find.byType(LinearProgressIndicator),
            )
            .value,
        0,
      );
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        const RoundProgress(
          round: 3,
          totalRounds: 5,
          finalGames: 6,
          totalGames: 9,
        ),
      );
    });
  });

  group('LiveGameCard', () {
    LiveGameCard card({int a = 9, int b = 7, VoidCallback? onTap}) =>
        LiveGameCard(
          liveLabel: '2nd half',
          field: 'Field 2',
          division: 'Club Women · Pool A',
          teamA: 'Northside Flyers',
          scoreA: a,
          teamB: 'Driftwood',
          scoreB: b,
          onTap: onTap,
        );

    testWidgets('shows live label, field, division, teams and scores', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpDash(tester, card());
      expect(find.text('2nd half'), findsOneWidget);
      expect(find.text('Field 2'), findsOneWidget);
      expect(find.text('Club Women · Pool A'), findsOneWidget);
      expect(find.text('9'), findsOneWidget);
      expect(find.text('7'), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'Live, 2nd half. Northside Flyers 9, Driftwood 7. Field 2. Club Women · Pool A',
        ),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('scores use the score font; leader is bold, trailer lighter', (
      tester,
    ) async {
      await pumpDash(tester, card());
      expect(tester.widget<Text>(find.text('9')).style!.fontFamily, scoreFont);
      final lead = tester.widget<Text>(find.text('Northside Flyers'));
      final trail = tester.widget<Text>(find.text('Driftwood'));
      expect(lead.style!.fontWeight, FontWeight.w600);
      expect(trail.style!.fontWeight, FontWeight.w400);
      expect(
        tester.widget<Text>(find.text('9')).style!.color,
        isNot(tester.widget<Text>(find.text('7')).style!.color),
      );
    });

    testWidgets('tie emphasises both', (tester) async {
      await pumpDash(tester, card(a: 5, b: 5));
      final styles = tester
          .widgetList<Text>(find.text('5'))
          .map((t) => t.style!.color)
          .toSet();
      expect(styles.length, 1);
    });

    testWidgets('tap fires when onTap given', (tester) async {
      var taps = 0;
      await pumpDash(tester, card(onTap: () => taps++));
      await tester.tap(find.text('Driftwood'));
      expect(taps, 1);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(tester, card(a: 12, b: 10));
    });
  });

  group('ScorePostTile', () {
    testWidgets('Final pill, score text and meta; semantics', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const ScorePostTile(
          teamA: 'Sirens',
          scoreA: 13,
          teamB: 'Kestrel',
          scoreB: 11,
          meta: 'Club Women · Pool A · 18 min ago',
        ),
      );
      expect(find.text('Final'), findsOneWidget);
      expect(find.textContaining('Sirens', findRichText: true), findsOneWidget);
      expect(find.text('Club Women · Pool A · 18 min ago'), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'Final. Sirens 13, Kestrel 11. Club Women · Pool A · 18 min ago',
        ),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('tap fires only when onTap given', (tester) async {
      var taps = 0;
      await pumpDash(
        tester,
        ScorePostTile(
          teamA: 'A',
          scoreA: 1,
          teamB: 'B',
          scoreB: 0,
          onTap: () => taps++,
        ),
      );
      await tester.tap(find.text('Final'));
      expect(taps, 1);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        const ScorePostTile(
          teamA: 'Northside Flyers',
          scoreA: 13,
          teamB: 'Driftwood United',
          scoreB: 11,
          meta: 'Club Women · Pool A · 18 min ago',
        ),
      );
    });
  });

  group('DashboardSection', () {
    testWidgets('title, trailing link fires, child shown', (tester) async {
      var taps = 0;
      await pumpDash(
        tester,
        DashboardSection(
          title: 'Latest from the host',
          trailingLabel: 'All news',
          onTrailingTap: () => taps++,
          child: const Text('Fields are confirmed'),
        ),
      );
      expect(find.text('Latest from the host'), findsOneWidget);
      expect(find.text('Fields are confirmed'), findsOneWidget);
      await tester.tap(find.text('All news'));
      expect(taps, 1);
      final size = tester.getSize(find.text('All news').hitTestable());
      expect(size.height, greaterThan(0));
      await expectAccessible(tester);
    });

    testWidgets('no trailing link when no label', (tester) async {
      await pumpDash(
        tester,
        const DashboardSection(title: 'T', child: SizedBox()),
      );
      expect(find.byType(DashboardSection), findsOneWidget);
      expect(find.byType(InkWell), findsNothing);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        DashboardSection(
          title: 'Latest from the host and the whole organising team',
          trailingLabel: 'All news',
          onTrailingTap: () {},
          child: const Text('Body'),
        ),
      );
    });
  });

  group('DirectionsRow', () {
    testWidgets('location text and Directions callback; no map', (
      tester,
    ) async {
      var taps = 0;
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        DirectionsRow(
          place: 'Riverside Fields',
          address: '100 River Rd, Mesa AZ',
          onDirections: () => taps++,
        ),
      );
      expect(find.text('Riverside Fields'), findsOneWidget);
      expect(find.text('100 River Rd, Mesa AZ'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Riverside Fields, 100 River Rd, Mesa AZ'),
        findsOneWidget,
      );
      await tester.tap(find.text('Directions'));
      expect(taps, 1);
      handle.dispose();
    });

    testWidgets('null callback is not tappable', (tester) async {
      await pumpDash(
        tester,
        const DirectionsRow(place: 'Riverside Fields', onDirections: null),
      );
      await tester.tap(find.text('Directions'), warnIfMissed: false);
      expect(tester.takeException(), isNull);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        DirectionsRow(
          place: 'Riverside Fields Athletic Complex',
          address: '100 River Rd, Mesa AZ',
          onDirections: () {},
        ),
      );
    });
  });

  testWidgets('golden live group', (tester) async {
    await expectGoldens(
      tester,
      gallery([
        const RoundProgress(
          round: 3,
          totalRounds: 5,
          finalGames: 6,
          totalGames: 9,
        ),
        const Row(
          children: [
            Expanded(
              child: LiveGameCard(
                liveLabel: '2nd half',
                field: 'Field 2',
                division: 'Club Women · Pool A',
                teamA: 'Northside Flyers',
                scoreA: 9,
                teamB: 'Driftwood',
                scoreB: 7,
                width: null,
              ),
            ),
            SizedBox(width: 8),
            Expanded(
              child: LiveGameCard(
                liveLabel: '1st half',
                field: 'Field 5',
                division: 'Club Mixed · Pool B',
                teamA: 'Tailwind',
                scoreA: 5,
                teamB: 'Lantern',
                scoreB: 5,
                width: null,
              ),
            ),
          ],
        ),
        const DashboardSection(
          title: 'Scores & posts',
          trailingLabel: 'See all',
          child: Column(
            children: [
              ScorePostTile(
                teamA: 'Sirens',
                scoreA: 13,
                teamB: 'Kestrel',
                scoreB: 11,
                meta: 'Club Women · Pool A · 18 min ago',
              ),
              ScorePostTile(
                teamA: 'Lantern',
                scoreA: 13,
                teamB: 'Harbor',
                scoreB: 9,
                meta: 'Club Mixed · Pool B · 41 min ago',
              ),
            ],
          ),
        ),
        DirectionsRow(
          place: 'Riverside Fields',
          address: '100 River Rd, Mesa AZ',
          onDirections: () {},
        ),
      ]),
      'dashboard_live_section',
      height: 700,
    );
  }, skip: goldenSkip != null);
}
