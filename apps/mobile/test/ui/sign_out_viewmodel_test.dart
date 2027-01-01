import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/ui/outbox/view_models/sign_out_viewmodel.dart';
import 'package:frisbee_app/utils/command.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/outbox_fakes.dart';

void main() {
  late FakeAuthRepository auth;
  late MemoryOutboxStore store;
  late ConnectivityService connectivity;
  late OutboxRepository outbox;
  late SignOutViewModel viewModel;

  setUp(() {
    auth = FakeAuthRepository(user: testUser);
    store = MemoryOutboxStore();
    connectivity = ConnectivityService(
      networkChanges: const Stream.empty(),
      probe: () async => false,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    // No handlers are registered, so what's posted stays queued.
    outbox = OutboxRepository(
      store: store,
      connectivity: connectivity,
      auth: auth,
    );
    viewModel = SignOutViewModel(outbox: outbox);
  });

  tearDown(() {
    outbox.dispose();
    connectivity.dispose();
  });

  Future<void> post(String id, OutboxKind kind) async {
    outbox.post(
      kind: kind,
      id: id,
      target: 't',
      label: 'Item',
      payload: {'text': 'x'},
    );
    await pumpEventQueue();
  }

  test('nothing unsent, or no queue: nothing to ask', () async {
    expect(await viewModel.question(), isNull);
    expect(await SignOutViewModel(outbox: null).question(), isNull);
  });

  test('counts a queue saved by an earlier start', () async {
    await post('a', OutboxKind.directMessage);
    final again = OutboxRepository(
      store: store,
      connectivity: connectivity,
      auth: auth,
    );
    addTearDown(again.dispose);
    final question = await SignOutViewModel(outbox: again).question();
    expect(
      question?.message,
      "You have 1 unsent message. It'll be deleted from this device.",
    );
  });

  test('messages only, then items when other kinds are there', () async {
    await post('a', OutboxKind.directMessage);
    await post('b', OutboxKind.teamChat);
    var question = (await viewModel.question())!;
    expect(question.title, 'Sign out and delete unsent messages?');
    expect(
      question.message,
      "You have 2 unsent messages. They'll be deleted from this device.",
    );

    await post('c', OutboxKind.comment);
    question = (await viewModel.question())!;
    expect(question.title, 'Sign out and delete unsent items?');
    expect(
      question.message,
      "You have 3 unsent items. They'll be deleted from this device.",
    );
  });

  test('one that is not a message is "1 unsent item"', () async {
    await post('a', OutboxKind.userPost);
    final question = (await viewModel.question())!;
    expect(question.title, 'Sign out and delete unsent items?');
    expect(
      question.message,
      "You have 1 unsent item. It'll be deleted from this device.",
    );
  });

  test('signs out, then deletes', () async {
    await post('a', OutboxKind.directMessage);
    final command = Command0<void>(auth.signOut);
    expect(await viewModel.signOutAndDelete(command), isTrue);
    expect(auth.currentUser, isNull);
    expect(store.saved, isEmpty);
  });

  test('a failed sign-out answers false and keeps them', () async {
    await post('a', OutboxKind.directMessage);
    auth.nextError = Exception('boom');
    final command = Command0<void>(auth.signOut);
    expect(await viewModel.signOutAndDelete(command), isFalse);
    expect(auth.currentUser, isNotNull);
    expect(store.saved, hasLength(1));
  });

  test('the screen closing while it signs out still deletes', () async {
    await post('a', OutboxKind.directMessage);
    final leaving = Completer<void>();
    late final Command0<void> command;
    command = Command0<void>(() async {
      await auth.signOut();
      // The router redirects and the screen's view model goes.
      command.dispose();
      await leaving.future;
      return const Result.ok(null);
    });
    final done = viewModel.signOutAndDelete(command);
    leaving.complete();
    expect(await done, isTrue);
    expect(store.saved, isEmpty);
  });
}
