import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/checklist_card.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/key_dates_timeline.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/stage_bar.dart';

import '../../../ui_harness/harness.dart';
import 'dashboard_test_helpers.dart';

const _stages = ['Draft', 'Registration', 'Seeding', 'Schedule', 'Live'];

const _items = [
  ChecklistItem('Open registration', ChecklistState.done),
  ChecklistItem('Review 3 applications', ChecklistState.current),
  ChecklistItem('Close registration · Dec 11', ChecklistState.todo),
  ChecklistItem('Seed, then publish the schedule', ChecklistState.todo),
  ChecklistItem('Live at first game · Jan 16, 8:00', ChecklistState.todo),
];

const _dates = [
  KeyDate(title: 'Registration closes', subtitle: 'Fri, Dec 11', done: true),
  KeyDate(title: 'Schedule posted', subtitle: 'By Sat, Jan 9'),
  KeyDate(title: 'First game · goes live', subtitle: 'Sat, Jan 16 · 8:00 AM'),
];

void main() {
  group('StageBar', () {
    testWidgets('full variant labels every stage', (tester) async {
      await pumpDash(
        tester,
        const StageBar(labels: _stages, currentIndex: 1, compact: false),
      );
      for (final s in _stages) {
        expect(find.text(s), findsOneWidget);
      }
      // One check for the one past stage.
      expect(find.byIcon(Icons.check), findsOneWidget);
    });

    testWidgets('auto picks compact on a phone and full on a tablet', (
      tester,
    ) async {
      await loadAppFonts(tester);
      await pumpInApp(
        tester,
        gallery(const [StageBar(labels: _stages, currentIndex: 1)]),
      );
      expect(find.textContaining('Step 2 of 5'), findsOneWidget);
      await pumpInApp(
        tester,
        gallery(const [StageBar(labels: _stages, currentIndex: 1)]),
        width: 768,
      );
      expect(find.textContaining('Step 2 of 5'), findsNothing);
      expect(find.text('Registration'), findsOneWidget);
    });

    testWidgets('compact variant reads Step 2 of 5 with next', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const StageBar(labels: _stages, currentIndex: 1, compact: true),
      );
      expect(
        find.text('Step 2 of 5 · Registration · next: Seeding'),
        findsOneWidget,
      );
      final node = tester.getSemantics(find.byType(StageBar));
      expect(node.value, 'Step 2 of 5 · Registration · next: Seeding');
      handle.dispose();
    });

    testWidgets('last stage has no next, out-of-range index is clamped', (
      tester,
    ) async {
      await pumpDash(
        tester,
        const StageBar(labels: _stages, currentIndex: 9, compact: true),
      );
      expect(find.text('Step 5 of 5 · Live'), findsOneWidget);
    });

    testWidgets('empty labels render nothing', (tester) async {
      await pumpDash(tester, const StageBar(labels: [], currentIndex: 0));
      expect(find.byType(Text), findsNothing);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        const Column(
          children: [
            StageBar(labels: _stages, currentIndex: 2),
            StageBar(labels: _stages, currentIndex: 2, compact: true),
            StageBar(labels: _stages, currentIndex: 2, compact: false),
          ],
        ),
      );
    });
  });

  group('ChecklistCard', () {
    testWidgets('every state has its own icon and spoken prefix', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpDash(tester, const ChecklistCard(items: _items));
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_unchecked), findsNWidgets(3));
      expect(find.bySemanticsLabel('Done: Open registration'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Next: Review 3 applications'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('To do: Close registration · Dec 11'),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('empty list still shows the title', (tester) async {
      await pumpDash(tester, const ChecklistCard(items: []));
      expect(find.text('Run your event'), findsOneWidget);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(tester, const ChecklistCard(items: _items));
    });
  });

  group('KeyDatesTimeline', () {
    testWidgets('rows with spoken done/upcoming state', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(tester, const KeyDatesTimeline(dates: _dates));
      expect(find.text('Key dates'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Done, Registration closes, Fri, Dec 11'),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('Upcoming, Schedule posted, By Sat, Jan 9'),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.check), findsOneWidget);
      handle.dispose();
    });

    testWidgets('row without a subtitle', (tester) async {
      await pumpDash(
        tester,
        const KeyDatesTimeline(dates: [KeyDate(title: 'Kick-off')]),
      );
      expect(find.text('Kick-off'), findsOneWidget);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(tester, const KeyDatesTimeline(dates: _dates));
    });
  });

  testWidgets('golden', (tester) async {
    await expectGoldens(
      tester,
      gallery([
        const StageBar(labels: _stages, currentIndex: 1),
        const ChecklistCard(items: _items),
        const KeyDatesTimeline(dates: _dates),
      ]),
      'dashboard_stage_checklist_dates',
      height: 760,
    );
  }, skip: goldenSkip != null);
}
