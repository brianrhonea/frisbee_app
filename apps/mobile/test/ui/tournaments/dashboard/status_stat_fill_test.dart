import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/dashboard_pills.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/fill_bar.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/stat_tile.dart';

import '../../../ui_harness/harness.dart';
import 'dashboard_test_helpers.dart';

void main() {
  group('pills', () {
    testWidgets('registration, live and host pills show their text', (
      tester,
    ) async {
      await pumpDash(
        tester,
        const Column(
          children: [
            RegistrationPill('Registration open · closes Dec 11'),
            LiveStatusPill('Live · Day 1 of 2'),
            HostBadge(),
          ],
        ),
      );
      expect(find.text('Registration open · closes Dec 11'), findsOneWidget);
      expect(find.text('Live · Day 1 of 2'), findsOneWidget);
      expect(find.text("You're hosting"), findsOneWidget);
      final pills = tester
          .widgetList<StatusPill>(find.byType(StatusPill))
          .toList();
      expect(pills[0].tone, PillTone.accent);
      expect(pills[1].tone, PillTone.live);
      expect(pills[1].dot, isTrue);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            RegistrationPill('Registration open · closes Dec 11'),
            LiveStatusPill('Live · Day 1 of 2'),
            HostBadge(),
          ],
        ),
      );
    });
  });

  group('StatTile', () {
    testWidgets('shows label, value and sub with a spoken label', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const StatTile(label: 'In', value: '20', sub: 'of 36'),
      );
      expect(find.text('IN'), findsOneWidget);
      expect(find.text('20'), findsOneWidget);
      expect(find.bySemanticsLabel('In, 20, of 36'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('attention uses the amber tokens', (tester) async {
      await pumpDash(
        tester,
        const StatTile(
          label: 'To review',
          value: '3',
          emphasis: StatEmphasis.attention,
        ),
      );
      final box = tester.widget<Container>(
        find
            .descendant(
              of: find.byType(StatTile),
              matching: find.byType(Container),
            )
            .first,
      );
      final decoration = box.decoration! as BoxDecoration;
      expect(decoration.color, AppColors.light.highlightSoft);
    });

    testWidgets('text scale 1.3 in a 2-up grid does not overflow', (
      tester,
    ) async {
      await expectScaleSafe(
        tester,
        const Row(
          children: [
            Expanded(
              child: StatTile(
                label: 'To review',
                value: '3',
                sub: 'applications',
              ),
            ),
            SizedBox(width: 8),
            Expanded(
              child: StatTile(label: 'Waitlist', value: '2'),
            ),
          ],
        ),
      );
    });
  });

  group('FillBar', () {
    testWidgets('partial shows "x of y" and semantics value', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const FillBar(label: 'Club Women', accepted: 7, capacity: 12),
      );
      expect(find.text('7 of 12'), findsOneWidget);
      final node = tester.getSemantics(find.byType(FillBar));
      expect(node.label, 'Club Women');
      expect(node.value, '7 of 12');
      handle.dispose();
    });

    testWidgets('full shows Full · waitlist in the warning colour', (
      tester,
    ) async {
      await pumpDash(
        tester,
        const FillBar(label: 'Club Open', accepted: 12, capacity: 12),
      );
      expect(find.text('Full · waitlist'), findsOneWidget);
      final text = tester.widget<Text>(find.text('Full · waitlist'));
      expect(text.style!.color, AppColors.light.highlightInk);
    });

    testWidgets('over capacity and zero capacity are safe', (tester) async {
      await pumpDash(
        tester,
        const Column(
          children: [
            FillBar(label: 'Over', accepted: 15, capacity: 12),
            FillBar(label: 'None', accepted: 0, capacity: 0),
          ],
        ),
      );
      expect(find.text('Full · waitlist'), findsOneWidget);
      expect(find.text('0 of 0'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('summary and text-only variant', (tester) async {
      await pumpDash(
        tester,
        const FillBar(
          label: 'Club Women',
          accepted: 7,
          capacity: 12,
          summary: '7/12 · 1 applied',
          showBar: false,
        ),
      );
      expect(find.text('7/12 · 1 applied'), findsOneWidget);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        const Column(
          children: [
            FillBar(
              label: 'Club Women Masters Division',
              accepted: 7,
              capacity: 12,
            ),
            FillBar(label: 'Club Open', accepted: 12, capacity: 12),
          ],
        ),
      );
    });
  });

  testWidgets('golden', (tester) async {
    await expectGoldens(
      tester,
      gallery([
        const Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            RegistrationPill('Registration open · closes Dec 11'),
            LiveStatusPill('Live · Day 1 of 2'),
            HostBadge(),
          ],
        ),
        const IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: StatTile(label: 'In', value: '20', sub: 'of 36'),
              ),
              SizedBox(width: 8),
              Expanded(
                child: StatTile(
                  label: 'To review',
                  value: '3',
                  emphasis: StatEmphasis.attention,
                ),
              ),
              SizedBox(width: 8),
              Expanded(
                child: StatTile(label: 'Waitlist', value: '2'),
              ),
            ],
          ),
        ),
        const FillBar(label: 'Club Women', accepted: 7, capacity: 12),
        const FillBar(label: 'Club Mixed', accepted: 10, capacity: 12),
        const FillBar(label: 'Club Open', accepted: 12, capacity: 12),
      ]),
      'dashboard_pills_stats_fill',
      height: 520,
    );
  }, skip: goldenSkip != null);
}
