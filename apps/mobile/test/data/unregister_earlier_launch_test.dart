// Signing out stops this phone's notifications even when they were set up by
// an earlier launch and this one never registered, e.g. started offline.
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository_firebase.dart';
import 'package:frisbee_app/data/services/push_service.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';

class _Push extends Fake implements PushService {
  _Push({this.supported = true, this.id});

  final bool supported;

  /// Null: the ID can't be read.
  final String? id;
  int unregistered = 0;

  @override
  bool get isSupported => supported;

  @override
  Future<String?> currentId() async =>
      id ?? (throw Exception('No installation ID.'));

  @override
  Future<void> unregister() async => unregistered++;
}

class _Prefs extends Fake implements SharedPreferencesService {
  @override
  Future<void> setString(String key, String value) async {}
  @override
  Future<void> remove(String key) async {}
}

void main() {
  late FakeFirebaseFirestore db;
  Future<bool> exists(String id) async =>
      (await db.doc('users/u1/devices/$id').get()).exists;

  setUp(() async {
    db = FakeFirebaseFirestore();
    for (final id in ['this-phone', 'other-phone']) {
      await db.doc('users/u1/devices/$id').set({'platform': 'iOS'});
    }
  });

  Future<void> signOut(_Push push) => NotificationRepositoryFirebase(
    push: push,
    devicePrefs: _Prefs(),
    firestore: db,
  ).unregisterDevice('u1');

  test("removes this phone's record and registration, and no other", () async {
    final push = _Push(id: 'this-phone');
    await signOut(push);
    expect(push.unregistered, 1);
    expect(await exists('this-phone'), isFalse);
    expect(await exists('other-phone'), isTrue);
  });

  test("still unregisters when the phone's ID can't be read", () async {
    final push = _Push();
    await signOut(push);
    expect(push.unregistered, 1);
    expect(await exists('this-phone'), isTrue);
  });

  test('does nothing where push is not supported', () async {
    final push = _Push(supported: false, id: 'this-phone');
    await signOut(push);
    expect(push.unregistered, 0);
  });
}
