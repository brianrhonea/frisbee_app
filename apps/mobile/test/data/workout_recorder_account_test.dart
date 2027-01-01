// A recording belongs to whoever made it: it never reaches another account.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/workout_recorder/workout_recorder.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';

import '../testing/fakes.dart';
import 'workout_recorder_test.dart' show FakeLocationService;

const a = AppUser(uid: 'a', email: 'a@example.com');
const b = AppUser(uid: 'b', email: 'b@example.com');

class SlowLocation extends FakeLocationService {
  final asked = Completer<LocationAccess>();

  @override
  Future<LocationAccess> requestAccess() => asked.future;
}

void main() {
  late FakeLocationService location;
  late FakeAuthRepository auth;
  late DateTime now;
  late WorkoutRecorder recorder;

  setUp(() {
    location = FakeLocationService();
    auth = FakeAuthRepository(user: a);
    now = DateTime(2027, 1, 1, 7);
    recorder = WorkoutRecorder(
      location: location,
      auth: auth,
      clock: () => now,
    );
  });
  tearDown(() => recorder.dispose());

  Future<void> fix(double north) async {
    location.fixes!.add(
      LocationFix(
        lat: 40 + north * 100 / 111195,
        lng: -105,
        accuracy: 5,
        time: now,
      ),
    );
    await pumpEventQueue();
  }

  Future<void> reach(RecorderState state) async {
    await recorder.prepare();
    await fix(0);
    if (state == RecorderState.ready) return;
    recorder.start();
    for (var i = 1; i <= 3; i++) {
      now = now.add(const Duration(seconds: 30));
      await fix(i.toDouble());
    }
    if (state == RecorderState.paused) recorder.pause();
    if (state == RecorderState.finished) recorder.finish();
    expect(recorder.state, state);
  }

  void expectGone() {
    expect(recorder.state, RecorderState.idle);
    expect(recorder.track, isEmpty);
    expect(recorder.result, isNull);
    expect(recorder.lastFix, isNull);
    expect(recorder.meters, 0);
    expect(recorder.elapsed, Duration.zero);
    expect(location.listening, isFalse, reason: 'the GPS is off');
  }

  for (final state in [
    RecorderState.ready,
    RecorderState.recording,
    RecorderState.paused,
    RecorderState.finished,
  ]) {
    test('${state.name}: gone at sign-out, and B sees nothing', () async {
      await reach(state);
      var told = 0;
      recorder.addListener(() => told++);
      // Also how a remote sign-out and a deleted account arrive.
      auth.setUser(null);
      expectGone();
      expect(told, greaterThan(0));
      auth.setUser(b);
      expectGone();
    });

    test('${state.name}: gone when another account takes over', () async {
      await reach(state);
      auth.setUser(b);
      expectGone();
    });

    test(
      '${state.name}: kept when the same account is reported again',
      () async {
        await reach(state);
        final points = recorder.track.length;
        auth.setUser(const AppUser(uid: 'a', email: 'new@example.com'));
        auth.setUser(a, ready: false);
        expect(recorder.state, state);
        expect(recorder.track, hasLength(points));
      },
    );
  }

  test('"not known yet" is not a sign-out', () async {
    await reach(RecorderState.recording);
    auth.setUser(null, ready: false);
    expect(recorder.state, RecorderState.recording);
    auth.setUser(null);
    expectGone();
  });

  test('deleting the account discards', () async {
    await reach(RecorderState.finished);
    auth.reauthenticated = true;
    await auth.deleteAccount();
    expectGone();
  });

  test(
    'the GPS stays off when permission is answered after sign-out',
    () async {
      final slow = SlowLocation();
      final late = WorkoutRecorder(location: slow, auth: auth);
      addTearDown(late.dispose);
      final asking = late.prepare();
      auth.setUser(null);
      slow.asked.complete(LocationAccess.granted);
      await asking;
      expect(late.state, RecorderState.idle);
      expect(slow.listening, isFalse);
    },
  );

  test('the next account records normally', () async {
    await reach(RecorderState.recording);
    auth.setUser(null);
    auth.setUser(b);
    await reach(RecorderState.recording);
  });
}
