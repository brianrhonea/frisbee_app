import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/ui/posts/view_models/home_feed.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:frisbee_app/domain/models/feed_item.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/layout.dart' show UnderlineTabs;
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/posts/widgets/inline_composer.dart';
import 'package:frisbee_app/ui/posts/widgets/post_composer.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_widgets.dart';
import 'package:frisbee_app/ui/schedule/widgets/event_editor_screen.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/event/event_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';

import 'package:frisbee_app/ui/core/ui/event_card.dart';
import 'package:frisbee_app/ui/core/ui/summary_tiles.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';
import '../testing/social_fakes.dart';

TeamEvent event(String id, String title, EventType type, DateTime at) =>
    TeamEvent(id: id, title: title, type: type, startsAt: at);

/// The feed tab labelled [label] (not the composer's "Everyone").
Finder feedTab(String label) =>
    find.descendant(of: find.byType(UnderlineTabs), matching: find.text(label));

void main() {
  // A Wednesday.
  final now = DateTime(2026, 10, 28, 9);

  Team team(
    String id,
    String name, {
    String? owner,
    TeamRole role = TeamRole.owner,
    String city = 'Denver',
  }) => Team(
    id: id,
    name: name,
    division: Division.mixed,
    level: CompetitionLevel.club,
    city: city,
    ownerId: owner ?? testUser.uid,
    members: {
      owner ?? testUser.uid: TeamRole.owner,
      if (owner != null) testUser.uid: role,
    },
  );

  late FakeTeamRepository teams;
  late FakeEventRepository events;
  late FakeTeamPostRepository posts;
  late FakeFollowRepository follows;
  late FakeUserPostRepository userPosts;

  Future<HomeViewModel> load({
    bool withTeam = true,
    bool withPersonal = false,
  }) async {
    teams = FakeTeamRepository();
    events = FakeEventRepository();
    posts = FakeTeamPostRepository();
    follows = FakeFollowRepository();
    userPosts = FakeUserPostRepository();
    if (withPersonal) {
      events.mine[testUser.uid] = {
        'run': event(
          'run',
          'Tempo run',
          EventType.workout,
          DateTime(2026, 10, 30, 7),
        ),
      };
    }
    if (withTeam) {
      teams.teams['t1'] = team('t1', 'Northside Flyers');
      posts.posts['t1'] = [
        TeamPost(
          id: 'p1',
          title: 'Next stop: the postseason',
          body: 'A 15–11 win.',
          authorName: 'Theo Brooks',
          createdAt: now.subtract(const Duration(hours: 4)),
        ),
      ];
    }
    events.events.addAll({
      for (final e in [
        event(
          'old',
          'Old practice',
          EventType.practice,
          DateTime(2026, 10, 20, 18),
        ),
        event(
          'prac',
          'Thursday practice',
          EventType.practice,
          DateTime(2026, 10, 29, 18),
        ),
        event('lift', 'Lift', EventType.workout, DateTime(2026, 10, 31, 7)),
        event(
          'regs',
          'Regionals',
          EventType.tournament,
          DateTime(2026, 10, 31, 10),
        ),
        event(
          'far',
          'Far scrimmage',
          EventType.scrimmage,
          DateTime(2026, 11, 8, 10),
        ),
      ])
        e.id: e,
    });
    final vm = HomeViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      eventRepository: events,
      teamPostRepository: posts,
      followRepository: follows,
      userPostRepository: userPosts,
      filePicker: FakeFilePickerService(),
      clock: () => now,
    );
    await pumpEventQueue();
    return vm;
  }

  group('HomeViewModel', () {
    test('Coming up is the 3 soonest events, strictly by start time', () async {
      final vm = await load(withPersonal: true);
      expect(vm.firstName, 'Alex');
      // Team and personal mixed by date: no team pinning, no team-first
      // within a day (Lift 7:00 is before Regionals 10:00 on the 31st).
      expect(vm.comingUp.map((e) => e.event.id), ['prac', 'run', 'lift']);
      expect(vm.comingUp.first.team?.id, 't1');
      expect(vm.comingUpCount, 3);
      expect(vm.nextEventFor(vm.teams.single)?.event.id, 'prac');
    });

    test('personal events show without a team', () async {
      final vm = await load(withTeam: false, withPersonal: true);
      expect(vm.teamsLoaded, isTrue);
      expect(vm.comingUp.map((e) => e.event.id), ['run']);
      expect(vm.comingUp.single.isPersonal, isTrue);
      expect(vm.postsLoaded, isTrue);
      expect(vm.posts, isEmpty);
    });

    test('the feed merges every team\'s posts, newest first', () async {
      final vm = await load();
      expect(vm.postsLoaded, isTrue);
      teams.teams['t2'] = team(
        't2',
        'Sunday pickup',
        owner: 'u9',
        role: TeamRole.player,
      );
      posts.posts['t2'] = [
        TeamPost(
          id: 'q1',
          body: 'Field 5 is booked.',
          createdAt: now.subtract(const Duration(hours: 1)),
        ),
      ];
      await teams.updateTeam(teams.teams['t2']!);
      await pumpEventQueue();
      expect(vm.posts.map((p) => p.id), ['team/t2/q1', 'team/t1/p1']);
      expect((vm.posts.first as TeamPostItem).teamName, 'Sunday pickup');
      // Only teams the user runs take posts.
      expect(vm.postableTeams.map((t) => t.id), ['t1']);
    });

    test('posts go to the chosen team', () async {
      final vm = await load();
      await vm.savePost.execute((
        teamId: 't1',
        draft: const PostDraft(
          post: TeamPost(id: '', body: 'Bring cleats'),
        ),
      ));
      await pumpEventQueue();
      expect(vm.savePost.completed, isTrue);
      expect(
        vm.posts.map((p) => (p as TeamPostItem).post.body),
        contains('Bring cleats'),
      );
    });

    UserPost userPost(String id, String author, DateTime at) => UserPost(
      id: id,
      authorId: author,
      authorName: author == testUser.uid ? 'Alex' : 'Sam',
      body: 'Post $id',
      createdAt: at,
    );

    test('the feed adds my posts and those of people I follow', () async {
      final vm = await load();
      userPosts.posts.addAll([
        userPost('mine', testUser.uid, DateTime(2026, 10, 27)),
        userPost('sam', 'sam', DateTime(2026, 10, 28)),
        userPost('stranger', 'zed', DateTime(2026, 10, 28, 1)),
      ]);
      await follows.follow(testUser.uid, const FollowTarget.user('sam', 'Sam'));
      await pumpEventQueue();
      expect(vm.posts.map((i) => i.id), [
        'team/t1/p1',
        'user/sam',
        'user/mine',
      ]);
      expect(vm.followsAnything, isTrue);

      await follows.unfollow(testUser.uid, FollowTarget.userKey('sam'));
      await pumpEventQueue();
      expect(vm.posts.map((i) => i.id), ['team/t1/p1', 'user/mine']);
    });

    test(
      "private profiles' posts: mine and accepted follows' only (S1)",
      () async {
        final vm = await load();
        UserPost private(String id, String author, DateTime at) => UserPost(
          id: id,
          authorId: author,
          authorName: 'P',
          body: 'Post $id',
          isPrivate: true,
          createdAt: at,
        );
        userPosts.posts.addAll([
          private('mine', testUser.uid, DateTime(2026, 10, 27)),
          private('pat', 'pat', DateTime(2026, 10, 28)),
          // Followed before Pat's request was needed and not marked
          // approved: the rules wouldn't let a public-only query see it.
          private('quinn', 'quinn', DateTime(2026, 10, 28, 1)),
        ]);
        follows.follows[testUser.uid] = {
          FollowTarget.userKey('pat'): Follow(
            target: const FollowTarget.user('pat', 'Pat'),
            approved: true,
            createdAt: DateTime(2026, 10),
          ),
          FollowTarget.userKey('quinn'): Follow(
            target: const FollowTarget.user('quinn', 'Quinn'),
            createdAt: DateTime(2026, 10),
          ),
        };
        await follows.follow(
          testUser.uid,
          const FollowTarget.user('sam', 'Sam'),
        );
        await pumpEventQueue();
        expect(vm.posts.map((i) => i.id), [
          'team/t1/p1',
          'user/pat',
          'user/mine',
        ]);
        expect(userPosts.includePrivateAsked.last, {testUser.uid, 'pat'});
      },
    );

    test('older posts load a page at a time, with no gaps', () async {
      final vm = await load();
      // Newer than the team post, so my posts fill the first pages.
      userPosts.posts.addAll([
        for (var i = 0; i < 45; i++)
          userPost(
            'm$i',
            testUser.uid,
            DateTime(2026, 11, 1).add(Duration(hours: i)),
          ),
      ]);
      userPosts.changed();
      await pumpEventQueue();
      expect(vm.posts, hasLength(HomeFeed.pageSize));
      expect(vm.posts.first.id, 'user/m44');
      expect(vm.hasMorePosts, isTrue);

      vm.loadMorePosts();
      await pumpEventQueue();
      expect(userPosts.fetches, 1, reason: 'one page read, not a re-read');
      expect(vm.posts, hasLength(40));
      expect(vm.posts.last.id, 'user/m5');

      vm.loadMorePosts();
      await pumpEventQueue();
      // All 45 and then the older team post, in order.
      expect(vm.posts.map((i) => i.id).take(46).last, 'team/t1/p1');
      expect(vm.posts.map((i) => i.id).toSet(), hasLength(vm.posts.length));
      expect(vm.hasMorePosts, isFalse);
    });

    test("teammates see events shared from the team's schedule", () async {
      final vm = await load();
      SharedEvent shared(String teamId) => SharedEvent(
        eventId: 'e-$teamId',
        title: 'Showcase',
        startsAt: DateTime(2026, 11, 7, 18),
        teamId: teamId,
      );
      userPosts.posts.addAll([
        // By a coach I don't follow, from my team's schedule.
        userPost(
          'coach',
          'coach',
          DateTime(2026, 10, 28),
        ).copyWith(event: () => shared('t1')),
        // From a team I'm not on.
        userPost(
          'other',
          'zed',
          DateTime(2026, 10, 28, 1),
        ).copyWith(event: () => shared('other')),
      ]);
      userPosts.changed();
      await pumpEventQueue();
      expect(vm.posts.map((i) => i.id), contains('user/coach'));
      expect(vm.posts.map((i) => i.id), isNot(contains('user/other')));

      // Following the coach as well doesn't show it twice.
      await follows.follow(
        testUser.uid,
        const FollowTarget.user('coach', 'Coach'),
      );
      await pumpEventQueue();
      expect(vm.posts.where((i) => i.id == 'user/coach'), hasLength(1));
    });

    test("teammates don't get reposts of the team's events", () async {
      final vm = await load();
      final shared = SharedEvent(
        eventId: 'e1',
        title: 'Showcase',
        startsAt: DateTime(2026, 11, 7, 18),
        teamId: 't1',
      );
      userPosts.posts.addAll([
        userPost(
          'coach',
          'coach',
          DateTime(2026, 10, 28),
        ).copyWith(event: () => shared),
        UserPost(
          id: 'echo',
          authorId: 'zed',
          event: shared,
          repostOf: const RepostOf(postId: 'coach', authorId: 'coach'),
          createdAt: DateTime(2026, 10, 28, 2),
        ),
      ]);
      userPosts.changed();
      await pumpEventQueue();
      expect(vm.posts.map((i) => i.id), contains('user/coach'));
      expect(vm.posts.map((i) => i.id), isNot(contains('user/echo')));
    });

    test('followed teams I am not on show only their public posts', () async {
      final vm = await load();
      posts.posts['other'] = [
        TeamPost(id: 'pub', body: 'Open tryouts', isPublic: true),
        const TeamPost(id: 'priv', body: 'Members only'),
      ];
      await follows.follow(
        testUser.uid,
        const FollowTarget.team('other', 'Other'),
      );
      await pumpEventQueue();
      expect(vm.posts.map((i) => i.id), contains('team/other/pub'));
      expect(vm.posts.map((i) => i.id), isNot(contains('team/other/priv')));
      // Not on that team, so no editing its posts.
      final pub = vm.posts.whereType<TeamPostItem>().firstWhere(
        (p) => p.teamId == 'other',
      );
      expect(vm.canEditPost(pub), isFalse);
    });

    group('the Community tab', () {
      test("loads only once opened, in the API's order", () async {
        final vm = await load();
        userPosts.posts.addAll([
          userPost('a', 'zed', DateTime(2026, 10, 28, 8)),
          userPost('b', 'sam', DateTime(2026, 10, 28, 7)),
        ]);
        userPosts.communityPages[null] = (ids: ['a', 'b'], next: 100);
        await pumpEventQueue();
        expect(vm.hasCommunity, isTrue);
        expect(userPosts.communityRequests, isEmpty, reason: 'lazy');
        expect(vm.community.loaded, isFalse);

        vm.openCommunity();
        vm.openCommunity();
        await pumpEventQueue();
        expect(userPosts.communityRequests, [null], reason: 'once');
        expect(vm.community.loaded, isTrue);
        expect(vm.communityPosts.map((p) => p.id), ['a', 'b']);
        expect(vm.community.hasMore, isTrue);
      });

      test('pages on past short pages, without repeats, to the end', () async {
        final vm = await load();
        userPosts.posts.addAll([
          userPost('a', 'zed', DateTime(2026, 10, 28, 8)),
          userPost('b', 'sam', DateTime(2026, 10, 28, 7)),
          userPost('c', 'sam', DateTime(2026, 10, 27)),
        ]);
        userPosts.communityPages.addAll({
          null: (ids: ['a'], next: 300),
          // All private: an empty page, with more after it.
          300: (ids: const [], next: 200),
          200: (ids: ['a', 'b', 'c'], next: null),
        });
        vm.openCommunity();
        await pumpEventQueue();
        await vm.community.loadMore();
        await pumpEventQueue();
        expect(vm.communityPosts.map((p) => p.id), ['a']);
        expect(vm.community.hasMore, isTrue, reason: 'not caught up yet');
        await vm.community.loadMore();
        await pumpEventQueue();
        expect(vm.communityPosts.map((p) => p.id), ['a', 'b', 'c']);
        expect(vm.community.hasMore, isFalse);
        await vm.community.loadMore();
        expect(userPosts.communityRequests, [null, 300, 200]);
      });

      test('older posts load under the ones shown, not over them', () async {
        final vm = await load();
        userPosts.posts.addAll([
          userPost('a', 'zed', DateTime(2026, 10, 28, 8)),
          userPost('b', 'sam', DateTime(2026, 10, 27)),
        ]);
        userPosts.communityPages.addAll({
          null: (ids: ['a'], next: 100),
          100: (ids: ['b'], next: null),
        });
        vm.openCommunity();
        await pumpEventQueue();
        userPosts.idsGate = Completer<void>();
        await vm.community.loadMore();
        // The page is in, its posts not yet: still showing, and loading.
        expect(vm.community.loaded, isTrue);
        expect(vm.community.loading, isTrue);
        expect(vm.communityPosts.map((p) => p.id), ['a']);
        userPosts.idsGate!.complete();
        await pumpEventQueue();
        expect(vm.community.loading, isFalse);
        expect(vm.communityPosts.map((p) => p.id), ['a', 'b']);
      });

      test('a failed page keeps the posts and is tried again', () async {
        final vm = await load();
        userPosts.posts.add(userPost('a', 'zed', DateTime(2026, 10, 28)));
        userPosts.communityPages[null] = (ids: ['a'], next: 100);
        vm.openCommunity();
        await pumpEventQueue();
        userPosts.communityError = Exception('offline');
        await vm.community.loadMore();
        expect(vm.community.error, isTrue);
        expect(vm.communityPosts.map((p) => p.id), ['a']);
        userPosts.communityError = null;
        await vm.community.loadMore();
        expect(vm.community.error, isFalse);
        expect(userPosts.communityRequests, [null, 100, 100]);
      });

      test('posts stay live: likes show and deleted ones go', () async {
        final vm = await load();
        userPosts.posts.addAll([
          userPost('a', 'zed', DateTime(2026, 10, 28, 8)),
          userPost('b', 'sam', DateTime(2026, 10, 28, 7)),
        ]);
        userPosts.communityPages[null] = (ids: ['a', 'b'], next: null);
        vm.openCommunity();
        await pumpEventQueue();
        final a = vm.communityPosts.first;
        final t = vm.actions.reactionTarget(a);
        expect(vm.actions.reactions.myReaction(t), isNull);
        await vm.actions.reactions.toggle(t, live: a.reactions);
        await pumpEventQueue();
        expect(vm.actions.reactions.myReaction(t), ReactionType.like);

        userPosts.posts.removeWhere((p) => p.id == 'b');
        userPosts.changed();
        await pumpEventQueue();
        expect(vm.communityPosts.map((p) => p.id), ['a']);
      });

      test('refreshing Home reloads it once it has been opened', () async {
        final vm = await load();
        await vm.refreshFeed();
        expect(userPosts.communityRequests, isEmpty);
        vm.openCommunity();
        await pumpEventQueue();
        await vm.refreshFeed();
        await pumpEventQueue();
        expect(userPosts.communityRequests, [null, null]);
      });

      test("builds without the API don't have it", () async {
        final vm = await load();
        userPosts.hasCommunityFeed = false;
        expect(vm.hasCommunity, isFalse);
      });
    });

    test(
      'the Your teams feed has only my teams\' posts, once opened',
      () async {
        final vm = await load();
        userPosts.posts.add(
          userPost('mine', testUser.uid, DateTime(2026, 10, 28)),
        );
        await follows.follow(
          testUser.uid,
          const FollowTarget.team('t7', 'Followed Club'),
        );
        posts.posts['t7'] = [
          TeamPost(
            id: 'q1',
            body: 'Open tryouts',
            isPublic: true,
            createdAt: now,
          ),
        ];
        await pumpEventQueue();
        expect(vm.teamFeed, isNull, reason: 'not opened yet');
        expect(vm.posts.map((i) => i.id), contains('team/t7/q1'));

        vm.openTeams();
        await pumpEventQueue();
        expect(vm.teamPostsLoaded, isTrue);
        expect(vm.teamPosts.map((i) => i.id), ['team/t1/p1']);
      },
    );

    test(
      'Needs you lists groups I approve with people asking to join',
      () async {
        final vm = await load();
        teams.teams['g1'] = Team(
          id: 'g1',
          name: 'Lake Pickup',
          division: Division.mixed,
          level: CompetitionLevel.club,
          ownerId: testUser.uid,
          members: {testUser.uid: TeamRole.owner},
          kind: TeamKind.community,
          requiresApproval: true,
        );
        teams.joinRequests['g1'] = [
          const GroupJoinRequest(uid: 'u2', name: 'Kai'),
          const GroupJoinRequest(uid: 'u3', name: 'Rae'),
        ];
        // A plain team never has requests to approve.
        teams.joinRequests['t1'] = [
          const GroupJoinRequest(uid: 'u4', name: 'X'),
        ];
        teams.changed();
        await pumpEventQueue();
        expect(
          [for (final r in vm.needsYou) (r.team.id, r.count)],
          [('g1', 2)],
        );

        teams.joinRequests['g1'] = [];
        teams.changed();
        await pumpEventQueue();
        expect(vm.needsYou, isEmpty);

        // A team that allows join requests (F26) has them too.
        teams.teams['t1'] = teams.teams['t1']!.copyWith(
          allowJoinRequests: true,
        );
        teams.changed();
        await pumpEventQueue();
        expect(
          [for (final r in vm.needsYou) (r.team.id, r.count)],
          [('t1', 1)],
        );
      },
    );

    test(
      'the Get started checklist shows on an empty feed until done',
      () async {
        final vm = await load(withTeam: false);
        expect(vm.showOnboarding, isTrue);
        expect(
          [
            for (final (s, done) in vm.onboarding)
              if (done) s,
          ],
          [OnboardingStep.username],
        );

        await follows.follow(
          testUser.uid,
          const FollowTarget.user('sam', 'Sam'),
        );
        teams.teams['t9'] = team('t9', 'Other', owner: 'u9');
        teams.changed();
        await pumpEventQueue();
        expect(vm.onboarding.every((s) => s.$2), isTrue);
        expect(vm.showOnboarding, isFalse);
      },
    );

    test(
      'creating a team ticks "Join or create a team", as joining does',
      () async {
        final vm = await load(withTeam: false);
        bool joinDone() =>
            vm.onboarding.firstWhere((s) => s.$1 == OnboardingStep.join).$2;
        expect(joinDone(), isFalse);
        expect(OnboardingStep.join.label, 'Join or create a team');

        // A team the user created (owns), never joined with a code.
        teams.teams['mine'] = team('mine', 'Mine', owner: testUser.uid);
        teams.changed();
        await pumpEventQueue();
        expect(joinDone(), isTrue);
      },
    );

    test('joins a team by invite code', () async {
      final vm = await load(withTeam: false);
      teams.teams['t9'] = team('t9', 'Other', owner: 'u9');
      await vm.joinTeam.execute('CODEt9');
      await pumpEventQueue();
      expect(vm.joinTeam.completed, isTrue);
      expect(vm.teams.map((t) => t.id), ['t9']);
    });
  });

  for (final (name, theme) in [
    ('light', AppTheme.light),
    ('dark', AppTheme.dark),
  ]) {
    testWidgets('community feed lays out at phone width ($name)', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final vm = await tester.runAsync(() => load(withPersonal: true));
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: HomeScreen(viewModel: vm!),
        ),
      );
      await tester.pump();

      // No page header; the composer is the way to post.
      expect(find.text('Good things fly together.'), findsNothing);
      // The feed opens on Your teams, then Following and Everyone.
      final tabs = tester.widget<UnderlineTabs>(find.byType(UnderlineTabs));
      expect(tabs.labels, ['Your teams', 'Following', 'Everyone']);
      expect(tabs.selected, 0);
      // The next event sits above the feed in place of the side column,
      // first in the one Coming up card.
      expect(find.text('Thursday practice'), findsOneWidget);
      expect(find.text('Coming up'), findsOneWidget);
      expect(find.text('Add event'), findsOneWidget);
      expect(find.byKey(const Key('composer-body')), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Next stop: the postseason'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Theo Brooks'), findsOneWidget);
      expect(find.textContaining('Northside Flyers ·'), findsOneWidget);

      // The team strip under the composer.
      expect(find.text('Northside Flyers'), findsOneWidget);
      expect(find.text('New / Join'), findsOneWidget);

      await tester.ensureVisible(feedTab('Following'));
      await tester.pump();
      await tester.tap(feedTab('Following'));
      await tester.pump();
      await tester.pump();
      // Following has the teams' posts too, and the composer, but no strip.
      expect(find.text('Next stop: the postseason'), findsOneWidget);
      expect(find.byKey(const Key('composer-body')), findsOneWidget);
      expect(find.text('New / Join'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Home writes posts in place, and keeps the draft across tabs', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() => load());
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HomeScreen(viewModel: vm!),
      ),
    );
    await tester.pump();

    // The box is the composer: no popup, and the user's team is a "To".
    expect(find.byType(InlineComposer), findsOneWidget);
    expect(find.text('Team post'), findsNothing);
    expect(
      find.descendant(
        of: find.byType(InlineComposer),
        matching: find.text('Everyone'),
      ),
      findsOneWidget,
    );
    final box = find.descendant(
      of: find.byType(InlineComposer),
      matching: find.byType(TextField),
    );
    await tester.tap(box);
    await tester.pump();
    expect(find.byType(BottomSheet), findsNothing);
    expect(find.byType(Dialog), findsNothing);
    // No Link tool: links go in the words.
    expect(find.text('Link'), findsNothing);
    await tester.ensureVisible(find.text('Workout'));
    await tester.tap(find.text('Workout'));
    await tester.pumpAndSettle();
    expect(find.byType(PostComposer), findsNothing);
    expect(find.byType(PostEditorDialog), findsNothing);
    expect(find.text('Minutes'), findsOneWidget, reason: 'opened in place');
    vm.composer.toggleWorkout();
    await tester.pumpAndSettle();
    expect(find.text('Minutes'), findsNothing);
    await tester.enterText(box.first, 'Half a thought');
    await tester.pump();

    await tester.ensureVisible(feedTab('Everyone'));
    await tester.tap(feedTab('Everyone'));
    await tester.pump();
    expect(find.byType(InlineComposer), findsNothing);
    expect(vm.composer.body, 'Half a thought');
    await tester.ensureVisible(feedTab('Following'));
    await tester.tap(feedTab('Following'));
    await tester.pumpAndSettle();
    expect(find.text('Half a thought'), findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Send'));

    await tester.tap(find.widgetWithText(FilledButton, 'Send'));
    await tester.pump();
    await tester.pump();
    expect(userPosts.posts.single.body, 'Half a thought');
    expect(find.text('Half a thought'), findsWidgets, reason: 'in the feed');
    expect(vm.composer.body, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('community feed shows a side column at desktop width', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1440, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() => load(withPersonal: true));
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HomeScreen(viewModel: vm!),
      ),
    );
    await tester.pump();

    // What's up next sits in a right-hand column beside the feed.
    final feed = tester.getTopLeft(find.byKey(const Key('composer-body')));
    final upNext = tester.getTopLeft(find.text('UP NEXT · NORTHSIDE FLYERS'));
    expect(upNext.dx, greaterThan(feed.dx + 400));
    expect(find.text('Coming up'), findsOneWidget);
    // One way to post: the composer, not a second header button.
    expect(find.text('Create post'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the Community tab lists public posts to like and page', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() async {
      final vm = await load();
      userPosts.posts.add(
        UserPost(
          id: 'z1',
          authorId: 'zed',
          authorName: 'Zed Park',
          body: 'Pickup at the lake, all welcome',
          createdAt: now.subtract(const Duration(hours: 2)),
        ),
      );
      userPosts.communityPages[null] = (ids: ['z1'], next: 50);
      return vm;
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HomeScreen(viewModel: vm!),
      ),
    );
    await tester.pump();
    expect(find.text('Pickup at the lake, all welcome'), findsNothing);

    await tester.ensureVisible(feedTab('Everyone'));
    await tester.tap(feedTab('Everyone'));
    await tester.pump();
    await tester.pump();
    expect(find.text('Pickup at the lake, all welcome'), findsOneWidget);
    expect(find.text('Zed Park'), findsOneWidget);
    // Not Your teams or Following: no composer.
    expect(find.byKey(const Key('composer-body')), findsNothing);

    await tester.tap(find.byIcon(Icons.thumb_up_outlined));
    await tester.pump();
    await tester.pump();
    expect(find.byIcon(Icons.thumb_up_outlined), findsNothing, reason: 'liked');
    expect(find.text('👍'), findsWidgets);

    await tester.scrollUntilVisible(
      find.text('Show older posts'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Show older posts'));
    await tester.pump();
    await tester.pump();
    expect(userPosts.communityRequests, [null, 50]);
    expect(find.text("You're all caught up."), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('community feed offers to join a team', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() => load(withTeam: false));
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HomeScreen(viewModel: vm!),
      ),
    );
    await tester.pump();

    // An empty feed: the checklist, which covers joining.
    await tester.ensureVisible(find.text('Get started'));
    await tester.pumpAndSettle();
    expect(find.text('1 of 4 done'), findsOneWidget);
    expect(find.text('Join your team.'), findsNothing);
    expect(find.text('Join or create a team'), findsOneWidget);
    await tester.tap(find.text('Join or create'));
    await tester.pumpAndSettle();
    // Every way onto a team: a code, creating one, or finding a group.
    expect(find.text('Create a team or community'), findsOneWidget);
    await tester.tap(find.text('Join with a code'));
    await tester.pumpAndSettle();
    expect(find.text('Invite code'), findsOneWidget);
    await tester.tapAt(Offset.zero);
    await tester.pumpAndSettle();

    // Following, empty too: the same checklist.
    await tester.ensureVisible(feedTab('Following'));
    await tester.tap(feedTab('Following'));
    await tester.pumpAndSettle();
    expect(find.text('Get started'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Your teams offers to join once there are posts to read', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() async {
      final vm = await load(withTeam: false);
      userPosts.posts.add(
        UserPost(
          id: 'sam1',
          authorId: 'sam',
          authorName: 'Sam',
          body: 'Pickup Thursday',
          createdAt: now.subtract(const Duration(hours: 1)),
        ),
      );
      await follows.follow(testUser.uid, const FollowTarget.user('sam', 'Sam'));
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

    // No team yet, but a feed to read: Your teams has the join card.
    expect(find.text('Get started'), findsNothing);
    expect(find.text('Join your team.'), findsOneWidget);
    expect(find.text('Join with code'), findsOneWidget);
    expect(find.text('Pickup Thursday'), findsNothing);
    await tester.tap(feedTab('Following'));
    await tester.pumpAndSettle();
    expect(find.text('Pickup Thursday'), findsOneWidget);
    expect(find.text('Join your team.'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Add event in Coming up asks where; closing adds nothing', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = await tester.runAsync(() => load());
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => HomeScreen(viewModel: vm!),
        ),
      ],
      // Every other page: say where we went.
      errorBuilder: (_, state) => Text('Went to ${state.uri.path}'),
    );
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthRepository>.value(
            value: FakeAuthRepository(user: testUser),
          ),
          Provider<TeamRepository>.value(value: teams),
          Provider<EventRepository>.value(value: events),
        ],
        child: MaterialApp.router(theme: AppTheme.light, routerConfig: router),
      ),
    );
    await tester.pump();

    // Events are added from Coming up, not the post composer.
    expect(find.widgetWithText(TextButton, 'Event'), findsNothing);
    expect(find.text('Coming up'), findsOneWidget);

    Future<void> openPicker() async {
      await tester.ensureVisible(find.widgetWithText(TextButton, 'Add event'));
      await tester.tap(find.widgetWithText(TextButton, 'Add event'));
      await tester.pumpAndSettle();
      expect(find.text('Add an event to'), findsOneWidget);
    }

    // Clicking outside closes it and stays put.
    await openPicker();
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    expect(find.text('Add an event to'), findsNothing);
    expect(find.textContaining('Went to'), findsNothing);

    // Picking My schedule opens a new personal event over home.
    await openPicker();
    await tester.tap(find.text('My schedule'));
    await tester.pumpAndSettle();
    expect(find.byType(EventEditorScreen), findsOneWidget);
    expect(find.textContaining('Went to'), findsNothing);
  });
  // H1: greeting, summary tiles, coming up as event cards, the + button.
  group('H1 Home redesign', () {
    Widget home(HomeViewModel vm, {GoldenTheme theme = GoldenTheme.light}) =>
        HomeScreen(viewModel: vm);

    testWidgets('greets the user by name and shows the date', (tester) async {
      final vm = await tester.runAsync(load);
      await pumpInApp(tester, home(vm!), width: 390, height: 844);
      expect(find.text('Good morning, Alex'), findsOneWidget);
      expect(find.text('Wednesday, October 28'), findsOneWidget);
    });

    testWidgets('summary tiles count events and teams, and open them', (
      tester,
    ) async {
      final vm = await tester.runAsync(load);
      await pumpInApp(tester, home(vm!), width: 390, height: 844);
      final tiles = tester.widget<SummaryTiles>(find.byType(SummaryTiles));
      expect(tiles.tiles.map((t) => t.label), ['Coming up', 'Your teams']);
      expect(tiles.tiles[1].value, '1');
      expect(int.parse(tiles.tiles[0].value), greaterThan(0));
      expect(tiles.tiles.every((t) => t.onTap != null), isTrue);
    });

    testWidgets('coming up is a list of event cards with the RSVP state', (
      tester,
    ) async {
      final vm = await tester.runAsync(load);
      await pumpInApp(tester, home(vm!), width: 390, height: 844);
      expect(find.byType(EventCard), findsWidgets);
      expect(find.text('Thursday practice'), findsOneWidget);
      // A team event they haven't answered asks for an RSVP, in words.
      expect(find.text('Needs RSVP'), findsWidgets);
    });

    testWidgets('the + button offers a post, an event or a team', (
      tester,
    ) async {
      final vm = await tester.runAsync(load);
      await pumpInApp(tester, home(vm!), width: 390, height: 844);
      await tester.tap(find.byType(FloatingActionButton));
      await tester.pumpAndSettle();
      expect(find.text('New post'), findsOneWidget);
      expect(find.text('Add event'), findsNWidgets(2));
      expect(find.text('Create or join a team'), findsOneWidget);
      // The event choice goes to the same place as the Coming up link.
      await tester.tap(find.byKey(const Key('add-event')));
      await tester.pumpAndSettle();
      expect(find.text('Add an event to'), findsOneWidget);
    });

    testWidgets('keeps the three feed tabs', (tester) async {
      final vm = await tester.runAsync(() => load(withPersonal: true));
      await pumpInApp(tester, home(vm!), width: 390, height: 844);
      final tabs = tester.widget<UnderlineTabs>(find.byType(UnderlineTabs));
      expect(tabs.labels.take(2), ['Your teams', 'Following']);
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('meets accessibility guidelines, ${theme.name}', (
        tester,
      ) async {
        final vm = await tester.runAsync(load);
        await pumpInApp(
          tester,
          home(vm!),
          theme: theme,
          width: 390,
          height: 844,
        );
        await expectAccessible(tester);
      });
    }

    testWidgets('fits at text scale 2.0', (tester) async {
      final vm = await tester.runAsync(load);
      await expectNoOverflowWithLargeText(
        tester,
        home(vm!),
        width: 390,
        height: 844,
      );
    });

    testWidgets(
      'goldens at phone and tablet widths, light and dark',
      skip: goldenSkip != null,
      (tester) async {
        final vm = await tester.runAsync(load);
        await expectGoldens(
          tester,
          home(vm!),
          'home_h1',
          widths: const [GoldenWidth.phone, GoldenWidth.tablet],
          height: 900,
        );
      },
    );
  });
}
