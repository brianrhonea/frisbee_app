import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../domain/models/outbox.dart';
import '../../../data/repositories/chat/chat_repository.dart';
import '../../../data/services/pending_ids.dart';
import '../../../data/services/api_client.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/notification.dart';
import '../../../domain/models/team.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import 'message_thread_viewmodel.dart';
import '../../../domain/models/mentions.dart';

/// Backs a team chat room: its messages, the composer and attachments.
class ChatRoomViewModel extends MessageThreadViewModel {
  ChatRoomViewModel({
    required this.teamId,
    required this.roomId,
    required TeamRepository teamRepository,
    required ChatRepository chatRepository,
    required NotificationRepository notificationRepository,
    required super.authRepository,
    required super.filePicker,
    super.peopleRepository,
    super.draftRepository,
    super.outbox,
  }) : _chats = chatRepository,
       super(notificationRepository: notificationRepository) {
    toggleMuted = Command0<void>(
      () => notificationRepository.setRoomMuted(
        uid,
        teamId,
        roomId,
        muted: !muted,
      ),
    );
    togglePin = Command1<void, ChatMessage>(_togglePin);
    replacePin = Command1<void, (ChatMessage, String)>(
      (a) => _chats.pinMessage(teamId, roomId, a.$1.id, unpin: a.$2),
    );
    shareEvent = Command1<void, String>((eventId) async {
      // One id per share, kept until it lands: a retry is the same card.
      final r = await _chats.shareEvent(
        teamId,
        roomId,
        eventId,
        id: (_shareIds[eventId] ??= ActionId()).value,
      );
      if (r is Ok) _shareIds.remove(eventId);
      return r;
    });
    _subs = [
      notificationRepository.watchPreferences(uid).listen((p) {
        _prefs = p;
        notifyListeners();
      }, onError: (_) {}),
      teamRepository.watchTeam(teamId).listen((t) {
        _team = t;
        _teamLoaded = true;
        _markRead();
        notifyListeners();
      }, onError: _onError),
      _chats.watchRoom(teamId, roomId).listen((r) {
        _room = r;
        _roomLoaded = true;
        _markRead();
        notifyListeners();
      }, onError: _onError),
      // Pins are read like messages, so only by those who can read the room.
      _chats.watchPins(teamId, roomId).listen((p) {
        _pins = p;
        notifyListeners();
      }, onError: (_) {}),
    ];
    startMessages();
  }

  final String teamId;
  final String roomId;
  final ChatRepository _chats;
  late final List<StreamSubscription<Object?>> _subs;

  Team? _team;
  bool _teamLoaded = false;
  ChatRoom? _room;
  bool _roomLoaded = false;
  Object? _error;
  NotificationPreferences? _prefs;

  Team? get team => _team;

  /// The room's lastAt when it was last marked read from here.
  DateTime? _markedAt;

  /// While the room is open, each new message counts as read (the inbox's
  /// and the room list's unread dots).
  void _markRead() {
    final last = _room?.lastAt;
    if (last == null || !access.canRead) return;
    if (_markedAt case final m? when !last.isAfter(m)) return;
    _markedAt = last;
    unawaited(_chats.markRead(teamId, roomId, uid));
  }

  /// Whether this room's notifications are silenced for the user.
  bool get muted => _prefs?.isRoomMuted(teamId, roomId) ?? false;

  late final Command0<void> toggleMuted;
  ChatRoom? get room => _room;
  bool get loaded => _teamLoaded && _roomLoaded;
  Object? get error => _error ?? messageError;

  ChatAccess get access => switch ((_team, _room)) {
    (final t?, final r?) => r.accessFor(t, uid),
    _ => ChatAccess.none,
  };

  @override
  bool get canWrite => access.canWrite;

  /// The owner and moderators delete anyone's messages.
  @override
  bool get canModerate =>
      _team?.roleOf(uid) == TeamRole.owner ||
      (_team?.has(uid, TeamPermission.moderate) ?? false);

  /// Like Discord, a member's name takes the color of their highest role
  /// that has one.
  @override
  int? nameColorOf(String uid) {
    for (final r in _team?.rolesOf(uid) ?? const <CustomRole>[]) {
      if (r.color != 0) return r.color;
    }
    return null;
  }

  /// Members who can manage chats change the room's name and access.
  bool get canManage => _team?.has(uid, TeamPermission.manageChats) ?? false;

  @override
  MentionTargets get mentionTargets {
    final t = _team;
    if (t == null) return MentionTargets.none;
    return MentionTargets(
      members: {
        for (final e in t.memberNames.entries)
          if (t.roleOf(e.key) != null) e.key: e.value,
      },
      roles: {for (final r in t.sortedRoles) r.id: r.name},
    );
  }

  @override
  bool get canMentionGroups => canManage;

  @override
  bool mentionsMe(MentionSpan span) => switch (span.kind) {
    MentionKind.everyone => true,
    MentionKind.user => span.id == uid,
    MentionKind.role =>
      _team?.rolesOf(uid).any((r) => r.id == span.id) ?? false,
  };

