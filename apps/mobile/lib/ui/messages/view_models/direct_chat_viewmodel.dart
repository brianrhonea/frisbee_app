import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/direct_message/direct_message_repository.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/direct_message.dart';
import '../../../domain/models/outbox.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../chat/view_models/message_thread_viewmodel.dart';
import '../../chat/view_models/receipts.dart';

/// A private conversation with one other person.
class DirectChatViewModel extends MessageThreadViewModel {
  DirectChatViewModel({
    required this.conversationId,
    required DirectMessageRepository directMessageRepository,
    required super.authRepository,
    required super.filePicker,
    super.peopleRepository,
    super.notificationRepository,
    super.draftRepository,
    super.outbox,
  }) : _dms = directMessageRepository {
    accept = Command0<void>(
      () => _dms.answerRequest(conversationId, uid, accept: true),
    );
    decline = Command0<void>(
      () => _dms.answerRequest(conversationId, uid, accept: false),
    );
    toggleArchived = Command0<void>(
      () => _dms.setArchived(conversationId, uid, archived: !isArchived),
    );
    clear = Command0<void>(() => _dms.clearConversation(conversationId, uid));
    leave = Command0<void>(() => _dms.removeFromGroup(conversationId, uid));
    removeMember = Command1<void, String>(
      (member) => _dms.removeFromGroup(conversationId, member),
    );
    rename = Command1<void, String>((name) {
      final n = name.trim();
      if (n.length > Conversation.maxGroupName) {
        return Future.value(
          Result.error(
            Exception(
              'Names are up to ${Conversation.maxGroupName} characters',
            ),
          ),
        );
      }
      return _dms.renameGroup(conversationId, n);
    });
    setSendReceipts = Command1<void, bool>(_setSendReceipts);
    // Until both settings are known, no read is shown.
    _receiptsSub = _dms.watchReadReceipts(uid).listen((on) {
      _receipts = on;
      _receiptsLoaded = true;
      notifyListeners();
    }, onError: (Object _) {});
    _offSub = _dms.watchReceiptsOff(uid).listen((off) {
      _offHere = off.contains(conversationId);
      _offLoaded = true;
      notifyListeners();
    }, onError: (Object _) {});
    _sub = _dms
        .watchConversation(conversationId, uid: uid)
        .listen(
          (c) {
            _conversation = c;
            _loaded = true;
            if (c != null) lookUpPeople(c.othersThan(uid));
            _markRead();
            notifyListeners();
          },
          onError: (Object e) {
            _error = e;
            _loaded = true;
            notifyListeners();
          },
        );
    startMessages();
    startTyping();
  }

  final String conversationId;
  final DirectMessageRepository _dms;
  late final StreamSubscription<Conversation?> _sub;
  late final StreamSubscription<bool> _receiptsSub;
  late final StreamSubscription<Set<String>> _offSub;

  /// The account-wide setting.
  bool _receipts = true;
  bool _receiptsLoaded = false;

  /// Whether they're off for this conversation.
  bool _offHere = false;
  bool _offLoaded = false;

  /// The value being saved for this conversation, if one is.
  bool? _saving;

  /// Turns read receipts on or off for this conversation alone.
  late final Command1<void, bool> setSendReceipts;

  /// Whether the menu offers the switch: one-to-one, once both settings
  /// are known.
  bool get receiptSwitchShown =>
      _conversation != null && !isGroup && _receiptsLoaded && _offLoaded;

  /// Off for the whole account (Settings), so it can't be turned on here.
  bool get accountReceiptsOn => _receipts;

  bool get sendsReceiptsHere => _receipts && (_saving ?? !_offHere);

  Future<Result<void>> _setSendReceipts(bool on) async {
    _saving = on;
    notifyListeners();
    final result = await _dms.setConversationReadReceipts(
      conversationId,
      on: on,
    );
    if (result is Ok) _offHere = !on;
    _saving = null;
    notifyListeners();
    // A read held back while turning off goes now.
    _markRead();
    return result is Ok
        ? result
        : Result.error(const ReceiptsNotSavedException());
  }

  /// Ticks are for one-to-one; a group says who has seen it instead.
  @override
  bool get showsReceipts => !isGroup;

  /// Reads show only while the user sends their own here (turned on, it
  /// waits for the save), and never for a request not yet accepted.
  @override
  bool get mayShowRead =>
      !isPending &&
      _receiptsLoaded &&
      _offLoaded &&
      _receipts &&
      !_offHere &&
      _saving != false;

