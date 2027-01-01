// Signing out with no connection: the phone notes that it still has to stop
// that account's pushes, and does once it can.
import 'dart:async';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository_firebase.dart';
import 'package:frisbee_app/data/repositories/notification/unregister_retry.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/data/services/push_service.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/domain/models/notification.dart';

import '../testing/fakes.dart';

class _Push extends Fake implements PushService {
  bool offline = false;
  final calls = <String>[];

  /// What the next calls wait for.
  Completer<void>? holdRegister;
  Completer<void>? holdUnregister;

  @override
  bool get isSupported => true;
  @override
  String get platform => 'iOS';
  @override
  Stream<String> get registrations => const Stream.empty();
  Completer<void>? holdStatus;
  @override
  Future<PushStatus> status() async {
    await holdStatus?.future;
    return PushStatus.enabled;
  }

  @override
  Future<String?> currentId() async => 'this-phone';

  @override
  Future<String?> register() async {
    calls.add('register');
    await holdRegister?.future;
    return 'this-phone';
  }

  @override
  Future<void> unregister() async {
    calls.add('unregister');
    await holdUnregister?.future;
    if (offline) throw Exception('offline');
  }
}

class _Prefs extends Fake implements SharedPreferencesService {
  final values = <String, String>{};
  Completer<void>? holdGet;
  @override
  Future<String?> getString(String key) async {
    final value = values[key];
    await holdGet?.future;
    return value;
  }

  @override
  Future<void> setString(String key, String value) async => values[key] = value;
  @override
  Future<void> remove(String key) async => values.remove(key);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late FakeFirebaseFirestore db;
  late _Push push;
  late _Prefs prefs;

  /// A launch of the app on the same phone.
  NotificationRepositoryFirebase launch() => NotificationRepositoryFirebase(
    push: push,
    devicePrefs: prefs,
    firestore: db,
  );
  Future<bool> deviceOf(String uid) async =>
      (await db.doc('users/$uid/devices/this-phone').get()).exists;
  int unregisters() => push.calls.where((c) => c == 'unregister').length;

  setUp(() {
    db = FakeFirebaseFirestore();
    push = _Push();
    prefs = _Prefs();
  });

  test('signed out offline: finished by a later try, once', () async {
    final repo = launch();
    await repo.registerDevice('a');
    push.offline = true;
    await repo.unregisterDevice('a');
    await repo.finishUnregister();
    expect(unregisters(), 2);
    push.offline = false;
    await repo.finishUnregister();
    expect(unregisters(), 3);
    await repo.finishUnregister();
    expect(unregisters(), 3);
    expect(prefs.values, isEmpty);
  });

  test('asked while the sign-out is still trying: tries again after', () async {
    final repo = launch();
    push
      ..offline = true
      ..holdUnregister = Completer();
    unawaited(repo.unregisterDevice('a'));
    await pumpEventQueue();
    final finished = repo.finishUnregister();
    await pumpEventQueue();
    push.holdUnregister!.completeError(Exception('offline'));
    push
      ..offline = false
      ..holdUnregister = null;
    await finished;
    expect(unregisters(), 2);
    expect(prefs.values, isEmpty);
  });

  test('and by the next launch', () async {
    push.offline = true;
    await launch().unregisterDevice('a');
    push.offline = false;
    await launch().finishUnregister();
    expect(unregisters(), 2);
    expect(prefs.values, isEmpty);
  });

  test('nothing to finish after a normal sign-out, or none', () async {
    final repo = launch();
    await repo.finishUnregister();
    expect(push.calls, isEmpty);
    await repo.registerDevice('a');
    await repo.unregisterDevice('a');
    await repo.finishUnregister();
    expect(unregisters(), 1);
    expect(await deviceOf('a'), isFalse);
  });

  test('someone signing in first takes over the phone', () async {
    final repo = launch();
    push.offline = true;
    await repo.unregisterDevice('a');
    push.offline = false;
    await repo.registerDevice('b');
    await repo.finishUnregister();
    expect(push.calls.last, 'register');
    expect(prefs.values, isEmpty);
    expect(await deviceOf('b'), isTrue);
  });

  test("a registration waits for the last person's unregistering", () async {
    final repo = launch();
    push.holdUnregister = Completer();
    unawaited(repo.unregisterDevice('a'));
    await pumpEventQueue();
    final b = repo.registerDevice('b');
    await pumpEventQueue();
    expect(push.calls, ['unregister']);
    push.holdUnregister!.complete();
    await b;
    expect(push.calls, ['unregister', 'register']);
    expect(await deviceOf('b'), isTrue);
  });

  test('signing out while registering undoes it', () async {
    final repo = launch();
    push.holdRegister = Completer();
    final a = repo.registerDevice('a');
    await pumpEventQueue();
    await repo.unregisterDevice('a');
    push.holdRegister!.complete();
    await a;
    // The sign-out's own, and one for the registration that came after.
    expect(unregisters(), 2);
    expect(push.calls.last, 'unregister');
    expect(await deviceOf('a'), isFalse);
    expect(prefs.values, isEmpty);
  });

  test('someone signing in while the note is read keeps the phone', () async {
    push.offline = true;
    await launch().unregisterDevice('a');
    push.offline = false;
    final repo = launch();
    prefs.holdGet = Completer();
    final finished = repo.finishUnregister();
    await pumpEventQueue();
    await repo.registerDevice('b');
    final before = unregisters();
    prefs.holdGet!.complete();
    await finished;
    expect(unregisters(), before);
    expect(await deviceOf('b'), isTrue);
  });

  test('signing out before registering has begun stops it', () async {
    final repo = launch();
    push.holdStatus = Completer();
    final a = repo.syncDevice('a');
    await pumpEventQueue();
    await repo.unregisterDevice('a');
    push.holdStatus!.complete();
    await a;
    expect(push.calls, ['unregister']);
    expect(await deviceOf('a'), isFalse);
  });

  test(
    'tried at start and on reconnecting, only with nobody signed in',
    () async {
      final notifications = FakeNotificationRepository();
      final network = StreamController<bool>();
      final connectivity = ConnectivityService(
        networkChanges: network.stream,
        probe: () async => true,
        probeEvery: const Duration(hours: 1),
        grace: Duration.zero,
      );
      final auth = FakeAuthRepository(user: testUser);
      final retry = UnregisterRetry(
        auth: auth,
        notifications: notifications,
        connectivity: connectivity,
      );
      addTearDown(() async {
        retry.dispose();
        connectivity.dispose();
        await network.close();
      });
      expect(notifications.finished, 0);

      network.add(false);
      await pumpEventQueue();
      auth.setUser(null, ready: false);
      auth.setUser(null);
      expect(notifications.finished, 0);
      network.add(true);
      await pumpEventQueue();
      expect(notifications.finished, 1);
      auth.setUser(testUser);
      expect(notifications.finished, 1);
      auth.setUser(null);
      expect(notifications.finished, 2);

      // Opened again: one that failed while online gets another go.
      final binding = TestWidgetsFlutterBinding.instance;
      for (final s in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        binding.handleAppLifecycleStateChanged(s);
      }
      expect(notifications.finished, 3);
    },
  );
}
