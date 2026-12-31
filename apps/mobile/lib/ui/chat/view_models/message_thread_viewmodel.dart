import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../domain/models/outbox.dart';
import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/draft/message_draft_repository.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/people/people_repository.dart';
import '../../../data/services/file_picker_service.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../utils/command.dart';
import '../../../utils/on_screen.dart';
import '../../../utils/pending_removals.dart';
import '../../../utils/result.dart';
import '../../../domain/models/mentions.dart';
import '../../../domain/models/meta_flags.dart';

/// How a thread lays out its messages.
enum ThreadStyle {
  /// Like a phone's messages app: the user's on the right, the other
  /// person's on the left, in bubbles, without names or faces. For a
  /// conversation between two people.
  bubbles,

  /// Like Discord: everyone on the left, each run of messages under its
  /// author's photo and name. For groups and team chats.
  feed,
}

/// Where one of the user's own messages stands.
enum DeliveryState {
  /// On its way to the server.
  sending,

  /// Held back until it can go (offline, or a try that didn't get through).
  waiting,

  /// The server has it.
  sent,

  /// It reached everyone else.
  delivered,

  /// Everyone else has read it, and that may be shown.
  read,

  /// Turned down; the user retries or deletes it.
  failed,
}

/// A list of messages with a composer: shared by team chat rooms and
/// direct messages. Subclasses say where messages come from and go.
abstract class MessageThreadViewModel extends ChangeNotifier {
  MessageThreadViewModel({
    required AuthRepository authRepository,
    required FilePickerService filePicker,
    PeopleRepository? peopleRepository,
    NotificationRepository? notificationRepository,
    MessageDraftRepository? draftRepository,
    OutboxRepository? outbox,
  }) : _auth = authRepository,
       _picker = filePicker,
       _people = peopleRepository,
       _notices = notificationRepository,
       _draftStore = draftRepository,
       _outbox = outbox {
    outbox?.addListener(_onOutbox);
    if (notificationRepository != null) {
      _lifecycle = _tryLifecycleListener(_markSeen);
    }
    send = Command1<void, String>(_send);
    pickFiles = Command1<void, bool>(_pickFiles);
    takePhoto = Command0<void>(() => _capture(_picker.takePhoto));
    recordVideo = Command0<void>(
      () => _picker.videoUploads
          ? _capture(_picker.recordVideo)
          : Future.value(const Result.error(videoUploadsClosed)),
    );
    deleteMessage = Command1<void, ChatMessage>(_delete);
    saveAttachment = Command1<bool, ChatAttachment>(_saveAttachment);
    react = Command1<void, (ChatMessage, String)>((a) => _react(a.$1, a.$2));
  }

  static const pageSize = 50;

  final AuthRepository _auth;
  final FilePickerService _picker;
  final PeopleRepository? _people;
  final NotificationRepository? _notices;
  final MessageDraftRepository? _draftStore;
  final OutboxRepository? _outbox;
  AppLifecycleListener? _lifecycle;

  /// The newest message from someone else already marked seen.
  String? _seenUpTo;
  StreamSubscription<List<ChatMessage>>? _messageSub;

  /// Sends the composer's text with the pending attachments.
  late final Command1<void, String> send;

  /// Adds files to the pending attachments; true picks photos only.
  late final Command1<void, bool> pickFiles;

  /// Adds a photo from the camera to the pending attachments.
  late final Command0<void> takePhoto;

  /// Adds a video, with sound, from the camera to the pending attachments.
  late final Command0<void> recordVideo;

  /// Whether the camera can be used here (phones).
  bool get canUseCamera => _picker.canUseCamera;
  late final Command1<void, ChatMessage> deleteMessage;

  /// Messages deleted, hidden while "Undo" is offered.
  late final removals = PendingRemovals<ChatMessage>(
    keyOf: (m) => m.id,
    commit: deleteMessage.execute,
    onChange: notifyListeners,
  );

  // Instant sending ----------------------------------------------------------

  /// Whether Send clears the composer and shows the message at once, with
  /// the offline queue sending it in the background (direct and group
  /// conversations, and team rooms). Off (meeting chat), the composer waits
  /// for the server.
  bool get sendsInstantly => false;

  /// Whether that applies here: it needs the queue.
  bool get instant => sendsInstantly && _outbox != null && outboxKind != null;

  /// Hands a message to the queue and returns its id; threads that
  /// [sendsInstantly] override it.
  @protected
  Result<String> queueMessage(
    String text,
    List<NewAttachment> attachments, {
    MessageReply? replyTo,
  }) => Result.error(Exception('Not a queued thread'));

