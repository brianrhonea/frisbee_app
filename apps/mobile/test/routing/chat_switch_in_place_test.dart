// Owner 2026-12-16 (phone recording): picking another room from the room
// panel slid the panel away over the OLD room while the new room slid in
// from the right on top of it. Rooms now switch in place, the way Discord
// and Slack do: the room under the panel changes at once, the panel slides
// away to show it, no page slides, and back still leaves chat.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/routing/team_chat_links.dart';
import 'package:frisbee_app/ui/chat/widgets/chat_room_screen.dart';
import 'package:frisbee_app/ui/messages/widgets/inbox_screen.dart';
import 'package:frisbee_app/ui/teams/widgets/team_home_screen.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../testing/app_harness.dart';
import '../testing/fakes.dart';

String _path(GoRouter r) =>
    r.routerDelegate.currentConfiguration.last.matchedLocation;

/// The room ids of every ChatRoomScreen in the tree, offstage ones too.
List<String> _rooms(WidgetTester t) => [
  for (final s in t.widgetList<ChatRoomScreen>(
    find.byType(ChatRoomScreen, skipOffstage: false),
  ))
    s.viewModel.roomId,
];

Future<GoRouter> _openGeneralOverChats(WidgetTester t) async {
  await pumpFullApp(t);
  final router = GoRouter.of(t.element(find.byType(Scaffold).first));
  final chats =
      Provider.of<ChatRepository>(
            t.element(find.byType(Scaffold).first),
            listen: false,
          )
          as FakeChatRepository;
  chats.rooms
    ..['general'] = ChatRoom.general()
    ..['r2'] = const ChatRoom(id: 'r2', name: 'systems');
  router.go(Routes.messages);
  await t.pumpAndSettle();
  openTeamChatOverChats(
    t.element(find.byType(InboxScreen)),
    't1',
    roomId: 'general',
  );
  await t.pumpAndSettle();
  expect(_rooms(t), ['general']);
  return router;
}

void main() {
  testWidgets('picking a room in the panel swaps it under the panel: the old '
      'room never shows and no page slides in', (t) async {
    final router = await _openGeneralOverChats(t);
    final frame = t.state(find.byType(TeamChatFrame));

    await t.tap(find.byTooltip('Chats'));
    await t.pumpAndSettle();
    expect(find.byType(Drawer), findsOneWidget);

    await t.tap(
      find.descendant(of: find.byType(Drawer), matching: find.text('systems')),
    );
    await t.pump();
    await t.pump(const Duration(milliseconds: 60));

    // Mid-motion: only the new room exists (a page sliding in over the old
    // one would leave two), the panel is still closing over it, and the
    // frame (room list, panel) is the same one.
    expect(_path(router), '/over/teams/t1/chats/r2');
    expect(_rooms(t), ['r2']);
    expect(find.byType(Drawer), findsOneWidget);
    expect(identical(t.state(find.byType(TeamChatFrame)), frame), isTrue);

    await t.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(_rooms(t), ['r2']);
    expect(find.textContaining('systems'), findsWidgets);

    // The switch added no history: back goes to the team's chat list, then
    // to Chats.
    router.pop();
    await t.pumpAndSettle();
    expect(_rooms(t), isEmpty);
    expect(find.byType(TeamHomeScreen), findsOneWidget);
    router.pop();
    await t.pumpAndSettle();
    expect(find.byType(InboxScreen), findsOneWidget);
  });

  testWidgets('picking the open room just closes the panel', (t) async {
    final router = await _openGeneralOverChats(t);
    await t.tap(find.byTooltip('Chats'));
    await t.pumpAndSettle();
    await t.tap(
      find.descendant(of: find.byType(Drawer), matching: find.text('general')),
    );
    await t.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(_rooms(t), ['general']);
    expect(_path(router), '/over/teams/t1/chats/general');
  });

  testWidgets('switching twice keeps one room page and the same frame', (
    t,
  ) async {
    final router = await _openGeneralOverChats(t);
    final frame = t.state(find.byType(TeamChatFrame));
    for (final (name, id) in [('systems', 'r2'), ('general', 'general')]) {
      await t.tap(find.byTooltip('Chats'));
      await t.pumpAndSettle();
      await t.tap(
        find.descendant(of: find.byType(Drawer), matching: find.text(name)),
      );
      await t.pumpAndSettle();
      expect(_rooms(t), [id]);
      expect(_path(router), '/over/teams/t1/chats/$id');
    }
    expect(identical(t.state(find.byType(TeamChatFrame)), frame), isTrue);
    router.pop();
    await t.pumpAndSettle();
    expect(find.byType(TeamHomeScreen), findsOneWidget);
  });

  testWidgets('on a wide window the room list sits beside the room and a '
      'pick swaps the room without a page slide', (t) async {
    await pumpFullApp(t, size: const Size(1200, 900));
    final router = GoRouter.of(t.element(find.byType(Scaffold).first));
    final chats =
        Provider.of<ChatRepository>(
              t.element(find.byType(Scaffold).first),
              listen: false,
            )
            as FakeChatRepository;
    chats.rooms
      ..['general'] = ChatRoom.general()
      ..['r2'] = const ChatRoom(id: 'r2', name: 'systems');
    router.go(Routes.teamChat('t1'));
    await t.pumpAndSettle();
    router.push(Routes.chatRoom('t1', 'general'));
    await t.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(find.byTooltip('Chats'), findsNothing);

    await t.tap(
      find
          .descendant(
            of: find.byType(TeamChatFrame),
            matching: find.text('systems'),
          )
          .first,
    );
    await t.pump();
    await t.pump(const Duration(milliseconds: 60));
    expect(_rooms(t), ['r2']);
    await t.pumpAndSettle();
    expect(_path(router), '/teams/t1/chats/r2');
  });
}
