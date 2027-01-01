import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:go_router/go_router.dart';

import '../../../data/repositories/workout_recorder/workout_recorder.dart';
import '../../../data/services/location_service.dart';
import '../../../domain/models/workout.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/back_or.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/scoreboard.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/status_views.dart';
import '../../posts/widgets/post_composer.dart';
import '../../posts/widgets/post_widgets.dart' show workoutIcon;
import '../view_models/record_workout_viewmodel.dart';
import 'exercise_list.dart' show announce;
import '../../groups/widgets/osm_tiles.dart';
import 'route_map_layers.dart';
import 'route_widgets.dart';
import '../../core/ui/app_segmented_button.dart';

const _gpsErrorText =
    "Can't find your location. Check that location is on, and try outside.";

/// Records a run or ride: a live map of the route, the clock, distance and
/// pace, and start, pause and finish. Finishing opens the composer to share
/// it.
class RecordWorkoutScreen extends StatefulWidget {
  const RecordWorkoutScreen({super.key, required this.viewModel});

  final RecordWorkoutViewModel viewModel;

  @override
  State<RecordWorkoutScreen> createState() => _RecordWorkoutScreenState();
}

class _RecordWorkoutScreenState extends State<RecordWorkoutScreen> {
  RecordWorkoutViewModel get vm => widget.viewModel;
  final _map = MapController();
  final _cardKey = GlobalKey();

  /// Keep the map on the user until they pan it themselves.
  bool _follow = true;
  bool _mapReady = false;

  /// The finished route has been framed once.
  bool _fitted = false;

  /// The stats card sits at the right side, in landscape.
  bool _sideCard = false;

  /// The status pill and round buttons, below the status bar.
  static const _topBar = 56.0;

  @override
  void initState() {
    super.initState();
    vm.addListener(_onVm);
  }

  @override
  void dispose() {
    vm.removeListener(_onVm);
    _map.dispose();
    super.dispose();
  }

  bool _gpsSaid = false;

  /// iPhone has no live regions: the GPS error is announced there.
  void _sayGpsError() {
    final failed = vm.gpsError != null;
    if (failed && !_gpsSaid && defaultTargetPlatform == TargetPlatform.iOS) {
      announce(context, _gpsErrorText);
    }
    _gpsSaid = failed;
  }

  void _onVm() {
    _sayGpsError();
    _onChange();
  }

  /// Moves the map once the card has its new size.
  void _onChange() {
    WidgetsBinding.instance.addPostFrameCallback((_) => _frame());
  }

  /// Keeps the user (or, finished, the whole route) in the part of the map
  /// the card and top bar leave free.
  void _frame() {
    if (!mounted || !_mapReady || vm.here == null) return;
    final card = _cardKey.currentContext?.size ?? Size.zero;
    final screen = MediaQuery.sizeOf(context);
    final safe = MediaQuery.paddingOf(context);
    final top = safe.top + _topBar;
    final bottom = _sideCard ? safe.bottom : card.height + safe.bottom + 32;
    final right = _sideCard ? card.width + safe.right + 12 : 0.0;
    if (vm.state == RecorderState.finished) {
      final path = vm.path;
      if (_fitted || path.length < 2) return;
      _fitted = true;
      // The route is all in view: nothing to offer until they pan away.
      if (!_follow) setState(() => _follow = true);
      // Never so much padding that no map is left to fit into.
      final tall = (top + bottom + 56).clamp(1.0, double.infinity);
      final room = screen.height - 80;
      final shrink = tall > room ? room / tall : 1.0;
      _map.fitCamera(
        CameraFit.coordinates(
          coordinates: [for (final p in path) latLngOfPoint(p)],
          padding: EdgeInsets.fromLTRB(
            32,
            (top + 24) * shrink,
            32 + right,
            (bottom + 32) * shrink,
          ),
          maxZoom: 17,
        ),
      );
      return;
    }
    _fitted = false;
    if (!_follow) return;
    _map.move(
      latLngOfPoint(vm.here!),
      _map.camera.zoom,
      offset: Offset(-right / 2, (top - bottom) / 2),
    );
  }

  Future<void> _finish() async {
    final ok = await confirmDialog(
      context,
      title: 'Finish ${vm.activity.label.toLowerCase()}?',
      message: 'You can share it next.',
      confirmLabel: 'Finish',
    );
    if (!ok || !mounted) return;
    final workout = vm.finish();
    if (workout == null) {
      showSnackBar(
        context,
        'Nothing was recorded. Move a little and try again.',
      );
      vm.discard();
      return;
    }
    await _share(workout);
  }

  Future<void> _share(Workout workout) async {
    final id = await showPostComposer(context, recorded: workout);
    if (id == null || !mounted) return;
    vm.posted();
    context.pushReplacement(Routes.post(id));
  }

