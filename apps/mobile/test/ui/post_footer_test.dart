import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/comment_reactions.dart';
import 'package:frisbee_app/ui/core/ui/post_footer.dart';
import 'package:frisbee_app/ui/core/ui/reaction_button.dart';
import 'package:frisbee_app/ui/core/ui/reaction_picker.dart';
import 'package:frisbee_app/ui/posts/view_models/reactions_controller.dart';

import '../testing/reaction_fakes.dart';
import '../ui_harness/harness.dart';

/// The shared footer of player posts and team posts (contract §8a), the
/// comment meta line and pill, and the reaction picker's placement.
void main() {
  late FakeReactionBackend backend;
  late ReactionsController controller;
  const target = ReactionTarget.post('p1');
  var comments = 0;
  var reposts = 0;
  var sends = 0;

  setUp(() {
    backend = FakeReactionBackend();
    controller = ReactionsController(backend: backend);
    comments = reposts = sends = 0;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          SystemChannels.platform,
          (call) async => null,
        );
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
    controller.dispose();
  });

  Future<void> pump(
    WidgetTester tester, {
    double width = 400,
    double scale = 1,
    Map<String, Object?> counts = const {},
    ReactionType? mine,
    int commentCount = 0,
    int repostCount = 0,
    bool withComment = true,
    bool withRepost = true,
    bool withSend = true,
    bool reposted = false,
    ThemeData? theme,
  }) async {
    // Real glyph widths: the footer measures its labels to decide icon-only.
    await loadAppFonts(tester);
    if (mine != null) backend.mine[target.key] = mine;
    final live = summarizeReactions(counts);
    backend.counts[target.key] = live.counts;
    await tester.pumpWidget(
      MaterialApp(
        theme: theme ?? AppTheme.light,
        home: MediaQuery(
          data: MediaQueryData(
            size: Size(width, 800),
            textScaler: TextScaler.linear(scale),
          ),
          child: Scaffold(
            body: Align(
              alignment: Alignment.topLeft,
              child: SizedBox(
                width: width,
                child: PostFooter(
                  controller: controller,
                  target: target,
                  live: live,
                  commentCount: commentCount,
                  repostCount: repostCount,
                  onComments: withComment ? () => comments++ : null,
                  repost: withRepost
                      ? PostFooterRepost(
                          reposted: reposted,
                          onTap: () => reposts++,
                        )
                      : null,
                  onSend: withSend ? () => sends++ : null,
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

  Finder countsLine() => find.byKey(const Key('reaction-summary'));

  group('counts line', () {
    testWidgets('is hidden when every count is zero', (tester) async {
      await pump(tester);
      expect(countsLine(), findsNothing);
      expect(find.byKey(const Key('post-footer-comments')), findsNothing);
      expect(find.byKey(const Key('post-footer-reposts')), findsNothing);
      // The divider and the actions are still there.
      expect(find.byKey(const Key('post-footer-divider')), findsOneWidget);
      expect(find.text('Like'), findsOneWidget);
    });

    testWidgets('only comments: the right side alone, no reactions', (
      tester,
    ) async {
      await pump(tester, commentCount: 4);
      expect(countsLine(), findsNothing);
      expect(find.text('4 comments'), findsOneWidget);
      expect(find.byKey(const Key('post-footer-reposts')), findsNothing);
      expect(find.textContaining('·'), findsNothing);
    });

    testWidgets('330 dp: "You and 11 others" is not truncated and the '
        'comments sit against the end edge', (tester) async {
      await pump(
        tester,
        width: 330,
        counts: {'like': 12},
        mine: ReactionType.like,
        commentCount: 4,
      );
      expect(find.text('You and 11 others'), findsOneWidget);
      final left = tester.renderObject<RenderParagraph>(
        find.text('You and 11 others'),
      );
      expect(left.didExceedMaxLines, isFalse);
      final tap = tester.getRect(
        find.byKey(const Key('post-footer-comments-tap')),
      );
      final rowEnd = tester
          .getRect(find.byKey(const Key('post-footer-actions')))
          .right;
      expect(tap.right, closeTo(rowEnd, 0.5));
      final text = tester.getRect(
        find.byKey(const Key('post-footer-comments')),
      );
      expect(text.right, closeTo(rowEnd - AppSpace.sm, 0.5));
      // Free space between the two sides, not a 50/50 split.
      final leftBox = tester.getRect(countsLine());
      expect(leftBox.right, lessThan(tap.left - 20));
      expect(tester.takeException(), isNull);
    });

    testWidgets('reposts too: the right side ends at the end edge', (
      tester,
    ) async {
      await pump(
        tester,
        width: 330,
        counts: {'like': 12},
        mine: ReactionType.like,
        commentCount: 4,
        repostCount: 2,
      );
      expect(find.text('You and 11 others'), findsOneWidget);
      final rowEnd = tester
          .getRect(find.byKey(const Key('post-footer-actions')))
          .right;
      final reposts = tester.getRect(
        find.byKey(const Key('post-footer-reposts')),
      );
      expect(reposts.right, closeTo(rowEnd - AppSpace.sm, 0.5));
    });

    testWidgets('only comments aligns to the end edge', (tester) async {
      await pump(tester, width: 330, commentCount: 1);
      final rowEnd = tester
          .getRect(find.byKey(const Key('post-footer-actions')))
          .right;
      final tap = tester.getRect(
        find.byKey(const Key('post-footer-comments-tap')),
      );
      expect(tap.right, closeTo(rowEnd, 0.5));
      // Same when Comment is not a button (a plain text count).
      await tester.pumpWidget(const SizedBox());
      await pump(tester, width: 330, commentCount: 1, withComment: false);
      final text = tester.getRect(find.text('1 comment'));
      expect(text.right, closeTo(rowEnd - AppSpace.sm, 0.5));
    });

    testWidgets('comments and reposts, singular and plural', (tester) async {
      await pump(tester, commentCount: 1, repostCount: 2);
      expect(find.text('1 comment'), findsOneWidget);
      expect(find.text('2 reposts'), findsOneWidget);
      expect(find.textContaining('·'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      await pump(tester, commentCount: 0, repostCount: 1);
      expect(find.text('1 repost'), findsOneWidget);
      expect(find.byKey(const Key('post-footer-comments')), findsNothing);
    });

    testWidgets('others reacted: the top emoji and the total', (tester) async {
      await pump(tester, counts: {'like': 5, 'fire': 3, 'love': 4});
      expect(find.text('12'), findsOneWidget);
      expect(find.text('👍'), findsOneWidget);
      expect(find.text('🔥'), findsOneWidget);
      expect(find.text('❤️'), findsOneWidget);
    });

    testWidgets('"You" alone', (tester) async {
      await pump(tester, counts: {'fire': 1}, mine: ReactionType.fire);
      expect(find.text('You'), findsOneWidget);
    });

    testWidgets('"You and N others"', (tester) async {
      await pump(
        tester,
        counts: {'like': 5, 'fire': 3},
        mine: ReactionType.fire,
      );
      expect(find.text('You and 7 others'), findsOneWidget);
    });

    testWidgets('"You and 1 other"', (tester) async {
      await pump(tester, counts: {'like': 2}, mine: ReactionType.like);
      expect(find.text('You and 1 other'), findsOneWidget);
    });

    testWidgets('tapping the reactions opens who reacted', (tester) async {
      await pump(tester, counts: {'like': 2});
      await tester.tap(countsLine());
      await tester.pumpAndSettle();
      expect(find.text('Reactions'), findsOneWidget);
    });

    testWidgets('canListReactors false: the count shows, with no tap target', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      backend.cannotList.add(target.key);
      await pump(tester, counts: {'like': 2});
      expect(find.text('2'), findsOneWidget);
      await tester.tap(countsLine());
      await tester.pumpAndSettle();
      expect(find.text('Reactions'), findsNothing);
      expect(tester.widget<InkWell>(countsLine()).onTap, isNull);
      final data = tester.getSemantics(countsLine()).getSemanticsData();
      expect(data.hasAction(SemanticsAction.tap), isFalse);
      expect(data.label, isNot(contains('Double tap')));
      handle.dispose();
    });

    testWidgets('canListReactors true or missing (older API): opens', (
      tester,
    ) async {
      // The fake's default is the "missing" case: ReactionState.fromJson
      // reads no field as true (see reactions_test).
      await pump(tester, counts: {'like': 2});
      expect(tester.widget<InkWell>(countsLine()).onTap, isNotNull);
    });

    testWidgets('large text: the counts wrap, no words lost', (tester) async {
      await pump(
        tester,
        width: 320,
        scale: 2.0,
        counts: {'like': 5},
        mine: ReactionType.like,
        commentCount: 120,
        repostCount: 45,
      );
      expect(tester.takeException(), isNull);
      for (final t in ['You and 4 others', '120 comments', '45 reposts']) {
        final w = tester.widget<Text>(find.text(t));
        expect(w.maxLines, 2, reason: t);
        final box = tester.renderObject<RenderParagraph>(find.text(t));
        expect(box.didExceedMaxLines, isFalse, reason: '$t is cut off');
      }
    });

    testWidgets('tapping comments does what the Comment button does', (
      tester,
    ) async {
      await pump(tester, commentCount: 3);
      await tester.tap(find.byKey(const Key('post-footer-comments-tap')));
      expect(comments, 1);
      expect(
        tester
            .getSize(find.byKey(const Key('post-footer-comments-tap')))
            .height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('without a comment action the count is only text', (
      tester,
    ) async {
      await pump(tester, commentCount: 3, withComment: false);
      expect(find.text('3 comments'), findsOneWidget);
      expect(find.byKey(const Key('post-footer-comments-tap')), findsNothing);
    });
  });

  group('action row', () {
    testWidgets('player post: Like, Comment, Repost, Send, sized to content '
        'and spread evenly', (tester) async {
      await pump(tester, width: 330);
      for (final w in ['Like', 'Comment', 'Repost', 'Send']) {
        expect(find.text(w), findsOneWidget, reason: w);
      }
      final buttons = <Rect>[
        for (final f in [
          find.byType(ReactionButton),
          find.byType(PostFooterAction),
        ])
          ...tester.widgetList(f).map((w) => tester.getRect(find.byWidget(w))),
      ]..sort((a, b) => a.left.compareTo(b.left));
      expect(buttons, hasLength(4));
      // Sized to content: not all the same width.
      expect(
        buttons.map((r) => r.width.round()).toSet().length,
        greaterThan(1),
      );
      final row = tester.getRect(find.byKey(const Key('post-footer-actions')));
      for (final r in buttons) {
        expect(r.height, greaterThanOrEqualTo(48));
        expect(r.width, greaterThanOrEqualTo(48));
        expect(r.left, greaterThanOrEqualTo(row.left - 0.01));
        expect(r.right, lessThanOrEqualTo(row.right + 0.01));
      }
      // Spread evenly: the gaps between neighbours are equal.
      final gaps = [
        for (var i = 1; i < buttons.length; i++)
          buttons[i].left - buttons[i - 1].right,
      ];
      for (final g in gaps) {
        expect(g, closeTo(gaps.first, 0.5), reason: 'gaps $gaps');
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('team post: Like and Comment for members', (tester) async {
      await pump(tester, withRepost: false, withSend: false);
      expect(find.text('Like'), findsOneWidget);
      expect(find.text('Comment'), findsOneWidget);
      expect(find.text('Repost'), findsNothing);
      expect(find.text('Send'), findsNothing);
    });

    testWidgets('team post: Like alone for non-members', (tester) async {
      await pump(
        tester,
        withComment: false,
        withRepost: false,
        withSend: false,
      );
      expect(find.text('Like'), findsOneWidget);
      expect(find.text('Comment'), findsNothing);
    });

    testWidgets('Comment, Repost and Send fire their callbacks', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.text('Comment'));
      await tester.tap(find.text('Repost'));
      await tester.tap(find.text('Send'));
      expect([comments, reposts, sends], [1, 1, 1]);
    });

    testWidgets('a disabled Repost does nothing; reposted says so', (
      tester,
    ) async {
      await pump(tester, reposted: true);
      expect(find.text('Reposted'), findsOneWidget);
      expect(find.text('Repost'), findsNothing);
      final c = AppColors.of(tester.element(find.text('Reposted')));
      final button = tester.widget<TextButton>(
        find.ancestor(
          of: find.text('Reposted'),
          matching: find.byType(TextButton),
        ),
      );
      expect(button.style!.foregroundColor!.resolve({}), c.accentInk);
    });

    testWidgets('a tap gives 👍 and a second removes it', (tester) async {
      await pump(tester);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [(target.key, ReactionType.like)]);
      expect(find.text('You'), findsOneWidget);
      await tester.tap(find.byType(ReactionButton));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.last, (target.key, null));
    });

    testWidgets('holding opens the picker; lifting without sliding leaves it '
        'open to tap', (tester) async {
      await pump(tester);
      final finger = await tester.startGesture(
        tester.getCenter(find.byType(ReactionButton)),
      );
      await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
      expect(find.byKey(const Key('reaction-picker')), findsOneWidget);
      await finger.up();
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reaction-picker')), findsOneWidget);
      expect(backend.setCalls, isEmpty);
      await tester.tapAt(const Offset(2, 590));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reaction-picker')), findsNothing);
    });

    for (final t in ReactionType.values) {
      testWidgets('reacted ${t.label}: emoji and name in its colour', (
        tester,
      ) async {
        await pump(tester, counts: {t.wire: 1}, mine: t);
        expect(find.text(t.label), findsOneWidget);
        expect(find.text(t.emoji), findsWidgets);
        final c = AppColors.of(tester.element(find.text(t.label)));
        final want = switch (t) {
          ReactionType.like => c.accentInk,
          ReactionType.love => c.error,
          _ => c.highlightInk,
        };
        expect(reactionColor(c, t), want);
        final style = tester
            .widget<TextButton>(find.byType(TextButton).first)
            .style!
            .foregroundColor!
            .resolve({});
        expect(style, want);
      });
    }

    testWidgets('Like not reacted is muted with an outline icon', (
      tester,
    ) async {
      await pump(tester);
      final c = AppColors.of(tester.element(find.text('Like')));
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
      final style = tester
          .widget<TextButton>(find.byType(TextButton).first)
          .style!
          .foregroundColor!
          .resolve({});
      expect(style, c.muted);
    });
  });

  group('narrow rows', () {
    testWidgets('319 dp: icons only, no overflow', (tester) async {
      await pump(
        tester,
        width: 319,
        counts: {'like': 3},
        commentCount: 12,
        repostCount: 3,
      );
      expect(find.text('Comment'), findsNothing);
      expect(find.text('Repost'), findsNothing);
      expect(find.text('Send'), findsNothing);
      expect(find.text('Like'), findsNothing);
      expect(find.byIcon(Icons.chat_bubble_outline), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('320 dp at normal text keeps the words that fit', (
      tester,
    ) async {
      await pump(tester, width: 320, withRepost: false, withSend: false);
      expect(find.text('Comment'), findsOneWidget);
      expect(find.text('Like'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('four words show at 330 dp (a 390 dp phone), no overflow', (
      tester,
    ) async {
      await pump(
        tester,
        width: 330,
        counts: {'like': 12},
        mine: ReactionType.like,
        commentCount: 4,
      );
      for (final t in ['Like', 'Comment', 'Repost', 'Send']) {
        expect(find.text(t), findsOneWidget, reason: t);
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('1.3x text at 330 dp: words that do not fit go icon-only '
        'together', (tester) async {
      await pump(tester, width: 330, scale: 1.3);
      final shown = [
        for (final t in ['Like', 'Comment', 'Repost', 'Send'])
          find.text(t).evaluate().isNotEmpty,
      ];
      // All four together, never a mix.
      expect(shown.toSet(), hasLength(1), reason: '$shown');
      expect(tester.takeException(), isNull);
    });

    testWidgets('where the four words do not fit they all go icon-only '
        'together, no overflow', (tester) async {
      // Wide enough for the 320 dp rule, too narrow for the words.
      await pump(tester, width: 322, scale: 1.4);
      for (final t in ['Like', 'Comment', 'Repost', 'Send']) {
        expect(find.text(t), findsNothing, reason: t);
      }
      expect(find.byIcon(Icons.chat_bubble_outline), findsOneWidget);
      expect(find.byIcon(Icons.repeat), findsOneWidget);
      expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('four labels that fit show at one size, none scaled', (
      tester,
    ) async {
      await pump(tester, width: 480);
      final sizes = <double>{};
      for (final t in ['Like', 'Comment', 'Repost', 'Send']) {
        expect(find.text(t), findsOneWidget, reason: t);
        final style = DefaultTextStyle.of(tester.element(find.text(t))).style;
        final text = tester.widget<Text>(find.text(t));
        sizes.add((text.style ?? style).fontSize ?? style.fontSize!);
        // Rendered at its natural size: no FittedBox scales a label.
        expect(
          find.ancestor(of: find.text(t), matching: find.byType(FittedBox)),
          findsNothing,
          reason: t,
        );
      }
      expect(sizes, hasLength(1));
      // The rendered glyph height is the same for every label.
      final heights = {
        for (final t in ['Like', 'Comment', 'Repost', 'Send'])
          tester.getSize(find.text(t)).height,
      };
      expect(heights, hasLength(1));
      expect(tester.takeException(), isNull);
    });

    for (final scale in [1.5, 2.0]) {
      testWidgets('text at $scale: icons only, no overflow', (tester) async {
        await pump(
          tester,
          width: 400,
          scale: scale,
          counts: {'like': 5, 'fire': 3},
          mine: ReactionType.fire,
          commentCount: 120,
          repostCount: 45,
        );
        expect(find.text('Comment'), findsNothing);
        expect(find.text('Send'), findsNothing);
        expect(tester.takeException(), isNull);
        for (final w in tester.widgetList(find.byType(PostFooterAction))) {
          expect(
            tester.getSize(find.byWidget(w)).height,
            greaterThanOrEqualTo(48),
          );
        }
      });

      testWidgets('text at $scale on 320 dp, no overflow', (tester) async {
        await pump(
          tester,
          width: 320,
          scale: scale,
          counts: {'like': 5},
          mine: ReactionType.like,
          commentCount: 120,
          repostCount: 45,
        );
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('the full names stay in semantics when icon-only', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester, width: 300);
      expect(find.bySemanticsLabel('Comment'), findsOneWidget);
      expect(find.bySemanticsLabel('Send'), findsOneWidget);
      expect(find.bySemanticsLabel('Repost'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'^Like\.')), findsOneWidget);
      handle.dispose();
    });
  });

  group('semantics', () {
    testWidgets('the counts line reads as a sentence, a button', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(
        tester,
        counts: {'like': 5, 'fire': 3},
        mine: ReactionType.like,
      );
      final data = tester.getSemantics(countsLine()).getSemanticsData();
      expect(
        data.label,
        'You and 7 others reacted: Like and Fire. Double tap to see who reacted.',
      );
      expect(data.hasAction(SemanticsAction.tap), isTrue);
      handle.dispose();
    });

    testWidgets('Like keeps its custom actions and Repost says undo', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester, reposted: true);
      final like = tester
          .getSemantics(find.byType(ReactionButton))
          .getSemanticsData();
      expect(
        like.customSemanticsActionIds,
        hasLength(ReactionType.values.length),
      );
      expect(find.bySemanticsLabel('Reposted, undo repost'), findsOneWidget);
      handle.dispose();
    });
  });

  group('comments', () {
    const comment = ReactionTarget.comment('p1', 'c1');

    Future<void> pumpMeta(
      WidgetTester tester, {
      Map<String, Object?> counts = const {},
      ReactionType? mine,
      double width = 360,
    }) async {
      if (mine != null) backend.commentMine[comment.post.key] = {'c1': mine};
      final live = summarizeReactions(counts);
      backend.counts[comment.key] = live.counts;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Align(
              alignment: Alignment.topLeft,
              child: SizedBox(
                width: width,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CommentBubble(
                      controller: controller,
                      target: comment,
                      live: live,
                      child: Container(
                        key: const Key('bubble'),
                        padding: const EdgeInsets.all(12),
                        child: const Text('Nice one'),
                      ),
                    ),
                    CommentMetaLine(
                      items: [
                        const Text('2h'),
                        CommentLikeButton(
                          controller: controller,
                          target: comment,
                          live: live,
                        ),
                        TextButton(
                          onPressed: () {},
                          child: const Text('Reply'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    test('the short age', () {
      final now = DateTime(2026, 12, 10, 12);
      expect(commentAge(now.subtract(const Duration(seconds: 10)), now), 'now');
      expect(commentAge(now.subtract(const Duration(minutes: 5)), now), '5m');
      expect(commentAge(now.subtract(const Duration(hours: 2)), now), '2h');
      expect(commentAge(now.subtract(const Duration(days: 3)), now), '3d');
      expect(commentAge(DateTime(2026, 10, 3), now), 'Oct 3');
    });

    testWidgets('the meta line reads "2h · Like · Reply"', (tester) async {
      await pumpMeta(tester);
      expect(find.text('2h'), findsOneWidget);
      expect(find.text('Like'), findsOneWidget);
      expect(find.text('Reply'), findsOneWidget);
      expect(find.text('·'), findsNWidgets(2));
      expect(find.byKey(const Key('comment-reaction-pill')), findsNothing);
    });

    testWidgets('Like turns into the reaction name in its colour', (
      tester,
    ) async {
      await pumpMeta(tester, counts: {'love': 1}, mine: ReactionType.love);
      expect(find.text('Love'), findsOneWidget);
      expect(find.text('Like'), findsNothing);
      final c = AppColors.of(tester.element(find.text('Love')));
      final style = tester
          .widget<TextButton>(
            find.ancestor(
              of: find.text('Love'),
              matching: find.byType(TextButton),
            ),
          )
          .style!
          .foregroundColor!
          .resolve({});
      expect(style, c.error);
    });

    testWidgets('tap toggles and press-and-hold opens the picker', (
      tester,
    ) async {
      await pumpMeta(tester);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [(comment.key, ReactionType.like)]);
      final finger = await tester.startGesture(
        tester.getCenter(find.text('Like')),
      );
      await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
      expect(find.byKey(const Key('reaction-picker')), findsOneWidget);
      await finger.up();
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(2, 590));
      await tester.pumpAndSettle();
    });

    testWidgets('the pill shows the top emoji and total, and opens who', (
      tester,
    ) async {
      await pumpMeta(tester, counts: {'fire': 2, 'like': 1});
      final pill = find.byKey(const Key('comment-reaction-pill'));
      expect(pill, findsOneWidget);
      expect(
        find.descendant(of: pill, matching: find.text('🔥')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: pill, matching: find.text('3')),
        findsOneWidget,
      );
      expect(tester.getSize(pill).height, greaterThanOrEqualTo(48));
      // On the bubble's bottom corner.
      final bubble = tester.getRect(find.byKey(const Key('bubble')));
      final p = tester.getRect(pill);
      expect(p.right, lessThanOrEqualTo(360));
      expect(p.center.dy, closeTo(bubble.bottom, 1));
      await tester.tap(pill);
      await tester.pumpAndSettle();
      expect(find.text('Reactions'), findsOneWidget);
    });

    testWidgets('the pill is read with its reactions', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpMeta(tester, counts: {'fire': 2});
      expect(
        find.bySemanticsLabel(
          '2 reactions: Fire. Double tap to see who reacted.',
        ),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('the pill follows a reaction made now', (tester) async {
      await pumpMeta(tester);
      expect(find.byKey(const Key('comment-reaction-pill')), findsNothing);
      await tester.tap(find.text('Like'));
      await tester.pump();
      await tester.pump();
      expect(find.byKey(const Key('comment-reaction-pill')), findsOneWidget);
    });

    testWidgets('large text on 320 dp, no overflow', (tester) async {
      await pumpMeta(tester, counts: {'like': 4}, width: 320);
      expect(tester.takeException(), isNull);
    });
  });

  group('picker placement', () {
    Future<Rect> open(
      WidgetTester tester, {
      required Rect anchor,
      double topInset = 59,
      double bottomInset = 34,
      Size size = const Size(400, 800),
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          // Above the navigator, so the dialog route sees the insets too.
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              padding: EdgeInsets.only(top: topInset, bottom: bottomInset),
            ),
            child: child!,
          ),
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => showReactionPicker(context, anchor: anchor),
                  child: const Text('open'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      return tester.getRect(find.byKey(const Key('reaction-picker')));
    }

    testWidgets('above the anchor, by the anchor (no inset shift)', (
      tester,
    ) async {
      const anchor = Rect.fromLTWH(20, 400, 100, 48);
      final r = await open(tester, anchor: anchor);
      expect(r.bottom, closeTo(anchor.top - AppSpace.xs, 0.5));
      expect(r.left, 20);
    });

    testWidgets('near the top edge it flips below, clear of the notch', (
      tester,
    ) async {
      const anchor = Rect.fromLTWH(20, 70, 100, 48);
      final r = await open(tester, anchor: anchor);
      expect(r.top, closeTo(anchor.bottom + AppSpace.xs, 0.5));
      expect(r.top, greaterThanOrEqualTo(59));
    });

    testWidgets('with no room above (under the status bar) it flips', (
      tester,
    ) async {
      // Room above in raw coordinates, but inside the 59 dp inset.
      const anchor = Rect.fromLTWH(20, 110, 100, 48);
      final r = await open(tester, anchor: anchor);
      expect(r.top, greaterThanOrEqualTo(59));
      expect(r.top, greaterThanOrEqualTo(anchor.bottom));
    });

    testWidgets('near the bottom it stays above and on screen', (tester) async {
      const anchor = Rect.fromLTWH(20, 730, 100, 48);
      final r = await open(tester, anchor: anchor);
      expect(r.bottom, closeTo(anchor.top - AppSpace.xs, 0.5));
      expect(r.bottom, lessThanOrEqualTo(800 - 34));
    });

    testWidgets('a low anchor that would flip is clamped above the home bar', (
      tester,
    ) async {
      // No room above, none below: it is clamped inside the insets.
      const anchor = Rect.fromLTWH(20, 760, 100, 48);
      final r = await open(tester, anchor: anchor, size: const Size(400, 800));
      expect(r.bottom, lessThanOrEqualTo(800 - 34));
      expect(r.top, greaterThanOrEqualTo(59));
    });

    testWidgets('clamped to the right edge', (tester) async {
      const anchor = Rect.fromLTWH(380, 400, 20, 48);
      final r = await open(tester, anchor: anchor);
      expect(r.right, lessThanOrEqualTo(400 - AppSpace.sm));
      expect(r.left, greaterThanOrEqualTo(AppSpace.sm));
    });

    testWidgets('fits a 320 dp screen', (tester) async {
      const anchor = Rect.fromLTWH(10, 400, 100, 48);
      final r = await open(tester, anchor: anchor, size: const Size(320, 640));
      expect(r.left, greaterThanOrEqualTo(0));
      expect(r.right, lessThanOrEqualTo(320));
    });

    testWidgets('is labelled "Choose a reaction"', (tester) async {
      final handle = tester.ensureSemantics();
      await open(tester, anchor: const Rect.fromLTWH(20, 400, 100, 48));
      expect(find.bySemanticsLabel('Choose a reaction'), findsOneWidget);
      handle.dispose();
    });
  });
}
