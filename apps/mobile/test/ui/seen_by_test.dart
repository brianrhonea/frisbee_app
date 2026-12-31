// Groups: "Seen by" under the user's newest message, and the card it opens
// listing who has.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/moderation/moderation_repository.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/moderation.dart';
import 'package:frisbee_app/ui/chat/widgets/seen_by_sheet.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/user_avatar.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';
import '../testing/moderation_fakes.dart';

final _after = DateTime(2030);

void main() {
  late FakeDirectMessageRepository dms;
  late FakeAuthRepository auth;
  late FakeModerationRepository moderation;

  setUp(() {
    dms = FakeDirectMessageRepository();
    auth = FakeAuthRepository(user: testUser);
    moderation = FakeModerationRepository();
  });

  /// A group of the user and [others], the user's message newest and
  /// nothing read.
  Future<void> carpool([
    Map<String, String> others = const {'jo': 'Jo Park', 'sam': 'Sam Lee'},
  ]) async {
    dms.conversations['g-1'] = Conversation(
      id: 'g-1',
      participants: [testUser.uid, ...others.keys],
      isGroup: true,
      name: 'Carpool',
      names: {testUser.uid: 'Me', ...others},
    );
    await dms.sendMessage(
      'g-1',
      author: const AppUser(uid: 'jo', displayName: 'Jo Park'),
      text: 'Who drives?',
    );
    await dms.sendMessage('g-1', author: testUser, text: 'I can');
    dms.conversations['g-1'] = dms.conversations['g-1']!.copyWith(readAt: {});
  }

  void read(List<String> uids) {
    dms.conversations['g-1'] = dms.conversations['g-1']!.copyWith(
      readAt: {for (final u in uids) u: _after},
    );
    dms.emit();
  }

  Future<DirectChatViewModel> open(
    WidgetTester tester, {
    bool dark = false,
  }) async {
    final vm = DirectChatViewModel(
      conversationId: 'g-1',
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
          theme: dark ? AppTheme.dark : AppTheme.light,
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await settle(tester);
    return vm;
  }

  Finder sheet() => find.byType(SeenBySheet);
  Finder inSheet(String text) =>
      find.descendant(of: sheet(), matching: find.text(text));

  Future<void> tap(WidgetTester tester, String label) async {
    await tester.tap(find.widgetWithText(SeenByButton, label));
    await tester.pumpAndSettle();
  }

  testWidgets('nothing until someone has seen it', (tester) async {
    await carpool();
    await open(tester);
    expect(find.byType(SeenByButton), findsNothing);
    expect(find.textContaining('Seen'), findsNothing);
  });

  for (final dark in [false, true]) {
    testWidgets('a 48 px button opens who has seen it, and follows along '
        '(${dark ? 'dark' : 'light'})', (tester) async {
      final semantics = tester.ensureSemantics();
      await carpool();
      await open(tester, dark: dark);
      read(['jo']);
      await settle(tester);
      final button = find.byType(SeenByButton);
      expect(tester.getSize(button).height, greaterThanOrEqualTo(48));
      expect(tester.getSize(button).width, greaterThanOrEqualTo(48));
      expect(
        tester.getSemantics(find.text('Seen by 1')),
        isSemantics(isButton: true, hasTapAction: true, label: 'Seen by 1'),
      );
      await tap(tester, 'Seen by 1');
      expect(inSheet('Seen by 1'), findsOneWidget);
      expect(inSheet('Jo Park'), findsOneWidget);
      expect(inSheet('Sam Lee'), findsNothing);
      expect(
        find.descendant(of: sheet(), matching: find.byType(UserAvatar)),
        findsOneWidget,
      );

      read(['jo', 'sam']);
      await tester.pumpAndSettle();
      expect(inSheet('Seen by everyone'), findsOneWidget);
      expect(inSheet('Jo Park'), findsOneWidget);
      expect(inSheet('Sam Lee'), findsOneWidget);
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });
  }

  testWidgets('someone who left or is not a member is not listed', (
    tester,
  ) async {
    await carpool();
    await open(tester);
    read(['jo', 'gone']);
    await settle(tester);
    await tap(tester, 'Seen by 1');
    expect(
      find.descendant(of: sheet(), matching: find.byType(ListTile)),
      findsOneWidget,
    );
  });

  testWidgets('a blocked member is neither listed nor counted', (tester) async {
    moderation = FakeModerationRepository(
      blocks: const BlockList(hidden: {'sam'}),
    );
    await carpool({'jo': 'Jo Park', 'sam': 'Sam Lee', 'ky': 'Ky Ono'});
    await open(tester);
    read(['sam']);
    await settle(tester);
    expect(find.byType(SeenByButton), findsNothing);
    read(['jo', 'sam']);
    await settle(tester);
    await tap(tester, 'Seen by 1');
    expect(inSheet('Jo Park'), findsOneWidget);
    expect(inSheet('Sam Lee'), findsNothing);
    // Everyone who's shown.
    read(['jo', 'ky']);
    await tester.pumpAndSettle();
    expect(inSheet('Seen by everyone'), findsOneWidget);
    // Blocked while it's open: gone at once.
    moderation.current = const BlockList(hidden: {'sam', 'ky'});
    await tester.pumpAndSettle();
    expect(inSheet('Ky Ono'), findsNothing);
    expect(inSheet('Jo Park'), findsOneWidget);
  });

  testWidgets('a newer message leaves the open card up, and its sender '
      'has seen yours', (tester) async {
    await carpool({'jo': 'Jo Park', 'sam': 'Sam Lee', 'ky': 'Ky Ono'});
    await open(tester);
    read(['jo']);
    await settle(tester);
    await tap(tester, 'Seen by 1');
    await dms.sendMessage(
      'g-1',
      author: const AppUser(uid: 'sam', displayName: 'Sam Lee'),
      text: 'Great',
    );
    dms.emit();
    await tester.pumpAndSettle();
    expect(inSheet('Seen by 2'), findsOneWidget);
    expect(inSheet('Jo Park'), findsOneWidget);
    expect(inSheet('Sam Lee'), findsOneWidget);
    expect(inSheet('Ky Ono'), findsNothing);
    // The thread's own line has gone with the message no longer newest.
    expect(find.byType(SeenByButton), findsNothing);
  });

  testWidgets('a long list scrolls, and fits at 200% text on a small screen', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final many = {
      for (var i = 0; i < 30; i++) 'p$i': 'Person number $i with a long name',
    };
    await carpool({'jo': 'Jo Park', ...many});
    await open(tester);
    read(many.keys.toList());
    await settle(tester);
    await tap(tester, 'Seen by 30');
    expect(tester.getSize(sheet()).height, lessThanOrEqualTo(640 * 0.7 + 48));
    final last = inSheet('Person number 29 with a long name');
    expect(last, findsNothing);
    await tester.scrollUntilVisible(
      last,
      300,
      scrollable: find.descendant(
        of: sheet(),
        matching: find.byType(Scrollable),
      ),
    );
    expect(last, findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
