import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/workout_recorder/workout_recorder.dart';
import 'package:frisbee_app/ui/workouts/widgets/record_button.dart';
import 'package:provider/provider.dart';

import '../data/workout_recorder_test.dart' show FakeLocationService;

/// The recording's clock runs by itself: no GPS fix arrives in these.
void main() {
  late DateTime now;
  late WorkoutRecorder recorder;

  Future<void> start(WidgetTester tester) async {
    now = DateTime(2026, 11, 2, 7);
    recorder = WorkoutRecorder(
      location: FakeLocationService(),
      clock: () => now,
    );
    addTearDown(recorder.dispose);
    await tester.runAsync(recorder.prepare);
    recorder.start();
  }

  Widget page({bool ticking = true, bool button = true}) =>
      ChangeNotifierProvider<WorkoutRecorder?>.value(
        value: recorder,
        child: MaterialApp(
          home: Scaffold(
            body: TickerMode(
              enabled: ticking,
              child: button
                  ? const RecordWorkoutButton()
                  : const SizedBox.shrink(),
            ),
          ),
        ),
      );

  Future<void> second(WidgetTester tester) async {
    now = now.add(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
  }

  /// How often the button is built again over three seconds.
  Future<int> rebuilds(WidgetTester tester) async {
    var count = 0;
    debugOnRebuildDirtyWidget = (e, _) {
      if (e.widget is RecordingClock) count++;
    };
    for (var i = 0; i < 3; i++) {
      await second(tester);
    }
    debugOnRebuildDirtyWidget = null;
    return count;
  }

  testWidgets('counts up while recording, without GPS fixes', (tester) async {
    await start(tester);
    await tester.pumpWidget(page());
    expect(find.textContaining('0:00'), findsOneWidget);
    await second(tester);
    expect(find.textContaining('0:01'), findsOneWidget);
    await second(tester);
    expect(find.textContaining('0:02'), findsOneWidget);
  });

  testWidgets('no ticking while paused; it starts again on resume', (
    tester,
  ) async {
    await start(tester);
    await tester.pumpWidget(page());
    recorder.pause();
    await tester.pump();
    expect(await rebuilds(tester), 0);
    recorder.resume();
    await tester.pump();
    await second(tester);
    expect(find.textContaining('Recording · 0:01'), findsOneWidget);
  });

  testWidgets('no ticking while out of sight', (tester) async {
    await start(tester);
    await tester.pumpWidget(page(ticking: false));
    expect(await rebuilds(tester), 0);
    await tester.pumpWidget(page());
    await second(tester);
    expect(find.textContaining('0:04'), findsOneWidget);
  });

  testWidgets('nothing is left behind when the button goes', (tester) async {
    await start(tester);
    await tester.pumpWidget(page());
    await tester.pumpWidget(page(button: false));
    // The test fails by itself on a timer still pending at its end.
  });
}
