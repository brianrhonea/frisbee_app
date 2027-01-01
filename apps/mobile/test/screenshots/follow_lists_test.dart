// Pictures of the followers and following feature on fake data. Skipped
// unless asked for:
//   flutter test test/screenshots/follow_lists_test.dart \
//     --dart-define=SCREENSHOTS=<dir> [--dart-define=SHOT_THEME=dark]
// Writes <name>-<theme>.png.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';

import '../testing/follow_screens.dart';
import 's4_common.dart';

void main() {
  final skip = s4Out.isEmpty ? 'pass --dart-define=SCREENSHOTS=<dir>' : null;
  final shots = <String, Future<Widget> Function(FollowWorld)>{
    for (final (name, which) in [
      ('public-profile', ProfileCase.public),
      ('private-locked', ProfileCase.privateLocked),
      ('private-requested', ProfileCase.privateRequested),
      ('private-approved', ProfileCase.privateApproved),
    ])
      name: (w) async => w.profile(await w.set(which)),
    'followers': (w) async => w.lists('maya'),
    'following': (w) async =>
        w.lists('maya', initial: FollowListKind.following),
    'own-followers': (w) async => w.lists('u1'),
  };
  for (final MapEntry(key: name, value: build) in shots.entries) {
    testWidgets(name, skip: skip != null, (tester) async {
      await shotSize(tester);
      final screen = await build(FollowWorld());
      // Over an empty page, so the back arrow shows as in the app.
      await shotPump(
        tester,
        Navigator(
          onGenerateInitialRoutes: (_, _) => [
            MaterialPageRoute<void>(builder: (_) => const SizedBox.shrink()),
            MaterialPageRoute<void>(builder: (_) => screen),
          ],
        ),
      );
      await shotCapture(tester, '$name-${s4Dark ? 'dark' : 'light'}');
    });
  }
}
