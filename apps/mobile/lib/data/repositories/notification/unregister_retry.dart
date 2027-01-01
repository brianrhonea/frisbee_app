import 'dart:async';

import '../../services/connectivity_service.dart';
import '../auth/auth_repository.dart';
import 'notification_repository.dart';

/// Signing out without a connection can't stop this phone's pushes. This
/// finishes it once nobody is signed in and there's a connection: when the
/// app starts, and when the connection comes back.
class UnregisterRetry {
  UnregisterRetry({
    required AuthRepository auth,
    required NotificationRepository notifications,
    required ConnectivityService connectivity,
  }) : _auth = auth,
       _notifications = notifications,
       _connectivity = connectivity {
    _auth.addListener(_check);
    _connectivity.addListener(_check);
    _check();
  }

  final AuthRepository _auth;
  final NotificationRepository _notifications;
  final ConnectivityService _connectivity;
  bool _due = false;

  void _check() {
    // Signed out before [ready] only means "not known yet".
    final due =
        _auth.isReady && _auth.currentUser == null && _connectivity.online;
    if (due && !_due) unawaited(_notifications.finishUnregister());
    _due = due;
  }

  void dispose() {
    _auth.removeListener(_check);
    _connectivity.removeListener(_check);
  }
}