  /// Ids sent from here whose row hasn't slid in yet.
  final _entering = <String>{};

  /// Whether the row of [id] should slide in: true once.
  bool takeEntrance(String id) => _entering.remove(id);

  /// Sends [text] with the pending attachments and clears them now, when
  /// [instant]. An error leaves everything where it was.
  Result<void> sendInstantly(String text) {
    if (_auth.currentUser == null) {
      return Result.error(Exception('Not signed in'));
    }
    if (text.trim().isEmpty && _drafts.isEmpty) return const Result.ok(null);
    final reply = _replyingTo;
    // Before queueing, which redraws the thread with the new row in it.
    final attachments = List.of(_drafts);
    _drafts.clear();
    _replyingTo = null;
    final queued = queueMessage(
      text,
      attachments,
      replyTo: reply == null ? null : MessageReply.of(reply),
    );
    switch (queued) {
      case Error(:final error):
        _drafts.addAll(attachments);
        _replyingTo = reply;
        return Result.error(error);
      case Ok(:final value):
        _entering.add(value);
        _saveDraft('');
        if (_sentTypingAt != null) {
          _sentTypingAt = null;
          unawaited(sendTyping(typing: false));
        }
        notifyListeners();
        return const Result.ok(null);
    }
  }

  /// Tries a message the server turned down again.
  Future<void> retry(ChatMessage message) async => _outbox?.retry(message.id);

  /// Downloads an attachment and asks where to save it. False if cancelled.
  late final Command1<bool, ChatAttachment> saveAttachment;

  /// Reacts to a message with an emoji; the same one again takes it back,
  /// another replaces it.
  late final Command1<void, (ChatMessage, String)> react;

  /// How the messages are laid out.
  ThreadStyle get style => ThreadStyle.feed;

  /// Whether messages can be reacted to and replied to.
  bool get canReact => true;

  /// Whether tapping an author's name or photo opens their profile.
  bool get opensProfiles => true;

  // Replies ------------------------------------------------------------------

  ChatMessage? _replyingTo;

  /// The message the next one answers; null for none.
  ChatMessage? get replyingTo => _replyingTo;

  /// Starts a reply to [message]: it's quoted above the composer.
  void replyTo(ChatMessage message) {
    if (!canWrite || !canReact || (instant && isQueued(message))) return;
    _replyingTo = message;
    notifyListeners();
  }

  void cancelReply() {
    if (_replyingTo == null) return;
    _replyingTo = null;
    notifyListeners();
  }

  // Drafts -------------------------------------------------------------------

  /// Where this thread's unsent text is kept; null keeps none.
  @protected
  String? get draftKey => noticeKey;

  /// What was left unsent in the composer last time.
  String get draft => switch (draftKey) {
    final key? => _draftStore?.draft(key) ?? '',
    null => '',
  };

  void _saveDraft(String text) {
    if (draftKey case final key?) _draftStore?.save(key, text);
  }

  /// The newest [pageSize] messages, live.
  List<ChatMessage>? _live;

  /// Older messages: pages loaded with [loadMore], plus ones new messages
  /// pushed out of the live page. Oldest first.
  final _older = <ChatMessage>[];
  bool _olderExhausted = false;
  bool _loadingMore = false;
  bool _pagingFailed = false;

  /// Grows when cursor paging fails, as the fallback.
  int _limit = pageSize;
  Object? _messageError;
  final _drafts = <NewAttachment>[];
  final _downloads = <String, Future<Result<Uint8List>>>{};

  // Where messages come from and go.
  @protected
  Stream<List<ChatMessage>> watchMessages(int limit);

  /// Up to [limit] messages older than [before], oldest first.
  @protected
  Future<Result<List<ChatMessage>>> fetchOlder(ChatMessage before, int limit);
  @protected
  Future<Result<void>> postMessage(
    AppUser author,
    String text,
    List<NewAttachment> attachments, {
    MessageReply? replyTo,
  });
  @protected
  Future<Result<void>> removeMessage(ChatMessage message);
  @protected
  Future<Result<Uint8List>> download(ChatAttachment attachment);

  /// A URL to stream a video attachment from; threads without attachments
  /// have none.
  Future<Result<String>> streamUrl(ChatAttachment attachment) async =>
      Result.error(Exception('Videos aren\'t available here.'));

  bool get canWrite;

  /// A small note under [message], e.g. "Seen by 2"; null for none. People
  /// [hidden] says aren't shown don't count.
  String? receiptFor(
    ChatMessage message, {
    bool Function(String uid)? hidden,
  }) => null;

