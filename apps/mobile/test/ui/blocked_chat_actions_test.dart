// In a direct chat with someone blocked, the server refuses replies and
// reactions: neither is offered by long press, double-tap or a swipe.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/moderation/moderation_repository.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/moderation.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';
import '../testing/moderation_fakes.dart';

void main() {
  Future<FakeModerationRepository> open(
    WidgetTester tester, {
    ConversationStatus status = ConversationStatus.accepted,
  }) async {
    final dms = FakeDirectMessageRepository();
    final auth = FakeAuthRepository(user: testUser);
    final moderation = FakeModerationRepository();
    dms.conversations['c-1'] = Conversation(
      id: 'c-1',
      participants: [testUser.uid, 'jo'],
      names: {testUser.uid: 'Me', 'jo': 'Jo Park'},
    );
    await dms.sendMessage(
      'c-1',
      author: const AppUser(uid: 'jo', displayName: 'Jo Park'),
      text: 'Who drives?',
    );
    if (status != ConversationStatus.accepted) {
      dms.conversations['c-1'] = Conversation(
        id: 'c-1',
        participants: [testUser.uid, 'jo'],
        names: {testUser.uid: 'Me', 'jo': 'Jo Park'},
        status: status,
        requestedOf: testUser.uid,
      );
    }
    final vm = DirectChatViewModel(
      conversationId: 'c-1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<DirectMessageRepository>.value(value: dms),
          ChangeNotifierProvider<AuthRepository>.value(value: auth),
          ChangeNotifierProvider<ModerationRepository>.value(value: moderation),
          Provider<FilePickerService>.value(value: FakeFilePickerService()),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await settle(tester);
    return moderation;
  }

  // The long-press sheet's label also reads the emoji itself.
  Finder react() =>
      find.bySemanticsLabel(RegExp('^React ${quickReactions.first}'));

  Future<void> doubleTap(WidgetTester tester) async {
    await tester.tap(find.text('Who drives?'));
    await tester.pump(const Duration(milliseconds: 60));
    await tester.tap(find.text('Who drives?'));
    await tester.pumpAndSettle();
  }

  testWidgets('reactions and reply are offered in an open chat', (
    tester,
  ) async {
    await open(tester);
    await doubleTap(tester);
    expect(react(), findsOneWidget);
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();
    await tester.longPress(find.text('Who drives?'));
    await tester.pumpAndSettle();
    expect(react(), findsOneWidget);
    expect(find.text('Reply'), findsOneWidget);
  });

  for (final status in [
    ConversationStatus.request,
    ConversationStatus.declined,
  ]) {
    testWidgets('no reactions on a message request (${status.name})', (
      tester,
    ) async {
      await open(tester, status: status);
      await doubleTap(tester);
      expect(react(), findsNothing);
      await tester.longPress(find.text('Who drives?'));
      await tester.pumpAndSettle();
      expect(react(), findsNothing);
      expect(find.textContaining('Copy'), findsOneWidget);
    });
  }

  testWidgets('and not once either has blocked the other', (tester) async {
    final moderation = await open(tester);
    moderation.current = const BlockList(hidden: {'jo'});
    await tester.pumpAndSettle();
    expect(find.text("You can't message Jo Park."), findsOneWidget);
    await doubleTap(tester);
    expect(react(), findsNothing);
    await tester.longPress(find.text('Who drives?'));
    await tester.pumpAndSettle();
    expect(react(), findsNothing);
    expect(find.text('Reply'), findsNothing);
    expect(find.textContaining('Copy'), findsOneWidget);
  });
}
