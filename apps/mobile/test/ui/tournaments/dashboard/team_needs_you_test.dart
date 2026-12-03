import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/dashboard_section.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/needs_you_row.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/team_strip.dart';

import '../../../ui_harness/harness.dart';
import 'dashboard_test_helpers.dart';

void main() {
  group('TeamStrip.registration', () {
    Widget strip({
      VoidCallback? chat,
      VoidCallback? roster,
      VoidCallback? withdraw,
    }) => TeamStrip.registration(
      teamName: 'Northside Flyers',
      statusLabel: 'Applied',
      subtitle: 'Club Women · roster 14',
      onCaptainsChat: chat,
      onRoster: roster,
      onWithdraw: withdraw,
    );

    testWidgets('shows name, status text, subtitle; actions fire', (
      tester,
    ) async {
      final calls = <String>[];
      await pumpDash(
        tester,
        strip(
          chat: () => calls.add('chat'),
          roster: () => calls.add('roster'),
          withdraw: () => calls.add('withdraw'),
        ),
      );
      expect(find.text('Northside Flyers'), findsOneWidget);
      expect(find.text('Applied'), findsOneWidget);
      expect(find.text('Club Women · roster 14'), findsOneWidget);
      await tester.tap(find.text('Captains chat'));
      await tester.tap(find.text('Roster'));
      await tester.tap(find.text('Withdraw'));
      expect(calls, ['chat', 'roster', 'withdraw']);
    });

    testWidgets('actions without a callback are left out', (tester) async {
      await pumpDash(tester, strip(chat: () {}));
      expect(find.text('Captains chat'), findsOneWidget);
      expect(find.text('Roster'), findsNothing);
      expect(find.text('Withdraw'), findsNothing);
    });

    testWidgets('status tone is configurable', (tester) async {
      await pumpDash(
        tester,
        const TeamStrip.registration(
          teamName: 'A',
          statusLabel: 'Accepted',
          statusTone: PillTone.success,
        ),
      );
      expect(
        tester.widget<StatusPill>(find.byType(StatusPill)).tone,
        PillTone.success,
      );
    });

    testWidgets('semantics and 48 dp targets', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        strip(chat: () {}, roster: () {}, withdraw: () {}),
      );
      expect(
        find.bySemanticsLabel('Your team, Northside Flyers, Applied'),
        findsOneWidget,
      );
      handle.dispose();
      await expectAccessible(tester);
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        strip(chat: () {}, roster: () {}, withdraw: () {}),
      );
    });
  });

  group('TeamStrip.live', () {
    testWidgets('report score enabled fires', (tester) async {
      var report = 0;
      var chat = 0;
      await pumpDash(
        tester,
        TeamStrip.live(
          teamName: 'Northside Flyers',
          nextText: 'Next: vs Sirens · 11:30 · Field 4',
          onReportScore: () => report++,
          onCaptainsChat: () => chat++,
        ),
      );
      expect(find.text('Next: vs Sirens · 11:30 · Field 4'), findsOneWidget);
      expect(find.text('YOUR TEAM · NORTHSIDE FLYERS'), findsOneWidget);
      await tester.tap(find.text('Report score'));
      await tester.tap(find.text('Captains chat'));
      expect(report, 1);
      expect(chat, 1);
    });

    testWidgets('disabled with a reason does not fire and shows the reason', (
      tester,
    ) async {
      var report = 0;
      await pumpDash(
        tester,
        TeamStrip.live(
          teamName: 'Northside Flyers',
          nextText: 'Next: vs Sirens · 11:30 · Field 4',
          onReportScore: () => report++,
          reportDisabledReason: 'Scores open when the game starts',
        ),
      );
      expect(find.text('Scores open when the game starts'), findsOneWidget);
      await tester.tap(find.text('Report score'), warnIfMissed: false);
      expect(report, 0);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
    });

    testWidgets('no callback disables report score', (tester) async {
      await pumpDash(
        tester,
        const TeamStrip.live(teamName: 'A', nextText: 'Next: vs B'),
      );
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        TeamStrip.live(
          teamName: 'Northside Flyers',
          nextText: 'Next: vs Sirens · 11:30 · Field 4',
          onReportScore: () {},
          onCaptainsChat: () {},
          reportDisabledReason: 'Scores open when the game starts',
        ),
      );
    });
  });

  group('NeedsYouRow.application', () {
    testWidgets('Accept, Waitlist and Decline fire', (tester) async {
      final calls = <String>[];
      await pumpDash(
        tester,
        NeedsYouRow.application(
          title: 'Kestrel',
          subtitle: 'Club Women · roster 16 · 2 h ago',
          onAccept: () => calls.add('accept'),
          onWaitlist: () => calls.add('waitlist'),
          onDecline: () => calls.add('decline'),
        ),
      );
      await tester.tap(find.text('Accept'));
      await tester.tap(find.text('Waitlist'));
      await tester.tap(find.text('Decline'));
      expect(calls, ['accept', 'waitlist', 'decline']);
    });

    testWidgets('canAccept false hides Accept and shows the reason', (
      tester,
    ) async {
      var accept = 0;
      await pumpDash(
        tester,
        NeedsYouRow.application(
          title: 'Harbor',
          canAccept: false,
          cannotAcceptReason: 'Club Open is full',
          onAccept: () => accept++,
          onWaitlist: () {},
          onDecline: () {},
        ),
      );
      expect(find.text('Accept'), findsNothing);
      expect(find.text('Club Open is full'), findsOneWidget);
      expect(find.text('Waitlist'), findsOneWidget);
      expect(accept, 0);
    });

    testWidgets('null callbacks are disabled', (tester) async {
      await pumpDash(tester, const NeedsYouRow.application(title: 'X'));
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        NeedsYouRow.application(
          title: 'Kestrel Ultimate Collective',
          subtitle: 'Club Women · roster 16 · 2 h ago',
          onAccept: () {},
          onWaitlist: () {},
          onDecline: () {},
        ),
      );
    });
  });

  group('NeedsYouRow.score', () {
    testWidgets('scoresDiffer pill, text and both actions', (tester) async {
      final calls = <String>[];
      final handle = tester.ensureSemantics();
      await pumpDash(
        tester,
        NeedsYouRow.score(
          scoreKind: NeedsYouScoreKind.scoresDiffer,
          title: 'Lantern vs Tailwind · F5',
          subtitle: '13–11 vs 11–13 reported',
          primaryLabel: 'Set final',
          onPrimary: () => calls.add('primary'),
          secondaryLabel: 'Message',
          onSecondary: () => calls.add('secondary'),
        ),
      );
      expect(find.text('Scores differ'), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'Scores differ, Lantern vs Tailwind · F5, 13–11 vs 11–13 reported',
        ),
        findsOneWidget,
      );
      await tester.tap(find.text('Set final'));
      await tester.tap(find.text('Message'));
      expect(calls, ['primary', 'secondary']);
      handle.dispose();
    });

    testWidgets('noScore pill and no secondary action', (tester) async {
      await pumpDash(
        tester,
        NeedsYouRow.score(
          scoreKind: NeedsYouScoreKind.noScore,
          title: 'Granite vs Cedar · F7',
          primaryLabel: 'Enter score',
          onPrimary: () {},
        ),
      );
      expect(find.text('No score yet'), findsOneWidget);
      expect(find.byType(OutlinedButton), findsNothing);
    });

    testWidgets('kinds use different tones and words', (tester) async {
      expect(NeedsYouScoreKind.scoresDiffer.tone, PillTone.error);
      expect(NeedsYouScoreKind.noScore.tone, PillTone.warning);
      expect(
        NeedsYouScoreKind.scoresDiffer.label,
        isNot(NeedsYouScoreKind.noScore.label),
      );
    });

    testWidgets('text scale 1.3 does not overflow', (tester) async {
      await expectScaleSafe(
        tester,
        NeedsYouRow.score(
          scoreKind: NeedsYouScoreKind.scoresDiffer,
          title: 'Lantern vs Tailwind · F5',
          subtitle: '13–11 vs 11–13 reported',
          primaryLabel: 'Set final',
          onPrimary: () {},
          secondaryLabel: 'Message',
          onSecondary: () {},
        ),
      );
    });
  });

  testWidgets('golden registration group', (tester) async {
    await expectGoldens(
      tester,
      gallery([
        TeamStrip.registration(
          teamName: 'Northside Flyers',
          statusLabel: 'Applied',
          subtitle: 'Club Women · roster 14',
          onCaptainsChat: () {},
          onRoster: () {},
          onWithdraw: () {},
        ),
        DashboardSection(
          title: 'Needs you · 3 applications',
          attention: true,
          child: Column(
            children: [
              NeedsYouRow.application(
                title: 'Kestrel',
                subtitle: 'Club Women · roster 16 · 2 h ago',
                onAccept: () {},
                onWaitlist: () {},
                onDecline: () {},
              ),
              NeedsYouRow.application(
                title: 'Harbor',
                subtitle: 'Club Open · roster 12 · yesterday',
                canAccept: false,
                cannotAcceptReason: 'Club Open is full',
                onWaitlist: () {},
                onDecline: () {},
              ),
            ],
          ),
        ),
      ]),
      'dashboard_team_needs_you_registration',
      height: 640,
    );
  }, skip: goldenSkip != null);

  testWidgets('golden live group', (tester) async {
    await expectGoldens(
      tester,
      gallery([
        TeamStrip.live(
          teamName: 'Northside Flyers',
          nextText: 'Next: vs Sirens · 11:30 · Field 4',
          onReportScore: () {},
          onCaptainsChat: () {},
        ),
        TeamStrip.live(
          teamName: 'Northside Flyers',
          nextText: 'Next: vs Sirens · 11:30 · Field 4',
          onReportScore: () {},
          reportDisabledReason: 'Scores open when the game starts',
          onCaptainsChat: () {},
        ),
        DashboardSection(
          title: 'Needs you · 2',
          attention: true,
          child: Column(
            children: [
              NeedsYouRow.score(
                scoreKind: NeedsYouScoreKind.scoresDiffer,
                title: 'Lantern vs Tailwind · F5',
                subtitle: '13–11 vs 11–13 reported',
                primaryLabel: 'Set final',
                onPrimary: () {},
                secondaryLabel: 'Message',
                onSecondary: () {},
              ),
              NeedsYouRow.score(
                scoreKind: NeedsYouScoreKind.noScore,
                title: 'Granite vs Cedar · F7',
                subtitle: 'Ended about 20 min ago',
                primaryLabel: 'Enter score',
                onPrimary: () {},
                secondaryLabel: 'Remind',
                onSecondary: () {},
              ),
            ],
          ),
        ),
      ]),
      'dashboard_team_needs_you_live',
      height: 820,
    );
  }, skip: goldenSkip != null);
}