  /// Who has seen [message], where the thread lists that: the user's own
  /// in a group. Without anyone [hidden].
  List<String> seenBy(
    ChatMessage message, {
    bool Function(String uid)? hidden,
  }) => const [];

  /// "Seen by N" for [message], newest or not; null while nobody has.
  String? seenLabel(ChatMessage message, {bool Function(String uid)? hidden}) =>
      null;

  /// Where this thread's messages wait in the offline queue; none for
  /// threads that don't queue (meeting chat).
  @protected
  OutboxKind? get outboxKind => null;
  @protected
  String? get outboxTarget => null;

  void _onOutbox() {
    _reconcile();
    notifyListeners();
  }

  /// Drops queued messages the server's list now has.
  void _reconcile() {
    final outbox = _outbox;
    final live = _live;
    if (!instant || outbox == null || live == null) return;
    if (live.isNotEmpty) _dropArrived(outbox, live);
    _releaseOverdue();
  }

  Timer? _releaseTimer;
  bool _graceStarted = false;

  /// Lets go of accepted messages this loaded list never got.
  void _releaseOverdue() {
    final target = outboxTarget;
    if (_disposed || target == null) return;
    if (!_graceStarted) {
      _graceStarted = true;
      _outbox!.restartGrace(outboxKind!, target);
    }
    final wait = _outbox!.releaseOverdue(outboxKind!, target);
    _releaseTimer?.cancel();
    _releaseTimer = wait == null ? null : Timer(wait, _releaseOverdue);
  }

  void _dropArrived(OutboxRepository outbox, List<ChatMessage> live) {
    final pending = _pending;
    if (pending.isEmpty) return;
    final byId = {for (final m in live) m.id: m};
    final gone = <String>[];
    for (final job in pending.values) {
      if (byId[job.id] case final m?) {
        _keepBytes(job, m);
        gone.add(job.id);
      } else if (outbox.isDelivered(job.id) &&
          live.length >= _limit &&
          (live.first.createdAt?.isAfter(job.createdAt) ?? false)) {
        // Arrived while away, and since pushed out of the newest page.
        gone.add(job.id);
      }
    }
    if (gone.isNotEmpty) outbox.landed(gone);
  }

  /// The photos just sent are already here: don't download them back.
  void _keepBytes(OutboxJob job, ChatMessage m) {
    if (m.attachments.length != job.files.length) return;
    for (final (i, a) in m.attachments.indexed) {
      if (_outbox?.heldBytes(job.id, i) case final bytes?) {
        _downloads[a.path] ??= SynchronousFuture(Result.ok(bytes));
      }
    }
  }

  /// The user's messages waiting in the offline queue, by id.
  Map<String, OutboxJob> get _pending {
    final kind = outboxKind;
    final target = outboxTarget;
    final outbox = _outbox;
    if (kind == null || target == null || outbox == null) return const {};
    final jobs = sendsInstantly
        ? outbox.threadItems(kind, target)
        : outbox.jobsFor(kind, target);
    return {for (final j in jobs) j.id: j};
  }

  /// Whether [m] is still waiting to go out (sent offline).
  bool isQueued(ChatMessage m) => _pending.containsKey(m.id);

  /// Whether the user's messages carry ticks and every bubble its time:
  /// one-to-one conversations.
  bool get showsReceipts => false;

  /// How far [message], on the server, has got; [showsReceipts] threads
  /// override it.
  @protected
  DeliveryState receiptOf(ChatMessage message) => DeliveryState.sent;

  /// Whether a read may be shown right now.
  @protected
  bool get mayShowRead => false;

  /// The furthest each message has got, so an older snapshot can't take a
  /// tick back.
  final _reached = <String, DeliveryState>{};

  /// Where [m] stands, for the user's own messages in threads that
  /// [sendsInstantly] or show receipts; null elsewhere.
  DeliveryState? deliveryOf(ChatMessage m) {
    if (!(sendsInstantly || showsReceipts) || !isMine(m)) return null;
    if (_pending[m.id] case final job?) {
      if (job.state == OutboxState.failed) return DeliveryState.failed;
      return _outbox!.inFlight(job.id)
          ? DeliveryState.sending
          : DeliveryState.waiting;
    }
    if (m.createdAt == null) return DeliveryState.sending;
    if (!showsReceipts) return DeliveryState.sent;
    var state = receiptOf(m);
    if (_reached[m.id] case final before? when before.index > state.index) {
      state = before;
    }
    _reached[m.id] = state;
    return state == DeliveryState.read && !mayShowRead
        ? DeliveryState.delivered
        : state;
  }

