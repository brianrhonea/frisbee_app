import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/feed_item.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_cards.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/posts/view_models/suggested_feed.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';

void main() {
  final now = DateTime(2026, 10, 28, 9);

  late FakeTeamRepository teams;
  late FakeTeamPostRepository teamPosts;
  late FakeFollowRepository follows;
  late FakeUserPostRepository userPosts;

  UserPost post(String id, {String author = 'sam', int hoursAgo = 1}) =>
      UserPost(
        id: id,
        authorId: author,
        authorName: author == 'sam' ? 'Sam Ortiz' : 'Zed Park',
        body: 'Post $id',
        createdAt: now.subtract(Duration(hours: hoursAgo)),
      );

  TeamPost teamPost(String id, {bool isPublic = true, int hoursAgo = 1}) =>
      TeamPost(
        id: id,
        body: 'Team news $id',
        isPublic: isPublic,
        createdAt: now.subtract(Duration(hours: hoursAgo)),
      );

  setUp(() {
    teams = FakeTeamRepository();
    teamPosts = FakeTeamPostRepository();
    follows = FakeFollowRepository();
    userPosts = FakeUserPostRepository();
  });

  SuggestedFeed feed() => SuggestedFeed(
    userPostRepository: userPosts,
    teamPostRepository: teamPosts,
  );

  group('SuggestedFeed', () {
    test('names the API\'s posts and shows them live, best first', () async {
      userPosts.posts.addAll([post('a', author: 'zed'), post('b')]);
      teamPosts.posts['t9'] = [teamPost('q1')];
      userPosts.suggested = const [
        SuggestedRef.user('b'),
        SuggestedRef.team('t9', 'q1', teamName: 'Lake Club'),
        SuggestedRef.user('a'),
      ];
      final f = feed();
      addTearDown(f.dispose);
      expect(f.loaded, isFalse);
      await f.refresh();
      await pumpEventQueue();
      expect(f.loaded, isTrue);
      expect(f.failed, isFalse);
      expect(f.items.map((i) => i.id), ['user/b', 'team/t9/q1', 'user/a']);
      expect((f.items[1] as TeamPostItem).teamName, 'Lake Club');
    });

    test('shows reactions, edits and deletions as they happen', () async {
      userPosts.posts.add(post('a'));
      userPosts.suggested = const [SuggestedRef.user('a')];
      final f = feed();
      addTearDown(f.dispose);
      await f.refresh();
      await pumpEventQueue();
      expect((f.items.single as UserPostItem).post.reactions.total, 0);

      userPosts.posts[0] = UserPost(
        id: 'a',
        authorId: 'sam',
        authorName: 'Sam Ortiz',
        body: 'Post a',
        reactions: summarizeReactions({'fire': 4}),
        createdAt: now,
      );
      userPosts.changed();
      await pumpEventQueue();
      expect((f.items.single as UserPostItem).post.reactions.total, 4);

      userPosts.posts.clear();
      userPosts.changed();
      await pumpEventQueue();
      expect(f.items, isEmpty, reason: 'deleted');
    });

    test(
      'a team post that is no longer readable or public drops out',
      () async {
        teamPosts.posts['t9'] = [teamPost('q1'), teamPost('q2')];
        userPosts.suggested = const [
          SuggestedRef.team('t9', 'q1'),
          SuggestedRef.team('t9', 'q2'),
        ];
        final f = feed();
        addTearDown(f.dispose);
        await f.refresh();
        await pumpEventQueue();
        expect(f.items, hasLength(2));

        teamPosts.unreadable.add('t9/q1');
        teamPosts.changed();
        await pumpEventQueue();
        expect(f.items.map((i) => i.id), ['team/t9/q2']);

        // Made members-only: not for the community any more.
        teamPosts.posts['t9'] = [teamPost('q2', isPublic: false)];
        teamPosts.changed();
        await pumpEventQueue();
        expect(f.items, isEmpty);
      },
    );

    test('a failing API is no error: nothing, and failed says so', () async {
      userPosts.suggestedError = Exception('503');
      final f = feed();
      addTearDown(f.dispose);
      var notified = 0;
      f.addListener(() => notified++);
      await f.refresh();
      expect(f.items, isEmpty);
      expect(f.failed, isTrue);
      expect(f.loaded, isTrue);
      expect(notified, 1);
    });

    test(
      'a failed refresh keeps what is shown; a good one replaces it',
      () async {
        userPosts.posts.addAll([post('a'), post('b')]);
        userPosts.suggested = const [SuggestedRef.user('a')];
        final f = feed();
        addTearDown(f.dispose);
        await f.refresh();
        await pumpEventQueue();
        expect(f.items.map((i) => i.id), ['user/a']);

        userPosts.suggestedError = Exception('offline');
        await f.refresh();
        expect(f.failed, isTrue);
        expect(f.items.map((i) => i.id), ['user/a']);

        userPosts.suggestedError = null;
        userPosts.suggested = const [SuggestedRef.user('b')];
        await f.refresh();
        await pumpEventQueue();
        expect(f.failed, isFalse);
        expect(f.items.map((i) => i.id), ['user/b']);
      },
    );

    test('an old answer arriving after a newer ask is ignored', () async {
      userPosts.posts.addAll([post('a'), post('b')]);
      userPosts.suggested = const [SuggestedRef.user('a')];
      userPosts.suggestedGate = Completer<void>();
      final f = feed();
      addTearDown(f.dispose);
      final slow = f.refresh();
      final slowGate = userPosts.suggestedGate!;
      await pumpEventQueue();

      userPosts.suggestedGate = null;
      userPosts.suggested = const [SuggestedRef.user('b')];
      await f.refresh();
      await pumpEventQueue();
      slowGate.complete();
      await slow;
      await pumpEventQueue();
      expect(f.items.map((i) => i.id), ['user/b']);
    });

    test(
      'repeats are shown once and there are at most $suggestedMax',
      () async {
        userPosts.posts.addAll([for (var i = 0; i < 40; i++) post('p$i')]);
        userPosts.suggested = [
          const SuggestedRef.user('p0'),
          const SuggestedRef.user('p0'),
          for (var i = 1; i < 40; i++) SuggestedRef.user('p$i'),
        ];
        final f = feed();
        addTearDown(f.dispose);
        await f.refresh();
        await pumpEventQueue();
        expect(f.items, hasLength(suggestedMax));
        expect(f.items.map((i) => i.id).toSet(), hasLength(suggestedMax));
        expect(f.items.first.id, 'user/p0');
      },
    );

    test('stops watching when disposed', () async {
      userPosts.posts.add(post('a'));
      userPosts.suggested = const [SuggestedRef.user('a')];
      final f = feed();
      await f.refresh();
      f.dispose();
      userPosts.changed();
      await pumpEventQueue();
      await f.refresh();
      expect(userPosts.suggestedRequests, 1);
    });
  });

  group('Home mixes them in', () {
    Future<HomeViewModel> home({bool withTeam = true}) async {
      if (withTeam) {
        teams.teams['t1'] = Team(
          id: 't1',
          name: 'Northside Flyers',
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: testUser.uid,
          members: {testUser.uid: TeamRole.owner},
        );
      }
      final vm = HomeViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: teams,
        eventRepository: FakeEventRepository(),
        teamPostRepository: teamPosts,
        followRepository: follows,
        userPostRepository: userPosts,
        filePicker: FakeFilePickerService(),
        clock: () => now,
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      return vm;
    }

    Future<void> followSam() =>
        follows.follow(testUser.uid, const FollowTarget.user('sam', 'Sam'));

    test('one suggestion after every $suggestedEvery posts, not before the '
        'end', () async {
      userPosts.posts.addAll([
        for (var i = 0; i < 6; i++) post('m$i', hoursAgo: i + 1),
        post('s1', author: 'zed', hoursAgo: 50),
        post('s2', author: 'zed', hoursAgo: 51),
      ]);
      userPosts.suggested = const [
        SuggestedRef.user('s1'),
        SuggestedRef.user('s2'),
      ];
      final vm = await home(withTeam: false);
      await followSam();
      await vm.refreshFeed();
      await pumpEventQueue();

      expect(vm.posts.map((p) => p.id), [
        for (var i = 0; i < 6; i++) 'user/m$i',
      ]);
      final ids = [
        for (final e in vm.entries)
          '${e.suggested ? '*' : ''}${(e is PlacedMain<FeedItem, FeedItem> ? e.item : (e as PlacedSuggested<FeedItem, FeedItem>).item).id}',
      ];
      expect(ids, [
        'user/m0',
        'user/m1',
        'user/m2',
        'user/m3',
        'user/m4',
        '*user/s1',
        'user/m5',
        // The feed has ended, so the one left follows it.
        '*user/s2',
      ]);
    });

    test('suggestions already in the feed are not repeated', () async {
      userPosts.posts.addAll([post('m0'), post('m1', hoursAgo: 2)]);
      userPosts.suggested = const [
        SuggestedRef.user('m1'),
        SuggestedRef.user('m0'),
      ];
      final vm = await home(withTeam: false);
      await followSam();
      await vm.refreshFeed();
      await pumpEventQueue();
      expect(vm.entries.where((e) => e.suggested), isEmpty);
    });

    test('suggestions are not posts: onboarding and the empty feed ignore '
        'them', () async {
      userPosts.posts.add(post('s1', author: 'zed'));
      userPosts.suggested = const [SuggestedRef.user('s1')];
      final vm = await home(withTeam: false);
      await vm.refreshFeed();
      await pumpEventQueue();
      expect(vm.posts, isEmpty);
      expect(vm.showOnboarding, isTrue);
      expect(
        vm.entries.map((e) => e.suggested),
        [true],
        reason: 'an empty feed that has ended shows them',
      );
    });

    test('a failing API leaves the main feed alone', () async {
      userPosts.posts.add(post('m0'));
      userPosts.suggestedError = Exception('503');
      final vm = await home(withTeam: false);
      await followSam();
      await vm.refreshFeed();
      await pumpEventQueue();
      expect(vm.suggested.failed, isTrue);
      expect(vm.entries.map((e) => e.suggested), [false]);
      expect(vm.postsError, isFalse);
    });

    test('they are asked for on load and on every refresh', () async {
      final vm = await home();
      expect(userPosts.suggestedRequests, 1);
      await vm.refreshFeed();
      expect(userPosts.suggestedRequests, 2);
    });

    test('while a source is still loading the leftovers wait', () async {
      userPosts.posts.addAll([post('m0'), post('s1', author: 'zed')]);
      userPosts.suggested = const [SuggestedRef.user('s1')];
      final vm = await home(withTeam: false);
      await followSam();
      await vm.refreshFeed();
      await pumpEventQueue();
      expect(vm.feed.ended, isTrue);
      expect(vm.entries.map((e) => e.suggested), [false, true]);
    });
  });

  group('HomeFeed.ended', () {
    testWidgets('is false until the sources have answered', (tester) async {
      final vm = HomeViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: teams,
        eventRepository: FakeEventRepository(),
        teamPostRepository: teamPosts,
        followRepository: follows,
        userPostRepository: userPosts,
        filePicker: FakeFilePickerService(),
        clock: () => now,
      );
      addTearDown(vm.dispose);
      // Nothing has been pumped: the follows and teams haven't answered.
      expect(vm.feed.ended, isFalse);
      await tester.runAsync(pumpEventQueue);
      expect(vm.feed.ended, isTrue);
    });
  });

  group('the screen', () {
    Future<HomeViewModel> pump(
      WidgetTester tester, {
      ThemeData? theme,
      double scale = 1,
    }) async {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final vm = await tester.runAsync(() async {
        userPosts.posts.addAll([
          post('m0'),
          post('s1', author: 'zed', hoursAgo: 40),
        ]);
        userPosts.suggested = const [SuggestedRef.user('s1')];
        final vm = HomeViewModel(
          authRepository: FakeAuthRepository(user: testUser),
          teamRepository: teams,
          eventRepository: FakeEventRepository(),
          teamPostRepository: teamPosts,
          followRepository: follows,
          userPostRepository: userPosts,
          filePicker: FakeFilePickerService(),
          clock: () => now,
        );
        await follows.follow(
          testUser.uid,
          const FollowTarget.user('sam', 'Sam'),
        );
        await vm.refreshFeed();
        await pumpEventQueue();
        return vm;
      });
      addTearDown(vm!.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: theme ?? AppTheme.light,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: HomeScreen(viewModel: vm),
        ),
      );
      await tester.pump();
      await tester.pump();
      return vm;
    }

    testWidgets('a suggested post says so, with why', (tester) async {
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('Post s1'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.byKey(const Key('suggested-label')), findsOneWidget);
      expect(
        find.textContaining('Suggested', findRichText: true),
        findsOneWidget,
      );
      expect(
        find.textContaining('Popular in the community', findRichText: true),
        findsOneWidget,
      );
      // Just one of the two posts is suggested.
      expect(find.text('Post m0'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the label is read as one sentence', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('Post s1'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(
        tester
            .getSemantics(find.byKey(const Key('suggested-label')))
            .getSemanticsData()
            .label,
        'Suggested. Popular in the community.',
      );
      handle.dispose();
    });

    testWidgets('a suggested post can be reacted to like any other', (
      tester,
    ) async {
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('Post s1'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      final like = find.descendant(
        of: find.ancestor(
          of: find.text('Post s1'),
          matching: find.byType(Card),
        ),
        matching: find.byIcon(Icons.thumb_up_outlined),
      );
      await tester.ensureVisible(like);
      await tester.pump();
      await tester.tap(like);
      await tester.pump();
      await tester.pump();
      expect(userPosts.reactions.setCalls, [('user/s1', ReactionType.like)]);
    });

    testWidgets('failing suggestions leave the feed as it was', (tester) async {
      userPosts.suggestedError = Exception('503');
      await pump(tester);
      expect(find.text('Post m0'), findsOneWidget);
      expect(find.byKey(const Key('suggested-label')), findsNothing);
      expect(find.text('Post s1'), findsNothing);
      expect(find.textContaining("Couldn't load"), findsNothing);
      expect(tester.takeException(), isNull);
    });

    // (The whole Home screen overflows in the composer at large text sizes,
    // as it did before this change; the label is checked on its own.)
    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('the label lays out at 200% text, $name', (tester) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: theme,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: const TextScaler.linear(2)),
              child: SizedBox(width: 320, child: child),
            ),
            home: const Scaffold(body: SuggestedPost(child: Text('the card'))),
          ),
        );
        expect(tester.takeException(), isNull);
        expect(find.text('the card'), findsOneWidget);
      });
    }

    testWidgets('the label alone', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: const Scaffold(body: SuggestedPost(child: Text('the card'))),
        ),
      );
      expect(find.text('the card'), findsOneWidget);
      expect(find.byIcon(Icons.trending_up), findsOneWidget);
    });
  });
}
