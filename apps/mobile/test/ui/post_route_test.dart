// Workout routes stored apart from posts
// (docs/specifications/contracts/workout-routes.md, section 5).
import 'dart:async';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_payloads.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository_firebase.dart';
import 'package:frisbee_app/data/services/attachment_storage.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/domain/models/workout.dart';
import 'package:frisbee_app/domain/models/workout_route.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/groups/widgets/osm_tiles.dart';
import 'package:frisbee_app/ui/posts/view_models/post_actions.dart';
import 'package:frisbee_app/ui/posts/view_models/post_composer_viewmodel.dart';
import 'package:frisbee_app/ui/posts/view_models/post_detail_viewmodel.dart';
import 'package:frisbee_app/ui/posts/view_models/post_routes_viewmodel.dart';
import 'package:frisbee_app/ui/posts/widgets/post_composer.dart';
import 'package:frisbee_app/ui/posts/widgets/post_detail_screen.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart';
import 'package:frisbee_app/ui/workouts/widgets/route_widgets.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';

class _Storage extends Mock implements AttachmentStorage {}

const other = AppUser(uid: 'u2', email: 'b@x.com');

final route = WorkoutRoute(
  path: const [
    RoutePoint(39.70, -104.97),
    RoutePoint(39.71, -104.97),
    RoutePoint(39.72, -104.96),
  ],
  splitsMi: const [483],
  splitsKm: const [300, 300],
  elevationGainMeters: 15,
);

Workout run({WorkoutRoute? route, bool hasRoute = false}) => Workout(
  activity: WorkoutActivity.run,
  durationMinutes: 10,
  durationSeconds: 600,
  distanceKm: 2,
  route: route,
  hasRoute: hasRoute,
);

UserPost post(
  String id, {
  WorkoutRoute? embedded,
  bool hasRoute = true,
  RepostOf? repostOf,
  String authorId = 'a1',
}) => UserPost(
  id: id,
  authorId: authorId,
  authorName: 'Sam',
  workout: repostOf == null ? run(route: embedded, hasRoute: hasRoute) : null,
  repostOf: repostOf,
  createdAt: DateTime(2027, 1, 1),
);

