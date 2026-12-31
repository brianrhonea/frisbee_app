// The queue sends different threads side by side (in order within one), and
// lets go of an accepted message that never appears.

import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';
import '../testing/outbox_fakes.dart';

const _me = AppUser(uid: 'me', displayName: 'Me');

/// A server whose sends hang until told how they end.
class Server {
  final started = <String>[];
  final written = <String>{};
  final _gates = <String, Completer<Result<void>>>{};

  /// Ids that answer at once with this (once).
  final answers = <String, Result<void>>{};

  Future<Result<void>> send(
    OutboxJob job,
    List<NewAttachment> files,
    AppUser author,
  ) async {
    started.add(job.id);
    final result =
        answers.remove(job.id) ??
        await (_gates[job.id] = Completer<Result<void>>()).future;
    if (result is Ok) written.add(job.id);
    return result;
  }

  void finish(String id, [Result<void> result = const Result.ok(null)]) =>
      _gates.remove(id)!.complete(result);

  OutboxHandler get handler =>
      OutboxHandler(send: send, sent: (job) async => written.contains(job.id));
}

Result<void> _down() => Result.error(const ApiException('unavailable', 'Down'));

void main() {
  late Server server;
  late FakeAuthRepository auth;
  late ConnectivityService connectivity;
  late StreamController<bool> network;
  late OutboxRepository repo;
  late DateTime now;
  var serverUp = true;

  setUp(() {
    server = Server();
    auth = FakeAuthRepository(user: _me);
    network = StreamController<bool>();
    serverUp = true;
    now = DateTime(2026, 10, 30, 12);
    connectivity = ConnectivityService(
      networkChanges: network.stream,
      probe: () async => serverUp,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    repo = OutboxRepository(
      store: MemoryOutboxStore(),
      connectivity: connectivity,
      auth: auth,
      now: () => now,
    );
    for (final kind in OutboxKind.values) {
      repo.register(kind, server.handler);
    }
  });

  tearDown(() async {
    repo.dispose();
    connectivity.dispose();
    await network.close();
  });

  Future<void> post(
    String id,
    String target, {
    OutboxKind kind = OutboxKind.directMessage,
    List<NewAttachment> files = const [],
  }) async {
    now = now.add(const Duration(seconds: 1));
    repo.post(
      kind: kind,
      id: id,
      target: target,
      label: 'Message',
      payload: {'text': id},
      files: files,
    );
    await pumpEventQueue();
  }

  OutboxJob? job(String id) => repo.jobs.where((j) => j.id == id).firstOrNull;

  test('a slow upload in one thread holds up no other', () async {
    await post(
      'a1',
      'A',
      files: [NewAttachment(name: 'v.mp4', bytes: Uint8List(8))],
    );
    await post('b1', 'B');
    await post('t1', 'team/room', kind: OutboxKind.teamChat);
    expect(server.started, ['a1', 'b1', 't1']);
    server.finish('b1');
    await pumpEventQueue();
    expect(repo.isDelivered('b1'), isTrue);
    expect(job('a1')!.state, OutboxState.sending);
    server.finish('a1');
    server.finish('t1');
    await repo.drain();
    expect(repo.jobs, isEmpty);
  });

  test('order is kept within a thread', () async {
    await post('a1', 'A');
    await post('a2', 'A');
    await post('a3', 'A');
    expect(server.started, ['a1']);
    server.finish('a1');
    await pumpEventQueue();
    expect(server.started, ['a1', 'a2']);
    server.finish('a2');
    await pumpEventQueue();
    server.finish('a3');
    expect(server.started, ['a1', 'a2', 'a3']);
  });

  test("one thread's retry wait holds no other", () async {
    server.answers['a1'] = Result.error(const ApiException('internal', 'Boom'));
    await post('a1', 'A');
    await post('a2', 'A');
    await post('b1', 'B');
    expect(server.started, ['a1', 'b1']);
    expect(job('a1')!.nextTryAt, isNotNull);
    server.finish('b1');
    await pumpEventQueue();
    // Due: it goes, then the one behind it, with another thread uploading.
    await post('c1', 'C');
    now = now.add(outboxBackoff(0));
    unawaited(repo.drain());
    await pumpEventQueue();
    expect(server.started, ['a1', 'b1', 'c1', 'a1']);
    server.finish('a1');
    await pumpEventQueue();
    expect(server.started.last, 'a2');
    server.finish('a2');
    server.finish('c1');
  });

  test('at most four threads at once, the oldest first', () async {
    for (var i = 1; i <= 6; i++) {
      await post('m$i', 'thread$i');
    }
    expect(server.started, ['m1', 'm2', 'm3', 'm4']);
    server.finish('m2');
    await pumpEventQueue();
    expect(server.started, ['m1', 'm2', 'm3', 'm4', 'm5']);
    for (final id in ['m1', 'm3', 'm4', 'm5']) {
      server.finish(id);
    }
    await pumpEventQueue();
    server.finish('m6');
    await repo.drain();
    expect(server.written, hasLength(6));
  });

  test('the network lost with two in flight: nothing new starts, neither '
      'is failed, and all of it goes once back', () async {
    await post('a1', 'A');
    await post('b1', 'B');
    serverUp = false;
    server.finish('a1', _down());
    await pumpEventQueue();
    expect(connectivity.online, isFalse);
    // The other is left to finish.
    expect(job('b1')!.state, OutboxState.sending);
    await post('c1', 'C');
    unawaited(repo.drain());
    await pumpEventQueue();
    expect(server.started, ['a1', 'b1']);
    server.finish('b1', _down());
    await pumpEventQueue();
    expect(server.started, ['a1', 'b1']);
    expect(repo.failedCount, 0);
    serverUp = true;
    await connectivity.check();
    await pumpEventQueue();
    // Across threads the order is free.
    expect(server.started.skip(2), unorderedEquals(['a1', 'b1', 'c1']));
    for (final id in ['a1', 'b1', 'c1']) {
      server.finish(id);
    }
  });

  test('a send that still gets through shows the connection is back', () async {
    await post('a1', 'A');
    await post('b1', 'B');
    serverUp = false;
    server.finish('a1', _down());
    await pumpEventQueue();
    await post('c1', 'C');
    expect(server.started, ['a1', 'b1']);
    server.finish('b1');
    await pumpEventQueue();
    expect(server.written, ['b1']);
    expect(server.started.skip(2), unorderedEquals(['a1', 'c1']));
    server.finish('a1');
    server.finish('c1');
  });

  test('one failure with the server fine goes again by itself', () async {
    server.answers['a1'] = _down();
    await post('a1', 'A');
    await pumpEventQueue();
    expect(server.started, ['a1', 'a1']);
    server.finish('a1');
    await pumpEventQueue();
    expect(repo.jobs, isEmpty);
  });

  test('signing out mid-send: a refusal is not held against it, nothing '
      'more goes, and it goes when its sender is back', () async {
    await post('a1', 'A');
    await post('a2', 'A');
    await post('b1', 'B');
    auth.setUser(const AppUser(uid: 'other', displayName: 'Other'));
    await pumpEventQueue();
    server.finish(
      'a1',
      Result.error(const ApiException('permission_denied', 'No')),
    );
    server.finish('b1');
    await pumpEventQueue();
    expect(server.started, ['a1', 'b1']);
    auth.setUser(_me);
    await pumpEventQueue();
    expect(job('a1')!.state, isNot(OutboxState.failed));
    expect(server.started, ['a1', 'b1', 'a1']);
    server.finish('a1');
    await pumpEventQueue();
    server.finish('a2');
  });

  test('no item is ever sent twice over', () async {
    await post('a1', 'A');
    await post('b1', 'B');
    for (var i = 0; i < 5; i++) {
      unawaited(repo.drain());
      unawaited(repo.retry('a1'));
      network.add(true);
    }
    await pumpEventQueue();
    expect(server.started, ['a1', 'b1']);
    server.finish('a1');
    server.finish('b1');
    await repo.drain();
    expect(server.started, ['a1', 'b1']);
  });

  test('posts and comments stay one at a time, outside the cap', () async {
    for (var i = 1; i <= 4; i++) {
      await post('m$i', 'thread$i');
    }
    await post('c1', 'p1', kind: OutboxKind.comment);
    await post('c2', 'p2', kind: OutboxKind.comment);
    expect(server.started, ['m1', 'm2', 'm3', 'm4', 'c1']);
    server.finish('c1');
    await pumpEventQueue();
    expect(server.started.last, 'c2');
    for (final id in ['m1', 'm2', 'm3', 'm4', 'c2']) {
      server.finish(id);
    }
  });

  test('retry is done when its item is, not when other threads are', () async {
    server.answers['a1'] = Result.error(const ApiException('invalid', 'No'));
    await post('a1', 'A');
    await post('b1', 'B');
    server.answers['a1'] = const Result.ok(null);
    await repo.retry('a1');
    expect(server.written, ['a1']);
    expect(job('b1')!.state, OutboxState.sending);
    server.finish('b1');
  });

  test('an accepted message is let go after the grace, online only', () async {
    server.answers['a1'] = const Result.ok(null);
    await post('a1', 'A');
    Duration? ask() => repo.releaseOverdue(OutboxKind.directMessage, 'A');
    expect(ask(), OutboxRepository.deliveredGrace);
    now = now.add(OutboxRepository.deliveredGrace);
    network.add(false);
    await pumpEventQueue();
    expect(ask(), isNotNull);
    expect(repo.isDelivered('a1'), isTrue);
    network.add(true);
    await pumpEventQueue();
    // Just back: the list has yet to catch up.
    expect(ask(), OutboxRepository.deliveredGrace);
    now = now.add(OutboxRepository.deliveredGrace);
    expect(ask(), isNull);
    expect(repo.threadItems(OutboxKind.directMessage, 'A'), isEmpty);
  });

  group('in a thread', () {
    testWidgets('accepted but never listed: it leaves after a while', (
      tester,
    ) async {
      final env = InstantSend();
      await env.seed();
      env.dms.echoSends = false;
      final vm = env.chat();
      await settle(tester);
      vm.sendInstantly('Swallowed');
      await settle(tester);
      expect(vm.messages.map((m) => m.text), contains('Swallowed'));
      env.now = env.now.add(OutboxRepository.deliveredGrace);
      await tester.pump(OutboxRepository.deliveredGrace);
      await settle(tester);
      expect(vm.messages.map((m) => m.text), isNot(contains('Swallowed')));
      env.dispose();
    });

    testWidgets('arriving late, it shows once and stays', (tester) async {
      final env = InstantSend();
      await env.seed();
      env.dms.echoSends = false;
      final vm = env.chat();
      await settle(tester);
      vm.sendInstantly('Late');
      await settle(tester);
      final id = vm.messages.last.id;
      env.dms.messages['a_u1']!.add(
        ChatMessage(
          id: id,
          authorId: testUser.uid,
          authorName: 'Me',
          text: 'Late',
          createdAt: env.now,
        ),
      );
      env.dms.emit();
      await settle(tester);
      env.now = env.now.add(OutboxRepository.deliveredGrace);
      await tester.pump(OutboxRepository.deliveredGrace);
      expect(vm.messages.where((m) => m.text == 'Late'), hasLength(1));
      env.dispose();
    });

    testWidgets('reopened long after, it still shows until the new list has '
        'had its time', (tester) async {
      final env = InstantSend();
      await env.seed();
      env.dms.echoSends = false;
      final first = env.chat();
      await settle(tester);
      first.sendInstantly('Kept');
      await settle(tester);
      first.dispose();
      env.now = env.now.add(const Duration(hours: 1));
      final again = env.chat();
      await settle(tester);
      expect(again.messages.map((m) => m.text), contains('Kept'));
      env.now = env.now.add(OutboxRepository.deliveredGrace);
      await tester.pump(OutboxRepository.deliveredGrace);
      await settle(tester);
      expect(again.messages.map((m) => m.text), isNot(contains('Kept')));
      env.dispose(first);
    });

    testWidgets('a long spell offline does not drop it at the moment of '
        'reconnecting', (tester) async {
      final env = InstantSend();
      await env.seed();
      env.dms.echoSends = false;
      final vm = env.chat();
      await settle(tester);
      vm.sendInstantly('Held');
      await settle(tester);
      env.goOffline();
      await settle(tester);
      env.now = env.now.add(const Duration(hours: 1));
      await env.goOnline();
      await settle(tester);
      expect(vm.messages.map((m) => m.text), contains('Held'));
      env.now = env.now.add(OutboxRepository.deliveredGrace);
      await tester.pump(OutboxRepository.deliveredGrace);
      await settle(tester);
      expect(vm.messages.map((m) => m.text), isNot(contains('Held')));
      env.dispose();
    });
  });
}
