import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/services/feature_flags.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:provider/provider.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/mentions.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/model_utils.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/chat/view_models/message_thread_viewmodel.dart';
import 'package:frisbee_app/ui/chat/widgets/message_thread_view.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/ui/messages/view_models/group_members_viewmodel.dart';
import 'package:frisbee_app/ui/messages/view_models/inbox_viewmodel.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:frisbee_app/ui/chat/widgets/reaction_bubble.dart';
import 'package:frisbee_app/ui/messages/widgets/inbox_screen.dart';
import 'package:frisbee_app/ui/core/ui/list_row.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  group('UserProfile', () {
    test('indexes every word prefix, lowercased', () {
      final k = searchKeywords('Jo Smith-Lee');
      expect(k, containsAll(['j', 'jo', 's', 'smi', 'smith', 'l', 'lee']));
      expect(k, isNot(contains('Jo')));
    });

    test('matches when every query word starts a name word', () {
      const p = UserProfile(uid: 'x', name: 'Jordan Smith');
      expect(p.matches('jor'), isTrue);
      expect(p.matches('smi jo'), isTrue);
      expect(p.matches('jordan x'), isFalse);
    });
  });

  group('Conversation', () {
    test('ids are the sorted uid pair', () {
      expect(Conversation.idFor('b', 'a'), 'a_b');
      expect(Conversation.idFor('a', 'b'), 'a_b');
    });

    test('unread only when the other person posted after you read', () {
      final at = DateTime(2026, 10, 30, 12);
      Conversation c({String sender = 'a', DateTime? read}) => Conversation(
        id: 'a_u1',
        participants: const ['a', 'u1'],
        names: const {'a': 'Avery'},
        lastMessageAt: at,
        lastSenderId: sender,
        readAt: {'u1': ?read},
      );
      expect(c().isUnread('u1'), isTrue);
      expect(
        c(read: at.add(const Duration(seconds: 1))).isUnread('u1'),
        isFalse,
      );
      expect(c(sender: 'u1').isUnread('u1'), isFalse);
      expect(c().otherName('u1'), 'Avery');
    });

    test('previews text or attachments', () {
      expect(messagePreview('  hi\n there ', 0), 'hi there');
      expect(messagePreview('', 2, image: true), '📷 2 photos');
      expect(messagePreview('', 1), '📎 File');
      expect(messagePreview('', 1, video: true), '🎬 Video');
      expect(messagePreview('x' * 200, 0).length, 118);
    });
  });

  late FakeDirectMessageRepository dms;
  late FakeAuthRepository auth;
  late FakeTeamRepository teams;
  late FakeChatRepository chats;

  setUp(() {
    dms = FakeDirectMessageRepository()
      ..profiles.addAll(const [
        UserProfile(uid: 'a', name: 'Avery Jones'),
        UserProfile(uid: 'b', name: 'Blake Jordan'),
        UserProfile(uid: 'u1', name: 'Alex'),
      ]);
    auth = FakeAuthRepository(user: testUser);
    teams = FakeTeamRepository();
    chats = FakeChatRepository();
  });

  Widget withRepos(Widget child) => MultiProvider(
    providers: [
      Provider<DirectMessageRepository>.value(value: dms),
      Provider<TeamRepository>.value(value: teams),
      Provider<ChatRepository>.value(value: chats),
      ChangeNotifierProvider<AuthRepository>.value(value: auth),
      Provider<FilePickerService>.value(value: FakeFilePickerService()),
      // Video upload is open here; the #13 tests below close it.
      ChangeNotifierProvider<FeatureFlags>.value(
        value: FeatureFlags.fixed(const {'videoUploads': true}),
      ),
    ],
    child: child,
  );

  InboxViewModel inbox() =>
      InboxViewModel(directMessageRepository: dms, authRepository: auth);

  test('search finds people by name, not yourself; one picked opens a '
      'direct chat, not a group', () async {
    final vm = GroupMembersViewModel(
      directMessageRepository: dms,
      authRepository: auth,
    );
    addTearDown(vm.dispose);
    await vm.search.execute('j');
    expect(vm.results, isEmpty, reason: 'too short');
    await vm.search.execute('jo');
    expect(vm.results.map((p) => p.uid), ['a', 'b']);
    await vm.search.execute('alex');
    expect(vm.noMatches, isTrue);
    vm.toggle(dms.profiles.first);
    expect(vm.makesGroup, isFalse);
    await vm.save.execute();
    expect((vm.save.result as Ok<GroupAdded>).value.id, 'a_u1');
    expect(dms.conversations['a_u1']!.isGroup, isFalse);
    expect(dms.conversations['a_u1']!.names['a'], 'Avery Jones');
  });

  test('a chat posts messages and marks incoming ones read', () async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Need a ride?',
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(vm.otherName, 'Avery');
    expect(vm.canWrite, isTrue);
    expect(dms.reads, ['a_u1']);
    expect(vm.messages.single.text, 'Need a ride?');
    await vm.send.execute('Yes please');
    await pumpEventQueue();
    expect(vm.messages.map((m) => m.text), ['Need a ride?', 'Yes please']);
    expect(vm.canDelete(vm.messages.first), isFalse);
    expect(vm.canDelete(vm.messages.last), isTrue);
  });

  test('messages and the header show usernames once looked up', () async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Hi',
    );
    final people = FakePeopleRepository(const [
      UserProfile(uid: 'a', name: 'Avery', username: 'avery7'),
    ]);
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
      peopleRepository: people,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(vm.usernameOf('a'), 'avery7');
    expect(vm.otherUsername, 'avery7');
    expect(vm.usernameOf(testUser.uid), isNull);
  });

  test('opening a chat clears its notification, and again for new '
      'messages from the other person', () async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Hi',
    );
    final notices = FakeNotificationRepository();
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
      notificationRepository: notices,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(notices.seen, ['dm_a_u1']);
    // My own message doesn't need clearing.
    await vm.send.execute('Hey');
    await pumpEventQueue();
    expect(notices.seen, ['dm_a_u1']);
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Practice at 6',
    );
    await pumpEventQueue();
    expect(notices.seen, ['dm_a_u1', 'dm_a_u1']);
  });

  test('shows who is typing until they go quiet, and sends my typing '
      'at most every few seconds', () async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    var clock = DateTime(2026, 11, 6, 9);
    vm.now = () => clock;
    await pumpEventQueue();
    expect(vm.typingLabel, isNull);

    dms.typed('a_u1', 'a', DateTime(2026, 11, 6, 8));
    await pumpEventQueue();
    expect(vm.typingLabel, 'Avery is typing…');
    // My own entry is never shown.
    dms.typed('a_u1', 'u1', DateTime(2026, 11, 6, 8));
    await pumpEventQueue();
    expect(vm.typingNames, ['Avery']);

    clock = clock.add(MessageThreadViewModel.typingFor);
    expect(vm.typingLabel, isNull, reason: 'quiet for too long');
    dms.typed('a_u1', 'a', DateTime(2026, 11, 6, 8, 1));
    await pumpEventQueue();
    expect(vm.typingLabel, 'Avery is typing…');
    dms.stoppedTyping('a_u1', 'a');
    await pumpEventQueue();
    expect(vm.typingLabel, isNull);

    vm.composerChanged('H');
    vm.composerChanged('He');
    clock = clock.add(MessageThreadViewModel.typingEvery);
    vm.composerChanged('Hey');
    vm.composerChanged('');
    expect(dms.typingSent, [('u1', true), ('u1', true), ('u1', false)]);
  });

  test('a photo from the camera joins the next message', () async {
    dms.follows.add(('a', testUser.uid));
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    final picker = FakeFilePickerService()
      ..canUseCamera = true
      ..nextPhoto = FakeFilePickerService.file('image_123.jpg', 2000);
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: picker,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(vm.canUseCamera, isTrue);
    await vm.takePhoto.execute();
    expect(vm.drafts.single.isImage, isTrue);
    // Cancelling the camera adds nothing.
    picker.nextPhoto = null;
    await vm.takePhoto.execute();
    expect(vm.drafts, hasLength(1));
    expect(vm.takePhoto.error, isFalse);
  });

  group('videos', () {
    Future<DirectChatViewModel> chat(
      FakeFilePickerService picker, {
      bool settle = true,
    }) async {
      dms.follows.add(('a', testUser.uid));
      await dms.openConversation(
        testUser,
        const UserProfile(uid: 'a', name: 'Avery'),
      );
      final vm = DirectChatViewModel(
        conversationId: 'a_u1',
        directMessageRepository: dms,
        authRepository: auth,
        filePicker: picker,
      );
      addTearDown(vm.dispose);
      if (settle) await pumpEventQueue();
      return vm;
    }

    test('a recorded video joins the next message, up to 100 MB', () async {
      final picker = FakeFilePickerService()
        ..canUseCamera = true
        ..nextRecording = FakeFilePickerService.file(
          'clip.mp4',
          40 * 1024 * 1024,
        );
      final vm = await chat(picker);
      await vm.recordVideo.execute();
      expect(vm.drafts.single.isVideo, isTrue);
      await vm.send.execute('');
      final sent = dms.messages['a_u1']!.single.attachments.single;
      expect(sent.isVideo, isTrue);
      expect(
        await vm.videoUrl(sent),
        isA<Ok<String>>().having(
          (r) => r.value,
          'url',
          'https://files.test/${sent.path}',
        ),
      );

      picker.nextRecording = FakeFilePickerService.file(
        'long.mp4',
        maxVideoBytes + 1,
      );
      await vm.recordVideo.execute();
      expect(vm.recordVideo.error, isTrue);
      expect(vm.recordVideo.result.toString(), contains('100.0 MB'));
      expect(vm.drafts, isEmpty);
    });

    test('other files stay capped at 10 MB', () async {
      final picker = FakeFilePickerService()
        ..next = [FakeFilePickerService.file('notes.pdf', 11 * 1024 * 1024)];
      final vm = await chat(picker);
      await vm.pickFiles.execute(false);
      expect(vm.pickFiles.result.toString(), contains('10.0 MB'));
      expect(vm.drafts, isEmpty);
    });

    testWidgets('a video plays from the conversation', (tester) async {
      final picker = FakeFilePickerService()
        ..canUseCamera = true
        ..nextRecording = FakeFilePickerService.file('clip.mp4', 5000);
      final vm = await chat(picker, settle: false);
      await tester.pumpWidget(
        withRepos(
          MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(
              body: MessageThreadView(
                viewModel: vm,
                videoPlayer: (url) => Text('playing $url'),
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      await tester.tap(find.byTooltip('Upload a photo, video or file'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Record video'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Huck!');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();

      expect(find.textContaining('Video ·'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.play_circle_fill));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'playing https://files.test/conversations/a_u1/u1/m1/0-clip.mp4',
        ),
        findsOneWidget,
      );
    });

    group('video uploads flag (#13)', () {
      test('closed: recording is refused, nothing is attached', () async {
        final picker = FakeFilePickerService()
          ..videoUploads = false
          ..canUseCamera = true
          ..nextRecording = FakeFilePickerService.file('clip.mp4', 5000);
        final vm = await chat(picker);
        await vm.recordVideo.execute();
        expect(vm.recordVideo.error, isTrue);
        expect(
          vm.recordVideo.result.toString(),
          contains("Video uploads aren't available right now."),
        );
        expect(vm.drafts, isEmpty);
      });

      test(
        'closed: a picked video file is refused, photos still attach',
        () async {
          final picker = FakeFilePickerService()
            ..videoUploads = false
            ..next = [FakeFilePickerService.file('film.mov', 5000)];
          final vm = await chat(picker);
          await vm.pickFiles.execute(false);
          expect(vm.pickFiles.error, isTrue);
          expect(vm.drafts, isEmpty);

          picker.next = [
            FakeFilePickerService.file('huck.jpg', 5000),
            FakeFilePickerService.file('notes.pdf', 5000),
          ];
          await vm.pickFiles.execute(false);
          expect(vm.pickFiles.error, isFalse);
          expect(vm.drafts, hasLength(2));
        },
      );

      test(
        'a video among photos refuses the whole pick (nothing half-added)',
        () async {
          final picker = FakeFilePickerService()
            ..videoUploads = false
            ..next = [
              FakeFilePickerService.file('huck.jpg', 5000),
              FakeFilePickerService.file('film.mp4', 5000),
            ];
          final vm = await chat(picker);
          await vm.pickFiles.execute(false);
          expect(vm.pickFiles.error, isTrue);
          expect(vm.drafts, isEmpty);
        },
      );

      test('open: recording and video files work as before', () async {
        final picker = FakeFilePickerService()
          ..videoUploads = true
          ..canUseCamera = true
          ..nextRecording = FakeFilePickerService.file('clip.mp4', 5000)
          ..next = [FakeFilePickerService.file('film.mov', 5000)];
        final vm = await chat(picker);
        await vm.recordVideo.execute();
        await vm.pickFiles.execute(false);
        expect(vm.drafts, hasLength(2));
        expect(vm.drafts.every((d) => d.isVideo), isTrue);
      });

      Future<void> openMenu(WidgetTester tester, {required bool flag}) async {
        final picker = FakeFilePickerService()..canUseCamera = true;
        final vm = await chat(picker, settle: false);
        await tester.pumpWidget(
          withRepos(
            MaterialApp(
              theme: AppTheme.light,
              home: Scaffold(
                body: ChangeNotifierProvider<FeatureFlags>.value(
                  value: FeatureFlags.fixed({'videoUploads': flag}),
                  child: MessageThreadView(
                    viewModel: vm,
                    videoPlayer: (url) => Text('playing $url'),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.tap(find.byTooltip('Upload a photo, video or file'));
        await tester.pumpAndSettle();
      }

      testWidgets('the attach menu hides Record video while closed', (
        tester,
      ) async {
        await openMenu(tester, flag: false);
        expect(find.text('Record video'), findsNothing);
        expect(find.text('Take photo'), findsOneWidget);
        expect(find.text('Photo'), findsOneWidget);
        expect(find.text('File'), findsOneWidget);
      });

      testWidgets('the attach menu shows Record video while open', (
        tester,
      ) async {
        await openMenu(tester, flag: true);
        expect(find.text('Record video'), findsOneWidget);
      });
    });
  });

  group('message requests', () {
    const avery = AppUser(uid: 'a', displayName: 'Avery');
    const me = UserProfile(uid: 'u1', name: 'Alex');

    /// Avery messages the user, who doesn't follow them.
    Future<DirectChatViewModel> request() async {
      await dms.openConversation(avery, me);
      await dms.sendMessage('a_u1', author: avery, text: 'Want to pick up?');
      final vm = DirectChatViewModel(
        conversationId: 'a_u1',
        directMessageRepository: dms,
        authRepository: auth,
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      return vm;
    }

    test(
      'starting one depends on who follows whom and their setting',
      () async {
        Future<Result<String>> open() async {
          dms.conversations.clear();
          return dms.openConversation(
            testUser,
            const UserProfile(uid: 'a', name: 'Avery'),
          );
        }

        Future<ConversationStatus?> statusFor(MessagePolicy p) async {
          dms.policies['a'] = p;
          final r = await open();
          return r is Ok ? dms.conversations['a_u1']!.status : null;
        }

        expect(
          await statusFor(MessagePolicy.everyone),
          ConversationStatus.request,
        );
        expect(await statusFor(MessagePolicy.followers), isNull);
        expect(await statusFor(MessagePolicy.following), isNull);
        dms.follows.add((testUser.uid, 'a'));
        expect(
          await statusFor(MessagePolicy.followers),
          ConversationStatus.request,
        );
        dms.follows.add(('a', testUser.uid));
        expect(
          await statusFor(MessagePolicy.following),
          ConversationStatus.accepted,
        );
        expect(await statusFor(MessagePolicy.nobody), isNull);
        final r = await open();
        expect(
          (r as Error).error,
          isA<MessagingNotAllowedException>().having(
            (e) => '$e',
            'message',
            "Avery isn't accepting messages from you.",
          ),
        );
      },
    );

    test(
      'a request waits in Requests, read without a receipt or reply',
      () async {
        final vm = await request();
        final inbox = InboxViewModel(
          directMessageRepository: dms,
          authRepository: auth,
        );
        addTearDown(inbox.dispose);
        await pumpEventQueue();
        expect(inbox.allItems, isEmpty);
        expect(inbox.requestItems.single.title, 'Avery');
        expect(inbox.requestCount, 1);
        expect(inbox.unreadCount, 0, reason: 'requests count apart');

        expect(vm.isRequest, isTrue);
        expect(vm.canWrite, isFalse);
        expect(dms.reads, ['a_u1']);
        expect(
          dms.conversations['a_u1']!.readAt.containsKey('u1'),
          isFalse,
          reason: "Avery can't tell it was read",
        );

        await vm.accept.execute();
        await pumpEventQueue();
        expect(vm.isRequest, isFalse);
        expect(vm.canWrite, isTrue);
        expect(inbox.allItems.single.title, 'Avery');
        expect(inbox.requestItems, isEmpty);
      },
    );

    test('deleting a request hides it for good, quietly', () async {
      final vm = await request();
      await vm.decline.execute();
      await pumpEventQueue();
      final inbox = InboxViewModel(
        directMessageRepository: dms,
        authRepository: auth,
      );
      addTearDown(inbox.dispose);
      await pumpEventQueue();
      expect(inbox.allItems, isEmpty);
      expect(inbox.requestItems, isEmpty);
      // More from Avery doesn't bring it back.
      dms.clock = DateTime(2026, 11, 2);
      await dms.sendMessage('a_u1', author: avery, text: 'Hello?');
      await pumpEventQueue();
      expect(inbox.allItems, isEmpty);
      expect(inbox.archivedItems, isEmpty);
      // From Avery's side it still looks pending.
      expect(dms.conversations['a_u1']!.isPendingFrom('a'), isTrue);
    });

    test('the request sender sees "Request sent", never "Seen"', () async {
      await dms.openConversation(
        testUser,
        const UserProfile(uid: 'a', name: 'Avery'),
      );
      final vm = DirectChatViewModel(
        conversationId: 'a_u1',
        directMessageRepository: dms,
        authRepository: auth,
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.isPending, isTrue);
      expect(vm.canWrite, isTrue);
      await vm.send.execute('Hi');
      await pumpEventQueue();
      expect(vm.receiptFor(vm.messages.single), isNull);
    });
  });

  group('archive and delete', () {
    Future<(DirectChatViewModel, InboxViewModel)> chat() async {
      dms.follows.add(('a', testUser.uid));
      await dms.openConversation(
        testUser,
        const UserProfile(uid: 'a', name: 'Avery'),
      );
      await dms.sendMessage(
        'a_u1',
        author: const AppUser(uid: 'a', displayName: 'Avery'),
        text: 'Old news',
      );
      final vm = DirectChatViewModel(
        conversationId: 'a_u1',
        directMessageRepository: dms,
        authRepository: auth,
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      final inbox = InboxViewModel(
        directMessageRepository: dms,
        authRepository: auth,
      );
      addTearDown(inbox.dispose);
      await pumpEventQueue();
      return (vm, inbox);
    }

    test('archiving moves it out of the inbox until a new message', () async {
      final (vm, inbox) = await chat();
      dms.clock = DateTime(2026, 11, 2, 12);
      await vm.toggleArchived.execute();
      await pumpEventQueue();
      expect(vm.isArchived, isTrue);
      expect(inbox.allItems, isEmpty);
      expect(inbox.archivedItems.single.title, 'Avery');

      // Unarchive from the inbox, archive again, then a new message.
      await inbox.archive.execute(inbox.archivedItems.single);
      await pumpEventQueue();
      expect(inbox.allItems, hasLength(1));
      await inbox.archive.execute(inbox.allItems.single);
      await pumpEventQueue();
      expect(inbox.allItems, isEmpty);
      dms.messages['a_u1']!.clear();
      await dms.sendMessage(
        'a_u1',
        author: const AppUser(uid: 'a', displayName: 'Avery'),
        text: 'Practice moved',
      );
      // The fake stamps messages in 2026-10-30; push this one past.
      dms.conversations['a_u1'] = dms.conversations['a_u1']!.copyWith(
        lastMessageAt: DateTime(2026, 11, 3),
      );
      dms.emit();
      await pumpEventQueue();
      expect(inbox.allItems.single.title, 'Avery');
      expect(inbox.archivedItems, isEmpty);
    });

    test('deleting it hides its messages from me only', () async {
      final (vm, inbox) = await chat();
      expect(vm.messages, hasLength(1));
      dms.clock = DateTime(2026, 11, 2, 12);
      await vm.clear.execute();
      await pumpEventQueue();
      expect(vm.messages, isEmpty);
      expect(vm.hasMore, isFalse);
      expect(inbox.allItems, isEmpty);
      expect(inbox.archivedItems, isEmpty);
      expect(dms.messages['a_u1'], hasLength(1), reason: 'Avery keeps them');
    });
  });

  group('read receipts', () {
    Future<DirectChatViewModel> chat() async {
      // Avery follows the user, so it's an ordinary conversation.
      dms.follows.add(('a', testUser.uid));
      await dms.openConversation(
        testUser,
        const UserProfile(uid: 'a', name: 'Avery'),
      );
      final vm = DirectChatViewModel(
        conversationId: 'a_u1',
        directMessageRepository: dms,
        authRepository: auth,
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      return vm;
    }

    test('my message turns read once they read it', () async {
      final vm = await chat();
      await vm.send.execute('Ride at 6?');
      await pumpEventQueue();
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.sent);
      expect(vm.receiptFor(vm.messages.last), isNull);

      await dms.markRead('a_u1', 'a', shareReceipt: true);
      await pumpEventQueue();
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.read);
      // Ticks have replaced the "Seen" text.
      expect(vm.receiptFor(vm.messages.last), isNull);
    });

    test('turned off: reads stay private and theirs are hidden', () async {
      await dms.setReadReceipts(testUser.uid, on: false);
      await dms.openConversation(
        testUser,
        const UserProfile(uid: 'a', name: 'Avery'),
      );
      await dms.sendMessage(
        'a_u1',
        author: const AppUser(uid: 'a', displayName: 'Avery'),
        text: 'Need a ride?',
      );
      final vm = await chat();
      // Read privately: no longer unread, but no receipt for Avery.
      expect(dms.reads, ['a_u1']);
      expect(dms.conversations['a_u1']!.readAt[testUser.uid], isNull);
      expect(vm.conversation!.isUnread(testUser.uid), isFalse);

      await vm.send.execute('Yes please');
      await dms.markRead('a_u1', 'a', shareReceipt: true);
      await pumpEventQueue();
      expect(vm.receiptFor(vm.messages.last), isNull);
      expect(vm.deliveryOf(vm.messages.last), DeliveryState.delivered);
    });
  });

  testWidgets('inbox lists conversations with unread marks', (tester) async {
    tester.view.physicalSize = const Size(390, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    dms.conversations['a_u1'] = Conversation(
      id: 'a_u1',
      participants: const ['a', 'u1'],
      names: const {'a': 'Avery Jones'},
      lastMessage: 'See you at practice',
      lastMessageAt: DateTime(2026, 10, 1),
      lastSenderId: 'a',
    );
    final vm = inbox();
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: InboxScreen(viewModel: vm),
      ),
    );
    await tester.pump();
    expect(find.text('Avery Jones'), findsOneWidget);
    expect(find.text('See you at practice'), findsOneWidget);
    final handle = tester.ensureSemantics();
    expect(
      find.byWidgetPredicate(
        (w) => w is Semantics && w.properties.label == 'Unread',
      ),
      findsOneWidget,
    );
    handle.dispose();
  });

  group('team chats in the inbox', () {
    final at = DateTime(2026, 11, 1, 9);

    void seed() {
      teams.teams['t1'] = Team(
        id: 't1',
        name: 'Northside Flyers',
        division: Division.mixed,
        level: CompetitionLevel.club,
        ownerId: 'coach',
        members: {'coach': TeamRole.owner, testUser.uid: TeamRole.player},
      );
      teams.teams['t2'] = Team(
        id: 't2',
        name: 'Quiet Pickup',
        kind: TeamKind.community,
        division: Division.mixed,
        level: CompetitionLevel.pickup,
        ownerId: 'org',
        members: {'org': TeamRole.owner, testUser.uid: TeamRole.player},
      );
      chats
        ..rooms['general'] = ChatRoom.general()
        ..teamOf['r:general'] = 't1'
        ..rooms['rides'] = const ChatRoom(
          id: 'rides',
          name: 'Carpool',
          readRoles: {ChatAudience.everyone},
          writeRoles: {ChatAudience.everyone},
        )
        ..teamOf['r:rides'] = 't1'
        // Coaches only: never listed or counted for a player.
        ..rooms['staff'] = const ChatRoom(
          id: 'staff',
          name: 'Staff',
          readRoles: {'coach'},
          writeRoles: {'coach'},
        )
        ..teamOf['r:staff'] = 't1'
        ..rooms['lobby'] = ChatRoom.general().withName('Lobby')
        ..teamOf['r:lobby'] = 't2';
      chats
        ..stampRoom('general', at)
        ..stampRoom('rides', at.add(const Duration(minutes: 5)))
        ..stampRoom('staff', at.add(const Duration(minutes: 9)));
    }

    InboxViewModel withTeams() => InboxViewModel(
      directMessageRepository: dms,
      authRepository: auth,
      teamRepository: teams,
      chatRepository: chats,
    );

    test('lists every team chat, unread first, with the rooms that have '
        'new messages; reading a room clears it', () async {
      seed();
      final vm = withTeams();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.teamChats.map((s) => s.team.name), [
        'Northside Flyers',
        'Quiet Pickup',
      ]);
      final flyers = vm.teamChats.first;
      expect(flyers.subtitle, 'New in #carpool and #general');
      expect(flyers.rooms.map((r) => r.id), isNot(contains('staff')));
      expect(flyers.lastAt, at.add(const Duration(minutes: 5)));
      expect(vm.teamChats.last.subtitle, 'No messages yet');
      expect(vm.unreadCount, 1);

      await chats.markRead('t1', 'rides', testUser.uid);
      await pumpEventQueue();
      expect(vm.teamChats.first.subtitle, 'New in #general');
      expect(vm.teamChats.first.openRoom!.id, 'general');
      await chats.markRead('t1', 'general', testUser.uid);
      await pumpEventQueue();
      expect(vm.teamChats.first.subtitle, 'Team chat');
      expect(vm.unreadCount, 0);
    });

    test('the Unread filter keeps unread team chats; search matches team '
        'names; requests and archived list none', () async {
      seed();
      final vm = withTeams();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setFilter(InboxFilter.unread);
      expect(vm.teamChats.map((s) => s.team.id), ['t1']);
      vm
        ..setFilter(InboxFilter.all)
        ..setQuery('pickup');
      expect(vm.teamChats.map((s) => s.team.id), ['t2']);
      vm
        ..setQuery('')
        ..setFilter(InboxFilter.archived);
      expect(vm.teamChats, isEmpty);
    });

    testWidgets('the inbox shows team chats above direct messages; a tap '
        'opens the room and back returns', (tester) async {
      tester.view.physicalSize = const Size(390, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      seed();
      dms.conversations['a_u1'] = Conversation(
        id: 'a_u1',
        participants: const ['a', 'u1'],
        names: const {'a': 'Avery Jones'},
        lastMessage: 'See you at practice',
        lastMessageAt: DateTime(2026, 10, 1),
        lastSenderId: 'a',
      );
      final vm = withTeams();
      addTearDown(vm.dispose);
      final router = GoRouter(
        initialLocation: '/messages',
        routes: [
          GoRoute(
            path: '/messages',
            builder: (_, _) => InboxScreen(viewModel: vm),
          ),
          // The team's chat list and room open over Chats (NAV1).
          GoRoute(
            path: '/over/teams/:t',
            builder: (_, s) =>
                Scaffold(appBar: AppBar(), body: const Text('chat list')),
          ),
          GoRoute(
            path: '/over/teams/:t/chats/:r',
            builder: (_, s) => Scaffold(
              appBar: AppBar(),
              body: Text('room ${s.pathParameters['r']}'),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        withRepos(
          MaterialApp.router(theme: AppTheme.light, routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Team chats'), findsOneWidget);
      expect(find.text('Direct messages'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Northside Flyers')).dy,
        lessThan(tester.getTopLeft(find.text('Avery Jones')).dy),
      );
      expect(find.text('New in #carpool and #general'), findsOneWidget);
      await tester.tap(find.text('Northside Flyers'));
      await tester.pumpAndSettle();
      // Two unread rooms: the newest.
      expect(find.text('room rides'), findsOneWidget);
      // Back goes to the team's chat list, then to Chats.
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('chat list'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Team chats'), findsOneWidget);
    });

    testWidgets('an unread @mention shows on the team row', (tester) async {
      tester.view.physicalSize = const Size(390, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      seed();
      chats.mentions[testUser.uid] = [
        ChatMention(
          teamId: 't1',
          roomId: 'rides',
          text: 'Cam mentioned you: who drives?',
          at: DateTime(2026, 11, 2),
        ),
      ];
      final vm = withTeams();
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        withRepos(
          MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(body: InboxScreen(viewModel: vm)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Cam mentioned you: who drives?'), findsOneWidget);
    });

    testWidgets('team chats and direct messages fold away, and stay folded '
        'while the app runs', (tester) async {
      tester.view.physicalSize = const Size(390, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      addTearDown(InboxViewModel.resetCollapsed);
      seed();
      dms.conversations['a_u1'] = Conversation(
        id: 'a_u1',
        participants: const ['a', 'u1'],
        names: const {'a': 'Avery Jones'},
        lastMessage: 'See you at practice',
        lastMessageAt: DateTime(2026, 10, 1),
        lastSenderId: 'a',
      );
      final vm = withTeams();
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        withRepos(
          MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(body: InboxScreen(viewModel: vm)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('inbox-section-teams')));
      await tester.pumpAndSettle();
      expect(find.text('Northside Flyers'), findsNothing);
      expect(find.text('Avery Jones'), findsOneWidget);
      await tester.tap(find.byKey(const Key('inbox-section-direct')));
      await tester.pumpAndSettle();
      expect(find.text('Avery Jones'), findsNothing);
      expect(find.text('Team chats'), findsOneWidget);

      // A new page (leaving Chats and coming back) keeps them folded.
      final again = withTeams();
      addTearDown(again.dispose);
      await tester.pumpWidget(
        withRepos(
          MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(body: InboxScreen(viewModel: again)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Northside Flyers'), findsNothing);
      await tester.tap(find.byKey(const Key('inbox-section-teams')));
      await tester.pumpAndSettle();
      expect(find.text('Northside Flyers'), findsOneWidget);
    });
  });

  testWidgets('a request shows Accept and Delete instead of the composer, '
      'and sits under Requests', (tester) async {
    tester.view.physicalSize = const Size(390, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const avery = AppUser(uid: 'a', displayName: 'Avery');
    await dms.openConversation(avery, const UserProfile(uid: 'u1', name: 'A'));
    await dms.sendMessage('a_u1', author: avery, text: 'Want to pick up?');
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light,
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Message request'), findsOneWidget);
    expect(find.text('Avery wants to message you'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    await tester.tap(find.text('Accept'));
    await tester.pump();
    await tester.pump();
    expect(find.byType(TextField), findsOneWidget);
    expect(find.text('Avery wants to message you'), findsNothing);

    final list = inbox();
    addTearDown(list.dispose);
    dms.conversations['a_u1'] = dms.conversations['a_u1']!.copyWith(
      status: ConversationStatus.request,
    );
    dms.emit();
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: InboxScreen(viewModel: list),
      ),
    );
    await tester.pump();
    expect(find.text('Avery'), findsNothing);
    await tester.ensureVisible(find.text('Requests'));
    await tester.tap(find.text('Requests'));
    await tester.pump();
    expect(find.text('Avery'), findsOneWidget);
  });

  testWidgets('direct chat screen sends a message', (tester) async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light,
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Avery'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Hey!');
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pump();
    await tester.pump();
    expect(find.text('Hey!'), findsOneWidget);
    // On a phone, back goes to Messages; no conversation panel on top.
    expect(find.byTooltip('Chats'), findsNothing);
  });

  testWidgets('swipe a bubble right to reply, anywhere left for the times', (
    tester,
  ) async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Pickup at 6?',
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light.copyWith(platform: TargetPlatform.iOS),
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final sent = vm.messages.single.createdAt!;
    final time = find.text(DateFormat.jm().format(sent));
    final bubble = find.text('Pickup at 6?').first;

    // Beside the bubble, a swipe right doesn't reply.
    final beside = Offset(
      tester.getSize(find.byType(Scaffold).first).width - 40,
      tester.getCenter(bubble).dy,
    );
    await tester.dragFrom(beside, const Offset(120, 0));
    await tester.pumpAndSettle();
    expect(vm.replyingTo, isNull);

    // On the bubble, it does.
    await tester.drag(bubble, const Offset(120, 0));
    await tester.pumpAndSettle();
    expect(vm.replyingTo?.text, 'Pickup at 6?');
    vm.cancelReply();
    await tester.pumpAndSettle();

    // Dragging left, from the bubble or beside it, shows the times until
    // let go.
    // The bubble carries its own time; the drag shows the one beside it.
    for (final from in [beside, tester.getCenter(bubble)]) {
      expect(time, findsOneWidget);
      final g = await tester.startGesture(from);
      await g.moveBy(const Offset(-20, 0));
      await g.moveBy(const Offset(-80, 0));
      await tester.pump();
      expect(time, findsNWidgets(2));
      await g.up();
      await tester.pumpAndSettle();
      expect(time, findsOneWidget);
      expect(vm.replyingTo, isNull);
    }
  });

  testWidgets('the thread still scrolls while the times show', (tester) async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    for (var i = 0; i < 40; i++) {
      await dms.sendMessage(
        'a_u1',
        author: const AppUser(uid: 'a', displayName: 'Avery'),
        text: 'Message $i',
      );
    }
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light.copyWith(platform: TargetPlatform.iOS),
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final list = tester.state<ScrollableState>(
      find
          .descendant(
            of: find.byType(ListView).first,
            matching: find.byType(Scrollable),
          )
          .first,
    );
    final before = list.position.pixels;
    final newest = find.text('Message 39').first;
    // Each message's time, as the reveal shows them.
    final times = find.byWidgetPredicate(
      (w) =>
          w is Text &&
          vm.messages.any(
            (m) => w.data == DateFormat.jm().format(m.createdAt!),
          ),
    );
    final shownBefore = times.evaluate().length;

    // Left from a bubble, then down: the times show and the thread scrolls.
    final g = await tester.startGesture(tester.getCenter(newest));
    await g.moveBy(const Offset(-20, 0));
    await g.moveBy(const Offset(-80, 0));
    for (var i = 0; i < 6; i++) {
      await g.moveBy(const Offset(0, 40));
      await tester.pump();
    }
    expect(times.evaluate().length, greaterThan(shownBefore + 3));
    expect(list.position.pixels, isNot(before));
    expect(vm.replyingTo, isNull);
    await g.up();
    await tester.pumpAndSettle();
  });

  testWidgets('on a phone, press and hold a message to react, reply or '
      'see their profile; tap the header for it', (tester) async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Pickup at 6?',
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    final router = GoRouter(
      initialLocation: '/chat',
      routes: [
        GoRoute(
          path: '/chat',
          builder: (_, _) => DirectChatScreen(viewModel: vm),
        ),
        GoRoute(
          path: '/people/:uid',
          builder: (_, state) => Text('Profile ${state.pathParameters['uid']}'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp.router(
          theme: AppTheme.light.copyWith(platform: TargetPlatform.iOS),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.longPress(find.text('Pickup at 6?').first);
    await tester.pumpAndSettle();
    // The sheet says when it was sent, so the time isn't only behind the
    // drag-left gesture.
    expect(
      find.descendant(
        of: find.byType(BottomSheet),
        matching: find.textContaining(RegExp(r'\d:\d\d\s[AP]M')),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('😂'));
    await tester.pumpAndSettle();
    expect(vm.messages.single.reactionOf(testUser.uid), '😂');

    await tester.longPress(find.text('Pickup at 6?').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reply'));
    await tester.pumpAndSettle();
    expect(vm.replyingTo?.text, 'Pickup at 6?');

    await tester.longPress(find.text('Pickup at 6?').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text("View Avery's profile"));
    await tester.pumpAndSettle();
    expect(find.text('Profile a'), findsOneWidget);

    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(of: find.byType(AppBar), matching: find.text('Avery')),
    );
    await tester.pumpAndSettle();
    expect(find.text('Profile a'), findsOneWidget);
  });

  testWidgets('a message just under the title bar gets its reactions below '
      'it, clear of the bar, and they can be picked', (tester) async {
    late BuildContext ctx;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          appBar: AppBar(title: const Text('Chat')),
          body: Builder(
            builder: (c) {
              ctx = c;
              return const SizedBox.expand();
            },
          ),
        ),
      ),
    );
    final picked = showReactionBubble(
      ctx,
      anchor: const Rect.fromLTWH(16, kToolbarHeight + 4, 200, 40),
    );
    await tester.pumpAndSettle();
    final bubble = find.byType(ReactionBubble);
    expect(
      tester.getTopLeft(bubble).dy,
      greaterThanOrEqualTo(kToolbarHeight + 44),
    );
    await tester.tap(find.bySemanticsLabel('React ${quickReactions.first}'));
    await tester.pumpAndSettle();
    expect(await picked, quickReactions.first);
  });

  testWidgets('double-tap a message for a bubble of reactions over it; '
      'its + offers every emoji', (tester) async {
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Pickup at 6?',
    );
    final vm = DirectChatViewModel(
      conversationId: 'a_u1',
      directMessageRepository: dms,
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light,
          home: DirectChatScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pumpAndSettle();

    Future<void> doubleTap() async {
      final at = tester.getCenter(find.text('Pickup at 6?').first);
      await tester.tapAt(at);
      await tester.pump(const Duration(milliseconds: 60));
      await tester.tapAt(at);
      await tester.pumpAndSettle();
    }

    await doubleTap();
    final bubble = find.byType(ReactionBubble);
    expect(bubble, findsOneWidget);
    // It sits just above the message.
    expect(
      tester.getBottomLeft(bubble).dy,
      lessThanOrEqualTo(tester.getTopLeft(find.text('Pickup at 6?').first).dy),
    );
    for (final e in quickReactions) {
      expect(find.bySemanticsLabel('React $e'), findsOneWidget);
    }
    await tester.tap(find.bySemanticsLabel('React ‼️'));
    await tester.pumpAndSettle();
    expect(find.byType(ReactionBubble), findsNothing);
    expect(vm.messages.single.reactionOf(testUser.uid), '‼️');

    // The +: any emoji, by group.
    await doubleTap();
    await tester.tap(find.bySemanticsLabel('More emoji'));
    await tester.pumpAndSettle();
    expect(find.text('Smileys'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('🐐'),
      200,
      scrollable: find.descendant(
        of: find.byType(BottomSheet),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.tap(find.text('🐐'));
    await tester.pumpAndSettle();
    expect(vm.messages.single.reactionOf(testUser.uid), '🐐');

    // Theirs from the + shows in the bubble, so it can be taken back.
    await doubleTap();
    await tester.tap(
      find.descendant(
        of: find.byType(ReactionBubble),
        matching: find.text('🐐'),
      ),
    );
    await tester.pumpAndSettle();
    expect(vm.messages.single.reactionOf(testUser.uid), isNull);

    // Tapping outside closes it without reacting.
    await doubleTap();
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();
    expect(find.byType(ReactionBubble), findsNothing);
    expect(vm.messages.single.reactionOf(testUser.uid), isNull);
  });

  testWidgets('on a phone, back from a conversation goes to Messages', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    final router = GoRouter(
      initialLocation: '/messages',
      routes: [
        GoRoute(
          path: '/messages',
          builder: (_, _) => const Scaffold(body: Text('Messages list')),
          routes: [
            GoRoute(
              path: ':id',
              builder: (_, state) => DirectChatScreen(
                viewModel: DirectChatViewModel(
                  conversationId: state.pathParameters['id']!,
                  directMessageRepository: dms,
                  authRepository: auth,
                  filePicker: FakeFilePickerService(),
                ),
              ),
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp.router(theme: AppTheme.light, routerConfig: router),
      ),
    );
    router.push('/messages/a_u1');
    await tester.pumpAndSettle();
    expect(find.text('Avery'), findsOneWidget);
    expect(find.byTooltip('Chats'), findsNothing);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Messages list'), findsOneWidget);
    expect(find.byType(DirectChatScreen), findsNothing);
  });

  testWidgets('wide inbox opens the newest conversation beside the list', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await dms.openConversation(
      testUser,
      const UserProfile(uid: 'a', name: 'Avery'),
    );
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Ride at 6?',
    );
    final vm = inbox();
    addTearDown(vm.dispose);
    await tester.pumpWidget(
      withRepos(
        MaterialApp(
          theme: AppTheme.light,
          home: InboxScreen(viewModel: vm),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    expect(vm.selectedId, 'a_u1');
    // The preview in the list and the message in the open pane.
    expect(find.text('Ride at 6?'), findsNWidgets(2));
    // One New message button, in the page header; none on the list.
    expect(find.text('New message'), findsOneWidget);
    expect(find.byTooltip('New message'), findsNothing);
  });

  test('the inbox lists only private messages, not team chats', () async {
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      testUser.uid: TeamRole.player,
    });
    chats.rooms['general'] = ChatRoom.general();
    chats.messages['general'] = [
      ChatMessage(
        id: 'm1',
        authorId: 'a',
        authorName: 'Avery Jones',
        text: 'Field 3 at noon',
        createdAt: DateTime(2026, 10, 2),
      ),
    ];
    for (final (uid, name) in [('a', 'Avery'), ('b', 'Blake')]) {
      await dms.openConversation(testUser, UserProfile(uid: uid, name: name));
    }
    await dms.sendMessage(
      'a_u1',
      author: const AppUser(uid: 'a', displayName: 'Avery'),
      text: 'Ride at 6?',
    );
    await dms.sendMessage('b_u1', author: testUser, text: 'Hi');
    final vm = inbox();
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(
      vm.allItems.map((i) => i.title),
      unorderedEquals(['Avery', 'Blake']),
    );
    expect(
      vm.allItems.map((i) => i.preview),
      isNot(contains(contains('Field'))),
    );
    vm.setFilter(InboxFilter.unread);
    expect(vm.items.single.title, 'Avery');
    vm.setFilter(InboxFilter.all);
    vm.setQuery('bla');
    expect(vm.items.single.title, 'Blake');
  });
  // H7: Chats with All, Teams, Direct and Unread filters, rows as ListRow.
  group('H7 Chats redesign', () {
    final at = DateTime(2026, 11, 1, 9);

    InboxViewModel both() {
      teams.teams['t1'] = Team(
        id: 't1',
        name: 'Northside Flyers',
        division: Division.mixed,
        level: CompetitionLevel.club,
        ownerId: 'coach',
        members: {'coach': TeamRole.owner, testUser.uid: TeamRole.player},
      );
      chats
        ..rooms['general'] = ChatRoom.general()
        ..teamOf['r:general'] = 't1'
        ..stampRoom('general', at);
      dms.conversations['a_u1'] = Conversation(
        id: 'a_u1',
        participants: const ['a', 'u1'],
        names: const {'a': 'Avery Jones'},
        lastMessage: 'See you at practice',
        lastMessageAt: DateTime(2026, 10, 1),
        lastSenderId: 'a',
      );
      dms.conversations['b_u1'] = Conversation(
        id: 'b_u1',
        participants: const ['b', 'u1'],
        names: const {'b': 'Blake Jordan'},
        lastMessage: 'Thanks!',
        lastMessageAt: DateTime(2026, 9, 1),
        lastSenderId: 'u1',
      );
      final vm = InboxViewModel(
        directMessageRepository: dms,
        authRepository: auth,
        teamRepository: teams,
        chatRepository: chats,
      );
      addTearDown(vm.dispose);
      return vm;
    }

    Widget screen(InboxViewModel vm) => withRepos(InboxScreen(viewModel: vm));

    test('Teams lists only team chats, Direct only conversations', () async {
      final vm = both();
      await pumpEventQueue();
      vm.setFilter(InboxFilter.teams);
      expect(vm.items, isEmpty);
      expect(vm.teamChats.map((s) => s.team.name), ['Northside Flyers']);
      vm.setFilter(InboxFilter.direct);
      expect(vm.teamChats, isEmpty);
      expect(vm.items.map((i) => i.title), ['Avery Jones', 'Blake Jordan']);
      vm.setFilter(InboxFilter.all);
      expect(vm.items, hasLength(2));
      expect(vm.teamChats, hasLength(1));
    });

    testWidgets('the chips are All, Teams, Direct, Unread, Requests, '
        'Archived, each with its unread count', (tester) async {
      final vm = both();
      await pumpInApp(tester, screen(vm), width: 390, height: 800);
      for (final label in [
        'All',
        'Teams',
        'Direct',
        'Unread',
        'Requests',
        'Archived',
      ]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      // One unread team chat and one unread conversation.
      final handle = tester.ensureSemantics();
      expect(find.bySemanticsLabel('Teams, 1'), findsOneWidget);
      expect(find.bySemanticsLabel('Direct, 1'), findsOneWidget);
      expect(find.bySemanticsLabel('Unread, 2'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('tapping Teams shows team chats only; Direct the rest', (
      tester,
    ) async {
      final vm = both();
      await pumpInApp(tester, screen(vm), width: 390, height: 800);
      expect(find.text('Northside Flyers'), findsOneWidget);
      expect(find.text('Avery Jones'), findsOneWidget);
      await tester.tap(find.text('Teams'));
      await tester.pump();
      expect(find.text('Northside Flyers'), findsOneWidget);
      expect(find.text('Avery Jones'), findsNothing);
      await tester.tap(find.text('Direct'));
      await tester.pump();
      expect(find.text('Northside Flyers'), findsNothing);
      expect(find.text('Avery Jones'), findsOneWidget);
      expect(find.text('Blake Jordan'), findsOneWidget);
    });

    testWidgets('rows are list rows with an unread dot and the time', (
      tester,
    ) async {
      final vm = both();
      await pumpInApp(tester, screen(vm), width: 390, height: 800);
      expect(find.byType(ListRow), findsNWidgets(3));
      expect(find.text('See you at practice'), findsOneWidget);
    });

    testWidgets('chips are 48 px targets; the row scrolls and keeps the '
        'chosen chip in view', (tester) async {
      final vm = both();
      await pumpInApp(tester, screen(vm), width: 360, height: 800);
      final chip = find.ancestor(
        of: find.text('Teams'),
        matching: find.byType(InkWell),
      );
      expect(tester.getSize(chip.first).height, greaterThanOrEqualTo(48));
      // Archived starts off the right edge.
      expect(tester.getTopLeft(find.text('Archived')).dx, greaterThan(360));
      await tester.drag(find.text('Teams'), const Offset(-500, 0));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Archived'));
      await tester.pumpAndSettle();
      final box = tester.getRect(find.text('Archived'));
      expect(box.left, greaterThanOrEqualTo(0));
      expect(box.right, lessThanOrEqualTo(360));
      expect(find.text('Nothing archived'), findsOneWidget);
    });

    testWidgets('an empty filter says so in words', (tester) async {
      final vm = both();
      dms.conversations.clear();
      dms.emit();
      await pumpInApp(tester, screen(vm), width: 390, height: 800);
      await tester.tap(find.text('Direct'));
      await tester.pump();
      expect(find.text('No direct messages'), findsOneWidget);
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('meets accessibility guidelines, ${theme.name}', (
        tester,
      ) async {
        final vm = both();
        await pumpInApp(
          tester,
          screen(vm),
          theme: theme,
          width: 390,
          height: 800,
        );
        await expectAccessible(tester);
      });
    }

    testWidgets('fits at text scale 2.0', (tester) async {
      final vm = both();
      await expectNoOverflowWithLargeText(
        tester,
        screen(vm),
        width: 390,
        height: 800,
      );
    });

    testWidgets(
      'goldens at phone and tablet widths, light and dark',
      skip: goldenSkip != null,
      (tester) async {
        final vm = both();
        await expectGoldens(
          tester,
          screen(vm),
          'inbox_h7',
          widths: const [GoldenWidth.phone, GoldenWidth.tablet],
          height: 800,
        );
      },
    );
  });
}
