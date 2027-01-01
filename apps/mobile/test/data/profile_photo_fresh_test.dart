// The app copies the account's name and photo to its profile at launch. What
// the phone remembers may be old (changed on the website since), so it reads
// the current ones first and never writes remembered ones.
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository_firebase.dart';
import 'package:frisbee_app/data/services/account_service.dart';
import 'package:frisbee_app/data/services/auth_service.dart';

class _User extends Fake implements User {
  _User(this.photoURL, this.displayName);
  @override
  final String uid = 'me';
  @override
  final String? email = 'me@example.com';
  @override
  final String? photoURL;
  @override
  final String? displayName;
}

class _Auth extends Fake implements AuthService {
  bool offline = false;
  @override
  User? currentUser = _User('old.jpg', 'Old Name');
  @override
  Stream<User?> userChanges() => Stream.value(currentUser);
  @override
  Future<bool> ageOk() async => true;
  @override
  Future<User?> reloadUser() async {
    if (offline) throw FirebaseAuthException(code: 'network-request-failed');
    return currentUser = _User('new.jpg', 'New Name');
  }
}

class _Accounts extends Fake implements AccountService {}

void main() {
  late FakeFirebaseFirestore db;
  late _Auth auth;

  Future<Map<String, dynamic>> launch() async {
    final repo = AuthRepositoryFirebase(
      authService: auth,
      accountService: _Accounts(),
      firestore: db,
    );
    addTearDown(repo.dispose);
    await pumpEventQueue();
    return (await db.doc('profiles/me').get()).data()!;
  }

  setUp(() async {
    auth = _Auth();
    db = FakeFirebaseFirestore();
    await db.doc('profiles/me').set({
      'name': 'New Name',
      'photoUrl': 'new.jpg',
      'username': 'me',
    });
  });

  test('a remembered old photo and name never replace newer ones', () async {
    final profile = await launch();
    expect(profile['photoUrl'], 'new.jpg');
    expect(profile['name'], 'New Name');
    expect((await db.doc('users/me').get()).data()!['photoUrl'], 'new.jpg');
  });

  test('a profile left with the old photo is put right', () async {
    await db.doc('profiles/me').update({'photoUrl': 'old.jpg'});
    expect((await launch())['photoUrl'], 'new.jpg');
  });

  test('nothing is written when the current ones cannot be read', () async {
    auth.offline = true;
    final profile = await launch();
    expect(profile['photoUrl'], 'new.jpg');
    expect(profile['name'], 'New Name');
    expect((await db.doc('users/me').get()).exists, isFalse);
  });
}
