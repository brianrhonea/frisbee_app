import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/chat.dart';
import '../../../routing/routes.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/status_views.dart';
import '../../core/ui/view_model_host.dart';
import '../view_models/chat_list_viewmodel.dart';
import '../view_models/chat_room_viewmodel.dart';
import '../view_models/voice_channel_viewmodel.dart';
import 'chat_extras.dart';
import 'pinned_messages_screen.dart';
import 'chat_polls.dart';
import 'chat_layout.dart';
import 'chat_tab.dart';
import 'message_thread_view.dart';
import 'voice_channel_view.dart';
import '../../../domain/models/moderation.dart';
import '../../../routing/team_chat_links.dart';

/// A team chat room opened as its own page. Phones show it full screen
/// with the chat panel (the room list) behind the top-left Chats button;
/// wide windows show the room list beside it.
///
/// Routed, it sits inside a [TeamChatFrame] (one per team, see the router)
/// that owns the list and the panel, so switching rooms swaps only the room
/// under them. On its own (tests), it brings its own frame.
class ChatRoomScreen extends StatelessWidget {
  const ChatRoomScreen({super.key, required this.viewModel});

  final ChatRoomViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final room = ChatRoomView(viewModel: viewModel);
    if (_ChatFrameScope.maybeOf(context) != null) return room;
    return TeamChatFrame(
      teamId: viewModel.teamId,
      roomId: viewModel.roomId,
      child: room,
    );
  }
}

/// A team's chat around the open room [child]: the room list (the panel on
/// phones, a column on wide windows) and switching between rooms.
///
/// Switching rooms is in place, the way Discord and Slack do it: the room
/// under the panel changes at once and the panel slides away to show it.
/// The router's `replace` keeps this page (and this frame) and swaps only
/// [child], so no page slides in over the old room and back still leaves
/// chat. Keep this frame keyed by team, and [child] keyed by room.
class TeamChatFrame extends StatefulWidget {
  const TeamChatFrame({
    super.key,
    required this.teamId,
    required this.roomId,
    required this.child,
  });

  final String teamId;
  final String roomId;
  final Widget child;

  @override
  State<TeamChatFrame> createState() => _TeamChatFrameState();
}

class _TeamChatFrameState extends State<TeamChatFrame> {
  final _scaffold = GlobalKey<ScaffoldState>();

  @override
  Widget build(BuildContext context) {
    return ViewModelHost(
      create: (c) => ChatListViewModel(
        teamId: widget.teamId,
        teamRepository: c.read(),
        chatRepository: c.read(),
        authRepository: c.read(),
        voiceRepository: c.read(),
        notificationRepository: c.read(),
      ),
      builder: (context, listVm) {
        void open(String id) {
          if (id != widget.roomId) {
            context.replace(
              inSameContext(context, Routes.chatRoom(widget.teamId, id)),
            );
          }
        }

        return LayoutBuilder(
          builder: (context, constraints) {
            if (isChatSplit(constraints)) {
              return Scaffold(
                appBar: AppBar(
                  title: ListenableBuilder(
                    listenable: listVm,
                    builder: (_, _) => Text(listVm.team?.name ?? 'Chat'),
                  ),
                ),
                body: ChatSplit(
                  list: RoomList(
                    viewModel: listVm,
                    selectedId: widget.roomId,
                    onOpen: open,
                  ),
                  detail: _ChatFrameScope(child: widget.child),
                ),
              );
            }
            return Scaffold(
              key: _scaffold,
              drawer: ListenableBuilder(
                listenable: listVm,
                builder: (context, _) => ChatDrawer(
                  title: listVm.team?.name ?? 'Team',
                  list: RoomList(
                    viewModel: listVm,
                    selectedId: widget.roomId,
                    onOpen: (id) {
                      // Swap the room under the panel first, then close the
                      // panel over it: one motion, the old room never shows.
                      open(id);
                      Navigator.pop(context); // close the panel
                    },
                  ),
                ),
              ),
              body: _ChatFrameScope(
                openPanel: () => _scaffold.currentState?.openDrawer(),
                child: widget.child,
              ),
            );
          },
        );
      },
    );
  }
}

