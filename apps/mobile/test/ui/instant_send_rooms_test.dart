// Team rooms send at once too, with no ticks or read state; meeting chat
// is as it was (the composer waits for the server).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/chat/view_models/chat_room_viewmodel.dart';
import 'package:frisbee_app/ui/chat/view_models/message_thread_viewmodel.dart';
import 'package:frisbee_app/ui/chat/widgets/message_thread_view.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/meetings/view_models/meeting_chat_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:intl/intl.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';
import '../testing/meeting_fakes.dart';

/// The general room of team t1, over a real offline queue.
class Room {
  Room() {
    teams.teams['t1'] = teamWith({
      'o': TeamRole.owner,
      'u1': TeamRole.player,
      'p2': TeamRole.player,
    });
    chats
      ..rooms['general'] = ChatRoom.general()
      ..seedVoice = false
      ..messages['general'] = [
        ChatMessage(
          id: 'm1',
          authorId: 'p2',
          authorName: 'Blake',
          text: 'Practice at 6',
          createdAt: DateTime(2026, 10, 30, 11),
        ),
      ];
    queue = InstantSend();
    chats.outbox = queue.outbox;
    vm = ChatRoomViewModel(
      teamId: 't1',
      roomId: 'general',
      teamRepository: teams,
      chatRepository: chats,
      notificationRepository: FakeNotificationRepository(),
      authRepository: queue.auth,
      filePicker: queue.picker,
      draftRepository: queue.drafts,
      outbox: queue.outbox,
    );
  }

  final teams = FakeTeamRepository();
  final chats = FakeChatRepository();
  late final InstantSend queue;
  late final ChatRoomViewModel vm;

  void dispose() {
    vm.dispose();
    queue.dispose();
  }
}

Result<void> _refused() => const Result.error(
  ApiException('permission_denied', "You can't post in this channel."),
);

Widget _app(MessageThreadViewModel vm) => MaterialApp(
  theme: AppTheme.light,
  home: Scaffold(body: MessageThreadView(viewModel: vm)),
);

