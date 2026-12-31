import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/draft/message_draft_repository.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/ui/chat/widgets/message_thread_view.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import 'fakes.dart';
import 'outbox_fakes.dart';

/// A store that can't be written to (a full disk).
class BrokenOutboxStore extends MemoryOutboxStore {
  bool broken = false;

  @override
  Future<void> save(List<OutboxJob> jobs) async {
    if (broken) throw Exception('disk full');
    await super.save(jobs);
  }

  @override
  Future<OutboxFile> putFile(String jobId, int index, NewAttachment f) async {
    if (broken) throw Exception('disk full');
    return super.putFile(jobId, index, f);
  }
}

const avery = UserProfile(uid: 'a', name: 'Avery');

/// A direct conversation with Avery over a real offline queue. Make one
/// inside the test (not in setUp), so its futures belong to the test.
class InstantSend {
  InstantSend({
    BrokenOutboxStore? store,
    FakeDirectMessageRepository? dms,
    bool online = true,
  }) : store = store ?? BrokenOutboxStore(),
       dms = dms ?? FakeDirectMessageRepository() {
    serverUp = online;
    connectivity = ConnectivityService(
      networkChanges: network.stream,
      probe: () async => serverUp,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    if (!online) network.add(false);
    outbox = OutboxRepository(
      store: this.store,
      connectivity: connectivity,
      auth: auth,
      now: () => now,
    );
    outbox.queued.listen((j) => notices.add(j.id));
    this.dms.outbox = outbox;
  }

  final BrokenOutboxStore store;
  final FakeDirectMessageRepository dms;
  final auth = FakeAuthRepository(user: testUser);
  final drafts = MessageDraftRepositoryMemory();
  final picker = FakeFilePickerService();
  final network = StreamController<bool>();
  late final ConnectivityService connectivity;
  late final OutboxRepository outbox;
  final notices = <String>[];
  final _views = <DirectChatViewModel>[];
  late bool serverUp;
  DateTime now = DateTime(2026, 10, 30, 12);

  /// Avery follows the user (an ordinary conversation) and has written.
  Future<void> seed({bool accepted = true}) async {
    if (accepted) dms.follows.add(('a', testUser.uid));
    await dms.openConversation(testUser, avery);
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Need a ride?',
    );
  }

  DirectChatViewModel chat([String id = 'a_u1']) {
    final vm = DirectChatViewModel(
      conversationId: id,
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: picker,
      draftRepository: drafts,
      outbox: outbox,
    );
    _views.add(vm);
    return vm;
  }

  void goOffline() {
    serverUp = false;
    network.add(false);
  }

  Future<void> goOnline() async {
    serverUp = true;
    network.add(true);
  }

  void dispose([DirectChatViewModel? alreadyGone]) {
    for (final vm in _views) {
      if (vm != alreadyGone) vm.dispose();
    }
    outbox.dispose();
    connectivity.dispose();
    unawaited(network.close());
  }
}

Widget threadApp(
  DirectChatViewModel vm, {
  bool dark = false,
  bool reduced = false,
}) => MaterialApp(
  theme: dark ? AppTheme.dark : AppTheme.light,
  builder: (context, child) => MediaQuery(
    data: MediaQuery.of(context).copyWith(disableAnimations: reduced),
    child: child!,
  ),
  home: Scaffold(body: MessageThreadView(viewModel: vm)),
);

/// Lets futures and frames run, without waiting out spinners.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

/// A send held until [complete] is called.
class Gate {
  final _done = Completer<Result<void>>();
  Future<Result<void>> get future => _done.future;
  void complete([Result<void> result = const Result.ok(null)]) =>
      _done.complete(result);
}
