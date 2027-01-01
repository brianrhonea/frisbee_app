// Signing out with a recording not yet shared asks first.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/repositories/workout_recorder/workout_recorder.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/outbox/view_models/sign_out_viewmodel.dart';
import 'package:frisbee_app/ui/outbox/widgets/sign_out.dart';
import 'package:frisbee_app/utils/command.dart';
import 'package:provider/provider.dart';

import '../data/workout_recorder_test.dart' show FakeLocationService;
import '../testing/fakes.dart';
import '../testing/outbox_fakes.dart';

const title = 'Sign out and delete your recording?';

void main() {
  late FakeAuthRepository auth;
  late FakeLocationService location;
  late WorkoutRecorder recorder;
  late OutboxRepository outbox;
  late MemoryOutboxStore store;
  late ConnectivityService connectivity;
  late DateTime now;
  var plainAsked = 0;

  Future<void> open(WidgetTester tester, RecorderState state) async {
    plainAsked = 0;
    auth = FakeAuthRepository(user: testUser);
    location = FakeLocationService();
    now = DateTime(2027, 1, 1, 7);
    recorder = WorkoutRecorder(
      location: location,
      auth: auth,
      clock: () => now,
    );
    store = MemoryOutboxStore();
    connectivity = ConnectivityService(
      networkChanges: const Stream.empty(),
      probe: () async => false,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    outbox = OutboxRepository(
      store: store,
      connectivity: connectivity,
      auth: auth,
    );
    addTearDown(() {
      recorder.dispose();
      outbox.dispose();
      connectivity.dispose();
    });
    final command = Command0<void>(auth.signOut);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<WorkoutRecorder>.value(value: recorder),
          ChangeNotifierProvider<OutboxRepository>.value(value: outbox),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => signOutAsking(
                  context,
                  command,
                  confirmPlain: () async {
                    plainAsked++;
                    return true;
                  },
                ),
                child: const Text('Out'),
              ),
            ),
          ),
        ),
      ),
    );
    if (state == RecorderState.idle) return;
    Future<void> fix(double north) async {
      location.fixes!.add(
        LocationFix(
          lat: 40 + north * 100 / 111195,
          lng: -105,
          accuracy: 5,
          time: now,
        ),
      );
      await tester.pump();
    }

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
    await tester.pump();
  }

  Future<void> tapOut(WidgetTester tester) async {
    await tester.tap(find.text('Out'));
    await tester.pumpAndSettle();
  }

  Future<void> unsent(WidgetTester tester) async {
    outbox.post(
      kind: OutboxKind.directMessage,
      id: 'm',
      target: 't',
      label: 'Item',
      payload: {'text': 'x'},
    );
    await tester.pumpAndSettle();
  }

  for (final state in [
    RecorderState.recording,
    RecorderState.paused,
    RecorderState.finished,
  ]) {
    testWidgets('${state.name}: asks, and staying keeps it', (tester) async {
      await open(tester, state);
      await tapOut(tester);
      expect(find.text(title), findsOneWidget);
      expect(
        find.text(
          "Your recording hasn't been shared. It'll be deleted from this "
          'device.',
        ),
        findsOneWidget,
      );
      await tester.tap(find.text('Stay signed in'));
      await tester.pumpAndSettle();
      expect(auth.currentUser, isNotNull);
      expect(recorder.state, state);

      await tapOut(tester);
      await tester.tap(find.text('Sign out and delete'));
      await tester.pumpAndSettle();
      expect(auth.currentUser, isNull);
      expect(recorder.state, RecorderState.idle);
      expect(location.listening, isFalse);
      expect(plainAsked, 0);
    });
  }

  for (final state in [RecorderState.idle, RecorderState.ready]) {
    testWidgets('${state.name}: nothing to lose, no question', (tester) async {
      await open(tester, state);
      await tapOut(tester);
      expect(find.text(title), findsNothing);
      expect(plainAsked, 1);
      expect(auth.currentUser, isNull);
    });
  }

  testWidgets('a recording and an unsent message are asked about once', (
    tester,
  ) async {
    await open(tester, RecorderState.paused);
    await unsent(tester);
    await tapOut(tester);
    expect(find.text(title), findsOneWidget);
    expect(
      find.text(
        "Your recording hasn't been shared, and you have 1 unsent message. "
        "They'll be deleted from this device.",
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Sign out and delete'));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(auth.currentUser, isNull);
    expect(recorder.state, RecorderState.idle);
    expect(store.saved, isEmpty);
  });

  testWidgets('a failed sign-out keeps the recording and says so', (
    tester,
  ) async {
    await open(tester, RecorderState.finished);
    await tapOut(tester);
    auth.nextError = Exception('boom');
    await tester.tap(find.text('Sign out and delete'));
    await tester.pumpAndSettle();
    expect(recorder.state, RecorderState.finished);
    expect(
      find.text(
        "Couldn't sign out. Your recording hasn't been deleted. Try again.",
      ),
      findsOneWidget,
    );
  });

  test('both: the failure message names both', () async {
    final question = UnsentQuestion.about(const [], recording: true);
    expect(question.title, title);
    expect(question.failed, contains('Your recording'));
  });
}
