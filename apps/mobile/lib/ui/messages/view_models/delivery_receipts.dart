import 'dart:async';

import '../../../data/repositories/direct_message/direct_message_repository.dart';
import '../../../domain/models/direct_message.dart';
import '../../../utils/result.dart';

/// Tells the server that the newest message of each conversation reached
/// this device, so its sender sees two ticks. Fed from the app-wide
/// conversation listener; a failure is silent and tried again the next
/// time the conversations change.
class DeliveryReceipts {
  DeliveryReceipts({
    required DirectMessageRepository directMessageRepository,
    required this.uid,
    required bool Function() inForeground,
    DateTime Function() now = DateTime.now,
  }) : _dms = directMessageRepository,
       _inForeground = inForeground,
       _now = now;

  final DirectMessageRepository _dms;
  final String uid;
  final bool Function() _inForeground;
  final DateTime Function() _now;

  /// How long a conversation is left alone after a failed report, so an
  /// API without the route isn't called on every change.
  static const retryAfter = Duration(seconds: 30);
  final _failedAt = <String, DateTime>{};

  List<Conversation> _latest = const [];

  /// Conversation → the newest message already reported (or being).
  final _told = <String, DateTime>{};
  final _busy = <String>{};

  void update(List<Conversation> conversations) {
    _latest = conversations;
    report();
  }

  /// Also for when the app comes back to the foreground.
  void report() {
    if (uid.isEmpty || !_inForeground()) return;
    for (final c in _latest) {
      _report(c);
    }
  }

  bool _owes(Conversation c) {
    final last = c.lastMessageAt;
    if (last == null || c.lastSenderId.isEmpty || c.lastSenderId == uid) {
      return false;
    }
    // Groups show no ticks, so nobody is waiting to hear.
    if (c.isGroup) return false;
    if (c.isRequestFor(uid) || c.isDeclinedBy(uid)) return false;
    final had = c.deliveredAt[uid];
    return had == null || last.isAfter(had);
  }

  void _report(Conversation c) {
    // One call at a time each: newer messages are picked up when it ends.
    if (!_owes(c) || _busy.contains(c.id)) return;
    final last = c.lastMessageAt!;
    if (_told[c.id] == last) return;
    final failed = _failedAt[c.id];
    if (failed != null && _now().difference(failed) < retryAfter) return;
    _told[c.id] = last;
    _busy.add(c.id);
    unawaited(
      _dms.markReceived(c.id).then((result) {
        _busy.remove(c.id);
        if (result is Error) {
          _told.remove(c.id);
          _failedAt[c.id] = _now();
          return;
        }
        _failedAt.remove(c.id);
        final now = _latest.where((x) => x.id == c.id).firstOrNull;
        if (now != null && now.lastMessageAt != last && _inForeground()) {
          _report(now);
        }
      }),
    );
  }
}