  Future<void> _discard() async {
    final ok = await confirmDialog(
      context,
      title: 'Discard this ${vm.activity.label.toLowerCase()}?',
      message: 'The route and time are thrown away.',
      confirmLabel: 'Discard',
      destructive: true,
    );
    if (ok) vm.discard();
  }

  void _back() {
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).maybePop();
    } else {
      GoRouter.maybeOf(context)?.go(Routes.home);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([vm, vm.prepare]),
    builder: (context, _) {
      if (_unavailable() case final body?) {
        _mapReady = false;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Record'),
            leading: backOr(context, Routes.home),
          ),
          body: body,
        );
      }
      final dark = Theme.of(context).brightness == Brightness.dark;
      return AnnotatedRegion<SystemUiOverlayStyle>(
        value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
        child: Scaffold(body: LayoutBuilder(builder: _mapPage)),
      );
    },
  );

  /// Loading, an error or no permission: no map to show.
  Widget? _unavailable() {
    if (vm.prepare.running && vm.state == RecorderState.idle) {
      return const LoadingState();
    }
    if (vm.prepare.result case Error(:final error)) {
      return ErrorState(error: error);
    }
    if (vm.blocked case final why?) {
      return EmptyState(
        icon: Icons.location_off_outlined,
        title: why == LocationAccess.serviceOff
            ? 'Location is off'
            : 'Location permission needed',
        message: why == LocationAccess.serviceOff
            ? 'Turn on location to map your route.'
            : 'Allow Hylite to use your location to map your route '
                  'and time each mile.',
        action: Wrap(
          spacing: 8,
          children: [
            FilledButton(
              onPressed: vm.openSettings,
              child: const Text('Open settings'),
            ),
            OutlinedButton(
              onPressed: vm.prepare.execute,
              child: const Text('Try again'),
            ),
          ],
        ),
      );
    }
    return null;
  }

  /// The map over the whole screen, with the top bar and stats card on it.
  Widget _mapPage(BuildContext context, BoxConstraints box) {
    final c = AppColors.of(context);
    final safe = MediaQuery.paddingOf(context);
    final side = box.maxWidth > box.maxHeight;
    if (side != _sideCard) {
      _sideCard = side;
      _fitted = false;
      _onChange();
    }
    final here = vm.here;
    if (here == null) _mapReady = false;
    final cardWidth = side
        ? math.min(340.0, box.maxWidth * 0.5)
        : box.maxWidth - 24;
    final finished = vm.state == RecorderState.finished;
    final recenter = !_follow && here != null
        ? _RoundButton(
            tooltip: finished ? 'Show the whole route' : 'Center on me',
            icon: finished ? Icons.zoom_out_map : Icons.my_location,
            onPressed: () {
              setState(() {
                _follow = true;
                _fitted = false;
              });
              _onChange();
            },
          )
        : null;
    final card = _StatsCard(
      key: _cardKey,
      vm: vm,
      onFinish: _finish,
      onShare: () => _share(vm.result!),
    );
    // Right above the card (or in the free corner), so nothing covers it.
    final credits = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: side
          ? CrossAxisAlignment.start
          : CrossAxisAlignment.end,
      children: [
        if (recenter != null) ...[recenter, const SizedBox(height: 8)],
        if (here != null) const OsmCredit(),
      ],
    );
    return Stack(
      children: [
        Positioned.fill(
          child: here == null
              ? ColoredBox(
                  color: c.field,
                  child: Align(
                    alignment: const Alignment(0, -0.4),
                    child: Icon(
                      Icons.location_searching,
                      size: 40,
                      color: c.muted,
                    ),
                  ),
                )
              : Listener(
                  // Panning the map stops it following the user.
                  onPointerMove: (_) {
                    if (_follow) setState(() => _follow = false);
                  },
                  child: _LiveMap(
                    controller: _map,
                    vm: vm,
                    onReady: () {
                      _mapReady = true;
                      _fitted = false;
                      _onChange();
                    },
                  ),
                ),
        ),
        Positioned(
          top: safe.top + 8,
          left: safe.left + 12,
          right: safe.right + 12 + (side ? cardWidth + 12 : 0),
          child: _TopBar(vm: vm, onBack: _back, onDiscard: _discard),
        ),
        if (side) ...[
          Positioned(
            left: safe.left + 12,
            bottom: safe.bottom + 8,
            child: credits,
          ),
          Positioned(
            top: safe.top + 8,
            bottom: safe.bottom + 8,
            right: safe.right + 12,
            width: cardWidth,
            child: Align(alignment: Alignment.bottomCenter, child: card),
          ),
        ] else
          Positioned(
            left: 12,
            right: 12,
            bottom: safe.bottom + 8,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                credits,
                const SizedBox(height: 8),
                ConstrainedBox(
                  // Some map always shows; a taller card scrolls.
                  constraints: BoxConstraints(maxHeight: box.maxHeight * 0.62),
                  child: card,
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// Back, what the recorder is doing, and discard.
class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.vm,
    required this.onBack,
    required this.onDiscard,
  });

  final RecordWorkoutViewModel vm;
  final VoidCallback onBack;
  final VoidCallback onDiscard;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final (label, dot) = switch (vm.state) {
      RecorderState.recording => ('Recording', RouteMapStyle.recording),
      RecorderState.paused => ('Paused', RouteMapStyle.paused),
      RecorderState.finished => ('Finished', RouteMapStyle.finished),
      _ when vm.here == null => ('Finding you…', c.muted),
      _ => ('Ready', c.muted),
    };
    final discard =
        vm.state == RecorderState.recording ||
        vm.state == RecorderState.paused ||
        vm.state == RecorderState.finished;
    return Column(
      children: [
        Row(
          children: [
            _RoundButton(
              tooltip: MaterialLocalizations.of(context).backButtonTooltip,
              icon: Icons.arrow_back_ios_new,
              onPressed: onBack,
            ),
            Expanded(
              child: Center(
                child: Semantics(
                  liveRegion: true,
                  child: _Floating(
                    radius: AppRadius.pill,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 8,
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            DecoratedBox(
                              decoration: BoxDecoration(
                                color: dot,
                                shape: BoxShape.circle,
                              ),
                              child: const SizedBox.square(dimension: 10),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              label,
                              style: AppText.bodyStrong.copyWith(color: c.ink),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            if (discard)
              _RoundButton(
                tooltip: 'Discard',
                icon: Icons.delete_outline,
                onPressed: onDiscard,
              )
            else
              const SizedBox(width: 48),
          ],
        ),
        if (vm.weakSignal && vm.here != null && vm.gpsError == null) ...[
          const SizedBox(height: 8),
          const Chip(
            avatar: Icon(Icons.gps_not_fixed, size: 18),
            label: Text('Waiting for a GPS signal…'),
          ),
        ],
      ],
    );
  }
}

/// A card-coloured surface that floats over the map.
class _Floating extends StatelessWidget {
  const _Floating({required this.radius, required this.child});

  final double radius;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Material(
      color: c.card,
      elevation: 4,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(radius),
        side: BorderSide(color: c.border),
      ),
      child: child,
    );
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => _Floating(
    radius: AppRadius.pill,
    child: IconButton(
      tooltip: tooltip,
      constraints: const BoxConstraints.tightFor(width: 48, height: 48),
      onPressed: onPressed,
      icon: Icon(icon, size: 22, color: AppColors.of(context).ink),
    ),
  );
}

/// The clock, distance and pace, and the controls under them. Only the
/// numbers scroll when there isn't room.
class _StatsCard extends StatelessWidget {
  const _StatsCard({
    super.key,
    required this.vm,
    required this.onFinish,
    required this.onShare,
  });

  final RecordWorkoutViewModel vm;
  final VoidCallback onFinish;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) => _Floating(
    radius: 24,
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Here, not under the top bar: with large text it is
                  // several lines, and the card scrolls rather than cover
                  // anything.
                  if (vm.gpsError != null) ...[
                    const _GpsError(),
                    const SizedBox(height: 12),
                  ],
                  if (vm.canChangeActivity) ...[
                    _ActivityPicker(vm: vm),
                    const SizedBox(height: 12),
                  ],
                  _Stats(vm: vm),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          _Controls(vm: vm, onFinish: onFinish, onShare: onShare),
        ],
      ),
    ),
  );
}

