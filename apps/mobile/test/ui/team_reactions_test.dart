import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/post_comment.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/comment_reactions.dart';
import 'package:frisbee_app/ui/core/ui/reactors_sheet.dart';
import 'package:frisbee_app/ui/posts/view_models/reactions_controller.dart';
import 'package:frisbee_app/ui/posts/view_models/reactors_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_widgets.dart';

import 'package:frisbee_app/ui/posts/widgets/post_detail_screen.dart';
import 'package:frisbee_app/ui/teams/view_models/team_post_comments_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_comments_sheet.dart';

import '../testing/fakes.dart';
import '../testing/reaction_fakes.dart';

Reactor person(String uid, ReactionType type, [String? name]) =>
    Reactor(uid: uid, name: name ?? 'Person $uid', type: type);

void main() {
  group('models', () {
    test('TeamPost reads reactionCounts; a post without them has none', () {
      final p = TeamPost.fromMap('p', {
        'reactionCounts': {'fire': 2, 'like': 1},
      });
      expect(p.reactions.total, 3);
      expect(p.reactions.top.first, ReactionType.fire);
      expect(TeamPost.fromMap('p', {}).reactions.total, 0);
      expect(TeamPost.fromMap('p', {'reactionCounts': 'x'}).reactions.total, 0);
      // Editing keeps them.
      expect(p.copyWith(body: 'x').reactions.total, 3);
    });

    test('TeamPostComment reads reactionCounts', () {
      final c = TeamPostComment.fromMap('c', {
        'body': 'hi',
        'reactionCounts': {'love': 4},
      });
      expect(c.reactions.total, 4);
      expect(TeamPostComment.fromMap('c', {}).reactions.total, 0);
    });

    test('PostComment: counts only; a retired likedBy is ignored', () {
      final withCounts = PostComment.fromMap('p', 'c', {
        'reactionCounts': {'clap': 3},
        'likedBy': ['a'],
      });
      expect(withCounts.reactions.total, 3);
      final old = PostComment.fromMap('p', 'c', {
        'likedBy': ['a', 'b'],
      });
      expect(old.reactions.total, 0);
      expect(old.likeCount, 0);
      expect(PostComment.fromMap('p', 'c', {}).reactions.total, 0);
      expect(withCounts.copyWith(body: 'x').reactions.total, 3);
    });
  });

  group('ReactorsViewModel', () {
    late FakeReactionBackend backend;
    const target = ReactionTarget.teamPost('t1', 'p1');
    ReactorsViewModel vm0([Map<String, Object?>? counts]) => ReactorsViewModel(
      backend: backend,
      target: target,
      summary: summarizeReactions(counts ?? {'fire': 2, 'like': 1}),
    );

    setUp(() => backend = FakeReactionBackend());

    test('one tab per type used, in picker order', () {
      final vm = vm0({'wow': 1, 'like': 2, 'fire': 1});
      addTearDown(vm.dispose);
      expect(vm.types, [
        ReactionType.like,
        ReactionType.fire,
        ReactionType.wow,
      ]);
      expect(vm.total, 4);
    });

    test('loads a tab once and pages with next', () async {
      backend.pages[FakeReactionBackend.pageKey(null, null)] = ReactorPage(
        reactors: [person('a', ReactionType.like)],
        next: 'c1',
      );
      backend.pages[FakeReactionBackend.pageKey(null, 'c1')] = ReactorPage(
        reactors: [
          person('b', ReactionType.fire),
          person('a', ReactionType.like),
        ],
      );
      final vm = vm0();
      addTearDown(vm.dispose);
      await vm.load(null);
      await vm.load(null);
      expect(backend.reactorCalls, hasLength(1));
      expect(vm.tab(null).done, isFalse);
      await vm.more(null);
      expect(vm.tab(null).people.map((p) => p.uid), [
        'a',
        'b',
      ], reason: 'a repeat is shown once');
      expect(vm.tab(null).done, isTrue);
      await vm.more(null);
      expect(backend.reactorCalls, hasLength(2), reason: 'no more pages');
    });

    test('a tab asks for its own type', () async {
      final vm = vm0();
      addTearDown(vm.dispose);
      await vm.load(ReactionType.fire);
      expect(backend.reactorCalls.single.$2, ReactionType.fire);
    });

    test('a failure is kept, and retry asks again', () async {
      backend.failReactors = Exception('offline');
      final vm = vm0();
      addTearDown(vm.dispose);
      await vm.load(null);
      expect(vm.tab(null).error, isNotNull);
      expect(vm.tab(null).loaded, isFalse);
      await vm.load(null);
      expect(
        backend.reactorCalls,
        hasLength(1),
        reason: 'load waits for retry',
      );
      backend.failReactors = null;
      await vm.retry(null);
      expect(vm.tab(null).error, isNull);
      expect(vm.tab(null).loaded, isTrue);
    });

    test('an answer after dispose is ignored', () async {
      final vm = vm0();
      final f = vm.load(null);
      vm.dispose();
      await f;
    });
  });

  group('ReactorsSheet', () {
    late FakeReactionBackend backend;
    setUp(() => backend = FakeReactionBackend());

    Future<void> open(
      WidgetTester tester, {
      Map<String, Object?> counts = const {'fire': 1, 'like': 1},
      List<String>? opened,
      double scale = 1,
      ThemeData? theme,
      bool settle = true,
    }) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: theme ?? AppTheme.light,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showReactorsSheet(
                  context,
                  backend: backend,
                  target: const ReactionTarget.teamPost('t1', 'p1'),
                  summary: summarizeReactions(counts),
                  onOpenProfile: (uid) => opened?.add(uid),
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      if (settle) {
        await tester.pumpAndSettle();
      } else {
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
      }
    }

    testWidgets('All, then a tab per reaction, each with its people', (
      tester,
    ) async {
      backend.people['team/t1/p1'] = [
        person('a', ReactionType.fire, 'Ann'),
        person('b', ReactionType.like, 'Bo'),
      ];
      await open(tester);
      expect(find.text('All 2'), findsOneWidget);
      expect(find.text('Ann'), findsOneWidget);
      expect(find.text('Bo'), findsOneWidget);
      await tester.tap(find.text('${ReactionType.fire.emoji} 1'));
      await tester.pumpAndSettle();
      expect(backend.reactorCalls.last.$2, ReactionType.fire);
      expect(find.text('Ann'), findsOneWidget);
      expect(find.text('Bo'), findsNothing);
    });

    testWidgets('tapping a person closes the sheet and opens their profile', (
      tester,
    ) async {
      backend.people['team/t1/p1'] = [person('a', ReactionType.fire, 'Ann')];
      final opened = <String>[];
      await open(tester, opened: opened);
      await tester.tap(find.text('Ann'));
      await tester.pumpAndSettle();
      expect(opened, ['a']);
      expect(find.text('Reactions'), findsNothing);
    });

    testWidgets('pages in as the list is scrolled to its end', (tester) async {
      backend.pages[FakeReactionBackend.pageKey(null, null)] = ReactorPage(
        reactors: [
          for (var i = 0; i < 12; i++) person('u$i', ReactionType.like),
        ],
        next: 'n1',
      );
      backend.pages[FakeReactionBackend.pageKey(null, 'n1')] = ReactorPage(
        reactors: [person('last', ReactionType.like, 'Last One')],
      );
      await open(tester, counts: {'like': 13});
      await tester.drag(find.byType(ListView).last, const Offset(0, -2000));
      await tester.pumpAndSettle();
      expect(find.text('Last One'), findsOneWidget);
      expect(backend.reactorCalls.last.$3, 'n1');
    });

    testWidgets('an error offers Try again', (tester) async {
      backend.failReactors = Exception('offline');
      await open(tester);
      expect(find.textContaining("Couldn't load"), findsOneWidget);
      backend.failReactors = null;
      backend.people['team/t1/p1'] = [person('a', ReactionType.like, 'Ann')];
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.text('Ann'), findsOneWidget);
    });

    testWidgets('the loading spinner is labelled "Loading reactions"', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      final gate = Completer<void>();
      backend.reactorGate = gate;
      await open(tester, settle: false);
      await tester.pump();
      expect(find.bySemanticsLabel('Loading reactions'), findsOneWidget);
      gate.complete();
      await tester.pumpAndSettle();
      handle.dispose();
    });

    testWidgets('nobody yet says so', (tester) async {
      await open(tester);
      expect(find.text('No reactions yet.'), findsOneWidget);
    });

    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('lays out at 200% text, $name', (tester) async {
        backend.people['team/t1/p1'] = [
          person('a', ReactionType.fire, 'A very long name indeed for a list'),
        ];
        await open(tester, scale: 2, theme: theme);
        expect(tester.takeException(), isNull);
        expect(find.textContaining('A very long name'), findsOneWidget);
      });
    }
  });

  group('TeamPostCard reactions', () {
    late FakeReactionBackend backend;
    late ReactionsController controller;
    setUp(() {
      backend = FakeReactionBackend();
      controller = ReactionsController(backend: backend);
    });
    tearDown(() => controller.dispose());

    TeamPost post({Map<String, Object?>? counts}) => TeamPost(
      id: 'p1',
      body: 'Practice moved',
      authorName: 'Coach',
      createdAt: DateTime(2026, 11, 2),
      reactions: counts == null ? null : summarizeReactions(counts),
    );

    Future<void> pump(
      WidgetTester tester, {
      TeamPost? p,
      ReactionsController? reactions,
      String? teamId = 't1',
      VoidCallback? onComments,
      double width = 560,
      double scale = 1,
      ThemeData? theme,
    }) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: theme ?? AppTheme.light,
          home: MediaQuery(
            data: MediaQueryData(
              size: Size(width, 900),
              textScaler: TextScaler.linear(scale),
            ),
            child: Scaffold(
              body: Align(
                alignment: Alignment.topCenter,
                child: SizedBox(
                  width: width,
                  child: ListView(
                    children: [
                      TeamPostCard(
                        post: p ?? post(),
                        teamId: teamId,
                        reactions: reactions,
                        onComments: onComments,
                        loadImage: (_) async => throw UnimplementedError(),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    testWidgets('a tap reacts; a second tap removes it', (tester) async {
      await pump(tester, reactions: controller);
      expect(backend.stateRequests, ['team/t1/p1']);
      await tester.tap(find.byIcon(Icons.thumb_up_outlined));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [('team/t1/p1', ReactionType.like)]);
      expect(find.byKey(const Key('reaction-summary')), findsOneWidget);
      await tester.tap(find.text(ReactionType.like.label));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.last, ('team/t1/p1', null));
    });

    testWidgets('the live counts show, and the summary opens who reacted', (
      tester,
    ) async {
      backend.people['team/t1/p1'] = [person('a', ReactionType.fire, 'Ann')];
      await pump(
        tester,
        p: post(counts: {'fire': 1}),
        reactions: controller,
      );
      expect(find.byKey(const Key('reaction-summary')), findsOneWidget);
      await tester.tap(find.byKey(const Key('reaction-summary')));
      await tester.pumpAndSettle();
      expect(find.text('Ann'), findsOneWidget);
      expect(backend.reactorCalls.first.$1, 'team/t1/p1');
    });

    testWidgets('holding opens the picker; sliding to 🔥 and lifting reacts', (
      tester,
    ) async {
      await pump(tester, reactions: controller);
      final finger = await tester.startGesture(
        tester.getCenter(find.byIcon(Icons.thumb_up_outlined)),
      );
      await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
      await tester.pump(AppMotion.fast);
      expect(find.text(ReactionType.fire.emoji), findsWidgets);
      await finger.moveTo(
        tester.getCenter(find.byKey(const Key('reaction-fire'))),
      );
      await finger.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls.single, ('team/t1/p1', ReactionType.fire));
    });

    testWidgets('Comments stays beside React for members', (tester) async {
      var opened = 0;
      await pump(tester, reactions: controller, onComments: () => opened++);
      await tester.tap(find.byIcon(Icons.chat_bubble_outline));
      expect(opened, 1);
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
    });

    testWidgets(
      'no controller or no team: no React button, Comments as before',
      (tester) async {
        await pump(tester, onComments: () {});
        expect(find.byIcon(Icons.thumb_up_outlined), findsNothing);
        expect(find.byIcon(Icons.mode_comment_outlined), findsOneWidget);
        await pump(tester, reactions: controller, teamId: null);
        expect(find.byIcon(Icons.thumb_up_outlined), findsNothing);
        expect(backend.stateRequests, isEmpty);
      },
    );

    testWidgets('a failed reaction says so and rolls back', (tester) async {
      backend.failSet = Exception('offline');
      await pump(tester, reactions: controller);
      await tester.tap(find.byIcon(Icons.thumb_up_outlined));
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(
        find.textContaining("Couldn't save your reaction"),
        findsOneWidget,
      );
      expect(
        controller.myReaction(const ReactionTarget.teamPost('t1', 'p1')),
        isNull,
      );
    });

    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('lays out at 200% text and 320 dp, $name', (tester) async {
        await pump(
          tester,
          p: post(counts: {'fire': 3, 'like': 2, 'love': 1}),
          reactions: controller,
          onComments: () {},
          width: 320,
          scale: 2,
          theme: theme,
        );
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('CommentReactions', () {
    late FakeReactionBackend backend;
    late ReactionsController controller;
    setUp(() {
      backend = FakeReactionBackend();
      controller = ReactionsController(backend: backend);
    });
    tearDown(() => controller.dispose());

    Future<void> pump(
      WidgetTester tester,
      ReactionTarget target,
      ReactionSummary live,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Column(
              children: [
                CommentBubble(
                  controller: controller,
                  target: target,
                  live: live,
                  child: const SizedBox(height: 40, child: Text('hi')),
                ),
                CommentLikeButton(
                  controller: controller,
                  target: target,
                  live: live,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    testWidgets('a team comment reacts through the comment route', (
      tester,
    ) async {
      const target = ReactionTarget.teamComment('t1', 'p1', 'c1');
      backend.commentMine['team/t1/p1'] = {'c1': ReactionType.love};
      await pump(tester, target, summarizeReactions({'love': 1}));
      // My own reactions come from the post's one comments request.
      expect(backend.commentRequests, ['team/t1/p1']);
      expect(controller.myReaction(target), ReactionType.love);
      await tester.tap(find.text('Love'));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.single, ('teamcomment/t1/p1/c1', null));
    });

    testWidgets('a comment on a person\'s post, with its summary', (
      tester,
    ) async {
      const target = ReactionTarget.comment('p9', 'c2');
      await pump(tester, target, summarizeReactions({'clap': 2}));
      expect(find.byKey(const Key('comment-reaction-pill')), findsOneWidget);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.single, ('comment/p9/c2', ReactionType.like));
    });
  });

  group('comment rows', () {
    testWidgets('team comments react, through the team page controller', (
      tester,
    ) async {
      final repo = FakeTeamPostRepository();
      repo.comments['t1/p1'] = [
        TeamPostComment(
          id: 'c1',
          authorId: 'x',
          authorName: 'Xia',
          body: 'See you there',
          createdAt: DateTime(2026, 11, 2),
          reactions: summarizeReactions({'fire': 2}),
        ),
      ];
      final controller = ReactionsController(backend: repo.reactions);
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: TeamPostCommentsSheet(
              title: 'Comments',
              create: () => TeamPostCommentsViewModel(
                teamId: 't1',
                postId: 'p1',
                repository: repo,
                reactions: controller,
                uid: 'me',
                canModerate: false,
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      expect(find.text('See you there'), findsOneWidget);
      expect(find.byKey(const Key('comment-reaction-pill')), findsOneWidget);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(repo.reactions.setCalls.single, (
        'teamcomment/t1/p1/c1',
        ReactionType.like,
      ));
    });

    testWidgets('a comment without a controller shows no React button', (
      tester,
    ) async {
      final repo = FakeTeamPostRepository();
      repo.comments['t1/p1'] = [
        const TeamPostComment(
          id: 'c1',
          authorId: 'x',
          authorName: 'Xia',
          body: 'Hello',
        ),
      ];
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: TeamPostCommentsSheet(
              title: 'Comments',
              create: () => TeamPostCommentsViewModel(
                teamId: 't1',
                postId: 'p1',
                repository: repo,
                uid: 'me',
                canModerate: false,
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      expect(find.text('Hello'), findsOneWidget);
      expect(find.text('Like'), findsNothing);
    });

    testWidgets('CommentTile: reactions replace the old Like', (tester) async {
      final backend = FakeReactionBackend();
      final controller = ReactionsController(backend: backend);
      addTearDown(controller.dispose);
      final comment = PostComment(
        id: 'c1',
        postId: 'p1',
        authorId: 'x',
        authorName: 'Xia',
        body: 'Nice',
        createdAt: DateTime(2026, 11, 2),
        reactions: summarizeReactions({'like': 1}),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: CommentTile(
              comment: comment,
              reactions: controller,
              onReply: () {},
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      // The old likes count as 👍 until the backfill.
      expect(find.byKey(const Key('comment-reaction-pill')), findsOneWidget);
      expect(find.byIcon(Icons.favorite_border), findsNothing);
      expect(find.text('Reply'), findsOneWidget);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.single, ('comment/p1/c1', ReactionType.like));
    });
  });
}
