// A profile save carries the name and photo the profile already has, never
// older ones this phone remembers (changed on the website since).
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository_firebase.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';

const _remembered = AppUser(
  uid: 'me',
  displayName: 'Old Name',
  photoUrl: 'old.jpg',
);

void main() {
  late FakeFirebaseFirestore db;
  late ProfileRepositoryFirebase repo;
  Future<Map<String, dynamic>?> profile() async =>
      (await db.doc('profiles/me').get()).data();

  setUp(() {
    db = FakeFirebaseFirestore();
    repo = ProfileRepositoryFirebase(firestore: db);
  });

  final writes = <String, Future<Object?> Function()>{
    'summary': () =>
        repo.publishSummary(_remembered, const ProfileSummary(), tags: []),
    'details': () =>
        repo.saveDetails(_remembered, const ProfileDetails(), tags: []),
    'privacy': () => repo.setPrivate(_remembered, true),
    'header': () => repo.setHeader(_remembered, null),
    'cover': () => repo.setCoverPreset(_remembered, 'golden-hour-disc'),
  };
  for (final MapEntry(key: name, value: write) in writes.entries) {
    test('$name keeps the newer name and photo', () async {
      await db.doc('profiles/me').set({
        'name': 'New Name',
        'photoUrl': 'new.jpg',
      });
      await write();
      expect((await profile())!['name'], 'New Name');
      expect((await profile())!['photoUrl'], 'new.jpg');
      expect((await profile())!['updatedAt'], isNotNull);
    });
  }

  test('a photo removed elsewhere stays removed', () async {
    await db.doc('profiles/me').set({'name': 'New Name', 'photoUrl': null});
    await writes['summary']!();
    expect((await profile())!['photoUrl'], isNull);
  });

  test("a profile that isn't there yet gets this phone's", () async {
    await writes['summary']!();
    expect((await profile())!['name'], 'Old Name');
    expect((await profile())!['photoUrl'], 'old.jpg');
  });
}
