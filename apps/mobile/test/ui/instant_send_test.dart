// Instant send in direct and group conversations: the composer clears and
// the message shows at Send, the offline queue sends it in order, and
// nothing is lost or posted twice.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/domain/models/word_filter.dart';
import 'package:frisbee_app/ui/chat/view_models/message_thread_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';

Result<void> _refused() => const Result.error(
  ApiException('permission_denied', "You can't message them."),
);

Result<void> _serverError() =>
    const Result.error(ApiException('internal', 'Something went wrong.'));

/// A 1x1 PNG.
final _png = Uint8List.fromList(const [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, //
  0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84,
  120, 156, 99, 248, 207, 192, 240, 31, 0, 5, 0, 1, 255, 137, 153, 61, 29,
  0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

List<String> _texts(MessageThreadViewModel vm) =>
    vm.messages.map((m) => m.text).toList();

void main() {
  group('the queue behind the composer', () {
    late InstantSend env;

    Future<void> start({bool online = true}) async {
      env = InstantSend(online: online);
      addTearDown(env.dispose);
      await env.seed();
    }

    test('Send shows the message and clears the reply, the draft and typing '
        'before the server answers; it is on the device first', () async {
      await start();
      final gate = Gate();
      var savedAtSend = <Object?>[];
      env.dms.onQueuedSend = (job) {
        savedAtSend = [for (final j in env.store.saved) j['id']];
        return gate.future;
      };
      final vm = env.chat();
      await pumpEventQueue();
      vm
        ..composerChanged('Yes please')
        ..replyTo(vm.messages.single);

      expect(vm.sendInstantly('Yes please'), isA<Ok<void>>());

      // Synchronously, before anything has been awaited.
      expect(_texts(vm), ['Need a ride?', 'Yes please']);
      final pending = vm.messages.last;
      expect(pending.replyTo?.text, 'Need a ride?');
      expect(vm.replyingTo, isNull);
      expect(vm.draft, isEmpty);
      expect(vm.deliveryOf(pending), DeliveryState.sending);
      expect(vm.statusFor(pending), isNull);
      expect(env.outbox.waitingCount, 0);

      await pumpEventQueue();
      expect(savedAtSend, [pending.id]);
      expect(env.outbox.waitingCount, 0);
      expect(env.notices, isEmpty);
      expect(env.dms.typingSent.last, (testUser.uid, false));

      gate.complete();
      await pumpEventQueue();
      expect(_texts(vm), ['Need a ride?', 'Yes please']);
      expect(vm.messages.last.id, pending.id);
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sent);
      expect(env.outbox.jobs, isEmpty);
      expect(env.store.saved, isEmpty);
    });

    test("nothing can be done to a message that isn't on the server", () async {
      await start();
      env.dms.onQueuedSend = (_) => Gate().future;
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('Held');
      final pending = vm.messages.last;
      expect(vm.isOnServer(pending), isFalse);
      expect(vm.canDelete(pending), isFalse);
      vm.replyTo(pending);
      expect(vm.replyingTo, isNull);
      await vm.react.execute((pending, '❤️'));
      expect(vm.react.error, isFalse);
      expect(vm.messages.last.reactions, isEmpty);
    });

    test('five quick messages all go, in order, one at a time', () async {
      await start();
      final gates = <Gate>[];
      final asked = <String>[];
      var running = 0;
      var most = 0;
      env.dms.onQueuedSend = (job) async {
        asked.add(job.preview);
        most = ++running > most ? running : most;
        final gate = Gate();
        gates.add(gate);
        final r = await gate.future;
        running--;
        return r;
      };
      final vm = env.chat();
      await pumpEventQueue();
      const five = ['one', 'two', 'three', 'four', 'five'];
      for (final text in five) {
        vm.sendInstantly(text);
      }
      expect(_texts(vm), ['Need a ride?', ...five]);
      for (var i = 0; i < 5; i++) {
        await pumpEventQueue();
        expect(asked, five.take(i + 1));
        gates[i].complete();
      }
      await pumpEventQueue();
      expect(most, 1);
      expect(env.dms.messages['a_u1']!.map((m) => m.text), [
        'Need a ride?',
        ...five,
      ]);
      expect(_texts(vm), ['Need a ride?', ...five]);
    });

    test('a new message waits behind one that is retrying', () async {
      await start();
      var fail = true;
      final asked = <String>[];
      env.dms.onQueuedSend = (job) async {
        asked.add(job.preview);
        return fail ? _serverError() : const Result.ok(null);
      };
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('first');
      await pumpEventQueue();
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.waiting);
      expect(vm.statusFor(vm.messages.last), 'Waiting to send');
      expect(env.outbox.waitingCount, 1);
      expect(env.notices, hasLength(1));

      fail = false;
      vm.sendInstantly('second');
      await pumpEventQueue();
      // Not tried ahead of the first, though the app is online.
      expect(asked, ['first']);
      expect(vm.statusFor(vm.messages.last), 'Waiting to send');
      expect(env.outbox.waitingCount, 2);

      env.now = env.now.add(const Duration(minutes: 1));
      await env.outbox.drain();
      await pumpEventQueue();
      expect(asked, ['first', 'first', 'second']);
      expect(env.dms.messages['a_u1']!.map((m) => m.text), [
        'Need a ride?',
        'first',
        'second',
      ]);
      expect(env.outbox.waitingCount, 0);
    });

    test("a shared post sent elsewhere can't overtake a waiting "
        'message', () async {
      await start();
      env.dms.onQueuedSend = (_) async => _serverError();
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('first');
      await pumpEventQueue();
      var direct = false;
      final result = await env.outbox.submit(
        kind: OutboxKind.directMessage,
        id: 'shared',
        target: 'a_u1',
        label: 'Message',
        payload: {'text': 'second'},
        sendNow: () async {
          direct = true;
          return const Result.ok(null);
        },
      );
      expect(result, isA<Ok<void>>());
      expect(direct, isFalse);
      expect(env.outbox.jobs.map((j) => j.preview), ['first', 'second']);
    });

    test('offline it waits, with the usual notice; back online it '
        'goes', () async {
      await start(online: false);
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('Later');
      await pumpEventQueue();
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.waiting);
      expect(vm.statusFor(vm.messages.last), 'Waiting to send');
      expect(env.outbox.waitingCount, 1);
      expect(env.notices, hasLength(1));
      expect(env.dms.queuedSends, isEmpty);

      await env.goOnline();
      await pumpEventQueue();
      expect(env.dms.queuedSends, hasLength(1));
      expect(_texts(vm), ['Need a ride?', 'Later']);
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sent);
    });

    testWidgets('no answer in 15 seconds: it waits and goes again by '
        'itself under the same id', (tester) async {
      final env = InstantSend();
      await env.seed();
      var hang = true;
      env.dms.onQueuedSend = (_) async {
        if (hang) return Gate().future;
        return const Result.ok(null);
      };
      final vm = env.chat();
      await settle(tester);
      vm.sendInstantly('Slow');
      await settle(tester);
      env.serverUp = false;
      await tester.pump(const Duration(seconds: 14));
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sending);
      await tester.pump(const Duration(seconds: 2));
      await settle(tester);
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.waiting);

      hang = false;
      await env.goOnline();
      await env.connectivity.check();
      await settle(tester);
      expect(env.dms.queuedSends.toSet(), hasLength(1));
      expect(env.dms.queuedSends, hasLength(2));
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sent);
      env.dispose();
    });

    test('a refused message is kept as failed, to retry or delete', () async {
      await start();
      var refuse = true;
      env.dms.onQueuedSend = (_) async =>
          refuse ? _refused() : const Result.ok(null);
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('No');
      await pumpEventQueue();
      final failed = vm.messages.last;
      expect(vm.deliveryOf(failed), DeliveryState.failed);
      expect(vm.statusFor(failed), 'Failed to send');
      expect(vm.isFailed(failed), isTrue);
      expect(vm.canDelete(failed), isTrue);
      expect(env.store.saved.single['state'], 'failed');
      // It doesn't hold the next one back.
      refuse = false;
      vm.sendInstantly('Next');
      await pumpEventQueue();
      expect(env.dms.messages['a_u1']!.map((m) => m.text), [
        'Need a ride?',
        'Next',
      ]);

      await vm.retry(vm.messages.firstWhere((m) => m.id == failed.id));
      await pumpEventQueue();
      expect(env.dms.messages['a_u1']!.map((m) => m.id), contains(failed.id));
      expect(env.outbox.jobs, isEmpty);
    });

    test('deleting a failed message only drops it from the queue', () async {
      await start();
      env.dms.onQueuedSend = (_) async => _refused();
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('No');
      await pumpEventQueue();
      await vm.deleteMessage.execute(vm.messages.last);
      await pumpEventQueue();
      expect(vm.deleteMessage.error, isFalse);
      expect(_texts(vm), ['Need a ride?']);
      expect(env.outbox.jobs, isEmpty);
      expect(env.store.saved, isEmpty);
    });

    test('a blocked word is refused before anything clears', () async {
      await start();
      final vm = env.chat();
      await pumpEventQueue();
      vm
        ..composerChanged('you nigger')
        ..replyTo(vm.messages.single);
      final result = vm.sendInstantly('you nigger');
      expect(
        result,
        isA<Error<void>>().having(
          (e) => e.error,
          'error',
          isA<BlockedWordsException>(),
        ),
      );
      expect(vm.replyingTo, isNotNull);
      expect(vm.draft, 'you nigger');
      expect(_texts(vm), ['Need a ride?']);
      expect(env.outbox.jobs, isEmpty);
    });

    test('in the thread and in the queue at once, it shows once', () async {
      await start();
      final gate = Gate();
      env.dms.onQueuedSend = (_) => gate.future;
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('Once');
      await pumpEventQueue();
      final id = vm.messages.last.id;
      // The server's copy arrives before the POST answers.
      env.dms.messages['a_u1']!.add(
        ChatMessage(
          id: id,
          authorId: testUser.uid,
          authorName: 'Me',
          text: 'Once',
          createdAt: env.now.add(const Duration(minutes: 1)),
        ),
      );
      env.dms.emit();
      await pumpEventQueue();
      expect(vm.messages.where((m) => m.id == id), hasLength(1));
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sent);
      expect(env.outbox.waitingCount, 0);
      gate.complete();
      await pumpEventQueue();
      expect(_texts(vm), ['Need a ride?', 'Once']);
    });

    test('accepted but not yet arrived: the row stays, also after leaving '
        'and coming back', () async {
      await start();
      env.dms.echoSends = false;
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('Echo');
      await pumpEventQueue();
      expect(env.outbox.jobs, isEmpty);
      expect(_texts(vm), ['Need a ride?', 'Echo']);
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sending);
      expect(env.outbox.waitingCount, 0);
      final again = env.chat();
      await pumpEventQueue();
      expect(_texts(again), ['Need a ride?', 'Echo']);
    });

    test('closed mid-send: it goes out after a restart under the same '
        'id', () async {
      final store = BrokenOutboxStore();
      final first = InstantSend(store: store);
      await first.seed();
      first.dms.onQueuedSend = (_) => Gate().future;
      final vm = first.chat();
      await pumpEventQueue();
      vm.sendInstantly('Survives');
      await pumpEventQueue();
      final id = vm.messages.last.id;
      first.dispose();

      final second = InstantSend(store: store, dms: first.dms);
      addTearDown(second.dispose);
      first.dms.onQueuedSend = null;
      await pumpEventQueue();
      expect(first.dms.queuedSends, [id, id]);
      expect(
        first.dms.messages['a_u1']!.where((m) => m.id == id),
        hasLength(1),
      );
    });

    test('a restart after it got there, or a 409, counts as sent', () async {
      final store = BrokenOutboxStore();
      final first = InstantSend(store: store);
      await first.seed();
      first.dms.onQueuedSend = (_) async =>
          const Result.error(ApiException('already_exists', 'Exists'));
      final vm = first.chat();
      await pumpEventQueue();
      vm.sendInstantly('Twice?');
      await pumpEventQueue();
      expect(first.outbox.jobs, isEmpty);
      expect(vm.isFailed(vm.messages.last), isFalse);
      first.dispose();
    });

    test('leaving mid-send redraws nothing and the message still '
        'goes', () async {
      final env = InstantSend();
      await env.seed();
      final gate = Gate();
      env.dms.onQueuedSend = (_) => gate.future;
      final vm = env.chat();
      await pumpEventQueue();
      vm.sendInstantly('Bye');
      await pumpEventQueue();
      vm.dispose();
      gate.complete();
      await pumpEventQueue();
      expect(env.dms.messages['a_u1']!.last.text, 'Bye');
      env.dispose(vm);
    });

    test("if it can't be saved on the device it is still sent, and a "
        'refusal is still kept', () async {
      await start();
      env.store.broken = true;
      final vm = env.chat();
      await pumpEventQueue();
      expect(vm.sendInstantly('Full disk'), isA<Ok<void>>());
      await pumpEventQueue();
      expect(env.dms.messages['a_u1']!.last.text, 'Full disk');

      env.dms.onQueuedSend = (_) async => _refused();
      vm.sendInstantly('Refused');
      await pumpEventQueue();
      expect(vm.messages.last.text, 'Refused');
      expect(vm.isFailed(vm.messages.last), isTrue);
    });

    test('a photo shows from the device while it uploads, and is not '
        'downloaded back', () async {
      await start();
      final gate = Gate();
      env.dms.onQueuedSend = (_) => gate.future;
      env.picker.next = [
        PickedFile(name: 'disc.png', size: _png.length, read: () async => _png),
      ];
      final vm = env.chat();
      await pumpEventQueue();
      await vm.pickFiles.execute(true);
      vm.sendInstantly('');
      expect(vm.drafts, isEmpty);
      final pending = vm.messages.last;
      expect(pending.attachments.single.name, 'disc.png');
      expect(pending.attachments.single.isImage, isTrue);
      final shown = await vm.attachmentData(pending.attachments.single);
      expect((shown as Ok<Uint8List>).value, _png);

      await pumpEventQueue();
      gate.complete();
      await pumpEventQueue();
      final real = vm.messages.last;
      expect(real.id, pending.id);
      // The fake's downloads always fail, so this came from the device.
      final after = await vm.attachmentData(real.attachments.single);
      expect((after as Ok<Uint8List>).value, _png);
    });

    test('a file waiting after a restart is read from the device', () async {
      final store = BrokenOutboxStore();
      final first = InstantSend(store: store, online: false);
      await first.seed();
      first.picker.next = [
        PickedFile(name: 'disc.png', size: _png.length, read: () async => _png),
      ];
      final vm = first.chat();
      await pumpEventQueue();
      await vm.pickFiles.execute(true);
      vm.sendInstantly('');
      await pumpEventQueue();
      first.dispose();

      final second = InstantSend(store: store, dms: first.dms, online: false);
      addTearDown(second.dispose);
      final again = second.chat();
      await pumpEventQueue();
      final a = again.messages.last.attachments.single;
      final data = await again.attachmentData(a);
      expect((data as Ok<Uint8List>).value, _png);
    });

    test('offline with the queue full, Send refuses and keeps '
        'everything', () async {
      await start(online: false);
      final vm = env.chat();
      await pumpEventQueue();
      for (var i = 0; i < OutboxLimits.maxItems; i++) {
        vm.sendInstantly('$i');
      }
      vm.composerChanged('one more');
      final result = vm.sendInstantly('one more');
      expect(result, isA<Error<void>>());
      expect(vm.draft, 'one more');
      expect(env.outbox.jobs, hasLength(OutboxLimits.maxItems));
      await pumpEventQueue();
    });
  });

  group('on screen', () {
    Finder send() => find.byTooltip('Send');
    TextField box(WidgetTester tester) =>
        tester.widget<TextField>(find.byType(TextField));

    testWidgets('Send keeps the keyboard and the text input connection, and '
        'what is typed next survives the send finishing', (tester) async {
      final env = InstantSend();
      await env.seed();
      final gate = Gate();
      env.dms.onQueuedSend = (_) => gate.future;
      final vm = env.chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      await tester.tap(find.byType(TextField));
      await tester.enterText(find.byType(TextField), 'On my way');
      await tester.pump();
      tester.testTextInput.log.clear();

      await tester.tap(send());
      await tester.pump();
      // The row has no height in the very first frame of its slide.
      await tester.pump(const Duration(milliseconds: 100));

      expect(box(tester).controller!.text, isEmpty);
      expect(box(tester).readOnly, isFalse);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      expect(find.text('On my way'), findsOneWidget);
      expect(box(tester).focusNode!.hasFocus, isTrue);
      expect(tester.testTextInput.hasAnyClients, isTrue);
      expect(tester.testTextInput.isVisible, isTrue);

      await tester.enterText(find.byType(TextField), 'See you');
      gate.complete();
      await settle(tester);
      expect(box(tester).controller!.text, 'See you');
      expect(
        tester.testTextInput.log.map((c) => c.method),
        isNot(
          anyOf(contains('TextInput.clearClient'), contains('TextInput.hide')),
        ),
      );
      env.dispose();
    });

    testWidgets('Enter sends too', (tester) async {
      final env = InstantSend();
      await env.seed();
      final vm = env.chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      await tester.enterText(find.byType(TextField), 'By key');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await settle(tester);
      expect(env.dms.messages['a_u1']!.last.text, 'By key');
      expect(box(tester).controller!.text, isEmpty);
      env.dispose();
    });

    testWidgets('a blocked word stays in the box with the error', (
      tester,
    ) async {
      final env = InstantSend();
      await env.seed();
      final vm = env.chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      await tester.enterText(find.byType(TextField), 'you nigger');
      await tester.pump();
      await tester.tap(send());
      await settle(tester);
      expect(box(tester).controller!.text, 'you nigger');
      expect(find.text(blockedWordsMessage), findsOneWidget);
      expect(env.outbox.jobs, isEmpty);
      env.dispose();
    });

    testWidgets('a failed message has a red ! that retries, and can be '
        'deleted from its menu', (tester) async {
      final semantics = tester.ensureSemantics();
      final env = InstantSend();
      await env.seed();
      var refuse = true;
      env.dms.onQueuedSend = (_) async =>
          refuse ? _refused() : const Result.ok(null);
      final vm = env.chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      vm.sendInstantly('Nope');
      await settle(tester);

      final error = Theme.of(
        tester.element(find.text('Nope')),
      ).colorScheme.error;
      expect(
        tester.widget<Text>(find.text('Failed to send')).style?.color,
        error,
      );
      expect(tester.widget<Icon>(find.byIcon(Icons.error)).color, error);
      final retry = find.bySemanticsLabel('Failed to send. Try again');
      expect(retry, findsOneWidget);
      final size = tester.getSize(
        find.ancestor(
          of: find.byIcon(Icons.error),
          matching: find.byType(InkResponse),
        ),
      );
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));

      refuse = false;
      await tester.tap(find.byIcon(Icons.error));
      await settle(tester);
      expect(env.dms.messages['a_u1']!.last.text, 'Nope');
      expect(find.byIcon(Icons.error), findsNothing);

      refuse = true;
      vm.sendInstantly('Again');
      await settle(tester);
      await tester.longPress(find.text('Again'));
      await tester.pumpAndSettle();
      expect(find.text('Reply'), findsNothing);
      await tester.tap(find.text('Delete message'));
      await tester.pumpAndSettle();
      expect(find.text('Again'), findsNothing);
      // Past the Undo snack bar, the delete goes through.
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
      expect(env.outbox.jobs, isEmpty);
      semantics.dispose();
      env.dispose();
    });

    testWidgets('an uploading photo shows at once with a spinner', (
      tester,
    ) async {
      final env = InstantSend();
      await env.seed();
      final gate = Gate();
      env.dms.onQueuedSend = (_) => gate.future;
      env.picker.next = [
        PickedFile(name: 'disc.png', size: _png.length, read: () async => _png),
      ];
      final vm = env.chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      // Reading a picked file is real work.
      await tester.runAsync(() => vm.pickFiles.execute(true));
      await tester.pump();
      await tester.tap(send());
      await settle(tester);
      expect(find.byType(Image), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      gate.complete();
      await settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.byType(Image), findsOneWidget);
      env.dispose();
    });

    testWidgets('a new message slides up, except with reduced motion', (
      tester,
    ) async {
      for (final reduced in [false, true]) {
        final env = InstantSend();
        await env.seed();
        final vm = env.chat();
        await tester.pumpWidget(threadApp(vm, reduced: reduced));
        await settle(tester);
        vm.sendInstantly('Slide');
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 30));
        final factor = tester
            .widget<SizeTransition>(
              find.ancestor(
                of: find.text('Slide'),
                matching: find.byType(SizeTransition),
              ),
            )
            .sizeFactor
            .value;
        expect(factor, reduced ? 1 : lessThan(1));
        await settle(tester);
        await tester.pumpWidget(const SizedBox());
        env.dispose();
      }
    });
  });
}