  @override
  DeliveryState receiptOf(ChatMessage message) {
    final c = _conversation;
    final at = message.createdAt;
    if (c == null || at == null) return DeliveryState.sent;
    final others = c.othersThan(uid);
    bool has(Map<String, DateTime> times, String p) =>
        times[p] != null && !times[p]!.isBefore(at);
    return receiptState(
      delivered:
          others.isNotEmpty &&
          others.every((p) => has(c.deliveredAt, p) || has(c.readAt, p)),
      read: others.isNotEmpty && others.every((p) => has(c.readAt, p)),
      receiptsApply: mayShowRead,
    );
  }

  Conversation? _conversation;
  bool _loaded = false;
  bool _marking = false;

  /// The last message already marked read. Until the server fills in the
  /// read time, snapshots still look unread; this keeps them from writing
  /// again.
  DateTime? _markedUpTo;
  Object? _error;

  bool get loaded => _loaded;
  Conversation? get conversation => _conversation;
  Object? get error => _error ?? messageError;

  String get otherName => _conversation?.otherName(uid) ?? '';

  bool get isGroup => _conversation?.isGroup ?? false;

  /// The other person's name, or the group's.
  String get title => _conversation?.titleFor(uid) ?? '';

  /// A group's members, the user first, then by name.
  List<({String uid, String name})> get members {
    final c = _conversation;
    if (c == null) return const [];
    final list = [
      for (final p in c.participants)
        (uid: p, name: p == uid ? 'You' : (c.names[p] ?? 'Someone')),
    ];
    list.sort((a, b) {
      if (a.uid == uid) return -1;
      if (b.uid == uid) return 1;
      return a.name.toLowerCase().compareTo(b.name.toLowerCase());
    });
    return list;
  }

  bool get canAddPeople => _conversation?.canAddTo(uid) ?? false;

  /// Rename and leave: ordinary groups, not a tournament's chat.
  bool get canChangeGroup => _conversation?.canChange(uid) ?? false;

  /// The hosted tournament a tournament chat is about.
  String? get tournamentId => _conversation?.tournamentId;

  bool canRemove(String member) =>
      _conversation?.canRemove(uid, member) ?? false;

  /// Whether [member] started the group.
  bool isCreator(String member) => _conversation?.createdBy == member;

  /// Leaves the group; its messages are gone for the user.
  late final Command0<void> leave;

  /// Takes someone out of the group (its creator only).
  late final Command1<void, String> removeMember;

  late final Command1<void, String> rename;

  /// A message request to the user: they read it without the sender
  /// knowing, then accept or delete it.
  bool get isRequest => _conversation?.isRequestFor(uid) ?? false;

  /// A request the user sent that hasn't been accepted yet.
  bool get isPending => _conversation?.isPendingFrom(uid) ?? false;

  bool get isArchived => _conversation?.isArchived ?? false;

  /// Moves a request to the inbox, with read receipts from then on.
  late final Command0<void> accept;

  /// Deletes a request; the sender isn't told.
  late final Command0<void> decline;

  /// Archives the conversation, or brings it back to the inbox.
  late final Command0<void> toggleArchived;

  /// Deletes the conversation for the user only.
  late final Command0<void> clear;

  @override
  DateTime? get hiddenBefore => _conversation?.hiddenBefore;

  /// The other person's uid in a one-to-one chat; null in a group.
  String? get otherId =>
      _conversation == null || isGroup ? null : _conversation!.otherId(uid);

  /// The other person's username, once looked up.
  String? get otherUsername =>
      _conversation == null ? null : usernameOf(_conversation!.otherId(uid));

  @override
  bool get canWrite =>
      (_conversation?.participants.contains(uid) ?? false) && !isRequest;

  /// Opening the conversation reads it.
  void _markRead() {
    final c = _conversation;
    // While receipts are being turned off, the server may not know yet.
    if (_marking || c == null || _saving == false) return;
    if (!c.isUnread(uid) && !c.isUnreadRequest(uid)) return;
    if (_markedUpTo != null && _markedUpTo == c.lastMessageAt) return;
    _markedUpTo = c.lastMessageAt;
    _marking = true;
    // The server decides what the others see of it.
    _dms
        .markRead(conversationId, uid, upTo: c.lastMessageAt)
        .whenComplete(() => _marking = false);
  }