  /// The line under [m]: whether it's waiting to send or was turned down,
  /// else its read receipt.
  String? statusFor(ChatMessage m, {bool Function(String uid)? hidden}) =>
      switch (_pending[m.id]) {
        null => receiptFor(m, hidden: hidden),
        OutboxJob(state: OutboxState.failed) when sendsInstantly =>
          'Failed to send',
        OutboxJob(:final id) when sendsInstantly =>
          _outbox!.inFlight(id) ? null : 'Waiting to send',
        OutboxJob(state: OutboxState.failed) =>
          'Not sent. Open "Waiting to send" to retry.',
        OutboxJob(state: OutboxState.sending) => 'Sending…',
        _ => 'Waiting to send',
      };

  /// Whether [m] was turned down by the server (shown in the error colour).
  bool isFailed(ChatMessage m) => _pending[m.id]?.state == OutboxState.failed;

  /// Whether messages can carry photos and files.
  bool get canAttach => true;

  /// Who the composer suggests for @mentions, and whose mentions messages
  /// draw (team chat; none in direct messages).
  MentionTargets get mentionTargets => MentionTargets.none;

  /// Whether the user can @mention everyone and roles (the owner, coaches,
  /// captains and chat managers; the notifications trigger agrees).
  bool get canMentionGroups => false;

  /// Whether [span] mentions the user: by name, a role of theirs, or
  /// everyone. Drawn brighter, as Discord does.
  bool mentionsMe(MentionSpan span) => false;

  /// The color (0xAARRGGBB) to show [uid]'s name in, from their top
  /// colored role, or null for the default.
  int? nameColorOf(String uid) => null;

  /// [uid]'s username, without the "@", once looked up; null if they
  /// have none or it hasn't arrived yet.
  String? usernameOf(String uid) => _people?.cached(uid)?.username;

  /// Looks up the usernames of [uids] not yet known, then redraws.
  @protected
  void lookUpPeople(Iterable<String> uids) {
    final people = _people;
    if (people == null) return;
    for (final id in uids.toSet()) {
      if (id.isEmpty || people.cached(id) != null) continue;
      people.person(id).then((p) {
        if (p?.username != null && !_disposed) notifyListeners();
      });
    }
  }

  bool _disposed = false;

  // Typing ------------------------------------------------------------------

  /// How often, at most, the user's typing is sent while they type.
  static const typingEvery = Duration(seconds: 3);

  /// How long someone counts as typing after their last keystroke shows.
  static const typingFor = Duration(seconds: 6);

  /// Whether this thread shows who's typing.
  bool get showsTyping => false;

  /// Where others' typing comes from; null where it isn't shown.
  @protected
  Stream<Map<String, DateTime?>>? watchTyping() => null;

  /// Tells the others the user is typing, or has stopped.
  @protected
  Future<void> sendTyping({required bool typing}) async {}

  /// Sets or clears the user's reaction to [message].
  @protected
  Future<Result<void>> setReaction(ChatMessage message, String? emoji) async =>
      Result.error(Exception("Reactions aren't available here."));

  /// The name to show for [uid]: typing, or having seen a message.
  String memberName(String uid) => _people?.cached(uid)?.name ?? 'Someone';

  StreamSubscription<Map<String, DateTime?>>? _typingSub;
  Map<String, DateTime?> _typingSeen = const {};

  /// uid → when (on this device's clock) they stop counting as typing.
  final _typingUntil = <String, DateTime>{};
  Timer? _typingExpiry;
  DateTime? _sentTypingAt;

  /// Clock, replaceable in tests.
  @visibleForTesting
  DateTime Function() now = DateTime.now;

  /// Starts showing who's typing; call from the subclass constructor.
  @protected
  void startTyping() {
    _typingSub?.cancel();
    _typingSub = watchTyping()?.listen(_onTyping, onError: (Object _) {});
  }

  void _onTyping(Map<String, DateTime?> typing) {
    final at = now();
    for (final MapEntry(key: id, value: stamp) in typing.entries) {
      if (id == uid) continue;
      // A new or rewritten entry: they've just typed. The server's time
      // only says it changed, so a skewed clock can't hide or stick it.
      if (!_typingSeen.containsKey(id) || _typingSeen[id] != stamp) {
        _typingUntil[id] = at.add(typingFor);
      }
    }
    _typingUntil.removeWhere((id, _) => !typing.containsKey(id));
    _typingSeen = typing;
    _scheduleTypingExpiry();
    notifyListeners();
  }

