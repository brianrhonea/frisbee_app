// Screenshots of the chat threads on synthetic people: a team room, a group
// and its "Seen by" card, one-to-one chats in every send state and the conversation menu. Skipped
// unless asked for:
//   flutter test test/screenshots/chats_test.dart \
//     --dart-define=SCREENSHOTS=<out dir> [--dart-define=SHOT_THEME=dark] \
//     [--dart-define=SHOT_WIDTH=375]
import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/repositories/people/people_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/voice/voice_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/chat/view_models/chat_room_viewmodel.dart';
import 'package:frisbee_app/ui/chat/widgets/chat_room_screen.dart';
import 'package:frisbee_app/ui/chat/widgets/seen_by_sheet.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/messages/view_models/direct_chat_viewmodel.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import '../testing/fakes.dart';
import '../testing/instant_send_harness.dart';
import '../testing/outbox_fakes.dart';
import '../testing/social_fakes.dart';
import '../testing/voice_fakes.dart';
import 'shot_env.dart';

const _out = String.fromEnvironment('SCREENSHOTS');
const _dark = String.fromEnvironment('SHOT_THEME') == 'dark';
const _height = 900;

typedef _Provide = SingleChildWidget Function();

const _me = AppUser(
  uid: 'u1',
  displayName: 'Alex Kim',
  photoUrl: 'https://shots.test/u1.png',
);

/// A made-up portrait: a coloured backdrop, a head and shoulders.
Future<ui.Image> _portrait(Color back, Color skin, Color top) {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawRect(const Rect.fromLTWH(0, 0, 96, 96), Paint()..color = back);
  canvas.drawOval(const Rect.fromLTWH(14, 62, 68, 70), Paint()..color = top);
  canvas.drawCircle(const Offset(48, 42), 22, Paint()..color = skin);
  canvas.drawArc(
    const Rect.fromLTWH(25, 17, 46, 40),
    3.14,
    3.14,
    true,
    Paint()..color = const Color(0xFF3B2F2A),
  );
  return recorder.endRecording().toImage(96, 96);
}

/// A made-up photo of a pitch, as PNG bytes.
Future<Uint8List> _pitch() async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawRect(
    const Rect.fromLTWH(0, 0, 480, 320),
    Paint()..color = const Color(0xFF4C8C4A),
  );
  canvas.drawRect(
    const Rect.fromLTWH(0, 0, 480, 110),
    Paint()..color = const Color(0xFF8EC5E8),
  );
  final line = Paint()
    ..color = Colors.white
    ..strokeWidth = 4;
  canvas.drawLine(const Offset(0, 170), const Offset(480, 170), line);
  canvas.drawLine(const Offset(240, 170), const Offset(240, 320), line);
  canvas.drawOval(
    const Rect.fromLTWH(300, 60, 80, 24),
    Paint()..color = Colors.white,
  );
  final image = await recorder.endRecording().toImage(480, 320);
  final png = await image.toByteData(format: ui.ImageByteFormat.png);
  return png!.buffer.asUint8List();
}

Future<void> _loadFonts() async {
  Future<void> family(String name, List<String> files) async {
    final loader = FontLoader(name);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  }

  await family('Inter', [
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold'])
      'assets/fonts/Inter-$w.ttf',
  ]);
  await family('Barlow Condensed', [
    for (final w in ['Bold', 'ExtraBold', 'ExtraBoldItalic'])
      'assets/fonts/BarlowCondensed-$w.ttf',
  ]);
  var dir = File(Platform.resolvedExecutable).parent;
  const icons = 'bin/cache/artifacts/material_fonts/materialicons-regular.otf';
  while (!File('${dir.path}/$icons').existsSync() && dir.parent != dir) {
    dir = dir.parent;
  }
  await family('MaterialIcons', ['${dir.path}/$icons']);
}

/// The directory the avatars are looked up in.
PeopleRepository _people() => FakePeopleRepository([
  for (final (uid, name) in const [
    ('u1', 'Alex Kim'),
    ('coach', 'Riley Chen'),
    ('sam', 'Sam Ortiz'),
    ('jo', 'Jo Park'),
  ])
    UserProfile(uid: uid, name: name, photoUrl: 'https://shots.test/$uid.png'),
]);

/// Direct messages whose files can be downloaded.
class _Dms extends FakeDirectMessageRepository {
  final files = <String, Uint8List>{};

  @override
  Future<Result<Uint8List>> downloadAttachment(ChatAttachment a) async {
    final bytes = files[a.path];
    return bytes == null
        ? Result.error(Exception('missing'))
        : Result.ok(bytes);
  }
}

