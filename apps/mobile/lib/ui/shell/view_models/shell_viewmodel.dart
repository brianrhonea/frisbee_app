import 'dart:async';

import 'package:flutter/widgets.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/chat/chat_repository.dart';
import '../../../data/repositories/chat/team_chat_activity.dart';
import '../../../data/repositories/direct_message/direct_message_repository.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/direct_message.dart';
import '../../../domain/models/notification.dart';
import '../../../domain/models/team.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../explore/view_models/first_location_ask.dart';
import '../../messages/view_models/delivery_receipts.dart';

/// What the app's frame shows around every page: the signed-in user, their
/// teams (the sidebar's "Your club"), and unread message and notification
/// counts. It also offers push notifications: once after sign-in, and for
/// each team or group the user joins.
class ShellViewModel extends ChangeNotifier {
  ShellViewModel({
    required AuthRepository authRepository,
    required TeamRepository teamRepository,
    required DirectMessageRepository directMessageRepository,
    required NotificationRepository notificationRepository,
    ChatRepository? chatRepository,
    FirstLocationAsk? locationAsk,
  }) : _auth = authRepository,
       _notifications = notificationRepository,
       _locationAsk = locationAsk {
    answerPushOffer = Command1<PushStatus?, bool>(_answerPushOffer);
    answerTeamOffer = Command1<PushStatus?, bool?>(_answerTeamOffer);
    final uid = _auth.currentUser?.uid;
    if (uid == null) return;
    if (chatRepository != null) {
      _teamChats = TeamChatActivity(
        teamRepository: teamRepository,
        chatRepository: chatRepository,
        uid: uid,
      )..addListener(_onTeamChats);
    }
    final delivery = _delivery = DeliveryReceipts(
      directMessageRepository: directMessageRepository,
      uid: uid,
      inForeground: _inForeground,
    );
    try {
      _lifecycle = AppLifecycleListener(onResume: delivery.report);
    } on Object {
      // No binding (a plain unit test).
    }
    unawaited(_checkPushOffer());
    _subs
      ..add(
        teamRepository.watchMyTeams(uid).listen((t) {
          _teams = [...t]..sort((a, b) => a.name.compareTo(b.name));
          _noticeJoins(uid, t);
          notifyListeners();
        }, onError: (Object _) {}),
      )
      ..add(
        directMessageRepository.watchConversations(uid).listen((c) {
          delivery.update(c);
          _conversations = c;
          _countMessages(uid);
        }, onError: (Object _) {}),
      )
      ..add(
        notificationRepository.watchPreferences(uid).listen((p) {
          _muted = p.mutedRooms;
          _teamChats?.muted = _muted;
          _countMessages(uid);
        }, onError: (Object _) {}),
      )
      ..add(
        notificationRepository.watchFeed(uid).listen((n) {
          // Messages are counted on the Chats tab, not the bell.
          final unread = n
              .where((n) => !n.read && !n.category.isMessages)
              .length;
          if (unread == _unreadNotifications) return;
          _unreadNotifications = unread;
          notifyListeners();
        }, onError: (Object _) {}),
      );
  }

  /// Says which conversations' newest messages reached this device.
  DeliveryReceipts? _delivery;
  AppLifecycleListener? _lifecycle;

  static bool _inForeground() {
    try {
      final s = WidgetsBinding.instance.lifecycleState;
      return s == null || s == AppLifecycleState.resumed;
    } on Object {
      return true;
    }
  }

  final AuthRepository _auth;
  final NotificationRepository _notifications;
  final FirstLocationAsk? _locationAsk;
  bool _disposed = false;
  final List<StreamSubscription<Object?>> _subs = [];

  AppUser? get user => _auth.currentUser;

  /// The user's name, or the part of their email before "@".
  String get userName => user?.label ?? '';

  List<Team> _teams = const [];

  /// The user's teams and groups, by name.
  List<Team> get teams => _teams;

  /// Name of one of the user's teams, for breadcrumbs.
  String? teamName(String id) =>
      _teams.where((t) => t.id == id).firstOrNull?.name;

  int _unreadMessages = 0;
  List<Conversation> _conversations = const [];
  Set<String> _muted = const {};

  /// Unread conversations, leaving out muted ones: muting hides the bubble.
  void _countMessages(String uid) {
    final unread = _conversations
        .where(
          (c) =>
              c.isUnread(uid) &&
              !_muted.contains(NotificationPreferences.conversationKey(c.id)),
        )
        .length;
    if (unread == _unreadMessages) return;
    _unreadMessages = unread;
    notifyListeners();
  }