  void _scheduleTypingExpiry() {
    _typingExpiry?.cancel();
    if (_typingUntil.isEmpty) return;
    final next = _typingUntil.values.reduce((a, b) => a.isBefore(b) ? a : b);
    var wait = next.difference(now());
    if (wait.isNegative) wait = Duration.zero;
    _typingExpiry = Timer(wait + const Duration(milliseconds: 50), () {
      if (_disposed) return;
      final at = now();
      _typingUntil.removeWhere((_, until) => !until.isAfter(at));
      _scheduleTypingExpiry();
      notifyListeners();
    });
  }

  /// Others typing right now, oldest typist first.
  List<String> get typingNames {
    final at = now();
    return [
      for (final MapEntry(key: id, value: until) in _typingUntil.entries)
        if (until.isAfter(at)) memberName(id),
    ];
  }

  /// "Avery is typing…", "Avery and Blake are typing…", or null.
  String? get typingLabel => switch (typingNames) {
    [] => null,
    [final a] => '$a is typing…',
    [final a, final b] => '$a and $b are typing…',
    [final a, ...final rest] => '$a and ${rest.length} others are typing…',
  };

  /// The composer's text changed: tells the others, at most every
  /// [typingEvery], and that the user stopped once it's empty.
  void composerChanged(String text) {
    if (!canWrite) return;
    _saveDraft(text);
    final at = now();
    if (text.trim().isEmpty) {
      if (_sentTypingAt != null) {
        _sentTypingAt = null;
        sendTyping(typing: false);
      }
      return;
    }
    final last = _sentTypingAt;
    if (last != null && at.difference(last) < typingEvery) return;
    _sentTypingAt = at;
    sendTyping(typing: true);
  }

  /// The collapse id of this thread's notifications (see
  /// functions/src/notifications/model.ts), cleared once its messages
  /// are on screen; null for none.
  String? get noticeKey => null;

  /// Other notices this thread covers while it's on screen (an @mention
  /// in an open room).
  List<String> get otherNoticeKeys => const [];

  /// Clears this thread's notification once its newest message from
  /// someone else has been on screen with the app in the foreground.
  void _markSeen() {
    final notices = _notices;
    final key = noticeKey;
    final live = _live;
    if (notices == null || key == null || live == null || _disposed) return;
    if (!_inForeground()) return;
    // Open in a tab that's in the background, say: not seen yet.
    if (OnScreen.isHidden(key)) return;
    final newest = live.lastWhere(
      (m) => m.authorId != uid,
      orElse: () => const ChatMessage(id: '', authorId: '', authorName: ''),
    );
    // The first time, clear even with nothing new: it was read elsewhere.
    if (_seenUpTo != null && newest.id == _seenUpTo) return;
    _seenUpTo = newest.id;
    notices.markSeen(uid, key);
  }

  /// The thread came (back) into view: clears what arrived meanwhile.
  void shown() => _markSeen();

  static bool _inForeground() {
    try {
      final s = WidgetsBinding.instance.lifecycleState;
      return s == null || s == AppLifecycleState.resumed;
    } on Object {
      return true;
    }
  }

  static AppLifecycleListener? _tryLifecycleListener(VoidCallback onResume) {
    try {
      return AppLifecycleListener(onResume: onResume);
    } on Object {
      // No binding (a plain unit test).
      return null;
    }
  }

  /// Who may delete [m] besides its author.
  @protected
  bool get canModerate => false;

  /// Called whenever a new page of messages arrives.
  @protected
  void onMessages(List<ChatMessage> messages) {}

  String get uid => _auth.currentUser?.uid ?? '';

  /// Leaving mid-send is normal now: nothing redraws after [dispose].
  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  List<ChatMessage> get messages {
    final all = [
      for (final m in removals.visible([..._older, ...?_live]))
        if (_reacting[m.id] case (final emoji,))
          m.withReaction(uid, emoji)
        else
          m,
    ];
    // Sent offline: shown at the end until the real one arrives (same id).
    final pending = _pending;
    final queued = <ChatMessage>[];
    if (pending.isNotEmpty) {
      final shown = {for (final m in all) m.id};
      final me = _auth.currentUser;
      for (final j in pending.values) {
        if (shown.contains(j.id)) continue;
        final files = j.files.length;
        if (instant) {
          queued.add(_queuedMessage(j, me?.label ?? ''));
          continue;
        }
        all.add(
          ChatMessage(
            id: j.id,
            authorId: uid,
            authorName: me?.label ?? '',
            text: [
              if (j.preview.isNotEmpty) j.preview,
              if (files > 0)
                files == 1 ? '📎 1 attachment' : '📎 $files attachments',
            ].join('\n'),
            createdAt: j.createdAt,
            replyTo: MessageReply.fromMap(j.payload['replyTo']),
          ),
        );
      }
    }
    final after = hiddenBefore;
    return [
      for (final m in all)
        if (after == null || m.createdAt == null || m.createdAt!.isAfter(after))
          m,
      // Just written here, so never hidden by a clock that's behind.
      ...removals.visible(queued),
    ];
  }