void main() {
  setUp(() => debugDisableMapTiles = true);
  tearDown(() => debugDisableMapTiles = false);

  late FakeUserPostRepository posts;
  late FakeAuthRepository auth;

  setUp(() {
    posts = FakeUserPostRepository()..routes['p1'] = route;
    auth = FakeAuthRepository(user: testUser);
  });

  group('the post', () {
    Map<String, dynamic> stored(Map<String, dynamic> workout) => {
      'authorId': 'a1',
      'kind': 'workout',
      'workout': workout,
    };

    test('reads hasRoute and keeps it when copied', () {
      final p = UserPost.fromMap(
        'p1',
        stored({'activity': 'run', 'durationMinutes': 10, 'hasRoute': true}),
      );
      expect(p.workout!.hasRoute, isTrue);
      expect(p.workout!.copyWith(effort: () => 3).hasRoute, isTrue);
      expect(
        UserPost.fromMap(
          'p1',
          stored({'activity': 'run', 'durationMinutes': 10}),
        ).workout!.hasRoute,
        isFalse,
      );
    });

    test('hasRoute is never written, queued or sent; the route still is', () {
      final p = post('', embedded: route);
      expect(p.workout!.hasRoute, isTrue);
      expect(p.workout!.toMap(), isNot(contains('hasRoute')));
      final editable = p.toEditableMap();
      expect(editable.toString(), isNot(contains('hasRoute')));
      // Even from a payload that somehow has it.
      final body = OutboxPayloads.userPost(
        OutboxJob(
          id: 'j',
          uid: testUser.uid,
          kind: OutboxKind.userPost,
          createdAt: DateTime(2027),
          target: 'posts',
          label: 'Post',
          payload: {
            'post': {
              ...editable,
              'workout': {...p.workout!.toMap(), 'hasRoute': true},
            },
          },
        ),
      )!;
      expect(body.toString(), isNot(contains('hasRoute')));
      expect((body['workout'] as Map)['route'], isNotNull);
    });
  });

  group('the repository', () {
    late FakeFirebaseFirestore db;
    late UserPostRepositoryFirebase repo;

    setUp(() {
      db = FakeFirebaseFirestore();
      repo = UserPostRepositoryFirebase(attachments: _Storage(), firestore: db);
    });

    test('reads posts/{id}/private/route', () async {
      await db.doc('posts/p1/private/route').set({
        'authorId': 'a1',
        ...route.toMap(),
      });
      final r = await repo.fetchRoute('p1');
      final value = (r as Ok<WorkoutRoute?>).value!;
      expect(value.path, hasLength(3));
      expect(value.splitsKm, [300, 300]);
      expect(value.elevationGainMeters, 15);
    });

    test('a missing document is no route', () async {
      final r = await repo.fetchRoute('p1');
      expect((r as Ok<WorkoutRoute?>).value, isNull);
    });

    test('a document that cannot be read is an error, not a crash', () async {
      await db.doc('posts/p1/private/route').set({'path': 7});
      expect(await repo.fetchRoute('p1'), isA<Error<WorkoutRoute?>>());
    });
  });

  group('PostRoutesViewModel', () {
    PostRoutesViewModel build() {
      final vm = PostRoutesViewModel(
        userPostRepository: posts,
        authRepository: auth,
      );
      addTearDown(vm.dispose);
      return vm;
    }

    test('reads once per post, also while a read is on its way', () async {
      final vm = build();
      posts.routeGate = Completer<void>();
      final first = vm.load('p1');
      final second = vm.load('p1');
      expect(vm.isLoading('p1'), isTrue);
      posts.routeGate!.complete();
      await Future.wait([first, second]);
      await vm.load('p1');
      expect(posts.routeReads, ['p1']);
      expect(vm.isLoading('p1'), isFalse);
      expect(vm.routeFor('p1'), same(route));
    });

    test('a missing route is remembered', () async {
      final vm = build();
      await vm.load('p2');
      await vm.load('p2');
      expect(posts.routeReads, ['p2']);
      expect(vm.routeFor('p2'), isNull);
    });

    test('a failed read is not kept', () async {
      final vm = build();
      posts.routeError = Exception('permission-denied');
      await vm.load('p1');
      expect(vm.routeFor('p1'), isNull);
      expect(vm.isLoading('p1'), isFalse);
      posts.routeError = null;
      await vm.load('p1');
      expect(vm.routeFor('p1'), same(route));
      expect(posts.routeReads, ['p1', 'p1']);
    });

    test('signing out forgets the routes', () async {
      final vm = build();
      await vm.load('p1');
      var told = 0;
      vm.addListener(() => told++);
      auth.setUser(null);
      expect(vm.routeFor('p1'), isNull);
      expect(told, 1);
      // Signed out, nothing is read.
      await vm.load('p1');
      expect(posts.routeReads, ['p1']);
    });

    test('signing out during a read keeps nothing', () async {
      final vm = build();
      posts.routeGate = Completer<void>();
      final reading = vm.load('p1');
      auth.setUser(null);
      expect(vm.isLoading('p1'), isFalse);
      posts.routeGate!.complete();
      await reading;
      expect(vm.routeFor('p1'), isNull);
      // Nor for the same member signing in again: it is read afresh.
      auth.setUser(testUser);
      expect(vm.routeFor('p1'), isNull);
    });

    test("another member's card reads for itself; a late answer for the "
        'last one is dropped', () async {
      final vm = build();
      final old = posts.routeGate = Completer<void>();
      final first = vm.load('p1');
      auth.setUser(other);
      posts.routes.clear();
      posts.routeGate = Completer<void>();
      final second = vm.load('p1');
      expect(posts.routeReads, ['p1', 'p1']);
      old.complete();
      await first;
      expect(vm.routeFor('p1'), isNull);
      expect(vm.isLoading('p1'), isTrue);
      posts.routeGate!.complete();
      await second;
      expect(vm.routeFor('p1'), isNull);
    });

    test('the same member told again changes nothing', () async {
      final vm = build();
      await vm.load('p1');
      auth.setUser(testUser);
      expect(vm.routeFor('p1'), same(route));
    });

    test('a read that ends after the view model is gone is ignored', () async {
      final vm = PostRoutesViewModel(
        userPostRepository: posts,
        authRepository: auth,
      );
      posts.routeGate = Completer<void>();
      final reading = vm.load('p1');
      vm.dispose();
      posts.routeGate!.complete();
      await reading;
      auth.setUser(null);
    });
  });

  group('on screen', () {
    Widget app(Widget home, {ThemeData? theme}) => MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthRepository>.value(value: auth),
        Provider<UserPostRepository>.value(value: posts),
        Provider<FollowRepository>.value(value: FakeFollowRepository()),
        Provider<FilePickerService>.value(value: FakeFilePickerService()),
        ChangeNotifierProvider(
          create: (c) => PostRoutesViewModel(
            userPostRepository: c.read(),
            authRepository: c.read(),
          ),
        ),
      ],
      child: MaterialApp(theme: theme ?? AppTheme.light, home: home),
    );

    Widget card(UserPost p) => UserPostCard(
      post: p,
      loadImage: (_) async => throw UnimplementedError(),
    );

    Widget feed(List<UserPost> list) => app(
      Scaffold(
        body: SingleChildScrollView(
          child: Column(children: [for (final p in list) card(p)]),
        ),
      ),
    );

    void tall(WidgetTester tester) {
      tester.view.physicalSize = const Size(390, 2000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
    }

    final map = find.byType(RouteMap);
    final gain = find.text('Elev gain');

    testWidgets("keeps the map's space while loading, so nothing jumps", (
      tester,
    ) async {
      tall(tester);
      // No climb: the map is all that arrives.
      posts.routes['p1'] = WorkoutRoute(path: route.path);
      posts.routeGate = Completer<void>();
      await tester.pumpWidget(feed([post('p1')]));
      expect(map, findsNothing);
      final loading = tester.getSize(find.byType(WorkoutSummary));
      posts.routeGate!.complete();
      await tester.pumpAndSettle();
      expect(map, findsOneWidget);
      expect(tester.getSize(find.byType(WorkoutSummary)), loading);
    });

    testWidgets('shows the map and climb from the route document', (
      tester,
    ) async {
      tall(tester);
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      expect(map, findsOneWidget);
      expect(gain, findsOneWidget);
      expect(posts.routeReads, ['p1']);
    });

    for (final (why, error) in [
      ('missing', null),
      ('refused or offline', Exception('permission-denied')),
    ]) {
      testWidgets('$why: the post without map or climb, and no error', (
        tester,
      ) async {
        tall(tester);
        posts.routes.clear();
        posts.routeError = error;
        await tester.pumpWidget(feed([post('p1')]));
        await tester.pumpAndSettle();
        expect(map, findsNothing);
        expect(gain, findsNothing);
        expect(find.text('Distance'), findsOneWidget);
        expect(find.textContaining('permission'), findsNothing);
        expect(find.byType(CircularProgressIndicator), findsNothing);
        expect(find.byKey(const Key('route-loading')), findsNothing);
        expect(tester.takeException(), isNull);
        // Rebuilding doesn't ask again.
        await tester.pumpWidget(feed([post('p1')]));
        await tester.pumpAndSettle();
        expect(posts.routeReads, ['p1']);
      });
    }

    testWidgets('a failed read is tried again when next shown', (tester) async {
      tall(tester);
      posts.routeError = Exception('offline');
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      await tester.pumpWidget(feed([]));
      posts.routeError = null;
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      expect(posts.routeReads, ['p1', 'p1']);
      expect(map, findsOneWidget);
    });

    testWidgets('a card shown again does not read again', (tester) async {
      tall(tester);
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      await tester.pumpWidget(feed([]));
      await tester.pumpWidget(feed([post('p1')]));
      expect(map, findsOneWidget);
      expect(posts.routeReads, ['p1']);
    });

    testWidgets('a route in the post, or no route at all, reads nothing', (
      tester,
    ) async {
      tall(tester);
      await tester.pumpWidget(
        feed([
          post('p1', embedded: route, hasRoute: false),
          post('p2', embedded: route),
          post('p3', hasRoute: false),
        ]),
      );
      await tester.pumpAndSettle();
      expect(map, findsNWidgets(2));
      expect(posts.routeReads, isEmpty);
    });

    testWidgets('a card given another post reads that one', (tester) async {
      tall(tester);
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      await tester.pumpWidget(feed([post('p2')]));
      await tester.pumpAndSettle();
      expect(posts.routeReads, ['p1', 'p2']);
      expect(map, findsNothing);
    });

    testWidgets('signing out takes the map away', (tester) async {
      tall(tester);
      await tester.pumpWidget(feed([post('p1')]));
      await tester.pumpAndSettle();
      auth.setUser(null);
      await tester.pumpAndSettle();
      expect(map, findsNothing);
    });

    testWidgets("a repost shows the original's route", (tester) async {
      tall(tester);
      posts.posts.add(post('p1'));
      final repost = post(
        'r1',
        repostOf: const RepostOf(
          postId: 'p1',
          authorId: 'a1',
          authorName: 'Sam',
        ),
      );
      final actions = PostActions(
        userPostRepository: posts,
        authRepository: auth,
      )..track([repost]);
      addTearDown(actions.dispose);
      await tester.pumpWidget(
        app(
          Scaffold(
            body: ListenableBuilder(
              listenable: actions,
              builder: (_, _) => UserPostCard(
                post: repost,
                loadImage: (_) async => throw UnimplementedError(),
                actions: actions,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(map, findsOneWidget);
      expect(posts.routeReads, ['p1']);
    });

    testWidgets("the post's page shows map and splits", (tester) async {
      tall(tester);
      posts.posts.add(post('p1'));
      final vm = PostDetailViewModel(
        postId: 'p1',
        userPostRepository: posts,
        commentRepository: FakePostCommentRepository(posts: posts),
        authRepository: auth,
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(PostDetailScreen(viewModel: vm)));
      await tester.pumpAndSettle();
      expect(map, findsOneWidget);
      expect(find.byType(WorkoutSplits), findsOneWidget);
      expect(find.text('Splits'), findsOneWidget);
      expect(posts.routeReads, ['p1']);
    });

    testWidgets("the post's page without the route has no splits card", (
      tester,
    ) async {
      tall(tester);
      posts.routes.clear();
      posts.posts.add(post('p1'));
      final vm = PostDetailViewModel(
        postId: 'p1',
        userPostRepository: posts,
        commentRepository: FakePostCommentRepository(posts: posts),
        authRepository: auth,
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(PostDetailScreen(viewModel: vm)));
      await tester.pumpAndSettle();
      expect(find.byType(WorkoutSplits), findsNothing);
    });

    testWidgets("editing a post shows the posted workout's map", (
      tester,
    ) async {
      tall(tester);
      posts.posts.add(post('p1', authorId: testUser.uid));
      final vm = PostComposerViewModel(
        postId: 'p1',
        userPostRepository: posts,
        followRepository: FakeFollowRepository(),
        authRepository: auth,
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await tester.pumpWidget(app(Scaffold(body: PostComposer(viewModel: vm))));
      await tester.pumpAndSettle();
      expect(map, findsOneWidget);
      expect(gain, findsOneWidget);
      expect(posts.routeReads, ['p1']);
    });
  });
}