  // Pins (redesign F2) ------------------------------------------------------

  List<ChatMessage> _pins = const [];

  /// The room's pinned messages, newest pin first.
  List<ChatMessage> get pins => _pins;

  /// The pin shown in the strip at the top: the newest.
  ChatMessage? get latestPin => _pins.firstOrNull;

  /// The owner, and chat managers who can read the room, pin messages
  /// (through the API, so not in builds without it).
  bool get canPin =>
      _chats.canUseChatExtras &&
      access.canRead &&
      (_team?.has(uid, TeamPermission.manageChats) ?? false);

  /// From the live pins only: older pages of messages aren't live.
  bool isPinned(ChatMessage m) => _pins.any((p) => p.id == m.id);

  /// Pins [m], or unpins it if it's pinned. A full room fails with
  /// [PinsFullException]: the view asks which pin to take down
  /// ([replacePin]).
  late final Command1<void, ChatMessage> togglePin;

  /// Pins the message in place of the pin with the given id.
  late final Command1<void, (ChatMessage, String)> replacePin;

  Future<Result<void>> _togglePin(ChatMessage m) async {
    if (isPinned(m)) return _chats.unpinMessage(teamId, roomId, m.id);
    if (_pins.length >= chatPinsMax) return Result.error(PinsFullException(m));
    final result = await _chats.pinMessage(teamId, roomId, m.id);
    // The server counted pins this listener hadn't seen yet.
    if (result case Error(error: ApiException(code: 'failed_precondition'))) {
      return Result.error(PinsFullException(m));
    }
    return result;
  }

  // Event cards (redesign F3) -----------------------------------------------

  /// Whoever can post here and create the team's events shares an
  /// upcoming one as a card (through the API).
  bool get canShareEvents =>
      _chats.canUseChatExtras &&
      access.canWrite &&
      (_team?.has(uid, TeamPermission.manageEvents) ?? false);

  late final Command1<void, String> shareEvent;
  final _shareIds = <String, ActionId>{};

  // Polls (redesign F33) ------------------------------------------------------

  /// Whoever can post here asks a poll (through the API).
  bool get canPoll => _chats.canUseChatExtras && access.canWrite;

  /// The owner and chat managers close anyone's poll.
  bool get canManagePolls =>
      access.canRead && (_team?.has(uid, TeamPermission.manageChats) ?? false);

  /// A voter's name on the team.
  String nameOf(String uid) => _team?.nameOf(uid) ?? 'Member';

  /// The chat repository, for the poll card and form view models.
  ChatRepository get chatRepository => _chats;

  @override
  OutboxKind get outboxKind => OutboxKind.teamChat;

  @override
  String get outboxTarget => teamChatTarget(teamId, roomId);

  @override
  String get noticeKey => 'chat_${teamId}_$roomId';

  @override
  List<String> get otherNoticeKeys => ['mention_${teamId}_$roomId'];

  @override
  Stream<List<ChatMessage>> watchMessages(int limit) =>
      _chats.watchMessages(teamId, roomId, limit: limit);

  @override
  Future<Result<List<ChatMessage>>> fetchOlder(ChatMessage before, int limit) =>
      _chats.fetchOlderMessages(teamId, roomId, before: before, limit: limit);

  @override
  Future<Result<void>> postMessage(
    AppUser author,
    String text,
    List<NewAttachment> attachments, {
    MessageReply? replyTo,
  }) => _chats.sendMessage(
    teamId,
    roomId,
    author: author,
    text: text,
    attachments: attachments,
    replyTo: replyTo,
  );

  @override
  bool get sendsInstantly => true;

  @override
  Result<String> queueMessage(
    String text,
    List<NewAttachment> attachments, {
    MessageReply? replyTo,
  }) => _chats.queueMessage(
    teamId,
    roomId,
    text: text,
    attachments: attachments,
    replyTo: replyTo,
  );

  @override
  Future<Result<void>> setReaction(ChatMessage message, String? emoji) =>
      _chats.setReaction(teamId, roomId, message.id, uid, emoji);

  /// Anyone who can read the room reacts.
  @override
  bool get canReact => access.canRead;

  @override
  Future<Result<void>> removeMessage(ChatMessage message) =>
      _chats.deleteMessage(teamId, roomId, message);

  @override
  Future<Result<Uint8List>> download(ChatAttachment attachment) =>
      _chats.downloadAttachment(attachment);

  @override
  Future<Result<String>> streamUrl(ChatAttachment attachment) =>
      _chats.attachmentUrl(attachment);

  void _onError(Object e) {
    _error = e;
    _teamLoaded = true;
    _roomLoaded = true;
    notifyListeners();
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    toggleMuted.dispose();
    togglePin.dispose();
    replacePin.dispose();
    shareEvent.dispose();
    super.dispose();
  }
}

/// Pinning [message] needs one of the room's [chatPinsMax] pins taken down.
class PinsFullException implements Exception {
  const PinsFullException(this.message);

  final ChatMessage message;

  @override
  String toString() =>
      'This room has $chatPinsMax pinned messages. Unpin one first.';
}
