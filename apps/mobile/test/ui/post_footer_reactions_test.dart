import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/posts/view_models/post_actions.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';
import '../testing/social_fakes.dart';

void main() {
  late FakeUserPostRepository posts;
  late PostActions actions;

  UserPost by(
    String id, {
    Map<String, Object?>? counts,
    List<String>? likedBy,
  }) {
    // What the API holds is what the post's counts say.
    if (counts != null) {
      posts.reactions.counts['user/$id'] = summarizeReactions(counts).counts;
    }
    return UserPost(
      id: id,
      authorId: 'sam',
      authorName: 'Sam',
      body: 'Post $id',
      createdAt: DateTime(2026, 11, 2),
      likedBy: likedBy ?? const [],
      reactions: counts == null ? null : summarizeReactions(counts),
    );
  }

  UserPost current(String id) => posts.posts.firstWhere((p) => p.id == id);

  setUp(() {
    posts = FakeUserPostRepository();
    actions = PostActions(
      userPostRepository: posts,
      authRepository: FakeAuthRepository(user: testUser),
    );
  });
  tearDown(() => actions.dispose());

  /// The cards for [ids], rebuilt as the posts or the user's reactions change.
  Future<void> pump(
    WidgetTester tester,
    List<String> ids, {
    double width = 560,
    double scale = 1,
    ThemeData? theme,
  }) async {
    // Real glyph widths: the footer measures its labels to decide icon-only.
    await loadAppFonts(tester);
    await tester.pumpWidget(
      ChangeNotifierProvider<AuthRepository>.value(
        value: FakeAuthRepository(user: testUser),
        child: MaterialApp(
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
                  child: StreamBuilder(
                    stream: posts.watchPostsByIds(ids),
                    builder: (context, snapshot) => ListenableBuilder(
                      listenable: actions,
                      builder: (context, _) => ListView(
                        children: [
                          for (final p in snapshot.data ?? const <UserPost>[])
                            UserPostCard(
                              key: ValueKey(p.id),
                              post: p,
                              loadImage: (_) async => Result.ok(Uint8List(0)),
                              actions: actions,
                              onRepost: () {},
                            ),
                        ],
                      ),
                    ),
                  ),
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

  testWidgets('a tap reacts, the summary shows it, a second tap removes it', (
    tester,
  ) async {
    posts.posts.add(by('p1', counts: {'fire': 1}));
    await pump(tester, ['p1']);
    expect(find.byKey(const Key('reaction-summary')), findsOneWidget);

    await tester.tap(find.byIcon(Icons.thumb_up_outlined));
    await tester.pump();
    await tester.pump();
    expect(posts.reactions.setCalls, [('user/p1', ReactionType.like)]);
    expect(current('p1').reactions.total, 2);
    expect(find.text('You and 1 other'), findsOneWidget);
    expect(find.byIcon(Icons.thumb_up_outlined), findsNothing);

    await tester.tap(find.text('Like'));
    await tester.pump();
    await tester.pump();
    expect(posts.reactions.setCalls.last, ('user/p1', null));
    expect(find.text('1'), findsOneWidget);
  });

  testWidgets('a post from before reactions shows its likes as 👍', (
    tester,
  ) async {
    posts.posts.add(by('p1', likedBy: ['a', 'b', 'c']));
    await pump(tester, ['p1']);
    expect(find.text('👍'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
  });

  testWidgets('a tap on another post is never dropped', (tester) async {
    posts.posts.addAll([by('p1'), by('p2')]);
    await pump(tester, ['p1', 'p2']);
    final likes = find.byIcon(Icons.thumb_up_outlined);
    expect(likes, findsNWidgets(2));
    await tester.tap(likes.first);
    await tester.tap(find.byIcon(Icons.thumb_up_outlined).last);
    await tester.pump();
    await tester.pump();
    await tester.pump();
    expect(posts.reactions.setCalls.map((e) => e.$1).toSet(), {
      'user/p1',
      'user/p2',
    });
    expect(current('p1').reactions.total, 1);
    expect(current('p2').reactions.total, 1);
  });

  testWidgets('state for every card is one batched ask each, once', (
    tester,
  ) async {
    posts.posts.addAll([by('p1'), by('p2'), by('p3')]);
    await pump(tester, ['p1', 'p2', 'p3']);
    expect(posts.reactions.stateRequests.toSet(), {
      'user/p1',
      'user/p2',
      'user/p3',
    });
    expect(posts.reactions.stateRequests, hasLength(3));
  });

  testWidgets('a failed reaction shows the snack bar', (tester) async {
    posts.posts.add(by('p1'));
    posts.reactions.failSet = Exception('Too many requests.');
    await pump(tester, ['p1']);
    await tester.tap(find.byIcon(Icons.thumb_up_outlined));
    await tester.pump();
    await tester.pump();
    await tester.pump();
    expect(find.textContaining('Too many requests.'), findsOneWidget);
    expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
  });

  testWidgets('a repost reacts to its original', (tester) async {
    posts.posts.addAll([
      by('p1'),
      const UserPost(
        id: 'r_p1_zed',
        authorId: 'zed',
        authorName: 'Zed',
        repostOf: RepostOf(postId: 'p1', authorId: 'sam', authorName: 'Sam'),
      ),
    ]);
    actions.track([current('r_p1_zed')]);
    await pump(tester, ['r_p1_zed']);
    await tester.pump();
    await tester.tap(find.byIcon(Icons.thumb_up_outlined));
    await tester.pump();
    await tester.pump();
    expect(posts.reactions.setCalls, [('user/p1', ReactionType.like)]);
    expect(current('p1').reactions.total, 1);
    expect(current('r_p1_zed').reactions.total, 0);
  });

  testWidgets('a card under 320 dp drops the words and keeps the counts', (
    tester,
  ) async {
    posts.posts.add(by('p1', counts: {'like': 4}));
    await pump(tester, ['p1'], width: 300);
    expect(find.text('Like'), findsNothing);
    expect(find.text('Repost'), findsNothing);
    expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
    expect(find.text('4'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a width with room for every label keeps the words', (
    tester,
  ) async {
    posts.posts.add(by('p1', counts: {'like': 4}));
    // 411 dp is too tight for four labels at the normal size, so the whole
    // row goes icon-only; 480 dp has room.
    await pump(tester, ['p1'], width: 480);
    expect(find.text('Like'), findsOneWidget);
    expect(find.text('Repost'), findsOneWidget);
    expect(find.text('Send'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the counts line shows comments and reposts of the post', (
    tester,
  ) async {
    posts.posts.add(
      UserPost(
        id: 'p1',
        authorId: 'sam',
        authorName: 'Sam',
        body: 'Post p1',
        createdAt: DateTime(2026, 11, 2),
        commentCount: 3,
        repostedBy: const ['a', 'b'],
      ),
    );
    await pump(tester, ['p1']);
    expect(find.text('3 comments'), findsOneWidget);
    expect(find.text('2 reposts'), findsOneWidget);
  });

  testWidgets('keeps the reposts and comments buttons', (tester) async {
    posts.posts.add(by('p1'));
    await pump(tester, ['p1']);
    expect(find.text('Repost'), findsOneWidget);
    expect(find.text('Comment'), findsOneWidget);
    expect(find.text('Send'), findsOneWidget);
  });

  group('layout', () {
    for (final width in [320.0, 411.0, 600.0]) {
      testWidgets('the footer fits at $width dp and 200% text', (tester) async {
        posts.posts.add(by('p1', counts: {'like': 20, 'love': 4, 'fire': 3}));
        await pump(tester, ['p1'], width: width, scale: 2);
        expect(tester.takeException(), isNull);
      });
    }

    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('builds in the $name theme', (tester) async {
        posts.posts.add(by('p1', counts: {'like': 2}));
        await pump(tester, ['p1'], theme: theme);
        expect(find.byKey(const Key('reaction-summary')), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  });

  testWidgets(
    'golden: reactions on a post (an emoji that cannot draw shows as a box)',
    (tester) async {
      posts.posts.add(
        by('p1', counts: {'like': 6, 'fire': 3, 'love': 1, 'wow': 1}),
      );
      posts.reactions.mine['user/p1'] = ReactionType.fire;
      final post = current('p1');
      await expectGoldens(
        tester,
        ChangeNotifierProvider<AuthRepository>.value(
          value: FakeAuthRepository(user: testUser),
          child: SingleChildScrollView(
            child: UserPostCard(
              post: post,
              loadImage: (_) async => Result.ok(Uint8List(0)),
              actions: actions,
              onRepost: () {},
            ),
          ),
        ),
        'reactions_post',
        height: 260,
      );
    },
    skip: goldenSkip != null,
  );
}