  static const _queuedPath = 'queued:';

  /// A queued message as it will look: its text and its attachments.
  ChatMessage _queuedMessage(OutboxJob job, String authorName) => ChatMessage(
    id: job.id,
    authorId: uid,
    authorName: authorName,
    text: job.preview,
    attachments: [
      for (final (i, f) in job.files.indexed)
        ChatAttachment(
          path: '$_queuedPath$i:${job.id}',
          name: f.name,
          contentType: contentTypeFor(f.name),
          size: f.size,
        ),
    ],
    createdAt: job.createdAt,
    replyTo: MessageReply.fromMap(job.payload['replyTo']),
  );

  /// Messages from before this are hidden (the user deleted the
  /// conversation for themselves); null hides nothing.
  @protected
  DateTime? get hiddenBefore => null;

  /// Whether the oldest message loaded is already hidden, so there's
  /// nothing more worth loading.
  bool get _reachedHidden {
    final after = hiddenBefore;
    final oldest = (_older.firstOrNull ?? _live?.firstOrNull)?.createdAt;
    return after != null && oldest != null && !oldest.isAfter(after);
  }

  bool get messagesLoaded => _live != null;
  Object? get messageError => _messageError;

  /// More messages may be on the server than those loaded.
  bool get hasMore =>
      !_olderExhausted && !_reachedHidden && (_live?.length ?? 0) >= _limit;

  /// Whether an older page is on its way.
  bool get loadingMore => _loadingMore;

  /// Whether scrolling to the top should load the next page by itself.
  /// Off once paging has failed, so a broken query can't loop.
  bool get autoLoadMore => !_pagingFailed && !_loadingMore;

  /// Pending attachments for the next message.
  List<NewAttachment> get drafts => List.unmodifiable(_drafts);

  bool isMine(ChatMessage m) => m.authorId == uid;

  /// Whether [m] can be replied to, reacted to, pinned or reported: not
  /// while it's only on this device, in threads that [sendsInstantly].
  bool isOnServer(ChatMessage m) =>
      m.createdAt != null && !(instant && isQueued(m));

  bool canDelete(ChatMessage m) =>
      isQueued(m) ? instant && isFailed(m) : isMine(m) || canModerate;

  /// Starts (or restarts) listening; call from the subclass constructor.
  @protected
  void startMessages() {
    _messageSub?.cancel();
    _messageSub = watchMessages(_limit).listen((m) {
      _keepPushedOut(_live, m);
      // A deletion pulls an older message back into the live page.
      final live = {for (final x in m) x.id};
      _older.removeWhere((x) => live.contains(x.id));
      _live = m;
      _reconcile();
      _messageError = null;
      lookUpPeople(m.map((x) => x.authorId));
      onMessages(m);
      _markSeen();
      notifyListeners();
    }, onError: _onMessageError);
  }

  /// A new message pushes the oldest out of the live page; keep it (with
  /// the older pages) unless it was deleted. A pushed-out message is older
  /// than everything still in a full page; a deleted one isn't, or the
  /// page wasn't full.
  void _keepPushedOut(List<ChatMessage>? before, List<ChatMessage> after) {
    if (before == null || after.isEmpty || after.length < _limit) return;
    final oldest = after.first.createdAt;
    if (oldest == null) return;
    final ids = {for (final m in after) m.id};
    final pushed = [
      for (final m in before)
        if (!ids.contains(m.id) &&
            m.createdAt != null &&
            m.createdAt!.isBefore(oldest))
          m,
    ];
    if (pushed.isEmpty) return;
    final known = {for (final m in _older) m.id};
    _older.addAll(pushed.where((m) => !known.contains(m.id)));
  }

  void _onMessageError(Object e) {
    _messageError = e;
    _live ??= const [];
    notifyListeners();
  }