/// A real offline queue over fake servers.
class _Queue {
  _Queue() {
    connectivity = ConnectivityService(
      networkChanges: network,
      probe: () async => up,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    outbox = OutboxRepository(
      store: MemoryOutboxStore(),
      connectivity: connectivity,
      auth: auth,
      now: () => now,
    );
  }

  late final ConnectivityService connectivity;
  late final OutboxRepository outbox;
  final auth = FakeAuthRepository(user: _me);
  final controller = StreamController<bool>();
  Stream<bool> get network => controller.stream;
  bool up = true;
  DateTime now = DateTime(2026, 10, 30, 18, 12);

  void offline() {
    up = false;
    controller.add(false);
  }

  void dispose() {
    outbox.dispose();
    connectivity.dispose();
    unawaited(controller.close());
  }
}

void main() {
  final skip = _out.isEmpty ? 'pass --dart-define=SCREENSHOTS=<dir>' : null;
  final shot = GlobalKey();
  final theme = _dark ? 'dark' : 'light';

  DateTime at(int hour, int minute) => DateTime(2026, 10, 30, hour, minute);

  ChatMessage msg(
    String id,
    String author,
    String name,
    String text,
    DateTime time, {
    MessageReply? replyTo,
    List<ChatAttachment> attachments = const [],
  }) => ChatMessage(
    id: id,
    authorId: author,
    authorName: name,
    text: text,
    createdAt: time,
    replyTo: replyTo,
    attachments: attachments,
  );

  Future<void> prepare(WidgetTester tester) async {
    // Real shadows, not the solid outlines tests draw; [capture] restores.
    debugDisableShadows = false;
    await tester.runAsync(() async {
      await _loadFonts();
      const faces = {
        'u1': (Color(0xFF7C9CBF), Color(0xFFE0AC86), Color(0xFF2F3B63)),
        'coach': (Color(0xFFD9A441), Color(0xFF8D5A3B), Color(0xFF7A2E2E)),
        'sam': (Color(0xFF5E9E8F), Color(0xFFF1C9A5), Color(0xFF25453F)),
        'jo': (Color(0xFFB57BA6), Color(0xFFC68B62), Color(0xFF4A2D52)),
      };
      for (final MapEntry(:key, value: (back, skin, top)) in faces.entries) {
        final image = await _portrait(back, skin, top);
        imageCache.putIfAbsent(
          NetworkImage('https://shots.test/$key.png'),
          () => OneFrameImageStreamCompleter(
            Future.value(ImageInfo(image: image)),
          ),
        );
      }
    });
    tester.view.physicalSize = const Size(shotWidth * 2.0, _height * 2.0);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
  }

  Widget app(Widget home, List<_Provide> providers) => RepaintBoundary(
    key: shot,
    child: MultiProvider(
      providers: [for (final p in providers) p()],
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: _dark ? AppTheme.dark : AppTheme.light,
        home: home,
      ),
    ),
  );