/// Why there's no position, and what to do about it.
class _GpsError extends StatelessWidget {
  const _GpsError();

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Row(
        children: [
          Icon(Icons.gps_not_fixed, size: 18, color: c.ink),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              _gpsErrorText,
              style: AppText.label.copyWith(color: c.ink),
            ),
          ),
        ],
      ),
    );
  }
}

/// The live route. Built again only when the recorder has something new to
/// draw, not for each second of the clock.
class _LiveMap extends StatefulWidget {
  const _LiveMap({
    required this.controller,
    required this.vm,
    required this.onReady,
  });

  final MapController controller;
  final RecordWorkoutViewModel vm;
  final VoidCallback onReady;

  @override
  State<_LiveMap> createState() => _LiveMapState();
}

class _LiveMapState extends State<_LiveMap> {
  (Object?, RecorderState)? _drawn;
  Widget? _built;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _built = null;
  }

  @override
  Widget build(BuildContext context) {
    // Read here so a theme change rebuilds.
    final ground = AppColors.of(context).field;
    final vm = widget.vm;
    final key = (vm.lastFix, vm.state);
    if (_built case final built? when key == _drawn) return built;
    _drawn = key;
    final path = [for (final p in vm.path) latLngOfPoint(p)];
    final here = latLngOfPoint(vm.here!);
    final finished = vm.state == RecorderState.finished;
    final map = FlutterMap(
      mapController: widget.controller,
      options: MapOptions(
        initialCenter: here,
        initialZoom: 17,
        backgroundColor: ground,
        onMapReady: widget.onReady,
        interactionOptions: const InteractionOptions(
          flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
        ),
      ),
      children: [
        ...osmTileLayers(),
        if (path.length >= 2) routeLine(context, path),
        MarkerLayer(
          markers: [
            if (path.isNotEmpty) startMarker(path.first),
            for (final mark in unitMarks(vm.track, vm.unit.meters))
              unitMarker(context, mark, vm.unit),
            if (finished && path.length >= 2)
              finishMarker(context, path.last)
            else
              positionMarker(here, pulse: vm.state == RecorderState.recording),
          ],
        ),
      ],
    );
    return _built = Semantics(label: 'Map of your route', child: map);
  }
}

