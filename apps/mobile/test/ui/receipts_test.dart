// Time and ticks under one-to-one messages: one tick sent, two delivered,
// two blue read; who may see a read; the per-chat switch; groups, which
// have no ticks; and telling the server a message arrived.

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/ui/chat/view_models/message_thread_viewmodel.dart';
import 'package:frisbee_app/ui/chat/view_models/receipts.dart';
import 'package:frisbee_app/ui/chat/widgets/message_meta.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/messages/view_models/delivery_receipts.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:frisbee_app/ui/shell/view_models/shell_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';

/// Before and after the user's test message.
final _before = DateTime(2026, 10, 1);
final _after = DateTime(2026, 12, 1);

void main() {
  late FakeDirectMessageRepository dms;
  late FakeAuthRepository auth;

  setUp(() {
    dms = FakeDirectMessageRepository();
    auth = FakeAuthRepository(user: testUser);
  });

  /// A one-to-one with a message from each side, the user's last.
  Future<void> direct({bool accepted = true, String mine = 'Yes'}) async {
    if (accepted) dms.follows.add(('a', testUser.uid));
    await dms.openConversation(testUser, avery);
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Ride?',
    );
    await dms.sendMessage('a_u1', author: testUser, text: mine);
    // Nothing read yet.
    dms.conversations['a_u1'] = dms.conversations['a_u1']!.copyWith(readAt: {});
  }

  Future<void> carpool() async {
    dms.conversations['g-1'] = const Conversation(
      id: 'g-1',
      participants: ['u1', 'jo', 'sam'],
      isGroup: true,
      name: 'Carpool',
      names: {'u1': 'Me', 'jo': 'Jo Park', 'sam': 'Sam Lee'},
    );
    await dms.sendMessage(
      'g-1',
      author: const AppUser(uid: 'jo', displayName: 'Jo Park'),
      text: 'Who drives?',
    );
    await dms.sendMessage('g-1', author: testUser, text: 'Me');
    dms.conversations['g-1'] = dms.conversations['g-1']!.copyWith(readAt: {});
  }

  DirectChatViewModel chat([String id = 'a_u1']) {
    final vm = DirectChatViewModel(
      conversationId: id,
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    return vm;
  }

  void others(
    String id, {
    Map<String, DateTime> delivered = const {},
    Map<String, DateTime> read = const {},
  }) {
    dms.conversations[id] = dms.conversations[id]!.copyWith(
      deliveredAt: delivered,
      readAt: read,
    );
    dms.emit();
  }

  DeliveryState? mine(DirectChatViewModel vm) =>
      vm.deliveryOf(vm.messages.lastWhere((m) => vm.isMine(m)));

  test('which ticks: a read shows only where receipts apply', () {
    for (final (delivered, read, apply, expected) in [
      (false, false, true, DeliveryState.sent),
      (true, false, true, DeliveryState.delivered),
      (true, true, true, DeliveryState.read),
      (false, true, true, DeliveryState.read),
      (true, true, false, DeliveryState.delivered),
      (false, true, false, DeliveryState.delivered),
      (false, false, false, DeliveryState.sent),
    ]) {
      expect(
        receiptState(delivered: delivered, read: read, receiptsApply: apply),
        expected,
        reason: '$delivered $read $apply',
      );
    }
  });

  group('one-to-one', () {
    test('sent, delivered, then read; no deliveredAt is just sent', () async {
      await direct();
      final vm = chat();
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.sent);
      // Something older than the message counts for nothing.
      others('a_u1', delivered: {'a': _before}, read: {'a': _before});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.sent);
      others('a_u1', delivered: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.delivered);
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
      // The other person's messages have no state.
      expect(vm.deliveryOf(vm.messages.first), isNull);
    });

    test('an older snapshot takes no tick back', () async {
      await direct();
      final vm = chat();
      await pumpEventQueue();
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
      others('a_u1');
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
    });

    test('older messages keep their own ticks', () async {
      await direct();
      await dms.sendMessage('a_u1', author: testUser, text: 'And back?');
      final list = dms.messages['a_u1']!;
      final between = list.last.createdAt!.subtract(const Duration(seconds: 1));
      list[list.length - 2] = ChatMessage(
        id: 'older',
        authorId: testUser.uid,
        authorName: 'Me',
        text: 'Yes',
        createdAt: between.subtract(const Duration(days: 1)),
      );
      final vm = chat();
      others('a_u1', read: {'a': between});
      await pumpEventQueue();
      final ours = vm.messages.where(vm.isMine).toList();
      expect(ours.map(vm.deliveryOf), [DeliveryState.read, DeliveryState.sent]);
    });

    test('turning your own receipts off (Settings) shows delivered, live; '
        'on again shows read', () async {
      await direct();
      final vm = chat();
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
      await dms.setReadReceipts(testUser.uid, on: false);
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.delivered);
      await dms.setReadReceipts(testUser.uid, on: true);
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
    });

    test('off for this chat: never read; other chats unaffected', () async {
      await direct();
      dms.receiptsOff[testUser.uid] = {'a_u1'};
      final vm = chat();
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.delivered);
      dms.receiptsOff[testUser.uid] = {'b_u1'};
      dms.emit();
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.read);
    });

    test("the other person's off looks like not read yet", () async {
      await direct();
      final vm = chat();
      others('a_u1', delivered: {'a': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.delivered);
      expect(vm.receiptFor(vm.messages.last), isNull);
    });

    test('a request not yet accepted never shows read', () async {
      await direct(accepted: false);
      final vm = chat();
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      expect(vm.isPending, isTrue);
      expect(mine(vm), DeliveryState.delivered);
    });

    test('opening marks read through the server, receipts off too, and my '
        'own message never looks unread to me', () async {
      await direct();
      dms.readReceipts[testUser.uid] = false;
      dms.conversations['a_u1'] = dms.conversations['a_u1']!.copyWith(
        lastSenderId: 'a',
      );
      final vm = chat();
      await pumpEventQueue();
      expect(dms.reads, ['a_u1']);
      expect(dms.conversations['a_u1']!.readAt[testUser.uid], isNull);
      expect(vm.conversation!.isUnread(testUser.uid), isFalse);
      // The server no longer stamps readAt for a sender with them off.
      final sent = Conversation(
        id: 'a_u1',
        participants: const ['a', 'u1'],
        lastMessageAt: _after,
        lastSenderId: testUser.uid,
      );
      expect(sent.isUnread(testUser.uid), isFalse);
    });
  });

  group('a group', () {
    test('no ticks, whatever anyone has or set', () async {
      await carpool();
      dms.readReceipts[testUser.uid] = false;
      final vm = chat('g-1');
      await pumpEventQueue();
      expect(vm.showsReceipts, isFalse);
      others('g-1', delivered: {'sam': _after}, read: {'jo': _after});
      await pumpEventQueue();
      expect(mine(vm), DeliveryState.sent);
      expect(vm.receiptSwitchShown, isFalse);
    });
  });

  group('the per-chat switch', () {
    test('saves, and a read held back while turning off goes after', () async {
      await direct();
      final vm = chat();
      await pumpEventQueue();
      expect(vm.receiptSwitchShown, isTrue);
      expect(vm.sendsReceiptsHere, isTrue);
      await vm.setSendReceipts.execute(false);
      await pumpEventQueue();
      expect(dms.receiptsOff[testUser.uid], {'a_u1'});
      expect(vm.sendsReceiptsHere, isFalse);
      await vm.setSendReceipts.execute(true);
      await pumpEventQueue();
      expect(dms.receiptsOff[testUser.uid], isEmpty);
      expect(vm.sendsReceiptsHere, isTrue);
    });

    test('a failed save (or an API without it) goes back, with an '
        'error', () async {
      await direct();
      final vm = chat();
      others('a_u1', read: {'a': _after});
      await pumpEventQueue();
      final gate = Gate();
      dms.onSetReceipts = () => gate.future;
      final saving = vm.setSendReceipts.execute(false);
      // Off at once, and no read shown while it saves.
      expect(vm.sendsReceiptsHere, isFalse);
      expect(mine(vm), DeliveryState.delivered);
      gate.complete(Result.error(Exception('404')));
      await saving;
      await pumpEventQueue();
      expect(vm.sendsReceiptsHere, isTrue);
      expect(mine(vm), DeliveryState.read);
      expect(vm.setSendReceipts.error, isTrue);
    });
  });

  group('telling the server a message arrived', () {
    Conversation incoming(
      String id, {
      required DateTime at,
      String from = 'a',
      DateTime? had,
      String? requestedOf,
    }) => Conversation(
      id: id,
      participants: const ['a', 'u1'],
      lastMessageAt: at,
      lastSenderId: from,
      deliveredAt: {'u1': ?had},
      status: requestedOf == null
          ? ConversationStatus.accepted
          : ConversationStatus.request,
      requestedOf: requestedOf,
    );

    var foreground = true;
    var clock = DateTime(2026, 11);
    DeliveryReceipts reporter() {
      foreground = true;
      return DeliveryReceipts(
        directMessageRepository: dms,
        uid: 'u1',
        inForeground: () => foreground,
        now: () => clock,
      );
    }

    final t1 = DateTime(2026, 10, 1);
    final t2 = DateTime(2026, 10, 2);

    test('once for each newest message from someone else', () async {
      final r = reporter();
      r.update([
        incoming('new', at: t2, had: t1),
        incoming('never', at: t1),
        incoming('had', at: t1, had: t1),
        incoming('mine', at: t2, from: 'u1'),
        incoming('request', at: t2, requestedOf: 'u1'),
        const Conversation(id: 'empty', participants: ['a', 'u1']),
      ]);
      r.update([incoming('new', at: t2, had: t1)]);
      await pumpEventQueue();
      expect(dms.received, ['new', 'never']);
    });

    test('coalesced while one is on its way', () async {
      final gate = Gate();
      dms.onReceived = () => gate.future;
      final r = reporter();
      r.update([incoming('c', at: t1)]);
      r.update([incoming('c', at: t2)]);
      r.update([incoming('c', at: t2.add(const Duration(days: 1)))]);
      await pumpEventQueue();
      expect(dms.received, ['c']);
      dms.onReceived = null;
      gate.complete();
      await pumpEventQueue();
      expect(dms.received, ['c', 'c']);
    });

    test(
      'a failure is silent and tried on a later change, not at once',
      () async {
        dms.onReceived = () async => Result.error(Exception('404'));
        final r = reporter();
        r.update([incoming('c', at: t1)]);
        await pumpEventQueue();
        expect(dms.received, ['c']);
        r.update([incoming('c', at: t1)]);
        await pumpEventQueue();
        expect(dms.received, ['c']);
        clock = clock.add(DeliveryReceipts.retryAfter);
        r.update([incoming('c', at: t1)]);
        await pumpEventQueue();
        expect(dms.received, ['c', 'c']);
      },
    );

    test('only in the foreground; on return it catches up', () async {
      final r = reporter();
      foreground = false;
      r.update([incoming('c', at: t1)]);
      await pumpEventQueue();
      expect(dms.received, isEmpty);
      foreground = true;
      r.report();
      await pumpEventQueue();
      expect(dms.received, ['c']);
    });

    testWidgets('the app frame reports only while in the foreground', (
      tester,
    ) async {
      void go(AppLifecycleState state) =>
          tester.binding.handleAppLifecycleStateChanged(state);
      addTearDown(() => go(AppLifecycleState.resumed));
      for (final s in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
      ]) {
        go(s);
      }
      dms.conversations['a_u1'] = incoming('a_u1', at: t1);
      final shell = ShellViewModel(
        authRepository: auth,
        teamRepository: FakeTeamRepository(),
        directMessageRepository: dms,
        notificationRepository: FakeNotificationRepository(),
      );
      await tester.pump();
      await tester.pump();
      expect(dms.received, isEmpty);
      for (final s in [
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        go(s);
      }
      await tester.pump();
      expect(dms.received, ['a_u1']);
      shell.dispose();
    });

    test('not for groups, which show no ticks', () async {
      reporter().update([
        Conversation(
          id: 'g-1',
          participants: const ['a', 'u1'],
          isGroup: true,
          lastMessageAt: t2,
          lastSenderId: 'a',
        ),
        incoming('one', at: t2),
      ]);
      await pumpEventQueue();
      expect(dms.received, ['one']);
    });

    test('the app frame does it for conversations nobody has open', () async {
      dms.conversations['a_u1'] = incoming('a_u1', at: t1);
      final shell = ShellViewModel(
        authRepository: auth,
        teamRepository: FakeTeamRepository(),
        directMessageRepository: dms,
        notificationRepository: FakeNotificationRepository(),
      );
      addTearDown(shell.dispose);
      await pumpEventQueue();
      expect(dms.received, ['a_u1']);
    });
  });

  group('on screen', () {
    Finder ticks() => find.byIcon(Icons.check);
    Color? tickColor(WidgetTester tester) =>
        tester.widget<Icon>(ticks().first).color;

    for (final dark in [false, true]) {
      testWidgets('one grey tick, two grey, two blue, with labels '
          '(${dark ? 'dark' : 'light'})', (tester) async {
        final semantics = tester.ensureSemantics();
        await direct();
        final vm = chat();
        await tester.pumpWidget(threadApp(vm, dark: dark));
        await settle(tester);
        final c = dark ? AppColors.dark : AppColors.light;
        final grey = c.onAccent.withValues(alpha: onAccentMetaAlpha);
        expect(ticks(), findsOneWidget);
        expect(tickColor(tester), grey);
        expect(find.bySemanticsLabel(RegExp(r'\bSent\b')), findsOneWidget);
        // Both bubbles show their time.
        for (final m in vm.messages) {
          expect(
            find.text(DateFormat.jm().format(m.createdAt!)),
            findsOneWidget,
          );
        }

        others('a_u1', delivered: {'a': _after});
        await settle(tester);
        await settle(tester);
        expect(ticks(), findsNWidgets(2));
        expect(tickColor(tester), grey);
        expect(find.bySemanticsLabel(RegExp(r'\bDelivered\b')), findsOneWidget);

        others('a_u1', read: {'a': _after});
        await settle(tester);
        await settle(tester);
        expect(ticks(), findsNWidgets(2));
        expect(tickColor(tester), c.receiptReadOnAccent);
        expect(find.bySemanticsLabel(RegExp(r'\bRead\b')), findsOneWidget);
        expect(find.textContaining('Seen'), findsNothing);
        semantics.dispose();
      });
    }

    testWidgets('the second tick animates in, but not with reduced '
        'motion', (tester) async {
      await direct();
      for (final reduced in [false, true]) {
        others('a_u1');
        final vm = chat();
        await tester.pumpWidget(threadApp(vm, reduced: reduced));
        await settle(tester);
        others('a_u1', delivered: {'a': _after});
        await tester.pump();
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 40));
        final opacity = tester
            .widget<Opacity>(
              find.ancestor(of: ticks().last, matching: find.byType(Opacity)),
            )
            .opacity;
        expect(opacity, reduced ? 1 : lessThan(1));
        await tester.pumpWidget(const SizedBox());
      }
    });

    test('grey and blue are readable where they sit', () {
      double lum(Color c) {
        double ch(double v) => v <= 0.03928
            ? v / 12.92
            : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
        return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
      }

      double contrast(Color a, Color b) {
        final (x, y) = (lum(a), lum(b));
        return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05);
      }

      for (final c in [AppColors.light, AppColors.dark]) {
        // "Seen by", which is a button, on the page.
        expect(contrast(c.accent, c.background), greaterThanOrEqualTo(4.5));
        final grey = Color.alphaBlend(
          c.onAccent.withValues(alpha: onAccentMetaAlpha),
          c.accent,
        );
        // The time is small text, so 4.5:1; the ticks need 3:1.
        expect(contrast(grey, c.accent), greaterThanOrEqualTo(4.5));
        expect(contrast(c.muted, c.card), greaterThanOrEqualTo(4.5));
        expect(contrast(c.muted, c.background), greaterThanOrEqualTo(4.5));
        expect(
          contrast(c.receiptReadOnAccent, c.accent),
          greaterThanOrEqualTo(3),
        );
        expect(contrast(c.receiptRead, c.card), greaterThanOrEqualTo(3));
        expect(contrast(c.receiptRead, c.background), greaterThanOrEqualTo(3));
      }
    });

    /// The bubble around [text]: the nearest box with a fill.
    Rect bubble(WidgetTester tester, String text) => tester.getRect(
      find
          .ancestor(of: find.text(text), matching: find.byType(DecoratedBox))
          .first,
    );
    Finder metaOf(String text) => find.descendant(
      of: find.ancestor(
        of: find.text(text),
        matching: find.byType(IntrinsicWidth),
      ),
      matching: find.byType(MessageMeta),
    );

    testWidgets('the time and ticks are the bubble\'s bottom line, however '
        'short the message', (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final long = ('long ' * 30).trim();
      await direct(mine: 'Ok');
      await dms.sendMessage('a_u1', author: testUser, text: long);
      final vm = chat();
      others('a_u1', delivered: {'a': _after});
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      expect(tester.takeException(), isNull);
      for (final t in ['Ride?', 'Ok', long]) {
        final text = tester.getRect(find.text(t));
        final meta = tester.getRect(metaOf(t));
        final box = bubble(tester, t);
        expect(meta.top, greaterThanOrEqualTo(text.bottom), reason: t);
        // At the bottom right, inside the padding.
        expect(box.right - meta.right, closeTo(12, 1.5), reason: t);
        expect(box.bottom - meta.bottom, closeTo(10, 1.5), reason: t);
        expect(text.left - box.left, closeTo(12, 1.5), reason: t);
      }
      // A short message makes a narrow bubble, on one line of footer.
      expect(bubble(tester, 'Ok').width, lessThan(130));
      final time = tester.getRect(
        find.descendant(of: metaOf('Ok'), matching: find.byType(Text)),
      );
      final tick = tester.getRect(
        find.descendant(of: metaOf('Ok'), matching: ticks()).first,
      );
      expect(tick.left, greaterThan(time.right));
      expect(tick.center.dy, closeTo(time.center.dy, 1.5));
    });

    testWidgets('a link or right-to-left text keeps them underneath and '
        'inside', (tester) async {
      tester.view.physicalSize = const Size(320, 700);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const texts = [
        'Map https://example.com/a/very/long/path/to/the/fields/north',
        'שלום, נתראה במגרש בשש',
        'Line one\n\nLine three is here',
      ];
      await direct();
      for (final t in texts) {
        await dms.sendMessage('a_u1', author: testUser, text: t);
      }
      final vm = chat();
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      expect(tester.takeException(), isNull);
      for (final t in texts) {
        final text = tester.getRect(find.text(t, findRichText: true));
        final meta = tester.getRect(
          find.descendant(
            of: find.ancestor(
              of: find.text(t, findRichText: true),
              matching: find.byType(IntrinsicWidth),
            ),
            matching: find.byType(MessageMeta),
          ),
        );
        expect(meta.top, greaterThanOrEqualTo(text.bottom), reason: t);
        expect(meta.right, lessThanOrEqualTo(320), reason: t);
      }
    });

    testWidgets('the time and ticks are a third smaller than the message, '
        'and grow with it', (tester) async {
      await direct(mine: 'Ok');
      for (final scale in [1.0, 2.0]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final vm = chat();
        await tester.pumpWidget(threadApp(vm));
        await settle(tester);
        final time = find.descendant(
          of: metaOf('Ok'),
          matching: find.byType(Text),
        );
        final style = tester.widget<Text>(time).style!;
        final message = tester.widget<Text>(find.text('Ok'));
        expect(style.fontSize, 10);
        expect(
          (message.style ?? message.textSpan!.style!).fontSize! * 2 / 3,
          style.fontSize,
        );
        expect(
          tester.widget<Icon>(ticks().first).size,
          closeTo(12 * scale, 0.01),
        );
        await tester.pumpWidget(const SizedBox());
      }
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });

    testWidgets('200% text, long words, emoji, a reply, reactions and a '
        'photo fit', (tester) async {
      tester.view.physicalSize = const Size(320, 700);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await direct(mine: 'A${'very' * 40}longword 🎉🎉🎉');
      final list = dms.messages['a_u1']!;
      list[1] = list[1].withReaction('a', '🎉');
      list.add(
        ChatMessage(
          id: 'm3',
          authorId: testUser.uid,
          authorName: 'Me',
          text: '🥏',
          createdAt: DateTime(2026, 10, 30, 12, 5),
          replyTo: MessageReply.of(list.first),
        ),
      );
      list.add(
        ChatMessage(
          id: 'm4',
          authorId: testUser.uid,
          authorName: 'Me',
          createdAt: DateTime(2026, 10, 30, 12, 6),
          attachments: const [
            ChatAttachment(
              path: 'x',
              name: 'a-very-long-file-name-for-the-drills.pdf',
              contentType: 'application/pdf',
              size: 10,
            ),
          ],
        ),
      );
      final vm = chat();
      others('a_u1', delivered: {'a': _after});
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      expect(tester.takeException(), isNull);
      // The file has them just under it.
      final file = tester.getRect(find.textContaining('drills'));
      expect(
        tester
            .getRect(
              find.widgetWithText(
                MessageMeta,
                DateFormat.jm().format(DateTime(2026, 10, 30, 12, 6)),
              ),
            )
            .top,
        greaterThanOrEqualTo(file.bottom),
      );
    });

    testWidgets('under a file with no text they use the page colours', (
      tester,
    ) async {
      await direct();
      dms.messages['a_u1']!.add(
        ChatMessage(
          id: 'file',
          authorId: testUser.uid,
          authorName: 'Me',
          createdAt: DateTime(2026, 10, 30, 12, 6),
          attachments: const [
            ChatAttachment(
              path: 'x',
              name: 'drills.pdf',
              contentType: 'application/pdf',
              size: 10,
            ),
          ],
        ),
      );
      final vm = chat();
      others('a_u1');
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      const c = AppColors.light;
      final meta = find.widgetWithText(
        MessageMeta,
        DateFormat.jm().format(DateTime(2026, 10, 30, 12, 6)),
      );
      Color? tick() => tester
          .widget<Icon>(
            find.descendant(of: meta, matching: find.byIcon(Icons.check)).first,
          )
          .color;
      expect(tick(), c.muted);
      others('a_u1', read: {'a': _after});
      await settle(tester);
      await settle(tester);
      expect(tick(), c.receiptRead);
    });

    testWidgets('a group has no ticks, and every time is beside its name', (
      tester,
    ) async {
      await carpool();
      final vm = chat('g-1');
      await tester.pumpWidget(threadApp(vm));
      await settle(tester);
      expect(find.byType(MessageMeta), findsNothing);
      expect(ticks(), findsNothing);
      // One time per name, the user's own included.
      final stamps = [
        for (final m in vm.messages) DateFormat.jm().format(m.createdAt!),
      ];
      for (final stamp in stamps) {
        final times = find.textContaining(stamp);
        expect(times, findsNWidgets(stamps.where((x) => x == stamp).length));
        expect(tester.widget<Text>(times.first).style!.fontSize, 10);
      }
      others('g-1', read: {'jo': _after});
      await settle(tester);
      expect(find.text('Seen by 1'), findsOneWidget);
    });
  });

  group('the conversation menu', () {
    Future<void> open(WidgetTester tester, DirectChatViewModel vm) async {
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<DirectMessageRepository>.value(value: dms),
            ChangeNotifierProvider<AuthRepository>.value(value: auth),
            Provider<FilePickerService>.value(value: FakeFilePickerService()),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: DirectChatScreen(viewModel: vm),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Conversation options'));
      await tester.pumpAndSettle();
    }

    Switch toggle(WidgetTester tester) =>
        tester.widget<Switch>(find.byType(Switch));

    testWidgets('turns receipts off and on for this chat', (tester) async {
      final semantics = tester.ensureSemantics();
      await direct();
      final vm = chat();
      await open(tester, vm);
      expect(find.text('Send read receipts'), findsOneWidget);
      expect(find.text('This chat'), findsOneWidget);
      expect(toggle(tester).value, isTrue);
      expect(
        tester.getSemantics(find.text('Send read receipts')),
        isSemantics(hasToggledState: true, isToggled: true),
      );
      await tester.tap(find.text('Send read receipts'));
      await tester.pumpAndSettle();
      expect(dms.receiptsOff[testUser.uid], {'a_u1'});
      await tester.tap(find.byTooltip('Conversation options'));
      await tester.pumpAndSettle();
      expect(toggle(tester).value, isFalse);
      semantics.dispose();
    });

    testWidgets('with the account setting off it is off and disabled', (
      tester,
    ) async {
      await direct();
      dms.readReceipts[testUser.uid] = false;
      await open(tester, chat());
      expect(find.text('Off in Settings'), findsOneWidget);
      expect(toggle(tester).value, isFalse);
      expect(toggle(tester).onChanged, isNull);
      await tester.tap(find.text('Send read receipts'));
      await tester.pumpAndSettle();
      expect(dms.receiptsOff, isEmpty);
    });

    testWidgets('a failed save says so and stays as it was', (tester) async {
      await direct();
      dms.onSetReceipts = () async => Result.error(Exception('404'));
      final vm = chat();
      await open(tester, vm);
      await tester.tap(find.text('Send read receipts'));
      await tester.pumpAndSettle();
      expect(find.textContaining("Couldn't save read receipts"), findsOne);
      expect(vm.sendsReceiptsHere, isTrue);
    });

    testWidgets('not offered before the setting has loaded', (tester) async {
      dms = _SettingNeverLoads();
      await direct();
      await open(tester, chat());
      expect(find.text('Archive'), findsOneWidget);
      expect(find.text('Send read receipts'), findsNothing);
    });

    testWidgets('a group has no switch', (tester) async {
      await carpool();
      await open(tester, chat('g-1'));
      expect(find.text('Members'), findsOneWidget);
      expect(find.text('Send read receipts'), findsNothing);
    });
  });
}

class _SettingNeverLoads extends FakeDirectMessageRepository {
  @override
  Stream<Set<String>> watchReceiptsOff(String uid) =>
      StreamController<Set<String>>().stream;
}