  Future<void> capture(WidgetTester tester, String name) async {
    // Spinners never settle: step through frames, decoding in real time.
    for (var i = 0; i < 4; i++) {
      await settle(tester);
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 80)),
      );
    }
    final boundary =
        shot.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    await tester.runAsync(() async {
      final image = await boundary.toImage(pixelRatio: 2);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      Directory(_out).createSync(recursive: true);
      File(
        '$_out/$name-$theme.png',
      ).writeAsBytesSync(png!.buffer.asUint8List());
    });
    debugDisableShadows = true;
  }

  List<_Provide> dmProviders(FakeDirectMessageRepository dms, _Queue queue) => [
    () => Provider<DirectMessageRepository>.value(value: dms),
    () => ChangeNotifierProvider<PeopleRepository>(create: (_) => _people()),
    () => ChangeNotifierProvider<AuthRepository>.value(value: queue.auth),
    () => Provider<FilePickerService>.value(value: FakeFilePickerService()),
  ];

  DirectChatViewModel dmView(
    String id,
    FakeDirectMessageRepository dms,
    _Queue queue,
  ) => DirectChatViewModel(
    conversationId: id,
    directMessageRepository: dms,
    authRepository: queue.auth,
    filePicker: FakeFilePickerService(),
    outbox: queue.outbox,
  );

  /// A one-to-one with Sam and these messages.
  _Dms direct(
    List<ChatMessage> messages, {
    DateTime? read,
    DateTime? delivered,
  }) {
    final dms = _Dms();
    dms.follows.add(('sam', 'u1'));
    dms.messages['sam_u1'] = messages;
    dms.conversations['sam_u1'] = Conversation(
      id: 'sam_u1',
      participants: const ['sam', 'u1'],
      names: const {'sam': 'Sam Ortiz', 'u1': 'Alex Kim'},
      lastMessage: messages.last.text,
      lastMessageAt: messages.last.createdAt,
      lastSenderId: messages.last.authorId,
      readAt: {'sam': ?read},
      deliveredAt: {'sam': ?delivered},
    );
    return dms;
  }

  testWidgets('one-to-one, every state', skip: skip != null, (tester) async {
    await prepare(tester);
    final queue = _Queue();
    final photo = (await tester.runAsync(_pitch))!;
    final dms = direct(
      [
        msg('1', 'sam', 'Sam Ortiz', 'Who has the cones?', at(17, 40)),
        msg(
          '2',
          'u1',
          'Alex Kim',
          'I do. Bringing the discs too.',
          at(17, 42),
          replyTo: const MessageReply(
            id: '1',
            authorId: 'sam',
            authorName: 'Sam Ortiz',
            text: 'Who has the cones?',
          ),
        ),
        msg(
          '3',
          'u1',
          'Alex Kim',
          '',
          at(17, 43),
          attachments: const [
            ChatAttachment(
              path: 'pitch.png',
              name: 'pitch.png',
              contentType: 'image/png',
              size: 1000,
            ),
          ],
        ),
        msg(
          '4',
          'sam',
          'Sam Ortiz',
          'Field 3 looks great. Can you get there a few minutes early so we '
              'can set up the lines before warm ups?',
          at(17, 50),
        ),
        msg('5', 'u1', 'Alex Kim', 'Yes, 5:45.', at(17, 52)),
        msg('6', 'u1', 'Alex Kim', 'Leaving now', at(17, 55)),
      ],
      read: at(17, 45),
      delivered: at(17, 53),
    );
    dms.files['pitch.png'] = photo;
    dms.outbox = queue.outbox;
    final gate = Gate();
    var refuse = true;
    dms.onQueuedSend = (_) async {
      if (!refuse) return gate.future;
      refuse = false;
      return const Result.error(ApiException('permission_denied', 'No'));
    };
    final vm = dmView('sam_u1', dms, queue);
    await tester.pumpWidget(
      app(DirectChatScreen(viewModel: vm), dmProviders(dms, queue)),
    );
    await settle(tester);
    vm.sendInstantly('This one was turned down');
    await settle(tester);
    queue.now = queue.now.add(const Duration(minutes: 1));
    vm.sendInstantly('And this one is on its way');
    await capture(tester, 'direct');
    // Ends the held send, so its time limit isn't left running.
    gate.complete();
    await settle(tester);
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
    queue.dispose();
  });

  testWidgets('one-to-one, waiting for a connection', skip: skip != null, (
    tester,
  ) async {
    await prepare(tester);
    final queue = _Queue();
    final dms = direct([
      msg('1', 'sam', 'Sam Ortiz', 'On the train, bad signal?', at(18, 1)),
      msg('2', 'u1', 'Alex Kim', 'A bit.', at(18, 2)),
    ], read: at(18, 3));
    dms.outbox = queue.outbox;
    final vm = dmView('sam_u1', dms, queue);
    await tester.pumpWidget(
      app(DirectChatScreen(viewModel: vm), dmProviders(dms, queue)),
    );
    await settle(tester);
    queue.offline();
    await settle(tester);
    vm.sendInstantly('Going into the tunnel');
    await settle(tester);
    queue.now = queue.now.add(const Duration(minutes: 1));
    vm.sendInstantly('Ok');
    await capture(tester, 'direct-waiting');
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
    queue.dispose();
  });

  /// The group thread; [open] shows the card of who has seen the newest.
  Future<void> group(WidgetTester tester, {required bool open}) async {
    await prepare(tester);
    final queue = _Queue();
    final dms = FakeDirectMessageRepository();
    dms.messages['g'] = [
      msg('1', 'jo', 'Jo Park', 'Who is driving Saturday?', at(17, 30)),
      msg('2', 'u1', 'Alex Kim', 'I can take three.', at(17, 31)),
      msg('3', 'sam', 'Sam Ortiz', 'Count me in.', at(17, 33)),
      msg('4', 'u1', 'Alex Kim', 'Pickup at my place, 7:30.', at(17, 40)),
      msg('5', 'u1', 'Alex Kim', 'Bring water.', at(17, 58)),
    ];
    dms.conversations['g'] = Conversation(
      id: 'g',
      participants: const ['jo', 'sam', 'coach', 'u1'],
      isGroup: true,
      name: 'Carpool to Mile High',
      names: const {
        'jo': 'Jo Park',
        'sam': 'Sam Ortiz',
        'coach': 'Riley Chen',
        'u1': 'Alex Kim',
      },
      lastMessage: 'Bring water.',
      lastMessageAt: at(17, 58),
      lastSenderId: 'u1',
      readAt: {'jo': at(17, 59), 'sam': at(17, open ? 59 : 35)},
      deliveredAt: {'sam': at(17, 45)},
    );
    final vm = dmView('g', dms, queue);
    await tester.pumpWidget(
      app(DirectChatScreen(viewModel: vm), dmProviders(dms, queue)),
    );
    if (open) {
      await settle(tester);
      await tester.tap(find.byType(SeenByButton));
    }
    await capture(tester, open ? 'seen' : 'group');
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
    queue.dispose();
  }

  testWidgets(
    'a group',
    skip: skip != null,
    (tester) => group(tester, open: false),
  );

  testWidgets(
    'a group, who has seen it',
    skip: skip != null,
    (tester) => group(tester, open: true),
  );

  testWidgets('the conversation menu', skip: skip != null, (tester) async {
    await prepare(tester);
    final queue = _Queue();
    final dms = direct([
      msg('1', 'sam', 'Sam Ortiz', 'See you at practice', at(17, 40)),
      msg('2', 'u1', 'Alex Kim', 'See you', at(17, 41)),
    ], read: at(17, 42));
    final vm = dmView('sam_u1', dms, queue);
    await tester.pumpWidget(
      app(DirectChatScreen(viewModel: vm), dmProviders(dms, queue)),
    );
    await settle(tester);
    await tester.tap(find.byTooltip('Conversation options'));
    await capture(tester, 'menu');
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
    queue.dispose();
  });

  testWidgets('a team room', skip: skip != null, (tester) async {
    await prepare(tester);
    final queue = _Queue();
    final teams = FakeTeamRepository();
    teams.teams['t1'] = const Team(
      id: 't1',
      name: 'Northside Flyers',
      division: Division.mixed,
      level: CompetitionLevel.club,
      city: 'Denver',
      ownerId: 'coach',
      members: {
        'coach': TeamRole.owner,
        'u1': TeamRole.player,
        'sam': TeamRole.player,
        'jo': TeamRole.player,
      },
      memberNames: {
        'coach': 'Riley Chen',
        'u1': 'Alex Kim',
        'sam': 'Sam Ortiz',
        'jo': 'Jo Park',
      },
      roles: {
        'c': CustomRole(id: 'c', name: 'Coach', color: 0xFFDC2626),
        'h': CustomRole(id: 'h', name: 'Handler', color: 0xFF2563EB),
        'k': CustomRole(id: 'k', name: 'Captain', color: 0xFF059669),
      },
      memberRoles: {
        'coach': {'c'},
        'sam': {'h'},
        'u1': {'k'},
      },
    );
    final chats = FakeChatRepository()..seedVoice = false;
    chats.rooms['general'] = ChatRoom.general();
    chats.teamOf['r:general'] = 't1';
    chats.messages['general'] = [
      msg(
        '1',
        'coach',
        'Riley Chen',
        'Practice Thursday is all zone offence. Handlers, come early.',
        at(17, 20),
      ),
      msg('2', 'sam', 'Sam Ortiz', "I'll bring the cones.", at(17, 31)),
      msg('3', 'u1', 'Alex Kim', 'I have the discs.', at(17, 34)),
      msg('4', 'jo', 'Jo Park', 'Running ten minutes late.', at(17, 50)),
    ];
    chats.outbox = queue.outbox;
    final gate = Gate();
    var refuse = true;
    chats.onQueuedSend = (_) async {
      if (!refuse) return gate.future;
      refuse = false;
      return const Result.error(ApiException('permission_denied', 'No'));
    };
    final vm = ChatRoomViewModel(
      teamId: 't1',
      roomId: 'general',
      teamRepository: teams,
      chatRepository: chats,
      notificationRepository: FakeNotificationRepository(),
      authRepository: queue.auth,
      filePicker: FakeFilePickerService(),
      outbox: queue.outbox,
    );
    await tester.pumpWidget(
      app(ChatRoomScreen(viewModel: vm), [
        () => Provider<TeamRepository>.value(value: teams),
        () => Provider<ChatRepository>.value(value: chats),
        () =>
            ChangeNotifierProvider<PeopleRepository>(create: (_) => _people()),
        () => Provider<NotificationRepository>.value(
          value: FakeNotificationRepository(),
        ),
        () => ChangeNotifierProvider<AuthRepository>.value(value: queue.auth),
        () => Provider<FilePickerService>.value(value: FakeFilePickerService()),
        () => ChangeNotifierProvider<VoiceRepository>.value(
          value: FakeVoiceRepository(me: 'u1'),
        ),
      ]),
    );
    await settle(tester);
    vm.sendInstantly('This one was turned down');
    await settle(tester);
    queue.now = queue.now.add(const Duration(minutes: 1));
    vm.sendInstantly('And this one is on its way');
    await capture(tester, 'team');
    gate.complete();
    await settle(tester);
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
    queue.dispose();
  });
}
