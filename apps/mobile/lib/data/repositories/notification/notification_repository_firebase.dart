import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:logging/logging.dart';

import '../../../domain/models/notification.dart';
import '../../../utils/result.dart';
import '../../services/firestore_utils.dart';
import '../../services/push_service.dart';
import '../../services/shared_preferences_service.dart';
import '../../services/shared_streams.dart';
import 'notification_repository.dart';

/// Preferences live in `users/{uid}/settings/notifications`, the feed in
/// `users/{uid}/notifications` and push targets in `users/{uid}/devices`,
/// keyed by FID. Only the owner can read any of them; the feed is written
/// by Cloud Functions.
class NotificationRepositoryFirebase implements NotificationRepository {
  NotificationRepositoryFirebase({
    required PushService push,
    SharedPreferencesService? devicePrefs,
    FirebaseFirestore? firestore,
    DateTime Function()? clock,
    SharedStreams? sharedStreams,
  }) : _push = push,
       _devicePrefs = devicePrefs ?? SharedPreferencesService(),
       _db = firestore ?? FirebaseFirestore.instance,
       _clock = clock ?? DateTime.now,
       _shared = sharedStreams ?? SharedStreams.instance;

  /// One listener per query, shared by every screen (see [SharedStreams]).
  final SharedStreams _shared;

  final PushService _push;

  /// This device's settings, e.g. whether the push offer was dismissed.
  final SharedPreferencesService _devicePrefs;
  static const _offerDismissedKey = 'pushOfferDismissed';
  final FirebaseFirestore _db;
  final DateTime Function() _clock;
  final _log = Logger('NotificationRepository');

  static const feedLimit = 100;

  String? _fid;
  StreamSubscription<String>? _registrations;

  /// Saved while this phone still has to stop getting the pushes of someone
  /// who signed out, so a later launch can finish it.
  static const _unregisterKey = 'pushUnregisterPending';

  /// Whose pushes this phone should get; null once they've signed out.
  String? _registeredFor;

  /// The unregistering in progress. Only one runs, and a registration waits
  /// for it, so it can't undo the next person's.
  Future<void>? _dropping;

  DocumentReference<Map<String, dynamic>> _prefs(String uid) => _db
      .collection('users')
      .doc(uid)
      .collection('settings')
      .doc('notifications');

  CollectionReference<Map<String, dynamic>> _feed(String uid) =>
      _db.collection('users').doc(uid).collection('notifications');

  CollectionReference<Map<String, dynamic>> _devices(String uid) =>
      _db.collection('users').doc(uid).collection('devices');

  Future<void> _merge(String uid, Map<String, Object?> data) => _prefs(uid).set(
    {...data, 'updatedAt': FieldValue.serverTimestamp()},
    SetOptions(merge: true),
  );

  @override
  Stream<NotificationPreferences> watchPreferences(String uid) => _shared.get(
    'notificationPrefs/$uid',
    () => countedDocSnapshots(
      _prefs(uid),
      'notificationPrefs',
    ).map((d) => NotificationPreferences.fromMap(plainData(d.data() ?? {}))),
  );

  @override
  Future<Result<void>> setCategory(
    String uid,
    NotificationCategory category, {
    required bool on,
  }) => guard(
    () => _merge(uid, {
      'categories': {category.name: on},
    }),
  );

  @override
  Future<Result<void>> setTeamCategory(
    String uid,
    String teamId,
    NotificationCategory category, {
    required bool on,
  }) => guard(
    () => _merge(uid, {
      'teams': {
        teamId: {category.name: on},
      },
    }),
  );

  @override
  Future<Result<void>> resetTeam(String uid, String teamId) => guard(
    () => _merge(uid, {
      'teams': {teamId: FieldValue.delete()},
    }),
  );

  @override
  Future<Result<void>> setRoomMuted(
    String uid,
    String teamId,
    String roomId, {
    required bool muted,
  }) {
    final key = NotificationPreferences.roomKey(teamId, roomId);
    return guard(
      () => _merge(uid, {
        'mutedRooms': muted
            ? FieldValue.arrayUnion([key])
            : FieldValue.arrayRemove([key]),
      }),
    );
  }

  @override
  Future<Result<void>> setConversationMuted(
    String uid,
    String conversationId, {
    required bool muted,
  }) {
    final key = NotificationPreferences.conversationKey(conversationId);
    return guard(
      () => _merge(uid, {
        'mutedRooms': muted
            ? FieldValue.arrayUnion([key])
            : FieldValue.arrayRemove([key]),
      }),
    );
  }

  @override
  Stream<List<AppNotification>> watchFeed(String uid) => _shared.get(
    'notifications/$uid',
    () =>
        countedSnapshots(
          _feed(uid).orderBy('createdAt', descending: true).limit(feedLimit),
          'notifications',
        ).map(
          (snap) => [
            for (final d in snap.docs)
              AppNotification.fromMap(d.id, plainData(d.data())),
          ],
        ),
  );

  @override
  Future<void> markSeen(String uid, String collapseId) async {
    unawaited(_push.clearDelivered(collapseId));
    try {
      // A notice with a collapse id is stored under it (deliver.ts).
      final ref = _feed(uid).doc(collapseId);
      final snap = await ref.get();
      if (snap.exists && snap.data()?['read'] != true) {
        await ref.update({'read': true});
      }
    } on Exception {
      // Best effort: it's still unread in the list to open.
    }
  }

