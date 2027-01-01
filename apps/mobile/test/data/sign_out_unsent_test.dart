import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository_firebase.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/account_service.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/auth_service.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/data/services/outbox_store.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import '../testing/fakes.dart';
import '../testing/outbox_fakes.dart';

const _me = AppUser(uid: 'me', displayName: 'Me');
const _other = AppUser(uid: 'other', displayName: 'Other');

/// A store that can be made to fail, or to be slow writing a file.
class _Store extends MemoryOutboxStore {
  bool failDelete = false;
  bool failSave = false;
  Completer<void>? holdPut;

  @override
  Future<void> save(List<OutboxJob> jobs) async {
    if (failSave) throw const FileSystemException('full');
    await super.save(jobs);
  }

  @override
  Future<OutboxFile> putFile(String jobId, int index, NewAttachment f) async {
    await holdPut?.future;
    return super.putFile(jobId, index, f);
  }

  @override
  Future<void> deleteFiles(String jobId) async {
    if (failDelete) throw const FileSystemException('busy');
    await super.deleteFiles(jobId);
  }
}

NewAttachment _file([String name = 'a.jpg']) =>
    NewAttachment(name: name, bytes: Uint8List.fromList([1, 2, 3]));

void main() {
  late _Store store;
  late FakeAuthRepository auth;
  late ConnectivityService connectivity;
  late StreamController<bool> network;
  late OutboxRepository repo;

  /// Ids the server was asked to create.
  late List<String> sends;

  /// What the next sends wait for; default: they go through at once.
  Completer<Result<void>>? gate;

  OutboxRepository make() {
    final made = OutboxRepository(
      store: store,
      connectivity: connectivity,
      auth: auth,
    );
    for (final kind in OutboxKind.values) {
      made.register(
        kind,
        OutboxHandler(
          send: (job, files, author) async {
            sends.add(job.id);
            return gate?.future ?? Future.value(const Result.ok(null));
          },
          sent: (_) async => false,
        ),
      );
    }
    return made;
  }

  setUp(() {
    store = _Store();
    auth = FakeAuthRepository(user: _me);
    network = StreamController<bool>();
    connectivity = ConnectivityService(
      networkChanges: network.stream,
      probe: () async => true,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    sends = [];
    gate = null;
    repo = make();
  });

  tearDown(() async {
    repo.dispose();
    connectivity.dispose();
    await network.close();
  });

  Future<void> offline() async {
    network.add(false);
    await pumpEventQueue();
  }

  Future<void> online() async {
    network.add(true);
    await pumpEventQueue();
  }

  Future<void> post(
    String id, {
    OutboxKind kind = OutboxKind.directMessage,
    String target = 'c1',
    List<NewAttachment> files = const [],
  }) async {
    final r = repo.post(
      kind: kind,
      id: id,
      target: target,
      label: 'Message',
      payload: {'text': id},
      files: files,
    );
    expect(r, isA<Ok<void>>());
    await pumpEventQueue();
  }

  List<String> savedIds() => [for (final j in store.saved) '${j['id']}'];

  Future<bool> signOut() =>
      repo.signOutDiscarding(() async => await auth.signOut() is Ok<void>);

  /// [_me]'s waiting message with a file, and a failed one.
  Future<void> seedMine() async {
    gate = Completer()
      ..complete(Result.error(const ApiException('permission-denied', 'No')));
    await post('failed', target: 'c2', kind: OutboxKind.comment);
    gate = null;
    await offline();
    await post('waiting', files: [_file()]);
  }

  /// Another account's waiting message with a file.
  Future<void> seedOther() async {
    await offline();
    auth.setUser(_other);
    await post('theirs', files: [_file()]);
    auth.setUser(_me);
    await pumpEventQueue();
  }

  group('what is unsent', () {
    test('waiting and failed, of every kind; only this account', () async {
      await seedOther();
      await seedMine();
      await post('mypost', kind: OutboxKind.userPost, target: 'p');

      expect(
        repo.unsent.map((j) => j.id),
        unorderedEquals(['failed', 'waiting', 'mypost']),
      );
      auth.setUser(_other);
      expect(repo.unsent.map((j) => j.id), ['theirs']);
      auth.setUser(null);
      expect(repo.unsent, isEmpty);
    });

    test('one being sent counts', () async {
      gate = Completer();
      await post('going');
      expect(repo.unsent.map((j) => j.id), ['going']);
      gate!.complete(const Result.ok(null));
      await pumpEventQueue();
      expect(repo.unsent, isEmpty);
    });
  });

  group('signing out and deleting', () {
    test('removes mine with their files, keeps the other account', () async {
      await seedOther();
      await seedMine();
      expect(store.files.keys, contains('waiting/0'));

      expect(await signOut(), isTrue);

      expect(auth.currentUser, isNull);
      expect(savedIds(), ['theirs']);
      expect(store.files.keys, ['theirs/0']);
      expect(store.discarded, isEmpty);

      // Nothing of mine goes, now or when I sign back in.
      sends.clear();
      await online();
      auth.setUser(_me);
      await pumpEventQueue();
      expect(sends, isEmpty);
      expect(repo.jobs, isEmpty);
    });

    test('a failed sign-out deletes nothing and carries on', () async {
      await seedMine();
      auth.nextError = Exception('boom');

      expect(await signOut(), isFalse);

      expect(savedIds(), unorderedEquals(['failed', 'waiting']));
      expect(store.files.keys, ['waiting/0']);
      sends.clear();
      await online();
      await repo.drain();
      expect(sends, ['waiting']);
    });

    test('a sign-out that throws also releases the queue', () async {
      await offline();
      await post('m');
      await expectLater(
        repo.signOutDiscarding(() async => throw StateError('x')),
        throwsStateError,
      );
      await online();
      await repo.drain();
      expect(sends, ['m']);
    });

    test('nothing new starts while signing out', () async {
      await offline();
      await post('m');
      final leaving = Completer<bool>();
      final done = repo.signOutDiscarding(() => leaving.future);
      await online();
      await pumpEventQueue();
      expect(sends, isEmpty);
      leaving.complete(true);
      expect(await done, isTrue);
      expect(sends, isEmpty);
      expect(savedIds(), isEmpty);
    });
  });

  group('one being sent at that moment', () {
    final outcomes = <String, Result<void> Function()>{
      'goes through': () => const Result.ok(null),
      'loses the connection': () =>
          Result.error(const ApiException('unavailable', 'Gone')),
      'hits a server error': () =>
          Result.error(const ApiException('internal', 'Oops')),
      'is turned down': () =>
          Result.error(const ApiException('permission-denied', 'No')),
    };
    for (final MapEntry(key: name, value: outcome) in outcomes.entries) {
      test('is not re-saved or resent when it $name', () async {
        gate = Completer();
        await post('going', files: [_file()]);
        expect(sends, ['going']);

        expect(await signOut(), isTrue);
        expect(savedIds(), isEmpty);
        expect(store.files, isEmpty);

        gate!.complete(outcome());
        await pumpEventQueue();
        gate = null;
        auth.setUser(_me);
        await pumpEventQueue();
        await repo.drain();

        expect(sends, ['going']);
        expect(savedIds(), isEmpty);
        expect(store.files, isEmpty);
        expect(repo.jobs, isEmpty);
        expect(repo.threadItems(OutboxKind.directMessage, 'c1'), isEmpty);
        expect(repo.heldBytes('going', 0), isNull);
      });
    }

    test('an upload finishing afterwards stops before posting', () async {
      gate = Completer();
      await post('going', files: [_file()]);
      await signOut();
      await expectLater(
        repo.markReady(
          'going',
          0,
          const ReadyUpload(
            id: 'u',
            name: 'a.jpg',
            contentType: 'image/jpeg',
            size: 3,
          ),
        ),
        throwsException,
      );
      expect(repo.readyFor('going'), isEmpty);
      gate!.complete(const Result.ok(null));
    });

    test('a file still being written is removed once it is', () async {
      await offline();
      store.holdPut = Completer();
      await post('saving', files: [_file()]);
      final done = signOut();
      await pumpEventQueue();
      store.holdPut!.complete();
      expect(await done, isTrue);
      await pumpEventQueue();
      expect(store.files, isEmpty);
      expect(savedIds(), isEmpty);
    });

    for (final code in ['unavailable', 'internal']) {
      test(
        'a direct send that fails ($code) afterwards is not queued',
        () async {
          final sending = Completer<Result<void>>();
          final result = repo.submit(
            kind: OutboxKind.userPost,
            id: 'direct',
            target: 'p',
            label: 'Post',
            payload: {'post': 1},
            files: [_file()],
            sendNow: () => sending.future,
          );
          await pumpEventQueue();
          await signOut();
          sending.complete(Result.error(ApiException(code, 'x')));

          expect(await result, isA<Error<void>>());
          expect(savedIds(), isEmpty);
          expect(store.files, isEmpty);
        },
      );
    }

    test('a post on its first way out counts, and is never saved', () async {
      final send = Completer<Result<void>>();
      final result = repo.submit(
        kind: OutboxKind.userPost,
        id: 'first',
        target: 'p',
        label: 'Post',
        payload: {'text': 'x'},
        files: [_file()],
        sendNow: () => send.future,
      );
      await pumpEventQueue();
      expect(repo.unsent.map((j) => j.id), ['first']);
      auth.setUser(_other);
      expect(repo.unsent, isEmpty);
      auth.setUser(_me);
      expect(await signOut(), isTrue);
      // Its photos finish going up: it stops there.
      await expectLater(
        repo.markReady(
          'first',
          0,
          const ReadyUpload(
            id: 'u',
            name: 'a.jpg',
            contentType: 'image/jpeg',
            size: 3,
          ),
        ),
        throwsA(isA<Exception>()),
      );
      send.complete(Result.error(Exception('offline')));

      expect(await result, isA<Error<void>>());
      expect(savedIds(), isEmpty);
      expect(store.files, isEmpty);
    });

    test('a post that got through no longer counts', () async {
      await repo.submit(
        kind: OutboxKind.userPost,
        id: 'first',
        target: 'p',
        label: 'Post',
        payload: {'text': 'x'},
        sendNow: () async => const Result.ok(null),
      );
      expect(repo.unsent, isEmpty);
    });

    test('one being queued while it happens is dropped', () async {
      await offline();
      store.holdPut = Completer();
      final result = repo.submit(
        kind: OutboxKind.directMessage,
        id: 'queuing',
        target: 'c1',
        label: 'Message',
        payload: {'text': 'x'},
        files: [_file()],
        sendNow: () async => const Result.ok(null),
      );
      await pumpEventQueue();
      expect(await signOut(), isTrue);
      store.holdPut!.complete();

      expect(await result, isA<Error<void>>());
      expect(savedIds(), isEmpty);
      expect(store.files, isEmpty);
    });
  });

  group('when the device cannot clean up', () {
    /// A new app start on the same device, [user] signed in.
    Future<void> restart(AppUser? user) async {
      repo.dispose();
      auth = FakeAuthRepository(user: user);
      repo = make();
      await repo.loaded;
      await pumpEventQueue();
    }

    test('files that stay are removed at next start', () async {
      await seedOther();
      await seedMine();
      store.failDelete = true;

      expect(await signOut(), isTrue);
      expect(auth.currentUser, isNull);
      expect(store.discarded, {'waiting', 'failed'});

      store.failDelete = false;
      sends.clear();
      await online();
      await restart(_me);

      expect(sends, isEmpty);
      expect(repo.jobs, isEmpty);
      expect(store.files.keys, ['theirs/0']);
      expect(store.discarded, isEmpty);
    });

    test('a list that stays is never sent, as anyone', () async {
      await seedMine();
      store.failSave = true;

      expect(await signOut(), isTrue);
      expect(savedIds(), contains('waiting'));
      auth.setUser(_other);
      await online();
      await repo.drain();
      expect(sends.where((id) => id == 'waiting'), isEmpty);
      expect(repo.jobs, isEmpty);

      sends.clear();
      store.failSave = false;
      await restart(_me);
      expect(sends, isEmpty);
      expect(repo.jobs, isEmpty);
      expect(savedIds(), isEmpty);
      expect(store.discarded, isEmpty);
    });
  });

  group('a lost session', () {
    test('keeps the queue for that account only', () async {
      await seedMine();
      // The token expires or the account is disabled: no button pressed.
      auth.setUser(null);
      await pumpEventQueue();
      expect(savedIds(), unorderedEquals(['failed', 'waiting']));
      expect(store.files.keys, ['waiting/0']);

      sends.clear();
      auth.setUser(_other);
      await online();
      await repo.drain();
      expect(sends, isEmpty);
      expect(repo.unsent, isEmpty);

      auth.setUser(_me);
      await pumpEventQueue();
      await repo.drain();
      expect(sends, ['waiting']);
    });
  });

  group('deleting the account', () {
    test('clears the queue and files once it has been deleted', () async {
      await seedOther();
      await seedMine();
      auth.reauthenticated = true;

      expect(await auth.deleteAccount(), isA<Ok<void>>());

      expect(savedIds(), ['theirs']);
      expect(store.files.keys, ['theirs/0']);
    });

    test('a refused deletion keeps them', () async {
      await seedMine();
      expect(await auth.deleteAccount(), isA<Error<void>>());
      expect(savedIds(), unorderedEquals(['failed', 'waiting']));
      expect(store.files.keys, ['waiting/0']);
    });

    for (final status in [200, 500]) {
      test('the real repository, server answers $status', () async {
        final firebase = MockFirebaseAuth(
          signedIn: true,
          mockUser: MockUser(uid: 'me', email: 'me@example.com'),
        );
        final real = AuthRepositoryFirebase(
          authService: AuthService(auth: firebase),
          accountService: AccountService(
            projectId: 'demo',
            auth: firebase,
            client: MockClient(
              (_) async => http.Response('{"result": {}}', status),
            ),
          ),
          firestore: FakeFirebaseFirestore(),
        );
        addTearDown(real.dispose);
        await pumpEventQueue();
        final gone = <String>[];
        real.addAccountDeletedListener((uid) async => gone.add(uid));
        real.addAccountDeletedListener((_) async => throw Exception('disk'));

        final result = await real.deleteAccount();

        expect(result, status == 200 ? isA<Ok<void>>() : isA<Error<void>>());
        expect(gone, status == 200 ? ['me'] : isEmpty);
        expect(firebase.currentUser, status == 200 ? isNull : isNotNull);

        // A plain sign-out isn't a deletion.
        await real.signOut();
        expect(gone, status == 200 ? ['me'] : isEmpty);
      });
    }
  });

  group('on the device', () {
    test('the files and their folders are really removed', () async {
      final root = await Directory.systemTemp.createTemp('outbox_signout');
      addTearDown(() => root.delete(recursive: true));
      final disk = FileOutboxStore(root: () async => root);
      repo.dispose();
      repo = OutboxRepository(
        store: disk,
        connectivity: connectivity,
        auth: auth,
      );
      await offline();
      await repo.loaded;
      repo.post(
        kind: OutboxKind.directMessage,
        id: 'kept',
        target: 'c1',
        label: 'Message',
        payload: {'text': 'x'},
        files: [_file()],
      );
      final folder = Directory('${root.path}/outbox/kept');
      for (var i = 0; i < 200 && (await disk.load()).isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      expect(await folder.exists(), isTrue);

      await repo.discardFor('me');

      expect(await folder.exists(), isFalse);
      expect(await disk.load(), isEmpty);
      expect(
        await File('${root.path}/outbox/discarded.json').exists(),
        isFalse,
      );
    });

    test('the note of what to delete survives, and can be damaged', () async {
      final root = await Directory.systemTemp.createTemp('outbox_note');
      addTearDown(() => root.delete(recursive: true));
      final disk = FileOutboxStore(root: () async => root);
      expect(await disk.loadDiscarded(), isEmpty);
      await disk.saveDiscarded({'a', 'b'});
      expect(await FileOutboxStore(root: () async => root).loadDiscarded(), {
        'a',
        'b',
      });
      await File('${root.path}/outbox/discarded.json').writeAsString('{oops');
      expect(await disk.loadDiscarded(), isEmpty);
      await disk.saveDiscarded({});
      expect(
        await File('${root.path}/outbox/discarded.json').exists(),
        isFalse,
      );
    });
  });
}
