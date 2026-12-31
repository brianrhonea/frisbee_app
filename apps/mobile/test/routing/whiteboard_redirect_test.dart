// The whiteboard is the play editor now. Old whiteboard links (notifications,
// shares) must still land somewhere useful.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/playbook/widgets/play_editor_screen.dart';
import 'package:go_router/go_router.dart';

import '../testing/app_harness.dart';

void main() {
  test('the blank field path', () {
    expect(Routes.blankField('t1'), '/teams/t1/plays/new?board=1');
  });

  testWidgets('/whiteboards/new redirects to the blank field', (t) async {
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go(Routes.newWhiteboard('t1'));
    await t.pumpAndSettle();
    expect(find.byType(PlayEditorScreen), findsOneWidget);
    expect(
      router.routerDelegate.currentConfiguration.uri.toString(),
      Routes.blankField('t1'),
    );
    expect(find.text('Page Not Found'), findsNothing);
  });

  testWidgets('/whiteboards/:id redirects to the play', (t) async {
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go(Routes.whiteboard('t1', 'w9'));
    await t.pumpAndSettle();
    expect(find.byType(PlayEditorScreen), findsOneWidget);
    expect(
      router.routerDelegate.currentConfiguration.uri.toString(),
      Routes.play('t1', 'w9'),
    );
  });

  testWidgets('an id holding "/" or "?" stays one play id', (t) async {
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go('/teams/t1/whiteboards/x%3Fboard%3D1');
    await t.pumpAndSettle();
    var uri = router.routerDelegate.currentConfiguration.uri;
    expect(uri.path, '/teams/t1/plays/x%3Fboard%3D1');
    expect(uri.queryParameters, isEmpty);
    router.go('/teams/t1/whiteboards/..%2F..%2Fsettings');
    await t.pumpAndSettle();
    uri = router.routerDelegate.currentConfiguration.uri;
    expect(uri.path, '/teams/t1/plays/..%2F..%2Fsettings');
  });

  testWidgets('pushing an old whiteboard link also redirects', (t) async {
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.push(Routes.newWhiteboard('t1'));
    await t.pumpAndSettle();
    expect(find.byType(PlayEditorScreen), findsOneWidget);
  });
}
