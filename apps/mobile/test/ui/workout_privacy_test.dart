import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/workout.dart';
import 'package:frisbee_app/domain/models/workout_route.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/groups/widgets/osm_tiles.dart';
import 'package:frisbee_app/ui/posts/widgets/post_composer.dart';
import 'package:frisbee_app/ui/workouts/widgets/route_widgets.dart';
import 'package:provider/provider.dart';

import '../domain/workout_route_test.dart' show straightTrack;
import '../testing/fakes.dart';
import '../testing/social_fakes.dart';

const tooShort =
    'Too much of this route is near your start or finish, so the map is left '
    'out.';

/// A run in a straight line, [meters] long.
Workout runOf(double meters) => Workout.recorded(
  activity: WorkoutActivity.run,
  moving: const Duration(minutes: 5),
  meters: meters,
  route: WorkoutRoute(
    path: [for (final t in straightTrack(2, meters: meters)) t.point],
  ),
);

void main() {
  setUp(() => debugDisableMapTiles = true);
  tearDown(() => debugDisableMapTiles = false);

  late FakeUserPostRepository posts;

  Future<void> open(WidgetTester tester, Workout workout) async {
    posts = FakeUserPostRepository();
    tester.view.physicalSize = const Size(1280, 1100);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<UserPostRepository>.value(value: posts),
          Provider<FollowRepository>.value(value: FakeFollowRepository()),
          Provider<FilePickerService>.value(value: FakeFilePickerService()),
          ChangeNotifierProvider<AuthRepository>.value(
            value: FakeAuthRepository(user: testUser),
          ),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showPostComposer(context, recorded: workout),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
  }

  Future<Workout> post(WidgetTester tester) async {
    await tester.tap(find.widgetWithText(FilledButton, 'Post'));
    await tester.pumpAndSettle();
    return posts.posts.single.workout!;
  }

  for (final (meters, hasMap) in [
    (300.0, false),
    (410.0, false),
    (411.0, false),
    (1000.0, true),
  ]) {
    testWidgets('a ${meters.round()} m route with hiding on', (tester) async {
      await open(tester, runOf(meters));
      expect(find.byType(RouteMap), hasMap ? findsOneWidget : findsNothing);
      final drawn = hasMap
          ? tester.widget<RouteMap>(find.byType(RouteMap)).path
          : null;
      expect(
        find.textContaining('Hides everything within about 650 ft'),
        findsOneWidget,
      );
      expect(find.text(tooShort), hasMap ? findsNothing : findsOneWidget);
      // The switch stays, so hiding can still be turned off.
      expect(find.text('Hide your start and finish'), findsOneWidget);
      expect(find.text('Distance'), findsOneWidget);
      expect(find.text('Pace'), findsOneWidget);

      final saved = await post(tester);
      expect(saved.durationSeconds, 300);
      expect(saved.distanceKm, closeTo(meters / 1000, 1e-9));
      if (hasMap) {
        // Exactly what was drawn.
        expect(saved.route!.path, drawn);
        // The secret here is random; each end loses 202 to 423 m.
        expect(saved.route!.pathMeters, inInclusiveRange(150, 600));
      } else {
        expect(saved.route, isNull);
        expect(saved.isValid, isTrue);
        expect(saved.toMap().containsKey('route'), isFalse);
      }
    });
  }

  testWidgets('hiding off posts a short route in full', (tester) async {
    final w = runOf(300);
    await open(tester, w);
    await tester.tap(find.text('Hide your start and finish'));
    await tester.pumpAndSettle();
    expect(find.byType(RouteMap), findsOneWidget);
    expect(find.text(tooShort), findsNothing);
    expect((await post(tester)).route!.path, w.route!.path);
  });
}