  @override
  Future<void> clearRoute(String uid, String route) async {
    try {
      final snap = await _feed(
        uid,
      ).where('route', isEqualTo: route).limit(50).get();
      final unread = [
        for (final d in snap.docs)
          if (d.data()['read'] != true) d,
      ];
      if (unread.isEmpty) return;
      final batch = _db.batch();
      for (final d in unread) {
        unawaited(_push.clearDelivered(d.id));
        batch.update(d.reference, {'read': true});
      }
      await batch.commit();
    } on Exception {
      // Best effort, as markSeen.
    }
  }

  @override
  Future<Result<void>> markRead(String uid, Iterable<String> ids) =>
      guard(() async {
        final all = ids.toList();
        for (var i = 0; i < all.length; i += 450) {
          final batch = _db.batch();
          for (final id in all.skip(i).take(450)) {
            batch.update(_feed(uid).doc(id), {'read': true});
          }
          await batch.commit();
        }
      });

  @override
  Future<Result<void>> delete(String uid, Iterable<String> ids) =>
      guard(() => deleteDocs(_db, [for (final id in ids) _feed(uid).doc(id)]));

  @override
  bool get pushSupported => _push.isSupported;

  @override
  Future<PushStatus> pushStatus() => _push.status();

  @override
  Future<Result<PushStatus>> enablePush(String uid) => guard(() async {
    _registeredFor = uid;
    final status = await _push.requestPermission();
    if (status == PushStatus.enabled) await _register(uid);
    return status;
  });

  @override
  Future<Result<void>> registerDevice(String uid) => guard(() {
    _registeredFor = uid;
    return _register(uid);
  });

  @override
  Future<bool> shouldOfferPush() async {
    if (!_push.isSupported) return false;
    try {
      if (await _push.status() != PushStatus.notDetermined) return false;
      return await _devicePrefs.getString(_offerDismissedKey) == null;
    } on Exception catch (e) {
      _log.warning('Push offer check failed', e);
      return false;
    }
  }

  @override
  Future<void> dismissPushOffer() async {
    try {
      await _devicePrefs.setString(
        _offerDismissedKey,
        _clock().toIso8601String(),
      );
    } on Exception catch (e) {
      _log.warning('Saving push offer dismissal failed', e);
    }
  }

  @override
  Future<void> syncDevice(String uid) async {
    _registeredFor = uid;
    try {
      // Reminders are worded in the user's local time.
      await _merge(uid, {
        'utcOffsetMinutes': _clock().timeZoneOffset.inMinutes,
      });
      if (await _push.status() == PushStatus.enabled) await _register(uid);
    } on Exception catch (e) {
      _log.warning('Device sync failed', e);
    }
  }

  /// The caller sets [_registeredFor] before it waits for anything, so a
  /// sign-out meanwhile isn't missed.
  Future<void> _register(String uid) async {
    await _dropping;
    if (_registeredFor != uid) return;
    final fid = await _push.register();
    // Signed out while Apple or Google was answering.
    if (_registeredFor == null) return _drop();
    if (_registeredFor != uid) return;
    await _attempt(
      () => _devicePrefs.remove(_unregisterKey),
      'clearing the note',
    );
    if (fid != null) await _saveDevice(uid, fid);
    await _registrations?.cancel();
    if (_registeredFor != uid) return;
    _registrations = _push.registrations.listen(
      (fid) => _saveDevice(uid, fid),
      onError: (Object e) => _log.warning('FCM registration failed', e),
    );
  }

  Future<void> _saveDevice(String uid, String fid) async {
    if (_registeredFor != uid) return;
    final previous = _fid;
    _fid = fid;
    if (previous != null && previous != fid) {
      await _devices(uid).doc(previous).delete();
      if (_registeredFor != uid) return;
    }
    await _devices(uid).doc(fid).set({
      'platform': _push.platform,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  @override
  Future<void> unregisterDevice(String uid) async {
    _registeredFor = null;
    await _registrations?.cancel();
    _registrations = null;
    var fid = _fid;
    _fid = null;
    if (!_push.isSupported) return;
    // Registered by an earlier launch, and not (yet) by this one, e.g.
    // started offline. Read before unregistering, which drops it.
    if (fid == null) {
      await _attempt(() async {
        fid = await _push.currentId().timeout(const Duration(seconds: 2));
      }, 'installation ID');
    }
    // Both at once: offline, the Firestore delete waits for the server, and
    // the FCM installation must still be dropped.
    await Future.wait([
      if (fid case final id?)
        _attempt(() => _devices(uid).doc(id).delete(), 'device doc'),
      _drop(),
    ]);
  }

  @override
  Future<void> finishUnregister() async {
    if (!_push.isSupported || _registeredFor != null) return;
    // The sign-out's own try may still be running, and may yet fail.
    await _dropping;
    String? pending;
    await _attempt(() async {
      pending = await _devicePrefs.getString(_unregisterKey);
    }, 'reading the note');
    if (pending != null && _registeredFor == null) await _drop();
  }

  /// Stops this phone's pushes. Noted first and until it works, for
  /// [finishUnregister]. Never throws, and gives up waiting after a while.
  Future<void> _drop() => _dropping ??= () async {
    try {
      await _attempt(
        () =>
            _devicePrefs.setString(_unregisterKey, _clock().toIso8601String()),
        'saving the note',
      );
      await _attempt(() async {
        await _push.unregister().timeout(const Duration(seconds: 15));
        await _devicePrefs.remove(_unregisterKey);
      }, 'installation');
    } finally {
      _dropping = null;
    }
  }();

  Future<void> _attempt(Future<void> Function() body, String what) async {
    try {
      await body();
    } on Exception catch (e) {
      _log.warning('Device unregister ($what) failed', e);
    }
  }

  @override
  Stream<String> get openedRoutes => _push.openedRoutes;
}