  TeamChatActivity? _teamChats;
  int _unreadTeamChats = 0;

  void _onTeamChats() {
    final n = _teamChats?.unreadCount ?? 0;
    if (n == _unreadTeamChats) return;
    _unreadTeamChats = n;
    notifyListeners();
  }

  /// Conversations and team chats with a message the user hasn't opened,
  /// not counting muted ones: the Chats tab's badge.
  int get unreadMessages => _unreadMessages + _unreadTeamChats;

  int _unreadNotifications = 0;

  int get unreadNotifications => _unreadNotifications;

  bool _offerPush = false;

  /// Whether to offer push notifications now (after sign-in, once).
  bool get offerPush => _offerPush;

  /// Ids of the teams seen so far; null until the first list arrives, so
  /// teams the user was already on aren't taken for new ones.
  Set<String>? _knownTeams;
  final _joined = <Team>[];

  /// A team or group the user just joined, to ask about its
  /// notifications; null when there's nothing to ask.
  Team? get joinedTeam => _joined.firstOrNull;

  /// The answer to [offerPush]: true asks the system for permission;
  /// false remembers "Not now" on this device.
  late final Command1<PushStatus?, bool> answerPushOffer;

  /// The answer to [joinedTeam]: true turns on push and the team's
  /// notifications, false turns the team's notifications off, null (the
  /// sheet was dismissed) leaves them as they are.
  late final Command1<PushStatus?, bool?> answerTeamOffer;

  Future<void> _checkPushOffer() async {
    final offer = await _notifications.shouldOfferPush();
    if (_disposed) return;
    _pushOfferChecked = true;
    _offerPush = offer;
    if (offer || _locationAsk != null) notifyListeners();
  }

  bool _pushOfferChecked = false;

  /// Whether the location permission may be asked for now, as far as this
  /// knows: the notification offer is settled and none is waiting, and it
  /// hasn't been dealt with yet. The shell also waits for Home to show with
  /// nothing on top.
  bool get locationAskReady =>
      _locationAsk != null &&
      !_locationAsk.done &&
      _pushOfferChecked &&
      !_offerPush &&
      !answerPushOffer.running &&
      !answerTeamOffer.running &&
      _joined.isEmpty;

  /// The first run's location permission ask.
  Future<void> askLocation() => _locationAsk?.run() ?? Future.value();

  void _noticeJoins(String uid, List<Team> teams) {
    final known = _knownTeams;
    _knownTeams = {for (final t in teams) t.id};
    if (known == null) return;
    for (final t in teams) {
      // Owners just made it; they don't need asking.
      if (known.contains(t.id) || t.roleOf(uid) == TeamRole.owner) continue;
      _joined.add(t);
    }
  }

  Future<Result<PushStatus?>> _enablePush() async {
    final uid = user?.uid;
    if (uid == null) return Result.error(Exception('Not signed in'));
    _offerPush = false;
    return switch (await _notifications.enablePush(uid)) {
      Ok(:final value) => Result.ok(value),
      Error(:final error) => Result.error(error),
    };
  }

  Future<Result<PushStatus?>> _answerPushOffer(bool yes) async {
    _offerPush = false;
    notifyListeners();
    if (yes) return _enablePush();
    await _notifications.dismissPushOffer();
    return const Result.ok(null);
  }

  Future<Result<PushStatus?>> _answerTeamOffer(bool? yes) async {
    final uid = user?.uid;
    if (_joined.isEmpty || uid == null) return const Result.ok(null);
    final team = _joined.removeAt(0);
    notifyListeners();
    switch (yes) {
      case null:
        return const Result.ok(null);
      case true:
        final reset = await _notifications.resetTeam(uid, team.id);
        if (reset case Error(:final error)) return Result.error(error);
        return _enablePush();
      case false:
        for (final c in NotificationCategory.values) {
          if (!c.perTeam) continue;
          final saved = await _notifications.setTeamCategory(
            uid,
            team.id,
            c,
            on: false,
          );
          if (saved case Error(:final error)) return Result.error(error);
        }
        return const Result.ok(null);
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _lifecycle?.dispose();
    _delivery?.update(const []);
    for (final s in _subs) {
      s.cancel();
    }
    answerPushOffer.dispose();
    answerTeamOffer.dispose();
    _teamChats
      ?..removeListener(_onTeamChats)
      ..dispose();
    super.dispose();
  }
}
