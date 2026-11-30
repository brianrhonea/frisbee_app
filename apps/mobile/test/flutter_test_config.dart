import 'dart:async';

import 'package:frisbee_app/ui/auth/widgets/auth_showcase.dart';

/// Runs before every test file. The sign-in showcase rotates forever, which
/// would stop `pumpAndSettle` from ever settling, so it is off by default in
/// tests (it shows line 1, still). Its own tests turn it on.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  authShowcaseAutoPlay = false;
  await testMain();
}
