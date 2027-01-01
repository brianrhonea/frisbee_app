import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/workout_recorder/workout_recorder.dart';
import '../../../domain/models/workout_route.dart';
import '../../../routing/routes.dart';
import '../../../utils/platform_support.dart';

/// What a way into the recorder says: [idle] normally, or how the current
/// recording is going ([active]), so the user can find their way back to it.
({String label, bool active}) recordStatus(
  WorkoutRecorder? recorder, {
  String idle = 'Record',
}) => switch (recorder?.state) {
  RecorderState.recording => (
    label: 'Recording · ${formatClock(recorder!.elapsed)}',
    active: true,
  ),
  RecorderState.paused => (
    label: 'Paused · ${formatClock(recorder!.elapsed)}',
    active: true,
  ),
  RecorderState.finished => (
    label: 'Share your ${recorder!.activity.label.toLowerCase()}',
    active: true,
  ),
  _ => (label: idle, active: false),
};

/// Builds with the recorder, and once a second while its clock is running
/// and on screen: without GPS fixes the recorder says nothing.
class RecordingClock extends StatefulWidget {
  const RecordingClock({super.key, required this.builder});

  final Widget Function(BuildContext context, WorkoutRecorder? recorder)
  builder;

  @override
  State<RecordingClock> createState() => _RecordingClockState();
}

class _RecordingClockState extends State<RecordingClock> {
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Optional so pages built without it (tests) still render.
    final recorder = context.watch<WorkoutRecorder?>();
    if (recorder?.state == RecorderState.recording &&
        TickerMode.valuesOf(context).enabled) {
      _timer ??= Timer.periodic(
        const Duration(seconds: 1),
        (_) => setState(() {}),
      );
    } else {
      _timer?.cancel();
      _timer = null;
    }
    return widget.builder(context, recorder);
  }
}

/// Opens the GPS recorder. While a recording is going it says so, so the
/// user can find their way back to it. Nothing on platforms that can't
/// record.
class RecordWorkoutButton extends StatelessWidget {
  const RecordWorkoutButton({
    super.key,
    this.style,
    this.outlined = false,
    this.chip = false,
  });

  final ButtonStyle? style;
  final bool outlined;

  /// A small action chip, beside other chips (a profile's Posts).
  final bool chip;

  @override
  Widget build(BuildContext context) {
    if (!PlatformSupport.recordWorkouts) return const SizedBox.shrink();
    return RecordingClock(builder: _button);
  }

  Widget _button(BuildContext context, WorkoutRecorder? recorder) {
    final (:label, :active) = recordStatus(recorder);
    final icon = Icon(
      active ? Icons.fiber_manual_record : Icons.route_outlined,
      size: 18,
      color: active ? Theme.of(context).colorScheme.error : null,
    );
    void open() => context.push(Routes.recordWorkout);
    if (chip) {
      return ActionChip(
        avatar: Icon(icon.icon, size: 16, color: icon.color),
        label: Text(label),
        visualDensity: VisualDensity.compact,
        onPressed: open,
      );
    }
    return outlined
        ? OutlinedButton.icon(
            style: style,
            onPressed: open,
            icon: icon,
            label: Text(label),
          )
        : TextButton.icon(
            style: style,
            onPressed: open,
            icon: icon,
            label: Text(label),
          );
  }
}