  /// Loads the page of messages above those shown. Reads only that page;
  /// if paging fails it falls back to listening to a bigger live page.
  Future<void> loadMore() async {
    final live = _live;
    if (_loadingMore || live == null || !hasMore) return;
    final before = _older.firstOrNull ?? live.firstOrNull;
    if (before == null) return;
    if (_pagingFailed) {
      _limit += pageSize;
      startMessages();
      return;
    }
    _loadingMore = true;
    notifyListeners();
    final result = await fetchOlder(before, pageSize);
    _loadingMore = false;
    if (_disposed) return;
    switch (result) {
      case Ok(:final value):
        final known = {for (final m in _older) m.id};
        _older.insertAll(0, value.where((m) => !known.contains(m.id)));
        lookUpPeople(value.map((x) => x.authorId));
        if (value.length < pageSize) _olderExhausted = true;
        notifyListeners();
      case Error():
        _pagingFailed = true;
        _older.clear();
        _limit += pageSize;
        startMessages();
    }
  }

  // Jumping to a message (a pin) --------------------------------------------

  /// How far back [jumpTo] pages, at most ([pageSize] messages a page).
  static const maxJumpPages = 40;

  /// How long a message jumped to stays highlighted.
  static const highlightFor = Duration(milliseconds: 1800);

  String? _jumpTarget;
  String? _highlighted;
  Timer? _highlightTimer;

  /// The message the thread is scrolling to; the view keys its row so it
  /// can find it, then calls [jumpFinished].
  String? get jumpTarget => _jumpTarget;

  /// The message just jumped to, tinted for [highlightFor].
  String? get highlightedId => _highlighted;

  /// Shows the message [id], as tapping a pin in Discord does: loads older
  /// pages until it's loaded (at most [maxJumpPages]), then the view
  /// scrolls to it. False when it couldn't be found (deleted, or further
  /// back than that).
  Future<bool> jumpTo(String id) async {
    _jumpTarget = id;
    notifyListeners();
    bool loaded() => messages.any((m) => m.id == id);
    for (var i = 0; i < maxJumpPages && !loaded() && hasMore; i++) {
      final before = messages.length;
      await loadMore();
      if (_disposed) return false;
      // Paging failed: a bigger live page is on its way instead.
      if (messages.length == before) await _nextChange();
      if (_disposed) return false;
    }
    if (loaded()) return true;
    if (_jumpTarget == id) {
      _jumpTarget = null;
      notifyListeners();
    }
    return false;
  }

  /// The view has the message on screen: highlight it for a moment.
  void jumpFinished(String id) {
    if (_jumpTarget == id) _jumpTarget = null;
    _highlighted = id;
    _highlightTimer?.cancel();
    _highlightTimer = Timer(highlightFor, () {
      _highlighted = null;
      if (!_disposed) notifyListeners();
    });
    notifyListeners();
  }

  /// The next notifyListeners, or a few seconds, whichever comes first.
  Future<void> _nextChange() {
    final done = Completer<void>();
    void listener() {
      if (!done.isCompleted) done.complete();
    }

    addListener(listener);
    return done.future
        .timeout(const Duration(seconds: 5), onTimeout: () {})
        .whenComplete(() => removeListener(listener));
  }

  void removeDraft(NewAttachment a) {
    _drafts.remove(a);
    notifyListeners();
  }

  /// Where to stream a video attachment from, fetched once per video.
  Future<Result<String>> videoUrl(ChatAttachment a) =>
      _videoUrls[a.path] ??= streamUrl(a).then((r) {
        if (r is Error) _videoUrls.remove(a.path);
        return r;
      });
  final _videoUrls = <String, Future<Result<String>>>{};

  /// Attachment bytes, fetched once per attachment.
  Future<Result<Uint8List>> attachmentData(ChatAttachment a) =>
      _downloads[a.path] ??= _fetch(a).then((r) {
        if (r is Error) _downloads.remove(a.path);
        return r;
      });

  Future<Result<Uint8List>> _fetch(ChatAttachment a) {
    final outbox = _outbox;
    if (outbox == null || !a.path.startsWith(_queuedPath)) return download(a);
    // "queued:<index>:<message id>": still on this device.
    final rest = a.path.substring(_queuedPath.length);
    final colon = rest.indexOf(':');
    final index = int.parse(rest.substring(0, colon));
    final id = rest.substring(colon + 1);
    if (outbox.heldBytes(id, index) case final bytes?) {
      return SynchronousFuture(Result.ok(bytes));
    }
    return outbox
        .attachmentBytes(id, index)
        .then<Result<Uint8List>>(
          Result.ok,
          onError: (Object e) => Result<Uint8List>.error(Exception('$e')),
        );
  }

  /// A failed message is only here: deleting it drops it from the queue.
  Future<Result<void>> _remove(ChatMessage m) async {
    if (instant && isQueued(m)) {
      await _outbox!.discard(m.id);
      return const Result.ok(null);
    }
    return removeMessage(m);
  }

