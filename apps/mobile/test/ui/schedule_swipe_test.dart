// Schedule tab: swiping sideways moves the week or month, and the week's
// day tiles line up with the Week / Month / List chips. Parity: the website
// has the same change in its own lane.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/schedule/schedule_settings_repository.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/schedule/view_models/schedule_viewmodel.dart';
import 'package:frisbee_app/ui/schedule/widgets/schedule_screen.dart';
import 'package:frisbee_app/ui/schedule/widgets/schedule_widgets.dart';

import '../testing/fakes.dart';

void main() {
  late FakeTeamRepository teams;
  late FakeEventRepository events;
  // Thursday 19 November 2026: the week is Sunday 15th to Saturday 21st.
  final now = DateTime(2026, 11, 19, 9);
  final tiles = find.byKey(const ValueKey('week-tiles'));

  setUp(() {
    teams = FakeTeamRepository();
    events = FakeEventRepository();
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      testUser.uid: TeamRole.player,
    });
    events.events['practice'] = TeamEvent(
      id: 'practice',
      title: 'Thursday practice',
      startsAt: DateTime(2026, 11, 19, 18),
      rsvps: {testUser.uid: RsvpStatus.going},
    );
  });

  ScheduleViewModel schedule([ScheduleView? view]) {
    final vm = ScheduleViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      eventRepository: events,
      settingsRepository: ScheduleSettingsRepositoryMemory(),
      clock: () => now,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  Future<ScheduleViewModel> open(
    WidgetTester tester, {
    ScheduleView view = ScheduleView.week,
    double width = 390,
    double textScale = 1,
    bool reduceMotion = false,
  }) async {
    tester.view.physicalSize = Size(width, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = schedule();
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            disableAnimations: reduceMotion,
            textScaler: TextScaler.linear(textScale),
          ),
          child: child!,
        ),
        home: ScheduleScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    if (view != ScheduleView.week) {
      await tester.tap(find.text(view.label));
      await tester.pumpAndSettle();
    }
    return vm;
  }

  Finder scrollContent() => find.byType(SingleChildScrollView);

  group('swiping the week', () {
    testWidgets('left on the day tiles goes to the next week, right back', (
      tester,
    ) async {
      final vm = await open(tester);
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
      await tester.fling(tiles, const Offset(-300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('Nov 22 – Nov 28'), findsOneWidget);
      expect(vm.weekStart, DateTime(2026, 11, 22));
      await tester.fling(tiles, const Offset(300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
      // Back in the week with today: today is picked.
      expect(vm.selectedDay, DateTime(2026, 11, 19));
    });

    testWidgets('on the day content below the tiles too', (tester) async {
      final vm = await open(tester);
      await tester.fling(scrollContent(), const Offset(-300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('Nov 22 – Nov 28'), findsOneWidget);
      await tester.fling(scrollContent(), const Offset(300, 0), 1200);
      await tester.pumpAndSettle();
      expect(vm.weekStart, DateTime(2026, 11, 15));
    });

    testWidgets('a slow, long drag counts; a short slow one does not', (
      tester,
    ) async {
      await open(tester);
      await tester.drag(tiles, const Offset(-20, 0));
      await tester.pumpAndSettle();
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
      await tester.drag(tiles, const Offset(-120, 0));
      await tester.pumpAndSettle();
      expect(find.text('Nov 22 – Nov 28'), findsOneWidget);
    });

    testWidgets('a vertical drag does not move the week', (tester) async {
      await open(tester);
      await tester.drag(tiles, const Offset(0, -200));
      await tester.pumpAndSettle();
      await tester.drag(scrollContent(), const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
    });

    testWidgets('a mostly vertical diagonal does not move it either', (
      tester,
    ) async {
      await open(tester);
      // 100 across, 90 down: not 1.5x further sideways.
      await tester.fling(tiles, const Offset(-100, 90), 1500);
      await tester.pumpAndSettle();
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
    });

    testWidgets('a tap on a tile still picks the day', (tester) async {
      final vm = await open(tester);
      await tester.tap(find.descendant(of: tiles, matching: find.text('17')));
      await tester.pumpAndSettle();
      expect(vm.selectedDay, DateTime(2026, 11, 17));
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
    });

    testWidgets('the arrows still work', (tester) async {
      await open(tester);
      await tester.tap(find.byTooltip('Next week'));
      await tester.pumpAndSettle();
      expect(find.text('Nov 22 – Nov 28'), findsOneWidget);
      await tester.tap(find.byTooltip('Previous week'));
      await tester.pumpAndSettle();
      expect(find.text('Nov 15 – Nov 21'), findsOneWidget);
    });

    testWidgets('the new week slides in, within 250 ms', (tester) async {
      await open(tester);
      final slide = find.ancestor(
        of: tiles,
        matching: find.byType(FractionalTranslation),
      );
      await tester.fling(tiles, const Offset(-300, 0), 1200);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      // Coming in from the right while swiping left.
      expect(
        tester.widget<FractionalTranslation>(slide.first).translation.dx,
        greaterThan(0),
      );
      await tester.pump(const Duration(milliseconds: 250));
      expect(
        tester.widget<FractionalTranslation>(slide.first).translation,
        Offset.zero,
      );
      expect(tester.hasRunningAnimations, isFalse);
    });

    testWidgets('with reduced motion there is no slide', (tester) async {
      await open(tester, reduceMotion: true);
      final slide = find.ancestor(
        of: tiles,
        matching: find.byType(FractionalTranslation),
      );
      await tester.fling(tiles, const Offset(-300, 0), 1200);
      await tester.pump();
      expect(find.text('Nov 22 – Nov 28'), findsOneWidget);
      expect(
        tester.widget<FractionalTranslation>(slide.first).translation,
        Offset.zero,
      );
    });
  });

  group('swiping the month', () {
    testWidgets('on the grid moves a month', (tester) async {
      final vm = await open(tester, view: ScheduleView.month);
      expect(find.text('November 2026'), findsOneWidget);
      final grid = find.byKey(const ValueKey('picked-week'));
      await tester.fling(grid, const Offset(-300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('December 2026'), findsOneWidget);
      expect(vm.monthStart, DateTime(2026, 12));
      await tester.fling(grid, const Offset(300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('November 2026'), findsOneWidget);
    });

    testWidgets('a vertical drag on the grid does not', (tester) async {
      await open(tester, view: ScheduleView.month);
      await tester.drag(
        find.byKey(const ValueKey('picked-week')),
        const Offset(0, -150),
      );
      await tester.pumpAndSettle();
      expect(find.text('November 2026'), findsOneWidget);
    });

    testWidgets('a tap on a day still picks it', (tester) async {
      final vm = await open(tester, view: ScheduleView.month);
      await tester.tap(find.bySemanticsLabel('Friday, November 20'));
      await tester.pumpAndSettle();
      expect(vm.selectedDay, DateTime(2026, 11, 20));
      expect(find.text('November 2026'), findsOneWidget);
    });

    testWidgets('the grid starts on Sunday: S M T W T F S', (tester) async {
      await open(tester, view: ScheduleView.month);
      final header = [
        for (final t in tester.widgetList<Text>(find.byType(Text)))
          if (t.data case final d? when d.length == 1) d,
      ];
      expect(header.take(7), ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
      // Nov 1 2026 is a Sunday: it is the first cell.
      expect(
        tester.getTopLeft(find.bySemanticsLabel('Sunday, November 1')).dx,
        lessThan(
          tester.getTopLeft(find.bySemanticsLabel('Monday, November 2')).dx,
        ),
      );
    });
  });

  group('swiping the list', () {
    testWidgets('moves a month', (tester) async {
      final vm = await open(tester, view: ScheduleView.list);
      expect(find.text('November 2026'), findsOneWidget);
      await tester.fling(scrollContent(), const Offset(-300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('December 2026'), findsOneWidget);
      expect(vm.monthStart, DateTime(2026, 12));
      await tester.fling(scrollContent(), const Offset(300, 0), 1200);
      await tester.pumpAndSettle();
      expect(find.text('November 2026'), findsOneWidget);
    });

    testWidgets('a vertical drag does not', (tester) async {
      await open(tester, view: ScheduleView.list);
      await tester.drag(scrollContent(), const Offset(0, -250));
      await tester.pumpAndSettle();
      expect(find.text('November 2026'), findsOneWidget);
    });
  });

  group('week tiles line up with the chips', () {
    final chips = find.byWidgetPredicate(
      (w) => w.runtimeType.toString().startsWith('AppSegmentedButton'),
    );

    for (final width in [360.0, 768.0]) {
      testWidgets('left and right edges match at $width', (tester) async {
        await open(tester, width: width);
        final chipRect = tester.getRect(chips.first);
        final cells = find.descendant(
          of: tiles,
          matching: find.byType(WeekDayCell),
        );
        expect(cells, findsNWidgets(7));
        final first = tester.getRect(cells.first);
        final last = tester.getRect(cells.last);
        expect(first.left, closeTo(chipRect.left, 0.01));
        expect(last.right, closeTo(chipRect.right, 0.01));
      });
    }

    for (final width in [320.0, 360.0, 390.0, 768.0]) {
      testWidgets('fit with no overflow at $width, also at 200% text', (
        tester,
      ) async {
        for (final scale in [1.0, 2.0]) {
          await open(tester, width: width, textScale: scale);
          expect(tester.takeException(), isNull, reason: '$width @ $scale');
          for (final cell in tester.widgetList(
            find.descendant(of: tiles, matching: find.byType(WeekDayCell)),
          )) {
            expect(cell, isA<WeekDayCell>());
          }
        }
      });
    }

    for (final width in [360.0, 390.0, 768.0]) {
      testWidgets('each tile is at least 44 wide and 44 tall at $width', (
        tester,
      ) async {
        await open(tester, width: width);
        final cells = find.descendant(
          of: tiles,
          matching: find.byType(WeekDayCell),
        );
        for (var i = 0; i < 7; i++) {
          final size = tester.getSize(cells.at(i));
          expect(size.width, greaterThanOrEqualTo(44));
          expect(size.height, greaterThanOrEqualTo(44));
        }
      });
    }

    testWidgets('at 320 the tiles are still 44 tall (41 wide)', (tester) async {
      await open(tester, width: 320);
      final cells = find.descendant(
        of: tiles,
        matching: find.byType(WeekDayCell),
      );
      expect(tester.getSize(cells.first).height, greaterThanOrEqualTo(44));
    });
  });
}
