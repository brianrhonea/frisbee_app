import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:frisbee_app/ui/core/ui/compact_stats.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/notification.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/domain/models/workout.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/follow/view_models/follow_viewmodel.dart';
import 'package:frisbee_app/ui/group_tournaments/view_models/group_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_button.dart';
import 'package:frisbee_app/ui/people/view_models/following_viewmodel.dart';
import 'package:frisbee_app/ui/people/widgets/following_screen.dart';
import 'package:frisbee_app/ui/posts/view_models/post_composer_viewmodel.dart';
import 'package:frisbee_app/ui/posts/widgets/post_composer.dart';
import 'package:frisbee_app/ui/workouts/widgets/workout_fields.dart';
import 'package:frisbee_app/ui/profile/view_models/player_profile_viewmodel.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/group_tournament_fakes.dart';
import '../testing/social_fakes.dart';

void main() {
  late FakeFollowRepository follows;
  late FakeNotificationRepository notifications;
  late FakeAuthRepository auth;

  setUp(() {
    follows = FakeFollowRepository();
    notifications = FakeNotificationRepository();
    auth = FakeAuthRepository(user: testUser);
  });

  FollowViewModel followVm(FollowTarget target) => FollowViewModel(
    target: target,
    followRepository: follows,
    notificationRepository: notifications,
    authRepository: auth,
  );

  group('FollowViewModel', () {
    const hawks = FollowTarget.team('t1', 'Hawks');

    test('follows, rings the bell and unfollows', () async {
      final vm = followVm(hawks);
      await pumpEventQueue();
      expect(vm.loaded, isTrue);
      expect(vm.following, isFalse);

      await vm.toggleFollow.execute();
      await pumpEventQueue();
      expect(vm.following, isTrue);
      expect(vm.notifying, isFalse);
      expect(vm.followers, 1);

      await vm.toggleNotify.execute();
      await pumpEventQueue();
      expect(vm.notifying, isTrue);
      // Turning the bell on asks for push permission.
      expect(notifications.status, PushStatus.enabled);
      expect(vm.toggleNotify.result, isA<Ok<PushStatus?>>());

      await vm.toggleFollow.execute();
      await pumpEventQueue();
      expect(vm.following, isFalse);
      expect(follows.follows[testUser.uid], isEmpty);
      expect(vm.followers, 0);
      vm.dispose();
    });

    test("people can't follow themselves", () async {
      final vm = followVm(FollowTarget.user(testUser.uid, 'Alex'));
      expect(vm.isSelf, isTrue);
      vm.dispose();
    });

    testWidgets('Follow offers notifications; Following is a menu', (
      tester,
    ) async {
      final vm = followVm(hawks);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(body: FollowControl(viewModel: vm, showCount: true)),
        ),
      );
      await tester.pump();
      expect(find.text('Follow'), findsOneWidget);
      expect(find.text('0 followers'), findsOneWidget);
      expect(find.byIcon(Icons.notifications_none), findsNothing);

      // Following offers post notifications, instead of a bell.
      await tester.tap(find.text('Follow'));
      await tester.pumpAndSettle();
      expect(find.text('Following'), findsOneWidget);
      expect(find.text('1 follower'), findsOneWidget);
      expect(find.text('Get notified when Hawks posts?'), findsOneWidget);

      await tester.tap(find.text('Turn on'));
      await tester.pumpAndSettle();
      expect(vm.notifying, isTrue);
      expect(find.byIcon(Icons.notifications_active), findsOneWidget);
      expect(find.textContaining("We'll let you know"), findsOneWidget);

      // The Following menu turns them off, and unfollows.
      await tester.tap(find.text('Following'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Post notifications'));
      await tester.pumpAndSettle();
      expect(vm.notifying, isFalse);

      await tester.tap(find.text('Following'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Unfollow'));
      await tester.pumpAndSettle();
      expect(find.text('Follow'), findsOneWidget);
      expect(find.text('Get notified when Hawks posts?'), findsNothing);
      vm.dispose();
    });
  });

  group('Following', () {
    testWidgets('lists follows with a notifications and unfollow menu', (
      tester,
    ) async {
      await follows.follow(
        testUser.uid,
        const FollowTarget.team('t1', 'Hawks'),
      );
      await follows.follow(
        testUser.uid,
        const FollowTarget.user('u2', 'Sam'),
        notify: true,
      );
      final vm = FollowingViewModel(
        followRepository: follows,
        notificationRepository: notifications,
        authRepository: auth,
      );
      await tester.pumpWidget(
        MaterialApp(home: FollowingScreen(viewModel: vm)),
      );
      await tester.pump();
      // People first.
      expect(
        tester.getTopLeft(find.text('Sam')).dy,
        lessThan(tester.getTopLeft(find.text('Hawks')).dy),
      );
      expect(find.byIcon(Icons.notifications_active_outlined), findsOneWidget);

      await tester.tap(find.byTooltip('Options for Hawks'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Post notifications'));
      await tester.pumpAndSettle();
      expect(
        find.byIcon(Icons.notifications_active_outlined),
        findsNWidgets(2),
      );

      await tester.tap(find.byTooltip('Options for Sam'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Unfollow'));
      await tester.pumpAndSettle();
      expect(find.text('Sam'), findsNothing);
      vm.dispose();
    });
  });

  group('Composer', () {
    late FakeUserPostRepository posts;

    PostComposerViewModel composer({bool workout = false, String? id}) =>
        PostComposerViewModel(
          postId: id,
          startWithWorkout: workout,
          userPostRepository: posts,
          followRepository: follows,
          authRepository: auth,
          filePicker: FakeFilePickerService(),
        );

    setUp(() => posts = FakeUserPostRepository());

    test('rejects empty posts and invalid workouts', () async {
      final vm = composer();
      await vm.save.execute(const UserPostDraft(post: UserPost(id: '')));
      expect(vm.save.result, isA<Error<String>>());
      await vm.save.execute(
        const UserPostDraft(
          post: UserPost(id: '', workout: Workout(durationMinutes: 0)),
        ),
      );
      expect(vm.save.result, isA<Error<String>>());
      expect(posts.posts, isEmpty);
      vm.dispose();
    });

    /// A page with an Open button that shows the composer; [onResult] gets
    /// what it closed with.
    Future<void> pumpOpener(
      WidgetTester tester, {
      required Size size,
      bool workout = false,
      void Function(String?)? onResult,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<UserPostRepository>.value(value: posts),
            Provider<FollowRepository>.value(value: follows),
            ChangeNotifierProvider<AuthRepository>.value(value: auth),
            Provider<FilePickerService>.value(value: FakeFilePickerService()),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () async {
                    // Not `onResult?.call(await ...)`: that skips the
                    // argument when there's no callback.
                    final id = await showPostComposer(
                      context,
                      workout: workout,
                    );
                    onResult?.call(id);
                  },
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

    testWidgets('shares a workout from a dialog over the page', (tester) async {
      String? result;
      await pumpOpener(
        tester,
        size: const Size(1280, 1000),
        workout: true,
        onResult: (id) => result = id,
      );
      expect(find.byType(BottomSheet), findsNothing);
      final composer = find.byType(PostComposer);
      expect(tester.widget<PostComposer>(composer).fitContent, isTrue);
      expect(find.text('Share a workout'), findsOneWidget);
      expect(find.text('Open'), findsOneWidget, reason: 'page stays behind');

      // Minutes are required.
      await tester.tap(find.widgetWithText(FilledButton, 'Post'));
      await tester.pump();
      expect(find.text('How long, in minutes'), findsOneWidget);

      // The types are in a drop-down.
      await tester.tap(find.byType(DropdownButton<WorkoutActivity>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Gym').last);
      await tester.pumpAndSettle();
      await tester.enterText(workoutBox('Minutes'), '45');
      // Exercises have a page of their own.
      await tester.ensureVisible(find.text('Add exercises'));
      await tester.tap(find.text('Add exercises'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'First exercise'),
        'Deadlift',
      );
      await tester.enterText(find.widgetWithText(TextField, 'Sets'), '5');
      await tester.enterText(find.widgetWithText(TextField, 'Reps'), '3');
      // Done adds what's in the box.
      await tester.tap(find.widgetWithText(FilledButton, 'Done'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Notes (optional)'),
        'Heavy day',
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Post'));
      await tester.pumpAndSettle();

      final saved = posts.posts.single;
      expect(saved.body, 'Heavy day');
      expect(saved.workout!.activity, WorkoutActivity.gym);
      expect(saved.workout!.durationMinutes, 45);
      expect(saved.workout!.exercises.single.detail, '5 × 3');
      expect(result, saved.id);
      expect(find.byType(PostComposer), findsNothing);
      expect(find.text('Posted'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('on desktop the card fits a short post', (tester) async {
      await pumpOpener(tester, size: const Size(1280, 1000));
      final card = tester.getRect(find.byType(PostComposer));
      expect(card.width, lessThanOrEqualTo(640));
      expect(card.height, lessThan(500), reason: 'no empty space below');

      // Clicking outside closes it; with changes, it asks first.
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Post'),
        'Zone D at practice',
      );
      await tester.tapAt(const Offset(20, 980));
      await tester.pumpAndSettle();
      expect(find.text('Discard this post?'), findsOneWidget);
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(PostComposer), findsNothing);
      expect(posts.posts, isEmpty);
    });

    testWidgets('on phones it is a sheet that asks before discarding', (
      tester,
    ) async {
      await pumpOpener(tester, size: const Size(400, 800));
      expect(find.byType(BottomSheet), findsOneWidget);
      expect(find.text('New post'), findsOneWidget);

      // Nothing written yet: closes straight away.
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsNothing);

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Post'),
        'Great layout D today',
      );
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.text('Discard this post?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Great layout D today'), findsOneWidget);

      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsNothing);
      expect(posts.posts, isEmpty);
    });

    test('offers followed tournaments as tags', () async {
      await follows.follow(
        testUser.uid,
        const FollowTarget.tournament('g1', 'x1', 'Nationals'),
      );
      await follows.follow(
        testUser.uid,
        const FollowTarget.team('t1', 'Hawks'),
      );
      final vm = composer();
      await pumpEventQueue();
      expect(vm.tournaments.map((t) => t.name), ['Nationals']);
      vm.dispose();
    });
  });

  group('UserProfile', () {
    testWidgets("shows someone's posts, follow button and message", (
      tester,
    ) async {
      final posts = FakeUserPostRepository()
        ..posts.add(
          UserPost(
            id: 'p1',
            authorId: 'u2',
            authorName: 'Sam',
            body: 'Hucks all day',
            createdAt: DateTime(2026, 10, 30),
          ),
        );
      final profiles = FakeProfileRepository()
        ..put(const PlayerProfile(uid: 'u2', name: 'Sam Lee'));
      final vm = PlayerProfileViewModel(
        uid: 'u2',
        profileRepository: profiles,
        authRepository: auth,
        teamRepository: FakeTeamRepository(),
        statsRepository: FakeStatsRepository(),
        directMessageRepository: FakeDirectMessageRepository(),
        userPostRepository: posts,
        followRepository: follows,
        notificationRepository: notifications,
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: PlayerProfileScreen(viewModel: vm),
        ),
      );
      await tester.pump();
      expect(find.text('Sam Lee'), findsWidgets);
      // The counts are one compact card: a number over its label.
      for (final label in ['Followers', 'Following']) {
        expect(
          find.descendant(
            of: find.byType(CompactStats),
            matching: find.text(label),
          ),
          findsOneWidget,
          reason: label,
        );
      }
      expect(find.text('Message'), findsOneWidget);

      await tester.tap(find.text('Posts'));
      await tester.pump();
      expect(find.text('Hucks all day'), findsOneWidget);

      await tester.tap(find.text('Follow'));
      await tester.pump();
      await tester.pump();
      // The button says Following, and so does the card's label.
      expect(find.text('Following'), findsNWidgets(2));
      // The Followers cell counts one.
      expect(find.bySemanticsLabel('1, Follower'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(CompactStats),
          matching: find.text('Follower'),
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      vm.dispose();
    });

    test('your own profile has no follow button', () async {
      final vm = PlayerProfileViewModel(
        uid: testUser.uid,
        profileRepository: FakeProfileRepository(),
        authRepository: auth,
        teamRepository: FakeTeamRepository(),
        statsRepository: FakeStatsRepository(),
        directMessageRepository: FakeDirectMessageRepository(),
        userPostRepository: FakeUserPostRepository(),
        followRepository: follows,
        notificationRepository: notifications,
      );
      await pumpEventQueue();
      expect(vm.isMe, isTrue);
      expect(vm.follow, isNull);
      expect(vm.social, isTrue);

      vm.dispose();
    });
  });

  group('Group tournaments', () {
    test('can be followed, by group and tournament id', () async {
      final repo = FakeGroupTournamentRepository()
        ..tournaments['g1'] = [
          GroupTournament(
            id: 'x1',
            name: 'Fall Hat',
            settings: TournamentSettings(startsAt: DateTime(2026, 11, 8)),
          ),
        ];
      final vm = GroupTournamentViewModel(
        groupId: 'g1',
        tournamentId: 'x1',
        teamRepository: FakeTeamRepository(),
        tournamentRepository: repo,
        authRepository: auth,
        followRepository: follows,
        notificationRepository: notifications,
      );
      await pumpEventQueue();
      expect(vm.listing?.name, 'Fall Hat');
      final follow = vm.follow!;
      expect(follow.target.key, 'tournament_g1_x1');
      await follow.toggleFollow.execute();
      await pumpEventQueue();
      expect(
        follows.follows[testUser.uid]!['tournament_g1_x1']!.target.groupId,
        'g1',
      );
      vm.dispose();
    });

    test('has no follow button without the repositories', () async {
      final vm = GroupTournamentViewModel(
        groupId: 'g1',
        tournamentId: 'x1',
        teamRepository: FakeTeamRepository(),
        tournamentRepository: FakeGroupTournamentRepository(),
        authRepository: auth,
      );
      await pumpEventQueue();
      expect(vm.follow, isNull);
      vm.dispose();
    });
  });
}

/// The box under a workout field's name ([WorkoutField]).
Finder workoutBox(String label) => find.descendant(
  of: find.widgetWithText(WorkoutField, label),
  matching: find.byType(TextFormField),
);