void main() {
  Room start() {
    final room = Room();
    addTearDown(room.dispose);
    return room;
  }

  test('a message shows at once, is saved first and goes in order', () async {
    final room = start();
    final gates = <Gate>[];
    var saved = <Object?>[];
    room.chats.onQueuedSend = (job) {
      saved = [for (final j in room.queue.store.saved) j['id']];
      gates.add(Gate());
      return gates.last.future;
    };
    final vm = room.vm;
    await pumpEventQueue();
    vm.replyTo(vm.messages.single);
    vm.sendInstantly('one @everyone');
    vm.sendInstantly('two');

    expect(vm.messages.map((m) => m.text), [
      'Practice at 6',
      'one @everyone',
      'two',
    ]);
    expect(vm.messages[1].replyTo?.text, 'Practice at 6');
    expect(vm.replyingTo, isNull);
    expect(vm.deliveryOf(vm.messages.last), DeliveryState.sending);
    await pumpEventQueue();
    expect(saved, contains(vm.messages[1].id));
    expect(room.chats.queuedSends, [vm.messages[1].id]);
    expect(room.queue.outbox.waitingCount, 0);
    gates[0].complete();
    await pumpEventQueue();
    expect(room.chats.queuedSends, hasLength(2));
    gates[1].complete();
    await pumpEventQueue();
    expect(room.chats.messages['general']!.map((m) => m.text), [
      'Practice at 6',
      'one @everyone',
      'two',
    ]);
    expect(vm.messages, hasLength(3));
    expect(room.queue.outbox.jobs, isEmpty);
  });

  test('a new message waits behind one that is retrying', () async {
    final room = start();
    var fail = true;
    room.chats.onQueuedSend = (_) async => fail
        ? const Result.error(ApiException('internal', 'Oops'))
        : const Result.ok(null);
    final vm = room.vm;
    await pumpEventQueue();
    vm.sendInstantly('first');
    await pumpEventQueue();
    fail = false;
    vm.sendInstantly('second');
    await pumpEventQueue();
    expect(vm.statusFor(vm.messages.last), 'Waiting to send');
    room.queue.now = room.queue.now.add(const Duration(minutes: 1));
    await room.queue.outbox.drain();
    await pumpEventQueue();
    expect(room.chats.messages['general']!.map((m) => m.text).skip(1), [
      'first',
      'second',
    ]);
  });

  test('write access lost or the room gone mid-send ends as a failed '
      'message', () async {
    final room = start();
    final gate = Gate();
    room.chats.onQueuedSend = (_) => gate.future;
    final vm = room.vm;
    await pumpEventQueue();
    vm.sendInstantly('Too late');
    await pumpEventQueue();
    room.chats.rooms.remove('general');
    room.chats.emit();
    gate.complete(_refused());
    await pumpEventQueue();
    expect(vm.canWrite, isFalse);
    final failed = vm.messages.last;
    expect(vm.isFailed(failed), isTrue);
    expect(vm.canDelete(failed), isTrue);
    await vm.deleteMessage.execute(failed);
    expect(room.queue.outbox.jobs, isEmpty);
  });

  test('a blocked word is refused and nothing is queued', () async {
    final room = start();
    await pumpEventQueue();
    expect(room.vm.sendInstantly('you nigger'), isA<Error<void>>());
    expect(room.queue.outbox.jobs, isEmpty);
  });

  test('it survives a restart in the queue of the room', () async {
    final room = start();
    room.chats.onQueuedSend = (_) => Gate().future;
    await pumpEventQueue();
    room.vm.sendInstantly('Kept');
    await pumpEventQueue();
    final job = room.queue.store.saved.single;
    expect(job['kind'], OutboxKind.teamChat.name);
    expect(job['target'], 't1/general');
    expect(job['id'], room.vm.messages.last.id);
  });

  testWidgets('the box stays open while it sends, with a clock then '
      'nothing: never ticks or a read state', (tester) async {
    final room = Room();
    final gate = Gate();
    room.chats.onQueuedSend = (_) => gate.future;
    await tester.pumpWidget(_app(room.vm));
    await settle(tester);
    await tester.enterText(find.byType(TextField), 'On my way');
    await tester.pump();
    tester.testTextInput.log.clear();
    await tester.tap(find.byTooltip('Send'));
    await settle(tester);

    final box = tester.widget<TextField>(find.byType(TextField));
    expect(box.controller!.text, isEmpty);
    expect(box.readOnly, isFalse);
    expect(box.focusNode!.hasFocus, isTrue);
    expect(find.byType(LinearProgressIndicator), findsNothing);
    expect(find.byIcon(Icons.schedule), findsOneWidget);
    // On its own line under the message, and the time by the name is small.
    final sent = tester.getRect(find.text('On my way'));
    final clock = tester.getRect(find.byIcon(Icons.schedule));
    expect(clock.top, greaterThanOrEqualTo(sent.bottom));
    expect(clock.left, closeTo(sent.left, 1));
    expect(
      tester
          .widget<Text>(
            find.textContaining(
              DateFormat.jm().format(DateTime(2026, 10, 30, 11)),
            ),
          )
          .style!
          .fontSize,
      10,
    );

    gate.complete();
    await settle(tester);
    expect(find.text('On my way'), findsOneWidget);
    for (final icon in [Icons.schedule, Icons.check, Icons.done_all]) {
      expect(find.byIcon(icon), findsNothing);
    }
    for (final label in ['Sent', 'Seen', 'Delivered', 'Read']) {
      expect(find.textContaining(label), findsNothing);
      expect(find.bySemanticsLabel(label), findsNothing);
    }
    expect(
      tester.testTextInput.log.map((c) => c.method),
      isNot(
        anyOf(contains('TextInput.clearClient'), contains('TextInput.hide')),
      ),
    );
    room.dispose();
  });

  testWidgets('a failed room message retries from the red !', (tester) async {
    final room = Room();
    var refuse = true;
    room.chats.onQueuedSend = (_) async =>
        refuse ? _refused() : const Result.ok(null);
    await tester.pumpWidget(_app(room.vm));
    await settle(tester);
    room.vm.sendInstantly('Nope');
    await settle(tester);
    expect(find.text('Failed to send'), findsOneWidget);
    refuse = false;
    await tester.tap(find.byIcon(Icons.error));
    await settle(tester);
    expect(find.text('Failed to send'), findsNothing);
    expect(room.chats.messages['general']!.last.text, 'Nope');
    room.dispose();
  });

  testWidgets('a group message has the clock under it while it goes, waits '
      'and fails as before, and fits at 200% text', (tester) async {
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final queue = InstantSend();
    queue.dms.conversations['g-1'] = const Conversation(
      id: 'g-1',
      participants: ['u1', 'jo', 'sam'],
      isGroup: true,
      name: 'Carpool',
      names: {'u1': 'Me', 'jo': 'Jo Park', 'sam': 'Sam Lee'},
    );
    final gate = Gate();
    queue.dms.onQueuedSend = (_) => gate.future;
    final vm = queue.chat('g-1');
    await tester.pumpWidget(threadApp(vm));
    await settle(tester);
    vm.sendInstantly('A${'very' * 30}longword');
    await settle(tester);
    expect(tester.takeException(), isNull);
    final text = tester.getRect(find.textContaining('longword'));
    final clock = find.byIcon(Icons.schedule);
    expect(tester.getRect(clock).top, greaterThanOrEqualTo(text.bottom));
    // Twice the size, with the text.
    expect(tester.widget<Icon>(clock).size, closeTo(24, 0.01));
    expect(find.byIcon(Icons.check), findsNothing);

    gate.complete(_refused());
    await settle(tester);
    expect(clock, findsNothing);
    expect(find.text('Failed to send'), findsOneWidget);
    expect(find.byIcon(Icons.check), findsNothing);
    queue.dispose();
  });

  testWidgets('meeting chat is unchanged: the box waits for the server', (
    tester,
  ) async {
    final meetings = FakeMeetingRepository();
    final auth = FakeAuthRepository(user: testUser);
    final vm = MeetingChatViewModel(
      teamId: 't1',
      meetingId: 'x',
      meetingRepository: meetings,
      canModerate: false,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    expect(vm.sendsInstantly, isFalse);
    expect(vm.instant, isFalse);
    await tester.pumpWidget(_app(vm));
    await settle(tester);
    await tester.enterText(find.byType(TextField), 'Hello');
    await tester.pump();
    await tester.tap(find.byTooltip('Send'));
    await settle(tester);
    expect(meetings.messages['x']!.single.text, 'Hello');
    expect(vm.messages.single.text, 'Hello');
    expect(vm.deliveryOf(vm.messages.single), isNull);
    expect(find.byIcon(Icons.schedule), findsNothing);
    // The time by the name keeps its size here.
    final stamp = DateFormat.jm().format(vm.messages.single.createdAt!);
    expect(tester.widget<Text>(find.textContaining(stamp)).style!.fontSize, 12);
    expect(find.byType(SizeTransition), findsNothing);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      isEmpty,
    );
  });

  testWidgets('meeting chat keeps the progress bar and the read-only box '
      'while sending', (tester) async {
    final gate = Gate();
    final vm = _SlowMeetingChat(gate);
    addTearDown(vm.dispose);
    await tester.pumpWidget(_app(vm));
    await settle(tester);
    await tester.enterText(find.byType(TextField), 'Hello');
    await tester.pump();
    await tester.tap(find.byTooltip('Send'));
    await tester.pump();
    final box = tester.widget<TextField>(find.byType(TextField));
    expect(box.readOnly, isTrue);
    expect(box.controller!.text, 'Hello');
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    gate.complete();
    await settle(tester);
    expect(box.controller!.text, isEmpty);
  });
}

class _SlowMeetingChat extends MeetingChatViewModel {
  _SlowMeetingChat(this.gate)
    : super(
        teamId: 't1',
        meetingId: 'x',
        meetingRepository: FakeMeetingRepository(),
        canModerate: false,
        authRepository: FakeAuthRepository(user: testUser),
        filePicker: FakeFilePickerService(),
      );

  final Gate gate;

  @override
  Future<Result<void>> postMessage(author, text, attachments, {replyTo}) =>
      gate.future;
}