  /// "Seen by N" under a group's newest message, when it's the user's:
  /// groups always show read receipts.
  @override
  String? receiptFor(ChatMessage message, {bool Function(String uid)? hidden}) {
    final c = _conversation;
    if (c == null || c.lastSenderId != uid) return null;
    if (messages.lastOrNull?.id != message.id) return null;
    return seenLabel(message, hidden: hidden);
  }

  /// "Seen by N" or "Seen by everyone" for [message], whether or not it is
  /// still the newest; null while nobody shown has seen it.
  @override
  String? seenLabel(ChatMessage message, {bool Function(String uid)? hidden}) {
    final seen = seenBy(message, hidden: hidden).length;
    if (seen == 0) return null;
    final others = _conversation!
        .othersThan(uid)
        .where((p) => !(hidden?.call(p) ?? false))
        .length;
    return seen >= others ? 'Seen by everyone' : 'Seen by $seen';
  }

  /// Current members who've read as far as [message]; someone blocked is
  /// left out, as their messages are.
  @override
  List<String> seenBy(
    ChatMessage message, {
    bool Function(String uid)? hidden,
  }) {
    final c = _conversation;
    if (c == null || !c.isGroup || message.authorId != uid) return const [];
    // The newest is measured as the inbox does; an older one, by itself.
    final newest =
        messages.lastOrNull?.id == message.id && c.lastSenderId == uid;
    final sent = newest ? c.lastMessageAt : message.createdAt;
    if (sent == null) return const [];
    return [
      for (final p in c.othersThan(uid))
        if (!(hidden?.call(p) ?? false))
          if (c.readAt[p] case final at? when !at.isBefore(sent)) p,
    ];
  }

  @override
  String get noticeKey => 'dm_$conversationId';

  @override
  OutboxKind get outboxKind => OutboxKind.directMessage;

  @override
  String get outboxTarget => conversationId;

  @override
  bool get showsTyping => true;

  @override
  Stream<Map<String, DateTime?>> watchTyping() =>
      _dms.watchTyping(conversationId);

  @override
  Future<void> sendTyping({required bool typing}) =>
      _dms.setTyping(conversationId, uid, typing: typing);

  @override
  String memberName(String uid) =>
      _conversation?.names[uid] ?? super.memberName(uid);

  @override
  Stream<List<ChatMessage>> watchMessages(int limit) =>
      _dms.watchMessages(conversationId, limit: limit);

  @override
  Future<Result<List<ChatMessage>>> fetchOlder(ChatMessage before, int limit) =>
      _dms.fetchOlderMessages(conversationId, before: before, limit: limit);

  /// Two people talk in bubbles; a group reads like a team chat.
  @override
  ThreadStyle get style => isGroup ? ThreadStyle.feed : ThreadStyle.bubbles;

  @override
  Future<Result<void>> postMessage(
    AppUser author,
    String text,
    List<NewAttachment> attachments, {
    MessageReply? replyTo,
  }) => _dms.sendMessage(
    conversationId,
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
  }) => _dms.queueMessage(
    conversationId,
    text: text,
    attachments: attachments,
    replyTo: replyTo,
  );

  @override
  Future<Result<void>> setReaction(ChatMessage message, String? emoji) =>
      _dms.setReaction(conversationId, message.id, uid, emoji);

  /// Not on a message request until it's accepted, nor once declined.
  @override
  bool get canReact => !(_conversation?.isUnansweredBy(uid) ?? false);

  @override
  Future<Result<void>> removeMessage(ChatMessage message) =>
      _dms.deleteMessage(conversationId, message);

  @override
  Future<Result<Uint8List>> download(ChatAttachment attachment) =>
      _dms.downloadAttachment(attachment);

  @override
  Future<Result<String>> streamUrl(ChatAttachment attachment) =>
      _dms.attachmentUrl(attachment);

  @override
  void dispose() {
    accept.dispose();
    decline.dispose();
    toggleArchived.dispose();
    clear.dispose();
    leave.dispose();
    removeMember.dispose();
    rename.dispose();
    _sub.cancel();
    _receiptsSub.cancel();
    _offSub.cancel();
    setSendReceipts.dispose();
    super.dispose();
  }
}

/// The switch for this conversation couldn't be saved.
class ReceiptsNotSavedException implements Exception {
  const ReceiptsNotSavedException();

  @override
  String toString() => "Couldn't save read receipts. Try again.";
}