  Future<Result<void>> _delete(ChatMessage m) async {
    final result = await _remove(m);
    if (result is Ok) {
      final before = _older.length;
      _older.removeWhere((o) => o.id == m.id);
      if (_older.length != before) notifyListeners();
    }
    return result;
  }

  Future<Result<void>> _send(String text) async {
    final user = _auth.currentUser;
    if (user == null) return Result.error(Exception('Not signed in'));
    if (text.trim().isEmpty && _drafts.isEmpty) return const Result.ok(null);
    final attachments = List.of(_drafts);
    final reply = _replyingTo;
    final result = await postMessage(
      user,
      text,
      attachments,
      replyTo: reply == null ? null : MessageReply.of(reply),
    );
    if (_sentTypingAt != null) {
      _sentTypingAt = null;
      unawaited(sendTyping(typing: false));
    }
    if (result is Ok) {
      _drafts.removeWhere(attachments.contains);
      if (identical(_replyingTo, reply)) _replyingTo = null;
      _saveDraft('');
      notifyListeners();
    }
    return result;
  }

  /// Reactions sent but not yet back from the server, by message id; a
  /// one-element record so "taken back" (null) is distinct from none.
  final _reacting = <String, (String?,)>{};

  Future<Result<void>> _react(ChatMessage message, String emoji) async {
    // Not on the server yet.
    if (isQueued(message)) return const Result.ok(null);
    if (!isChatReaction(emoji)) {
      return Result.error(Exception('Pick one emoji.'));
    }
    final current = _reacting[message.id]?.$1 ?? message.reactionOf(uid);
    final next = current == emoji ? null : emoji;
    _reacting[message.id] = (next,);
    notifyListeners();
    final result = await setReaction(message, next);
    if (_reacting[message.id]?.$1 == next) _reacting.remove(message.id);
    if (!_disposed) notifyListeners();
    return result;
  }

  Future<Result<void>> _pickFiles(bool imagesOnly) async {
    final List<PickedFile> picked;
    try {
      picked = await _picker.pick(imagesOnly: imagesOnly);
    } on Exception catch (e) {
      return Result.error(e);
    }
    // A video file is refused while video upload is closed (the server would
    // refuse it too); photos and other files go through.
    if (!_picker.videoUploads &&
        picked.any((f) => contentTypeFor(f.name).startsWith('video/'))) {
      return const Result.error(videoUploadsClosed);
    }
    final tooLarge = <String>[];
    for (final f in picked) {
      final a = await readAttachment(_picker, f);
      if (a == null || a.tooLarge) {
        tooLarge.add(f.name);
      } else {
        _drafts.add(a);
      }
    }
    notifyListeners();
    if (tooLarge.isNotEmpty) {
      final videos = tooLarge.every(
        (n) => contentTypeFor(n).startsWith('video/'),
      );
      return Result.error(
        AttachmentTooLargeException(
          tooLarge.join(', '),
          limit: videos ? maxVideoBytes : maxAttachmentBytes,
        ),
      );
    }
    return const Result.ok(null);
  }

  /// Adds what [capture] returns (a photo or video from the camera).
  Future<Result<void>> _capture(Future<PickedFile?> Function() capture) async {
    final PickedFile? f;
    try {
      f = await capture();
    } on Exception catch (e) {
      return Result.error(e);
    }
    if (f == null) return const Result.ok(null);
    final a = await readAttachment(_picker, f);
    if (a == null || a.tooLarge) {
      return Result.error(
        AttachmentTooLargeException(
          f.name,
          limit: maxBytesFor(contentTypeFor(f.name)),
        ),
      );
    }
    _drafts.add(a);
    notifyListeners();
    return const Result.ok(null);
  }

  Future<Result<bool>> _saveAttachment(ChatAttachment a) async {
    final data = await attachmentData(a);
    switch (data) {
      case Error(:final error):
        return Result.error(error);
      case Ok(:final value):
        try {
          return Result.ok(await _picker.save(a.name, value, a.contentType));
        } on Exception catch (e) {
          return Result.error(e);
        }
    }
  }

  @override
  void dispose() {
    _outbox?.removeListener(_onOutbox);
    _releaseTimer?.cancel();
    _disposed = true;
    _highlightTimer?.cancel();
    takePhoto.dispose();
    recordVideo.dispose();
    react.dispose();
    _typingSub?.cancel();
    _typingExpiry?.cancel();
    if (_sentTypingAt != null) unawaited(sendTyping(typing: false));
    _lifecycle?.dispose();
    removals.flush(_remove);
    _messageSub?.cancel();
    super.dispose();
  }
}
