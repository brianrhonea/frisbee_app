import '../../../domain/models/notification.dart';
import '../../../utils/result.dart';

/// Notification preferences, the in-app feed, and push on this device.
///
/// Cloud Functions decide who gets what and write the feed; the app only
/// stores preferences, registers devices and marks entries read.
abstract class NotificationRepository {
  Stream<NotificationPreferences> watchPreferences(String uid);

  /// Turns [category] on or off for every team.
  Future<Result<void>> setCategory(
    String uid,
    NotificationCategory category, {
    required bool on,
  });

  /// Overrides [category] for one team.
  Future<Result<void>> setTeamCategory(
    String uid,
    String teamId,
    NotificationCategory category, {
    required bool on,
  });

  /// Drops [teamId]'s overrides so it follows the defaults again.
  Future<Result<void>> resetTeam(String uid, String teamId);

  Future<Result<void>> setRoomMuted(
    String uid,
    String teamId,
    String roomId, {
    required bool muted,
  });

  /// Silences (or unsilences) one direct or group conversation.
  Future<Result<void>> setConversationMuted(
    String uid,
    String conversationId, {
    required bool muted,
  });

  /// The newest notifications, newest first.
  Stream<List<AppNotification>> watchFeed(String uid);

  Future<Result<void>> markRead(String uid, Iterable<String> ids);

  /// The thing a notice is about (a conversation, a chat room) was seen
  /// in the app: marks its feed entry read, if it's there (it stays in
  /// the list), and clears its push notifications from this device. Also
  /// how a tapped notice is marked read.
  Future<void> markSeen(String uid, String collapseId);

  /// The page at [route] (a post) was opened: marks the feed entries
  /// that lead there read, and clears their pushes.
  Future<void> clearRoute(String uid, String route);

  Future<Result<void>> delete(String uid, Iterable<String> ids);

  bool get pushSupported;

  Future<PushStatus> pushStatus();

  /// Asks for permission if needed and registers this device for [uid].
  Future<Result<PushStatus>> enablePush(String uid);

  /// Registers this device for [uid]'s push when push is allowed, and
  /// says why if it can't be (e.g. no APNs token on an iPhone).
  Future<Result<void>> registerDevice(String uid);

  /// Whether to offer push after sign-in: this device supports it, the
  /// user hasn't been asked by the system yet, and they haven't said
  /// "Not now" to the offer on this device.
  Future<bool> shouldOfferPush();

  /// Remembers "Not now" so the sign-in offer isn't shown again here.
  Future<void> dismissPushOffer();

  /// Called at sign-in: registers this device if push is already allowed,
  /// keeps its token fresh, and records the time zone reminders use.
  Future<void> syncDevice(String uid);

  /// Called before sign-out so the next user doesn't get [uid]'s pushes.
  Future<void> unregisterDevice(String uid);

  /// Called while nobody is signed in and there's a connection: finishes an
  /// [unregisterDevice] that couldn't get through, e.g. signed out offline.
  Future<void> finishUnregister();

  /// Routes of tapped push notifications.
  Stream<String> get openedRoutes;
}
