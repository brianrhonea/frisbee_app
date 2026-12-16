// #24: a feed that failed to load says so; it must not say "You're all caught
// up." or "No posts yet.", or show the join prompt for teams it couldn't load.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/error_message.dart';
import 'package:frisbee_app/ui/core/ui/status_views.dart';
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/posts/view_models/home_feed.dart';

import '../testing/fakes.dart';
import '../testing/outbox_fakes.dart';
import '../testing/social_fakes.dart';

/// Fails the first author query (and the teams query) until [fixed].
class _FlakyUserPosts extends FakeUserPostRepository {
  bool failing = true;

  @override
  Stream<List<UserPost>> watchPostsByAuthors(
    List<String> authorIds, {
    int limit = 50,
    Set<String> includePrivate = const {},
  }) => failing
      ? Stream.error(Exception('permission-denied'))
      : super.watchPostsByAuthors(
          authorIds,
          limit: limit,
          includePrivate: includePrivate,
        );
}

class _FlakyTeams extends FakeTeamRepository {
  bool failing = true;

  @override
  Stream<List<Team>> watchMyTeams(String uid) => failing
      ? Stream.error(Exception('unavailable'))
      : super.watchMyTeams(uid);
}

void main() {
  final now = DateTime(2026, 10, 28, 9);
  late _FlakyUserPosts userPosts;
  late _FlakyTeams teams;

  HomeFeed feed({bool teamsOnly = false}) => HomeFeed(
    uid: testUser.uid,
    followRepository: FakeFollowRepository(),
    teamRepository: teams,
    teamPostRepository: FakeTeamPostRepository(),
    userPostRepository: userPosts,
    teamsOnly: teamsOnly,
  );

  setUp(() {
    userPosts = _FlakyUserPosts();
    teams = _FlakyTeams()..failing = false;
  });

  group('HomeFeed.error', () {
    test('a failing live query is an error, not an empty feed', () async {
      final f = feed();
      await pumpEventQueue();
      expect(f.loaded, isTrue);
      expect(f.error, isTrue);
      f.dispose();
    });

    test('refresh tries again and clears the error', () async {
      final f = feed();
      await pumpEventQueue();
      expect(f.error, isTrue);
      userPosts.failing = false;
      await f.refresh();
      await pumpEventQueue();
      expect(f.error, isFalse);
      f.dispose();
    });

    test(
      'a failing teams stream is an error and refresh listens again',
      () async {
        userPosts.failing = false;
        teams.failing = true;
        final f = feed();
        await pumpEventQueue();
        expect(f.loaded, isTrue);
        expect(f.error, isTrue);
        expect(f.teams, isEmpty);
        teams.failing = false;
        await f.refresh();
        await pumpEventQueue();
        expect(f.error, isFalse);
        f.dispose();
      },
    );

    test('no error when everything loads', () async {
      userPosts.failing = false;
      final f = feed();
      await pumpEventQueue();
      expect(f.error, isFalse);
      f.dispose();
    });
  });

  group('Home screen', () {
    Future<HomeViewModel> pump(
      WidgetTester tester, {
      OutboxRepository? outbox,
    }) async {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final vm = await tester.runAsync(() async {
        final vm = HomeViewModel(
          authRepository: FakeAuthRepository(user: testUser),
          teamRepository: teams,
          eventRepository: FakeEventRepository(),
          teamPostRepository: FakeTeamPostRepository(),
          followRepository: FakeFollowRepository(),
          userPostRepository: userPosts,
          filePicker: FakeFilePickerService(),
          clock: () => now,
          outboxRepository: outbox,
        );
        await pumpEventQueue();
        return vm;
      });
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: HomeScreen(viewModel: vm!),
        ),
      );
      await tester.pump();
      return vm;
    }

    testWidgets('the feed shows the error and Try again, not "caught up"', (
      tester,
    ) async {
      await pump(tester);
      await tester.pump();
      expect(find.text("Couldn't load posts."), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
      expect(find.text("You're all caught up."), findsNothing);
      expect(find.textContaining('No posts yet'), findsNothing);
      expect(find.text('Get started'), findsNothing);

      // Trying again, with the problem gone, shows the real state.
      userPosts.failing = false;
      await tester.ensureVisible(find.text('Try again'));
      await tester.tap(find.text('Try again'));
      await tester.runAsync(pumpEventQueue);
      await tester.pump();
      await tester.pump();
      expect(find.text("Couldn't load posts."), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the error is the shared ErrorState, announced as it appears', (
      tester,
    ) async {
      await pump(tester);
      await tester.pump();
      final error = find.byKey(const Key('feed-error'));
      expect(error, findsOneWidget);
      expect(tester.widget(error), isA<ErrorState>());
      expect(
        find.descendant(of: error, matching: find.byType(Semantics)),
        findsWidgets,
      );
      final live = tester.widgetList<Semantics>(
        find.descendant(of: error, matching: find.byType(Semantics)),
      );
      expect(live.any((s) => s.properties.liveRegion == true), isTrue);
      // Not offline: the plain message.
      expect(find.text(offlineMessage), findsNothing);
    });

    testWidgets('offline, the error says "You\'re offline. Check your '
        'connection and try again."', (tester) async {
      final network = StreamController<bool>.broadcast();
      addTearDown(network.close);
      final connectivity = ConnectivityService(
        networkChanges: network.stream,
        probe: () async => true,
        probeEvery: const Duration(hours: 1),
        grace: Duration.zero,
      );
      final outbox = OutboxRepository(
        store: MemoryOutboxStore(),
        connectivity: connectivity,
        auth: FakeAuthRepository(user: testUser),
        now: () => now,
      );
      await pump(tester, outbox: outbox);
      await tester.pump();
      // Online while the error first shows ...
      expect(find.text(offlineMessage), findsNothing);
      // ... then the connection drops: the words follow.
      network.add(false);
      await tester.pump();
      await tester.pump();
      expect(
        find.text("You're offline. Check your connection and try again."),
        findsOneWidget,
      );
      expect(find.text('Try again'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      outbox.dispose();
      connectivity.dispose();
    });

    testWidgets('Your teams that failed to load says so, with no join card or '
        '"caught up"', (tester) async {
      userPosts.failing = false;
      teams.failing = true;
      await pump(tester);
      await tester.pump();
      expect(find.textContaining("Couldn't load"), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
      expect(find.text('Get started'), findsNothing);
      expect(find.text("You're all caught up."), findsNothing);
      expect(find.textContaining('No team posts yet'), findsNothing);
    });

    testWidgets('with no error the empty feed still says so', (tester) async {
      userPosts.failing = false;
      await pump(tester);
      await tester.pump();
      expect(find.text("Couldn't load posts."), findsNothing);
    });
  });
}
