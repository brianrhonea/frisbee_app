// The real provider list: a provider's context only finds the ones above
// it. Signing out looks up the notification repository from the auth
// repository's, and a miss there is only logged, so the phone went on
// getting that account's notifications.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/config/dependencies.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository.dart';
import 'package:frisbee_app/data/services/push_service.dart';
import 'package:provider/provider.dart';

void main() {
  test('what signing out needs comes before the auth repository', () {
    final list = firebaseProviders;
    final auth = list.indexWhere(
      (p) => p is ChangeNotifierProvider<AuthRepository>,
    );
    final notifications = list.indexWhere(
      (p) => p is Provider<NotificationRepository>,
    );
    final push = list.indexWhere((p) => p is Provider<PushService>);
    expect(auth, isNonNegative);
    expect(push, isNonNegative);
    expect(notifications, greaterThan(push));
    expect(auth, greaterThan(notifications));
  });
}