/// Marks a room as inside a [TeamChatFrame]; [openPanel] opens the frame's
/// room panel (phones only).
class _ChatFrameScope extends InheritedWidget {
  const _ChatFrameScope({required super.child, this.openPanel});

  final VoidCallback? openPanel;

  static _ChatFrameScope? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<_ChatFrameScope>();

  @override
  bool updateShouldNotify(_ChatFrameScope old) =>
      (old.openPanel == null) != (openPanel == null);
}

/// A room's header and messages. [leading] replaces the back button; inside
/// a [TeamChatFrame] on phones it defaults to the Chats button that opens
/// the frame's room panel.
class ChatRoomView extends StatelessWidget {
  const ChatRoomView({super.key, required this.viewModel, this.leading});

  final ChatRoomViewModel viewModel;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    return ListenableBuilder(
      listenable: vm,
      builder: (context, _) {
        final room = vm.room;
        void openSettings() => context.push(
          inSameContext(context, Routes.chatRoomSettings(vm.teamId, vm.roomId)),
        );
        final team = vm.team;
        final count = team?.members.length ?? 0;
        final readable = room != null && vm.access.canRead;
        final openPanel = _ChatFrameScope.maybeOf(context)?.openPanel;
        final bar = ChatHeaderBar(
          leading:
              leading ??
              (openPanel == null ? null : ChatListButton(onPressed: openPanel)),
          avatar: readable
              ? TeamBadge(size: 36, community: team?.isCommunity ?? false)
              : null,
          title: readable
              ? [
                  ?team?.name,
                  room.isGeneral
                      ? ((team?.isCommunity ?? false)
                            ? 'Community chat'
                            : 'Team chat')
                      : room.name,
                ].join(' · ')
              : null,
          subtitle: readable
              ? [
                  if (room.isVoice)
                    'Voice channel'
                  else if (count > 0)
                    '$count ${count == 1 ? 'member' : 'members'}',
                  if (team != null) room.audienceOn(team),
                ].join(' · ')
              : null,
          actions: [
            if ((readable && !room.isVoice) || (room != null && vm.canManage))
              PopupMenuButton<_RoomAction>(
                tooltip: 'Room options',
                icon: Icon(
                  vm.muted ? Icons.notifications_off_outlined : Icons.more_vert,
                ),
                onSelected: (a) => switch (a) {
                  _RoomAction.pinned => openPinnedMessages(context, vm),
                  _RoomAction.mute => vm.toggleMuted.execute(),
                  _RoomAction.settings => openSettings(),
                },
                itemBuilder: (_) => [
                  if (readable && !room.isVoice)
                    PopupMenuItem(
                      key: const Key('room-pinned'),
                      value: _RoomAction.pinned,
                      child: ListTile(
                        leading: const Icon(Icons.push_pin_outlined),
                        title: const Text('Pinned messages'),
                        trailing: vm.pins.isEmpty
                            ? null
                            : Text('${vm.pins.length}'),
                      ),
                    ),
                  if (readable && !room.isVoice)
                    PopupMenuItem(
                      value: _RoomAction.mute,
                      enabled: !vm.toggleMuted.running,
                      child: ListTile(
                        leading: Icon(
                          vm.muted
                              ? Icons.notifications_outlined
                              : Icons.notifications_off_outlined,
                        ),
                        title: Text(
                          vm.muted
                              ? 'Unmute notifications'
                              : 'Mute notifications',
                        ),
                      ),
                    ),
                  if (vm.canManage)
                    const PopupMenuItem(
                      value: _RoomAction.settings,
                      child: ListTile(
                        leading: Icon(Icons.tune),
                        title: Text('Room settings'),
                      ),
                    ),
                ],
              ),
            const SizedBox(width: 4),
          ],
        );
        final Widget body;
        if (!vm.loaded) {
          body = const LoadingState();
        } else if (room == null || !vm.access.canRead) {
          body = room == null && vm.error != null
              ? ErrorState(error: vm.error)
              : EmptyState(
                  icon: Icons.lock_outline,
                  title: room == null
                      ? 'Room not available'
                      : "You're not in this room",
                  message: room == null
                      ? 'It may have been deleted.'
                      : vm.canManage
                      ? 'Give yourself access in the room settings.'
                      : 'Ask a coach or captain for access.',
                  action: room != null && vm.canManage
                      ? FilledButton.tonal(
                          onPressed: openSettings,
                          child: const Text('Room settings'),
                        )
                      : null,
                );
        } else if (room.isVoice) {
          body = SafeArea(
            top: false,
            child: ViewModelHost(
              key: ValueKey('voice-${vm.teamId}-${vm.roomId}'),
              create: (c) => VoiceChannelViewModel(
                teamId: vm.teamId,
                roomId: vm.roomId,
                teamRepository: c.read(),
                chatRepository: c.read(),
                voiceRepository: c.read(),
                authRepository: c.read(),
              ),
              builder: (_, voiceVm) => VoiceChannelView(viewModel: voiceVm),
            ),
          );
        } else {
          body = SafeArea(
            top: false,
            child: _RoomThread(viewModel: vm, handle: room.handle),
          );
        }
        return Scaffold(appBar: bar, body: body);
      },
    );
  }
}