class _ActivityPicker extends StatelessWidget {
  const _ActivityPicker({required this.vm});

  final RecordWorkoutViewModel vm;

  @override
  Widget build(BuildContext context) => AppSegmentedButton<WorkoutActivity>(
    showSelectedIcon: false,
    segments: [
      for (final a in WorkoutActivity.tracked)
        ButtonSegment(
          value: a,
          // Icon above the word, which shrinks before it would break:
          // four of these share a narrow card.
          label: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(workoutIcon(a), size: 18),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(a.label, softWrap: false),
              ),
            ],
          ),
        ),
    ],
    selected: {vm.activity},
    onSelectionChanged: (s) => vm.selectActivity(s.first),
  );
}

class _Stats extends StatelessWidget {
  const _Stats({required this.vm});

  final RecordWorkoutViewModel vm;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final muted = TextStyle(fontSize: 12, color: c.muted);
    final speed = vm.activity.showsSpeed;
    // The numbers in the score face, like a scoreboard.
    // One height for every number, so the labels under them line up when
    // a wide one has shrunk.
    final valueHeight = MediaQuery.textScalerOf(context).scale(28) * 1.25;
    // A screen reader hears each number with its name, as one item.
    Widget read(String label, String value, Widget child) => Semantics(
      container: true,
      label: '$label, $value',
      excludeSemantics: true,
      child: child,
    );
    Widget stat(String label, String value) => Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: read(
          label,
          value,
          Column(
            children: [
              SizedBox(
                height: valueHeight,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: ScoreText(value, size: 28),
                ),
              ),
              // Shrinks rather than breaking a word in three narrow columns.
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(label, style: muted, softWrap: false),
              ),
            ],
          ),
        ),
      ),
    );
    return Column(
      children: [
        read(
          'Time',
          vm.timeLabel,
          Column(
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: ScoreText(vm.timeLabel, size: 56),
              ),
              Text('Time', style: muted),
            ],
          ),
        ),
        const Divider(height: 24),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            stat('Distance', vm.distanceLabel),
            stat(speed ? 'Avg speed' : 'Avg pace', vm.averageLabel),
            stat(speed ? 'Speed' : 'Pace', vm.currentLabel),
          ],
        ),
      ],
    );
  }
}

class _Controls extends StatelessWidget {
  const _Controls({
    required this.vm,
    required this.onFinish,
    required this.onShare,
  });

  final RecordWorkoutViewModel vm;
  final VoidCallback onFinish;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    const size = Size.fromHeight(52);
    return switch (vm.state) {
      RecorderState.idle || RecorderState.ready => FilledButton(
        style: FilledButton.styleFrom(minimumSize: size),
        onPressed: vm.state == RecorderState.ready ? vm.start : null,
        child: const Text('Start'),
      ),
      RecorderState.recording => FilledButton(
        style: FilledButton.styleFrom(minimumSize: size),
        onPressed: vm.pause,
        child: const Text('Pause'),
      ),
      RecorderState.paused => Row(
        children: [
          Expanded(
            child: FilledButton.tonal(
              style: FilledButton.styleFrom(minimumSize: size),
              onPressed: vm.resume,
              child: const Text('Resume'),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(minimumSize: size),
              onPressed: onFinish,
              child: const Text('Finish'),
            ),
          ),
        ],
      ),
      RecorderState.finished => FilledButton(
        style: FilledButton.styleFrom(minimumSize: size),
        onPressed: onShare,
        child: const Text('Share'),
      ),
    };
  }
}
