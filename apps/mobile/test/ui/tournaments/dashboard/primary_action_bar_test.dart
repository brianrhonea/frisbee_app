import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/primary_action_bar.dart';

import '../../../ui_harness/harness.dart';
import 'dashboard_test_helpers.dart';

void main() {
  group('PrimaryActionBar', () {
    for (final kind in [
      PrimaryActionKind.apply,
      PrimaryActionKind.reserve,
      PrimaryActionKind.signUp,
      PrimaryActionKind.respond,
    ]) {
      testWidgets('${kind.name} shows its label and fires onPressed', (
        tester,
      ) async {
        var taps = 0;
        await pumpDash(
          tester,
          PrimaryActionBar(kind: kind, onPressed: () => taps++),
        );
        expect(find.text(kind.label), findsOneWidget);
        await tester.tap(find.text(kind.label));
        expect(taps, 1);
      });
    }

    testWidgets('null onPressed is disabled and does not fire', (tester) async {
      await pumpDash(
        tester,
        const PrimaryActionBar(kind: PrimaryActionKind.apply),
      );
      final button = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(button.onPressed, isNull);
    });

    testWidgets('notEligible is greyed with reasons and no button', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        const PrimaryActionBar(
          kind: PrimaryActionKind.notEligible,
          reasons: ['Registration is closed', 'Your team is not in this level'],
        ),
      );
      expect(find.byType(FilledButton), findsNothing);
      expect(find.text('Not able to register for this event'), findsOneWidget);
      expect(find.text('Registration is closed'), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'Not able to register for this event. Registration is closed. Your team is not in this level',
        ),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('secondary action and caption', (tester) async {
      var secondary = 0;
      await pumpDash(
        tester,
        PrimaryActionBar(
          kind: PrimaryActionKind.apply,
          onPressed: () {},
          secondaryLabel: 'Sign up to play',
          onSecondary: () => secondary++,
          caption: '20 of 36 team spots taken',
        ),
      );
      await tester.tap(find.text('Sign up to play'));
      expect(secondary, 1);
      expect(find.text('20 of 36 team spots taken'), findsOneWidget);
    });

    testWidgets('none shows only the caption, or nothing', (tester) async {
      await pumpDash(
        tester,
        const PrimaryActionBar(kind: PrimaryActionKind.none),
      );
      expect(find.byType(FilledButton), findsNothing);
      expect(find.byType(Text), findsNothing);
      await pumpDash(
        tester,
        const PrimaryActionBar(kind: PrimaryActionKind.none, caption: 'Closed'),
      );
      expect(find.text('Closed'), findsOneWidget);
    });

    testWidgets('48 dp targets and contrast', (tester) async {
      await pumpDash(
        tester,
        PrimaryActionBar(
          kind: PrimaryActionKind.apply,
          onPressed: () {},
          secondaryLabel: 'Sign up to play',
          onSecondary: () {},
          caption: '20 of 36 team spots taken',
        ),
      );
      await expectAccessible(tester);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        PrimaryActionBar(
          kind: PrimaryActionKind.notEligible,
          reasons: const ['Registration closed on Dec 11'],
          secondaryLabel: 'Sign up to play',
          onSecondary: () {},
          caption: '20 of 36 team spots taken',
        ),
      );
    });

    testWidgets('golden', (tester) async {
      await expectGoldens(
        tester,
        gallery([
          PrimaryActionBar(
            kind: PrimaryActionKind.apply,
            onPressed: () {},
            secondaryLabel: 'Sign up to play',
            onSecondary: () {},
            caption: '20 of 36 team spots taken',
          ),
          const PrimaryActionBar(
            kind: PrimaryActionKind.notEligible,
            reasons: [
              'Registration closed on Dec 11',
              'Your team is not in a division of this event',
            ],
          ),
          PrimaryActionBar(kind: PrimaryActionKind.reserve, onPressed: () {}),
          PrimaryActionBar(kind: PrimaryActionKind.respond, onPressed: () {}),
        ]),
        'dashboard_primary_action_bar',
        height: 560,
      );
    }, skip: goldenSkip != null);
  });
}