enum _RoomAction { pinned, mute, settings }

/// A text room's thread, with its pins (redesign F2), event cards (F3) and
/// polls (F33): Pin in each message's long-press sheet for chat managers
/// (the pins are their own page, from the room's ⋯: openPinnedMessages),
/// and Share an event and Poll in the attach menu.
class _RoomThread extends StatefulWidget {
  const _RoomThread({required this.viewModel, required this.handle});

  final ChatRoomViewModel viewModel;
  final String handle;

  @override
  State<_RoomThread> createState() => _RoomThreadState();
}

class _RoomThreadState extends State<_RoomThread> {
  ChatRoomViewModel get vm => widget.viewModel;

  late final List<Command<void>> _commands = [
    vm.togglePin,
    vm.replacePin,
    vm.shareEvent,
  ];

  @override
  void initState() {
    super.initState();
    for (final c in _commands) {
      c.addListener(_onCommand);
    }
  }

  @override
  void dispose() {
    for (final c in _commands) {
      c.removeListener(_onCommand);
    }
    super.dispose();
  }

  void _onCommand() {
    for (final c in _commands) {
      if (c.result case Error(:final error)) {
        c.clearResult();
        if (error is PinsFullException) {
          showReplacePinSheet(context, vm, error.message);
        } else {
          showErrorSnackBar(context, error);
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) => MessageThreadView(
    viewModel: vm,
    emptyMessage: 'Say hello to the team.',
    readOnlyNotice: 'You can read this room but not post in it.',
    hintText: 'Message #${widget.handle}',
    isPinned: vm.isPinned,
    eventCard: (_, ChatEventRef e) => ChatEventCard(teamId: vm.teamId, ref: e),
    pollCard: (m, _) => ChatPollCard(room: vm, message: m),
    onTogglePin: vm.canPin ? vm.togglePin.execute : null,
    onShareEvent: vm.canShareEvents
        ? () => showShareEventSheet(context, vm)
        : null,
    onCreatePoll: vm.canPoll ? () => showCreatePollSheet(context, vm) : null,
    // Team chat between people who blocked each other still shows (the
    // team is shared), but can be reported to the team's admins and staff.
    reportTarget: (m) => TeamMessageReport(vm.teamId, vm.roomId, m.id),
  );
}
