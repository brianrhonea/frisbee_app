import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/schedule/schedule_settings_repository.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/schedule/view_models/schedule_viewmodel.dart';
import 'package:frisbee_app/ui/schedule/widgets/schedule_screen.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  late FakeTeamRepository teams;
  late FakeEventRepository events;
  late ScheduleSettingsRepositoryMemory settings;
  // Thursday 19 November 2026.
  final now = DateTime(2026, 11, 19, 9);

  setUp(() {
    teams = FakeTeamRepository();
    events = FakeEventRepository();
    settings = ScheduleSettingsRepositoryMemory();
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      testUser.uid: TeamRole.player,
    });
    events.events
      ..['practice'] = TeamEvent(
        id: 'practice',
        title: 'Thursday practice',
        startsAt: DateTime(2026, 11, 19, 18),
        rsvps: {testUser.uid: RsvpStatus.going},
      )
      ..['hat'] = TeamEvent(
        id: 'hat',
        title: 'Snowmelt Hat',
        startsAt: DateTime(2026, 11, 28, 9),
      );
    events.mine[testUser.uid] = {
      'run': TeamEvent(
        id: 'run',
        title: 'Tempo run',
        type: EventType.workout,
        startsAt: DateTime(2026, 11, 19, 7),
      ),
    };
  });

  ScheduleViewModel schedule() => ScheduleViewModel(
    authRepository: FakeAuthRepository(user: testUser),
    teamRepository: teams,
    eventRepository: events,
    settingsRepository: settings,
    clock: () => now,
  );

  test('monthGrid runs Sunday to Saturday around the month', () {
    // November 2026 starts on a Sunday and ends on a Monday.
    final nov = monthGrid(DateTime(2026, 11));
    expect(nov.first, DateTime(2026, 11, 1));
    expect(nov.first.weekday, DateTime.sunday);
    expect(nov.last, DateTime(2026, 12, 5));
    expect(nov.last.weekday, DateTime.saturday);
    expect(nov, hasLength(35));
    // February 2027 starts on a Monday and ends on a Sunday.
    final feb = monthGrid(DateTime(2027, 2));
    expect(feb.first, DateTime(2027, 1, 31));
    expect(feb.last, DateTime(2027, 3, 6));
    expect(feb, hasLength(35));
  });

  test('monthGrid: a month starting on a Saturday takes six rows', () {
    // 1 August 2026 is a Saturday, and 31 August a Monday.
    expect(DateTime(2026, 8).weekday, DateTime.saturday);
    final aug = monthGrid(DateTime(2026, 8));
    expect(aug.first, DateTime(2026, 7, 26));
    expect(aug.last, DateTime(2026, 9, 5));
    expect(aug, hasLength(42));
  });

  test('monthGrid: a month ending on a Saturday adds no trailing days', () {
    // 31 October 2026 is a Saturday.
    expect(DateTime(2026, 10, 31).weekday, DateTime.saturday);
    expect(monthGrid(DateTime(2026, 10)).last, DateTime(2026, 10, 31));
  });

  test('monthGrid: a leap February has its 29th', () {
    final feb = monthGrid(DateTime(2028, 2));
    expect(feb.first, DateTime(2028, 1, 30));
    expect(feb.last, DateTime(2028, 3, 4));
    expect(feb, contains(DateTime(2028, 2, 29)));
    expect(feb, hasLength(35));
  });

  test('weekOf is the day\'s Sunday-to-Saturday row of the grid', () {
    final week = weekOf(DateTime(2026, 11, 18, 15));
    expect(week.first, DateTime(2026, 11, 15));
    expect(week.first.weekday, DateTime.sunday);
    expect(week.last, DateTime(2026, 11, 21));
    expect(week.last.weekday, DateTime.saturday);
    // A Sunday starts its own week; a Saturday ends the one before it.
    expect(weekOf(DateTime(2026, 11)).first, DateTime(2026, 11));
    expect(weekOf(DateTime(2026, 11, 7)).first, DateTime(2026, 11));
    expect(weekOf(DateTime(2026, 11, 7)).last, DateTime(2026, 11, 7));
  });

  test('weekOf across daylight saving keeps seven whole dates', () {
    // US clocks go forward on Sunday 8 March 2026 and back on 1 November.
    for (final day in [DateTime(2026, 3, 11), DateTime(2026, 11, 4)]) {
      final week = weekOf(day);
      expect(week, hasLength(7));
      final f = week.first;
      for (var i = 0; i < 7; i++) {
        expect((week[i].hour, week[i].minute), (0, 0), reason: '${week[i]}');
        expect(week[i], DateTime(f.year, f.month, f.day + i));
      }
      expect(f.weekday, DateTime.sunday);
    }
    expect(weekOf(DateTime(2026, 3, 11)).first, DateTime(2026, 3, 8));
    expect(weekOf(DateTime(2026, 3, 11)).last, DateTime(2026, 3, 14));
    expect(weekOf(DateTime(2026, 11, 4)).first, DateTime(2026, 11));
  });

  group('ScheduleViewModel week view', () {
    test('opens on the Sunday-to-Saturday week with today picked', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      // Thursday 19 November: the week is the 15th to the 21st, not
      // rolling from today.
      expect(vm.weekStart, DateTime(2026, 11, 15));
      expect(vm.days.first, DateTime(2026, 11, 15));
      expect(vm.days.last, DateTime(2026, 11, 21));
      expect(vm.selectedDay, DateTime(2026, 11, 19));
      expect(vm.isCurrentWeek, isTrue);
      expect(vm.showsToday, isTrue);
    });

    test('isCurrentWeek means the week that contains today', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.selectDay(DateTime(2026, 11, 15));
      expect(vm.isCurrentWeek, isTrue);
      vm.selectDay(DateTime(2026, 11, 21));
      expect(vm.isCurrentWeek, isTrue);
      vm.nextWeek();
      expect(vm.isCurrentWeek, isFalse);
    });

    test('next and previous move 7 days and keep the weekday', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.nextWeek();
      expect(vm.weekStart, DateTime(2026, 11, 22));
      // Same weekday (Thursday), a week on.
      expect(vm.selectedDay, DateTime(2026, 11, 26));
      expect(vm.isCurrentWeek, isFalse);
      expect(vm.showsToday, isFalse);
      vm.previousWeek();
      vm.previousWeek();
      expect(vm.weekStart, DateTime(2026, 11, 8));
      expect(vm.selectedDay, DateTime(2026, 11, 12));
    });

    test('moving into the week that holds today picks today', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.selectDay(DateTime(2026, 11, 16)); // Monday
      vm.previousWeek();
      expect(vm.selectedDay, DateTime(2026, 11, 9));
      vm.nextWeek();
      // Back in this week: today, not Monday.
      expect(vm.selectedDay, DateTime(2026, 11, 19));
      expect(vm.isCurrentWeek, isTrue);
    });

    test('Today returns to this Sunday-to-Saturday week', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm
        ..nextWeek()
        ..nextWeek()
        ..goToToday();
      expect(vm.weekStart, DateTime(2026, 11, 15));
      expect(vm.selectedDay, DateTime(2026, 11, 19));
      expect(vm.isCurrentWeek, isTrue);
    });

    test('a week across the daylight-saving change is still 7 days', () async {
      final spring = DateTime(2026, 3, 11, 9);
      final vm = ScheduleViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: teams,
        eventRepository: events,
        settingsRepository: settings,
        clock: () => spring,
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.weekStart, DateTime(2026, 3, 8));
      expect(vm.days.last, DateTime(2026, 3, 14));
      vm.previousWeek();
      expect(vm.weekStart, DateTime(2026, 3, 1));
      expect(vm.days, hasLength(7));
      expect(vm.selectedDay, DateTime(2026, 3, 4));
    });
  });

  group('ScheduleViewModel month view', () {
    test('lists the picked day\'s whole week', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setView(ScheduleView.month);
      expect(vm.selectedWeek.first, DateTime(2026, 11, 15));
      vm.selectDay(DateTime(2026, 12, 2));
      expect(vm.selectedWeek, [
        for (var d = 29; d <= 35; d++) DateTime(2026, 11, d),
      ]);
    });

    test('marks days, counts the month and moves between months', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.view, ScheduleView.week);
      vm.setView(ScheduleView.month);
      expect(vm.monthStart, DateTime(2026, 11));
      expect(vm.showsToday, isTrue);
      expect(vm.monthCount, 3);
      final today = vm.marksOn(DateTime(2026, 11, 19));
      expect(
        (today.team, today.personal, today.needsRsvp),
        (true, true, false),
      );
      // Unanswered and ahead: amber.
      final hat = vm.marksOn(DateTime(2026, 11, 28));
      expect((hat.team, hat.personal, hat.needsRsvp), (true, false, true));
      expect(vm.marksOn(DateTime(2026, 11, 20)).team, isFalse);

      vm.nextMonth();
      expect(vm.monthStart, DateTime(2026, 12));
      expect(vm.selectedDay, DateTime(2026, 12));
      expect(vm.showsToday, isFalse);
      // A day from the grid's next month opens that month.
      vm.previousMonth();
      vm.selectDay(DateTime(2026, 12, 2));
      expect(vm.monthStart, DateTime(2026, 12));
      vm.goToToday();
      expect(vm.monthStart, DateTime(2026, 11));
      expect(vm.selectedDay, DateTime(2026, 11, 19));
    });

    test('the choice is kept on the device', () async {
      final vm = schedule();
      await pumpEventQueue();
      vm.setView(ScheduleView.month);
      vm.dispose();
      expect(await settings.view(), 'month');

      final again = schedule();
      addTearDown(again.dispose);
      await pumpEventQueue();
      expect(again.view, ScheduleView.month);
    });

    test('the filter applies to the marks', () async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm
        ..setView(ScheduleView.month)
        ..setFilter(ScheduleFilter.personal);
      final today = vm.marksOn(DateTime(2026, 11, 19));
      expect((today.team, today.personal), (false, true));
      expect(vm.monthCount, 1);
    });
  });

  testWidgets('Month shows the grid and the whole month as a list', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 1100);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = schedule();
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: ScheduleScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Previous week'), findsNothing);
    await tester.tap(find.text('Month'));
    await tester.pumpAndSettle();
    expect(find.text('November 2026'), findsOneWidget);
    expect(find.text('3 events'), findsOneWidget);
    // The whole month's events below the grid, grouped by day.
    expect(find.text('Thursday, Nov 19'), findsOneWidget);
    expect(find.text('Today'), findsOneWidget);
    expect(find.text('Thursday practice'), findsOneWidget);
    expect(find.text('Tempo run'), findsOneWidget);
    expect(find.text('Saturday, Nov 28'), findsOneWidget);
    expect(find.text('Snowmelt Hat'), findsOneWidget);
    expect(find.text('Friday, Nov 20'), findsNothing);
    expect(find.byKey(const ValueKey('picked-week')), findsOneWidget);
    // Today's section is the picked one.
    expect(find.byKey(const ValueKey('picked-day-section')), findsOneWidget);

    // Picking a day with events highlights its section.
    await tester.tap(find.bySemanticsLabel('Saturday, November 28'));
    await tester.pumpAndSettle();
    expect(vm.selectedDay, DateTime(2026, 11, 28));
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('picked-day-section')),
        matching: find.text('Snowmelt Hat'),
      ),
      findsOneWidget,
    );
    expect(find.text('Thursday practice'), findsOneWidget);

    // A day with nothing on keeps the list and highlights the next day
    // that has events (Nov 28), where the list scrolls to.
    await tester.tap(find.bySemanticsLabel('Friday, November 20'));
    await tester.pumpAndSettle();
    expect(find.text('Thursday practice'), findsOneWidget);
    expect(find.byKey(const ValueKey('picked-day-section')), findsOneWidget);
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('picked-day-section')),
        matching: find.text('Snowmelt Hat'),
      ),
      findsOneWidget,
    );

    await tester.tap(find.byTooltip('Today'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('picked-day-section')), findsOneWidget);

    await tester.tap(find.text('Week'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Previous week'), findsOneWidget);
    expect(find.byKey(const ValueKey('picked-day-section')), findsNothing);
  });

  testWidgets('Picking a day scrolls the month list to it or the next one', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    // Enough events that the later days start below the fold.
    for (var d = 2; d <= 17; d++) {
      events.events['e$d'] = TeamEvent(
        id: 'e$d',
        title: 'Filler $d',
        startsAt: DateTime(2026, 11, d, 12),
      );
    }
    final vm = schedule();
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: ScheduleScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Month'));
    await tester.pumpAndSettle();
    final hat = find.text('Snowmelt Hat', skipOffstage: false);
    // Nov 27 has nothing: the list goes to Saturday the 28th.
    await tester.tap(find.bySemanticsLabel('Friday, November 27'));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(hat).dy, lessThan(700));
    expect(tester.getTopLeft(hat).dy, greaterThan(0));
  });

  testWidgets('List shows every day of the month that has events', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = schedule();
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: ScheduleScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('List'), findsOneWidget);
    await tester.tap(find.text('List'));
    await tester.pumpAndSettle();
    expect(vm.view, ScheduleView.list);
    expect(find.text('November 2026'), findsOneWidget);
    // No grid, but the days with events, in order.
    expect(find.byKey(const ValueKey('picked-week')), findsNothing);
    expect(find.text('Thursday practice'), findsOneWidget);
    expect(find.text('Tempo run'), findsOneWidget);
    expect(find.text('Snowmelt Hat'), findsOneWidget);
    expect(find.text('Nothing scheduled'), findsNothing);
    final first = tester.getTopLeft(find.text('Thursday practice')).dy;
    final later = tester.getTopLeft(find.text('Snowmelt Hat')).dy;
    expect(first, lessThan(later));
    // Next month is empty.
    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    expect(find.text('Nothing scheduled this month'), findsOneWidget);
  });
  // H2: Week, Month and List, light and dark, phone and tablet.
  group('H2 Schedule redesign', () {
    for (final view in ScheduleView.values) {
      Widget screen() {
        final vm = schedule()..setView(view);
        addTearDown(vm.dispose);
        return ScheduleScreen(viewModel: vm);
      }

      testWidgets(
        '${view.label}: goldens at phone and tablet widths',
        skip: goldenSkip != null,
        (tester) async {
          await expectGoldens(
            tester,
            screen(),
            'schedule_h2_${view.name}',
            widths: const [GoldenWidth.phone, GoldenWidth.tablet],
            height: 860,
          );
        },
      );

      for (final theme in GoldenTheme.values) {
        testWidgets('${view.label}: meets guidelines, ${theme.name}', (
          tester,
        ) async {
          await pumpInApp(tester, screen(), theme: theme, height: 860);
          await expectAccessible(tester, minTap44: view == ScheduleView.week);
        });
      }

      testWidgets('${view.label}: fits at text scale 2.0', (tester) async {
        await expectNoOverflowWithLargeText(tester, screen(), height: 860);
      });
    }

    testWidgets('the three views are one control: Week, Month, List', (
      tester,
    ) async {
      final vm = schedule();
      addTearDown(vm.dispose);
      await pumpInApp(tester, ScheduleScreen(viewModel: vm), height: 860);
      for (final label in ['Week', 'Month', 'List']) {
        expect(find.text(label), findsOneWidget);
      }
    });
  });
}
