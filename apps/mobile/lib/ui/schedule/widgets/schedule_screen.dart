import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/themes/theme.dart';
import '../../../domain/models/calendar.dart';
import '../../../domain/models/schedule_entry.dart';
import '../../../domain/models/team_event.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/ui/app_segmented_button.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/event_card.dart';
import '../../core/ui/status_pill.dart';
import '../../core/ui/scoreboard.dart' show TeamDot;
import '../../core/ui/status_views.dart';
import '../view_models/schedule_viewmodel.dart';
import 'event_editor_screen.dart';
import 'event_style.dart';
import 'schedule_widgets.dart';

/// Personal and team events a week at a time, day by day, or a month at
/// a time with the picked day's week below: the Schedule tab.
class ScheduleScreen extends StatefulWidget {
  const ScheduleScreen({
    super.key,
    required this.viewModel,
    this.title = 'Schedule',
    this.profile,
    this.bottom,
  });

  final ScheduleViewModel viewModel;

  /// The app bar's title, the profile button (last of the actions, at the
  /// top right) and bottom (the Events tabs).
  final String title;
  final Widget? profile;
  final PreferredSizeWidget? bottom;

  @override
  State<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends State<ScheduleScreen> {
  ScheduleViewModel get vm => widget.viewModel;

  /// One key per day section, to scroll to the day picked in the strip.
  final _dayKeys = List.generate(7, (_) => GlobalKey());

  @override
  void initState() {
    super.initState();
    vm.deleteEvent.addListener(_onDelete);
  }

  @override
  void dispose() {
    vm.deleteEvent.removeListener(_onDelete);
    super.dispose();
  }

  void _onDelete() {
    if (vm.deleteEvent.error) {
      showErrorSnackBar(context, vm.deleteEvent.result);
      vm.deleteEvent.clearResult();
    }
  }

  void _onSwiped(ScheduleEntry entry, SeriesScope scope) {
    vm.removeWithUndo(entry, scope: scope);
    final what = scope == SeriesScope.following
        ? '"${entry.event.title}" and later ones'
        : '"${entry.event.title}"';
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text('Deleted $what'),
          duration: ScheduleViewModel.undoWindow,
          persist: false,
          action: SnackBarAction(
            label: 'Undo',
            onPressed: () => vm.undoRemove(entry),
          ),
        ),
      );
  }

  void _pickDay(int index) {
    vm.selectDay(vm.days[index]);
    _scrollToDay(index);
  }

  /// One key per day section of the month list, to scroll to a picked day.
  final _monthKeys = <DateTime, GlobalKey>{};

  GlobalKey _monthKey(DateTime day) =>
      _monthKeys.putIfAbsent(day, () => GlobalKey());

  /// Picks [day] in the month grid and scrolls the month's list to it, or
  /// to the nearest following day that has events.
  void _pickMonthDay(DateTime day) {
    vm.selectDay(day);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final target = _monthListDays(
        vm,
      ).where((d) => !d.isBefore(vm.selectedDay));
      if (target.isEmpty) return;
      final context = _monthKey(target.first).currentContext;
      if (context != null) {
        Scrollable.ensureVisible(
          context,
          duration: AppMotion.of(this.context, AppMotion.base),
          curve: AppMotion.easing,
        );
      }
    });
  }

  /// The days of the viewed month that have events, in order.
  List<DateTime> _monthListDays(ScheduleViewModel vm) => [
    for (final d in vm.monthDays)
      if (d.month == vm.monthStart.month && vm.eventsOn(d).isNotEmpty) d,
  ];

  void _scrollToDay(int index) {
    final target = _dayKeys[index].currentContext;
    if (target != null) {
      Scrollable.ensureVisible(
        target,
        duration: AppMotion.of(context, AppMotion.base),
        curve: AppMotion.easing,
      );
    }
  }

  /// Below this width "New event" is an icon, to leave the title room.
  static const _wideHeader = 480.0;

  Future<void> _newEvent() async {
    final id = await showEventEditor(
      context,
      day: vm.selectedDay,
      knownEvents: () => vm.knownEvents,
    );
    // Other calendars aren't live.
    if (id != null) await vm.refreshCalendars();
  }

  /// The List view: every day of the month with something on it.
  List<Widget> _monthList(ScheduleViewModel vm, {bool keyed = false}) {
    final days = _monthListDays(vm);
    if (days.isEmpty) {
      return [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpace.xl),
          child: Text(
            'Nothing scheduled this month',
            textAlign: TextAlign.center,
            style: AppText.secondary.copyWith(
              color: AppColors.of(context).muted,
            ),
          ),
        ),
      ];
    }
    // The picked day's section, or the next day with events when the
    // picked day is empty (the list scrolls there), as on the website.
    final picked = days.where((d) => !d.isBefore(vm.selectedDay)).firstOrNull;
    return [
      for (final d in days)
        _DaySection(
          key: keyed ? _monthKey(d) : null,
          day: d,
          viewModel: vm,
          onSwiped: _onSwiped,
          highlightPicked: keyed && d == picked,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        bottom: widget.bottom,
        actions: [
          ListenableBuilder(
            listenable: vm,
            builder: (context, _) => vm.showsToday
                ? const SizedBox.shrink()
                : IconButton(
                    tooltip: 'Today',
                    constraints: const BoxConstraints.tightFor(
                      width: 48,
                      height: 48,
                    ),
                    icon: const Icon(Icons.today_outlined),
                    onPressed: vm.goToToday,
                  ),
          ),
          // Sharing, new shared calendars and subscription links, one
          // tap from the schedule.
          ListenableBuilder(
            listenable: vm,
            builder: (context, _) => vm.hasCalendars
                ? IconButton(
                    tooltip: 'Calendars and sharing',
                    icon: const Icon(Icons.calendar_month_outlined),
                    onPressed: () => context.push(Routes.settingsCalendar),
                  )
                : const SizedBox.shrink(),
          ),
          // In the header rather than floating, so it never covers events.
          // Icon-only on phones, so the title keeps its room next to the
          // avatar and the other actions.
          Padding(
            padding: EdgeInsets.only(
              left: AppSpace.xs,
              right: widget.profile == null ? 12 : AppSpace.xs,
            ),
            child: MediaQuery.sizeOf(context).width < _wideHeader
                ? IconButton.filled(
                    tooltip: 'New event',
                    constraints: const BoxConstraints.tightFor(
                      width: 48,
                      height: 48,
                    ),
                    onPressed: _newEvent,
                    icon: const Icon(Icons.add),
                  )
                : FilledButton.icon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 40),
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                    ),
                    onPressed: _newEvent,
                    icon: const Icon(Icons.add, size: 20),
                    label: const Text('New event'),
                  ),
          ),
          if (widget.profile case final profile?) ...[
            profile,
            const SizedBox(width: 4),
          ],
        ],
      ),
      body: ListenableBuilder(
        listenable: vm,
        builder: (context, _) {
          if (!vm.loaded) return const LoadingState();
          final month = vm.view == ScheduleView.month;
          final list = vm.view == ScheduleView.list;
          return ConstrainedContent(
            maxWidth: 720,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpace.pageEdge,
                    8,
                    AppSpace.pageEdge,
                    4,
                  ),
                  child: _Segments<ScheduleView>(
                    values: ScheduleView.values,
                    selected: vm.view,
                    label: (v) => v.label,
                    onSelect: vm.setView,
                  ),
                ),
                if (month)
                  _MonthHeader(viewModel: vm, onPickDay: _pickMonthDay)
                else if (list)
                  _ListHeader(viewModel: vm)
                else
                  _WeekHeader(viewModel: vm, onPickDay: _pickDay),
                Expanded(
                  // Team and personal events are live; pulling down
                  // reloads the other calendars and invites. Swiping
                  // sideways moves the week or month.
                  child: _PeriodPane(
                    viewModel: vm,
                    child: RefreshIndicator(
                      onRefresh: vm.refreshCalendars,
                      child: SingleChildScrollView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (final invite in vm.invites)
                              _InviteCard(invite: invite, viewModel: vm),
                            // Week: its seven days. Month and List: the
                            // month's days that have events (Month scrolls
                            // to the day picked in the grid).
                            if (month)
                              ..._monthList(vm, keyed: true)
                            else if (list)
                              ..._monthList(vm)
                            else
                              for (final (i, day) in vm.days.indexed)
                                _DaySection(
                                  key: _dayKeys[i],
                                  day: day,
                                  viewModel: vm,
                                  onSwiped: _onSwiped,
                                ),
                            if (vm.hasCalendars) ...[
                              const SizedBox(height: 16),
                              _CalendarsCard(calendars: vm.calendars),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// A horizontal swipe on [child] moves the period (left: next, right:
/// previous) through the same view-model methods as the arrows, and the
/// new period slides in from the direction of travel.
///
/// Only a clearly horizontal swipe counts (further sideways than 1.5x
/// the vertical travel, and past [minDistance] or [minVelocity]), so
/// vertical scrolling is untouched. It uses the gesture arena, so taps
/// and a card's own swipe-to-delete (deeper in the tree) win first.
class _PeriodPane extends StatefulWidget {
  const _PeriodPane({required this.viewModel, required this.child});

  final ScheduleViewModel viewModel;
  final Widget child;

  static const minDistance = 60.0;
  static const minVelocity = 700.0;
  static const horizontalBias = 1.5;

  /// The slide-in; under the 250 ms ceiling.
  static const slide = AppMotion.base;

  @override
  State<_PeriodPane> createState() => _PeriodPaneState();
}

class _PeriodPaneState extends State<_PeriodPane>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: _PeriodPane.slide,
    value: 1,
  );
  late final Animation<double> _curve = CurvedAnimation(
    parent: _controller,
    curve: AppMotion.easing,
  );

  /// Pointer travel since the touch began, both axes (a horizontal drag
  /// reports only its own axis).
  Offset _travel = Offset.zero;
  int _direction = 1;

  ScheduleViewModel get vm => widget.viewModel;

  /// The view and the first day of what it shows.
  (ScheduleView, DateTime) get _period =>
      (vm.view, vm.view == ScheduleView.week ? vm.weekStart : vm.monthStart);

  late (ScheduleView, DateTime) _shown;

  @override
  void initState() {
    super.initState();
    _shown = _period;
  }

  @override
  void didUpdateWidget(_PeriodPane old) {
    super.didUpdateWidget(old);
    final now = _period;
    if (now == _shown) return;
    final sameView = now.$1 == _shown.$1;
    _direction = now.$2.isAfter(_shown.$2) ? 1 : -1;
    _shown = now;
    if (sameView && !MediaQuery.disableAnimationsOf(context)) {
      _controller.forward(from: 0);
    } else {
      _controller.value = 1;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _end(DragEndDetails details) {
    final d = _travel;
    if (d.dx.abs() <= d.dy.abs() * _PeriodPane.horizontalBias) return;
    final v = details.velocity.pixelsPerSecond.dx;
    final far = d.dx.abs() >= _PeriodPane.minDistance;
    final fast = v.abs() >= _PeriodPane.minVelocity && v.sign == d.dx.sign;
    if (!far && !fast) return;
    final week = vm.view == ScheduleView.week;
    if (d.dx < 0) {
      week ? vm.nextWeek() : vm.nextMonth();
    } else {
      week ? vm.previousWeek() : vm.previousMonth();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _travel = Offset.zero,
      onPointerMove: (e) => _travel += e.delta,
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onHorizontalDragEnd: _end,
        child: ClipRect(
          child: AnimatedBuilder(
            animation: _curve,
            child: widget.child,
            builder: (context, child) => FractionalTranslation(
              translation: Offset(_direction * 0.15 * (1 - _curve.value), 0),
              child: Opacity(opacity: 0.4 + 0.6 * _curve.value, child: child),
            ),
          ),
        ),
      ),
    );
  }
}

class _WeekHeader extends StatelessWidget {
  const _WeekHeader({required this.viewModel, required this.onPickDay});

  final ScheduleViewModel viewModel;
  final ValueChanged<int> onPickDay;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final days = vm.days;
    final range =
        '${DateFormat.MMMd().format(days.first)} – '
        '${DateFormat.MMMd().format(days.last)}';
    return Padding(
      padding: const EdgeInsets.fromLTRB(0, 4, 0, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                IconButton(
                  tooltip: 'Previous week',
                  icon: const Icon(Icons.chevron_left),
                  onPressed: vm.previousWeek,
                ),
                Expanded(
                  child: Column(
                    children: [
                      Text(
                        range,
                        textAlign: TextAlign.center,
                        style: AppText.bodyStrong.copyWith(color: c.ink),
                      ),
                      Text(
                        vm.weekCount == 1
                            ? '1 event'
                            : '${vm.weekCount} events',
                        style: AppText.caption.copyWith(color: c.muted),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Next week',
                  icon: const Icon(Icons.chevron_right),
                  onPressed: vm.nextWeek,
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          // Swiping the tiles moves the week. Same side padding as the
          // Week / Month / List chips above, so their edges line up.
          _PeriodPane(
            viewModel: vm,
            child: Padding(
              key: const ValueKey('week-tiles'),
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpace.pageEdge,
                vertical: AppSpace.xs,
              ),
              child: Row(
                children: [
                  for (var i = 0; i < days.length; i++)
                    Expanded(
                      child: WeekDayCell(
                        day: days[i],
                        entries: vm.eventsOn(days[i]),
                        isToday: days[i] == vm.today,
                        selected: days[i] == vm.selectedDay,
                        large: true,
                        onTap: () => onPickDay(i),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: _FilterTabs(selected: vm.filter, onSelect: vm.setFilter),
          ),
        ],
      ),
    );
  }
}

/// The month view's header: the month with its count and arrows, the
/// grid of days with dots for what's on (team blue, personal magenta,
/// amber when one needs an answer; today in turf) and the picked day's
/// week tinted, and the filter.
class _MonthHeader extends StatelessWidget {
  const _MonthHeader({required this.viewModel, required this.onPickDay});

  final ScheduleViewModel viewModel;
  final ValueChanged<DateTime> onPickDay;

  static const _weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final days = vm.monthDays;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _MonthNav(viewModel: vm),
          const SizedBox(height: 6),
          // No box around the grid: the days sit on the page.
          _PeriodPane(
            viewModel: vm,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(0, 4, 0, 6),
              child: Column(
                children: [
                  Row(
                    children: [
                      for (final d in _weekdays)
                        Expanded(
                          child: Text(
                            d,
                            textAlign: TextAlign.center,
                            style: AppText.caption.copyWith(
                              fontWeight: FontWeight.w700,
                              color: c.muted,
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  for (var w = 0; w < days.length ~/ 7; w++)
                    Builder(
                      builder: (context) {
                        final week = days.sublist(w * 7, w * 7 + 7);
                        final picked = week.contains(vm.selectedDay);
                        return Container(
                          key: picked ? const ValueKey('picked-week') : null,
                          decoration: BoxDecoration(
                            color: picked
                                ? c.accentSoft.withValues(alpha: 0.45)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(
                              AppRadius.control,
                            ),
                          ),
                          child: Row(
                            children: [
                              for (final day in week)
                                Expanded(
                                  child: _MonthDayCell(
                                    day: day,
                                    inMonth: day.month == vm.monthStart.month,
                                    isToday: day == vm.today,
                                    selected: day == vm.selectedDay,
                                    marks: vm.marksOn(day),
                                    onTap: () => onPickDay(day),
                                  ),
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          _FilterTabs(selected: vm.filter, onSelect: vm.setFilter),
        ],
      ),
    );
  }
}

/// The month's name with its event count, and the arrows.
class _MonthNav extends StatelessWidget {
  const _MonthNav({required this.viewModel});

  final ScheduleViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final count = vm.monthCount;
    return Row(
      children: [
        IconButton(
          tooltip: 'Previous month',
          icon: const Icon(Icons.chevron_left),
          onPressed: vm.previousMonth,
        ),
        Expanded(
          child: Column(
            children: [
              Text(
                DateFormat.yMMMM().format(vm.monthStart),
                textAlign: TextAlign.center,
                style: AppText.bodyStrong.copyWith(color: c.ink),
              ),
              Text(
                count == 1 ? '1 event' : '$count events',
                style: AppText.caption.copyWith(color: c.muted),
              ),
            ],
          ),
        ),
        IconButton(
          tooltip: 'Next month',
          icon: const Icon(Icons.chevron_right),
          onPressed: vm.nextMonth,
        ),
      ],
    );
  }
}

/// The List view's header: the month and the filter, no grid.
class _ListHeader extends StatelessWidget {
  const _ListHeader({required this.viewModel});

  final ScheduleViewModel viewModel;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _MonthNav(viewModel: viewModel),
        const SizedBox(height: AppSpace.sm),
        _FilterTabs(selected: viewModel.filter, onSelect: viewModel.setFilter),
      ],
    ),
  );
}

/// One day in the month grid: its number (turf on today, outlined when
/// picked, faint outside the month) over its dots.
class _MonthDayCell extends StatelessWidget {
  const _MonthDayCell({
    required this.day,
    required this.inMonth,
    required this.isToday,
    required this.selected,
    required this.marks,
    required this.onTap,
  });

  final DateTime day;
  final bool inMonth;
  final bool isToday;
  final bool selected;
  final DayMarks marks;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final dots = [
      if (marks.team) c.team,
      if (marks.personal) c.personal,
      if (marks.needsRsvp) c.highlight,
    ];
    final fg = isToday
        ? c.onAccent
        : selected
        ? c.accentInk
        : inMonth
        ? c.ink
        : c.muted.withValues(alpha: 0.6);
    return Semantics(
      button: true,
      selected: selected,
      label: DateFormat.MMMMEEEEd().format(day),
      excludeSemantics: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: SizedBox(
          height: 46,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: isToday
                      ? c.accent
                      : selected
                      ? c.accentSoft
                      : Colors.transparent,
                  shape: BoxShape.circle,
                  border: selected && !isToday
                      ? Border.all(color: c.accent, width: 1.5)
                      : null,
                ),
                child: Text(
                  '${day.day}',
                  style: AppText.label.copyWith(
                    fontWeight: isToday || selected
                        ? FontWeight.w800
                        : FontWeight.w600,
                    color: fg,
                  ),
                ),
              ),
              const SizedBox(height: 3),
              SizedBox(
                height: 5,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (final (i, color) in dots.indexed) ...[
                      if (i > 0) const SizedBox(width: 3),
                      Container(
                        width: 5,
                        height: 5,
                        decoration: BoxDecoration(
                          color: color,
                          shape: BoxShape.circle,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Week / Month as a segmented control.
class _Segments<T> extends StatelessWidget {
  const _Segments({
    required this.values,
    required this.selected,
    required this.label,
    required this.onSelect,
  });

  final List<T> values;
  final T selected;
  final String Function(T) label;
  final ValueChanged<T> onSelect;

  @override
  Widget build(BuildContext context) => AppSegmentedButton<T>(
    expandedInsets: EdgeInsets.zero,
    showSelectedIcon: false,
    segments: [
      for (final v in values) ButtonSegment(value: v, label: Text(label(v))),
    ],
    selected: {selected},
    onSelectionChanged: (s) => onSelect(s.single),
  );
}

/// All / Team / Personal as a segmented control, each with its schedule
/// colour's dot.
class _FilterTabs extends StatelessWidget {
  const _FilterTabs({required this.selected, required this.onSelect});

  final ScheduleFilter selected;
  final ValueChanged<ScheduleFilter> onSelect;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return AppSegmentedButton<ScheduleFilter>(
      expandedInsets: EdgeInsets.zero,
      showSelectedIcon: false,
      segments: [
        for (final f in ScheduleFilter.values)
          ButtonSegment(
            value: f,
            label: Text(f.label),
            icon: switch (f) {
              ScheduleFilter.all => null,
              ScheduleFilter.team => TeamDot(color: c.team),
              ScheduleFilter.personal => TeamDot(color: c.personal),
            },
          ),
      ],
      selected: {selected},
      onSelectionChanged: (s) => onSelect(s.single),
    );
  }
}

class _DaySection extends StatelessWidget {
  const _DaySection({
    super.key,
    required this.day,
    required this.viewModel,
    required this.onSwiped,
    this.highlightPicked = false,
  });

  final DateTime day;
  final ScheduleViewModel viewModel;
  final void Function(ScheduleEntry, SeriesScope) onSwiped;

  /// Tints the section: the day picked in the month grid, or the next day
  /// with events when the picked day has none.
  final bool highlightPicked;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final vm = viewModel;
    final events = vm.eventsOn(day);
    final isToday = day == vm.today;
    final selected = day == vm.selectedDay;
    final tinted = highlightPicked;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpace.lg),
      child: DecoratedBox(
        key: tinted ? const ValueKey('picked-day-section') : null,
        decoration: BoxDecoration(
          color: tinted ? c.accentSoft : null,
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
        child: Padding(
          padding: tinted ? const EdgeInsets.all(AppSpace.sm) : EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Flexible(
                    child: Semantics(
                      header: true,
                      child: Text(
                        DateFormat('EEEE, MMM d').format(day),
                        style: AppText.label.copyWith(
                          color: selected && !isToday ? c.accentInk : c.ink,
                        ),
                      ),
                    ),
                  ),
                  if (isToday) ...[
                    const SizedBox(width: AppSpace.sm),
                    const StatusPill('Today', tone: PillTone.accent),
                  ],
                ],
              ),
              const SizedBox(height: AppSpace.sm),
              if (events.isEmpty)
                Text(
                  'Nothing scheduled',
                  style: AppText.secondary.copyWith(color: c.muted),
                )
              else
                for (final entry in events) ...[
                  _SwipeToDelete(
                    entry: entry,
                    enabled: vm.canDelete(entry),
                    onSwiped: onSwiped,
                    child: _EntryCard(entry: entry, viewModel: vm),
                  ),
                  const SizedBox(height: AppSpace.sm),
                ],
            ],
          ),
        ),
      ),
    );
  }
}

/// One event on the schedule as an [EventCard]: opens its page, or its
/// sheet when it is on another calendar.
class _EntryCard extends StatelessWidget {
  const _EntryCard({required this.entry, required this.viewModel});

  final ScheduleEntry entry;
  final ScheduleViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final e = entry.event;
    final vm = viewModel;
    final answer = vm.myRsvp(entry);
    final EventRsvp? rsvp = switch (answer) {
      RsvpStatus.going => EventRsvp.going,
      RsvpStatus.maybe => EventRsvp.maybe,
      RsvpStatus.notGoing => EventRsvp.declined,
      null => vm.needsRsvp(entry) ? EventRsvp.needsReply : null,
    };
    final where = entry.team?.name ?? entry.calendar?.name ?? 'Personal';
    return EventCard(
      date: e.startsAt,
      title: e.title,
      meta: [
        eventTimeRange(e),
        if (e.location.isNotEmpty) e.location,
        where,
      ].join(' · '),
      rsvp: rsvp,
      recurring: e.series != null,
      onTap: () => entry.isOnCalendar
          ? showCalendarEventSheet(
              context,
              entry,
              onChanged: vm.refreshCalendars,
            )
          : context.push(Routes.scheduleEvent(entry)),
    );
  }
}

/// Swipe right to delete, for events the user may delete. Others render
/// [child] as is, so they can't be swiped.
class _SwipeToDelete extends StatelessWidget {
  const _SwipeToDelete({
    required this.entry,
    required this.enabled,
    required this.onSwiped,
    required this.child,
  });

  final ScheduleEntry entry;
  final bool enabled;
  final void Function(ScheduleEntry, SeriesScope) onSwiped;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!enabled) return child;
    final c = AppColors.of(context);
    var scope = SeriesScope.one;
    return Dismissible(
      key: ValueKey(entry.key),
      direction: DismissDirection.startToEnd,
      // A repeating event asks whether the later ones go too.
      confirmDismiss: entry.event.series == null
          ? null
          : (_) async {
              final picked = await askSeriesScope(
                context,
                title: 'Delete "${entry.event.title}"?',
                action: 'Delete',
              );
              if (picked != null) scope = picked;
              return picked != null;
            },
      onDismissed: (_) => onSwiped(entry, scope),
      // Neutral, not red: red is only for live games.
      background: Container(
        alignment: Alignment.centerLeft,
        padding: const EdgeInsets.symmetric(horizontal: 20),
        color: c.field,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.delete_outline, color: c.ink2),
            const SizedBox(width: 8),
            Text(
              'Delete',
              style: TextStyle(color: c.ink2, fontWeight: FontWeight.w700),
            ),
          ],
        ),
      ),
      child: child,
    );
  }
}

/// An invite to someone's calendar: nothing is shared until it's accepted.
class _InviteCard extends StatefulWidget {
  const _InviteCard({required this.invite, required this.viewModel});

  final CalendarInvite invite;
  final ScheduleViewModel viewModel;

  @override
  State<_InviteCard> createState() => _InviteCardState();
}

class _InviteCardState extends State<_InviteCard> {
  bool _busy = false;

  Future<void> _answer(bool accept) async {
    setState(() => _busy = true);
    final r = await widget.viewModel.answerInvite(widget.invite, accept);
    if (!mounted) return;
    setState(() => _busy = false);
    if (r is Error) showErrorSnackBar(context, r);
  }

  @override
  Widget build(BuildContext context) {
    final i = widget.invite;
    final c = AppColors.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                TeamDot(color: i.color.color, size: 12),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${i.from.name} invited you to ${i.calendarName}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 2),
            Text(
              i.role == CalendarRole.edit
                  ? 'You could see and add events.'
                  : 'You could see its events.',
              style: TextStyle(fontSize: 13, color: c.muted),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => context.push(Routes.settingsCalendar),
                  child: const Text('Calendars'),
                ),
                TextButton(
                  onPressed: _busy ? null : () => _answer(false),
                  child: const Text('Decline'),
                ),
                FilledButton(
                  onPressed: _busy ? null : () => _answer(true),
                  child: const Text('Accept'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// The user's calendars under the schedule, as the website's: a compact
/// card naming them, with one button to Calendars (sharing, new shared
/// calendars and Outlook, Apple or Google subscriptions).
class _CalendarsCard extends StatelessWidget {
  const _CalendarsCard({required this.calendars});

  final List<CalendarInfo> calendars;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 10, 12),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Calendars',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                  if (calendars.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Wrap(
                      spacing: 12,
                      runSpacing: 2,
                      children: [
                        for (final cal in calendars)
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              TeamDot(color: cal.color.color, size: 8),
                              const SizedBox(width: 5),
                              Text(
                                cal.isMine
                                    ? cal.name
                                    : '${cal.name} · ${cal.owner.name}',
                                style: TextStyle(fontSize: 13, color: c.ink2),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 4),
                  Text(
                    'Share them or see them in Outlook, Apple or Google '
                    'Calendar.',
                    style: TextStyle(fontSize: 12, color: c.muted),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            FilledButton.tonal(
              onPressed: () => context.push(Routes.settingsCalendar),
              child: const Text('Manage'),
            ),
          ],
        ),
      ),
    );
  }
}
