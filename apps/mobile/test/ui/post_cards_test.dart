// The player card (UserPostCard) and the team card (TeamPostCard) in the post
// card redesign, slices 3 and 4:
// docs/specifications/contracts/post-card-redesign.md. The website
// counterparts are PostCard.tsx (`.post-float`) and team/TeamPostCard.tsx.
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/posts/view_models/post_actions.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_widgets.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

ChatAttachment _photo(int i) => ChatAttachment(
  path: 'posts/p/$i.jpg',
  name: 'photo$i.jpg',
  contentType: 'image/jpeg',
  size: 1000,
);

List<ChatAttachment> _photos(int n) => [for (var i = 0; i < n; i++) _photo(i)];

Future<Result<Uint8List>> _bytes(ChatAttachment _) async =>
    Result.ok(Uint8List.fromList(const [1, 2, 3]));

/// A solid-colour PNG, so goldens show a photo rather than a placeholder.
Future<Uint8List> _png(Color colour) async {
  final recorder = ui.PictureRecorder();
  Canvas(
    recorder,
  ).drawRect(const Rect.fromLTWH(0, 0, 40, 50), Paint()..color = colour);
  final image = await recorder.endRecording().toImage(40, 50);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

const _long =
    'Practice is moved to the north fields this Thursday because the main '
    'pitch is being resealed. Bring both colours, water and a friend who '
    'wants to try ultimate. We start with throwing drills at six, then '
    'scrimmage until the lights go out. Parking is behind the library.';

UserPost _post({
  String body = 'Good game today.',
  List<ChatAttachment> images = const [],
  List<String> links = const [],
}) => UserPost(
  id: 'p1',
  authorId: 'sam',
  authorName: 'Sam Lee',
  body: body,
  images: images,
  links: links,
  createdAt: DateTime(2026, 11, 2, 9, 30),
);

TeamPost _team({
  String title = 'Tryouts are open',
  String body = 'Sign up by Friday.',
  List<ChatAttachment> images = const [],
  bool isPublic = false,
}) => TeamPost(
  id: 't1',
  authorId: 'coach',
  authorName: 'Coach Dee',
  title: title,
  body: body,
  images: images,
  isPublic: isPublic,
  createdAt: DateTime(2026, 11, 2, 9, 30),
);

/// Walks the semantics tree in traversal order, collecting labels.
List<String> _labels(WidgetTester tester) {
  final out = <String>[];
  void walk(SemanticsNode n) {
    if (n.label.isNotEmpty) out.add(n.label);
    for (final c in n.debugListChildrenInOrder(
      DebugSemanticsDumpOrder.traversalOrder,
    )) {
      walk(c);
    }
  }

  walk(
    tester.binding.renderViews.first.owner!.semanticsOwner!.rootSemanticsNode!,
  );
  return out;
}

double _luminance(Color c) {
  double ch(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

double _contrast(Color a, Color b) {
  final l1 = _luminance(a);
  final l2 = _luminance(b);
  final hi = l1 > l2 ? l1 : l2;
  final lo = l1 > l2 ? l2 : l1;
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  group('UserPostCard (slice 3)', () {
    Widget card(
      UserPost post, {
      VoidCallback? onOpen,
      VoidCallback? onEdit,
      PostActions? actions,
    }) => SingleChildScrollView(
      child: UserPostCard(
        post: post,
        loadImage: _bytes,
        onOpen: onOpen,
        onEdit: onEdit,
        actions: actions,
        onRepost: actions == null ? null : () {},
      ),
    );

    testWidgets('header: avatar, name, meta line and the ... menu', (
      tester,
    ) async {
      await pumpInApp(tester, card(_post(), onEdit: () {}));
      expect(find.text('Sam Lee'), findsOneWidget);
      expect(find.textContaining('Nov 2'), findsOneWidget);
      expect(find.byIcon(Icons.more_horiz), findsOneWidget);
      expect(find.byType(UserAvatar), findsOneWidget);
    });

    testWidgets('the card floats: 20 px corners, the shadow token in light', (
      tester,
    ) async {
      await pumpInApp(tester, card(_post()));
      final decoration = tester
          .widgetList<DecoratedBox>(find.byType(DecoratedBox))
          .map((d) => d.decoration)
          .whereType<ShapeDecoration>()
          .first;
      expect(decoration.color, PostCardTokens.light.surface);
      expect(decoration.shadows, PostCardTokens.light.shadow);
      expect(decoration.shadows, isNotEmpty);
      final shape = decoration.shape as RoundedSuperellipseBorder;
      expect(shape.borderRadius, BorderRadius.circular(AppRadius.postCard));
    });

    testWidgets('dark: a lighter surface and no shadow', (tester) async {
      await pumpInApp(tester, card(_post()), theme: GoldenTheme.dark);
      final decoration = tester
          .widgetList<DecoratedBox>(find.byType(DecoratedBox))
          .map((d) => d.decoration)
          .whereType<ShapeDecoration>()
          .first;
      expect(decoration.color, PostCardTokens.dark.surface);
      expect(decoration.shadows, isEmpty);
    });

    group('"…more"', () {
      testWidgets('short text: no "…more", with or without onOpen', (
        tester,
      ) async {
        await pumpInApp(tester, card(_post(), onOpen: () {}));
        expect(find.text('…more'), findsNothing);
        expect(find.text('Good game today.'), findsOneWidget);
      });

      testWidgets('long text with onOpen: cut off, "…more" opens the post', (
        tester,
      ) async {
        var opened = 0;
        await pumpInApp(
          tester,
          card(_post(body: _long), onOpen: () => opened++),
        );
        expect(find.text('…more'), findsOneWidget);
        final text = tester.widget<Text>(find.text(_long));
        expect(text.maxLines, 3);
        await tester.tap(find.text('…more'));
        expect(opened, 1);
      });

      testWidgets('long text without onOpen (the post page): the full text', (
        tester,
      ) async {
        await pumpInApp(tester, card(_post(body: _long)));
        expect(find.text('…more'), findsNothing);
        final selectable = tester.widget<SelectableText>(
          find.byType(SelectableText),
        );
        expect(selectable.data, _long);
        expect(selectable.maxLines, isNull);
      });

      testWidgets('"…more" is a 48 dp target', (tester) async {
        await pumpInApp(tester, card(_post(body: _long), onOpen: () {}));
        final size = tester.getSize(
          find
              .ancestor(
                of: find.text('…more'),
                matching: find.byType(ConstrainedBox),
              )
              .first,
        );
        expect(size.height, greaterThanOrEqualTo(48));
      });

      testWidgets('exactly three lines is not cut off', (tester) async {
        await pumpInApp(
          tester,
          card(_post(body: 'one\ntwo\nthree'), onOpen: () {}),
        );
        expect(find.text('…more'), findsNothing);
        await pumpInApp(
          tester,
          card(_post(body: 'one\ntwo\nthree\nfour'), onOpen: () {}),
        );
        expect(find.text('…more'), findsOneWidget);
      });
    });

    testWidgets('text-only posts use body text of 18; others do not', (
      tester,
    ) async {
      await pumpInApp(tester, card(_post()));
      expect(
        tester
            .widget<SelectableText>(find.byType(SelectableText))
            .style!
            .fontSize,
        18,
      );
      await pumpInApp(tester, card(_post(images: _photos(1))));
      expect(
        tester
            .widget<SelectableText>(find.byType(SelectableText))
            .style!
            .fontSize,
        isNot(18),
      );
      await pumpInApp(tester, card(_post(links: const ['https://a.example'])));
      expect(
        tester
            .widget<SelectableText>(find.byType(SelectableText))
            .style!
            .fontSize,
        isNot(18),
      );
    });

    testWidgets('the menu still lists Edit for the author', (tester) async {
      await pumpInApp(tester, card(_post(), onEdit: () {}));
      await tester.tap(find.byTooltip('Post options'));
      await tester.pumpAndSettle();
      expect(find.text('Edit'), findsOneWidget);
    });

    group('Repost control only where a repost is possible', () {
      Future<PostActions> pumpPost(
        WidgetTester tester,
        UserPost post, {
        bool handler = true,
      }) async {
        final actions = PostActions(
          userPostRepository: FakeUserPostRepository(),
          authRepository: FakeAuthRepository(user: testUser),
        );
        addTearDown(actions.dispose);
        actions.track([post]);
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await pumpInApp(
          tester,
          SingleChildScrollView(
            child: UserPostCard(
              post: post,
              loadImage: _bytes,
              actions: actions,
              onRepost: handler ? () {} : null,
            ),
          ),
        );
        return actions;
      }

      testWidgets("someone else's post: Repost shows", (tester) async {
        await pumpPost(tester, _post());
        expect(find.byIcon(Icons.repeat), findsOneWidget);
        expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      });

      testWidgets('my own post: no Repost, the others stay', (tester) async {
        await pumpPost(
          tester,
          UserPost(
            id: 'mine',
            authorId: testUser.uid,
            authorName: 'Me',
            body: 'Mine',
            createdAt: DateTime(2026, 11, 2),
          ),
        );
        expect(find.byIcon(Icons.repeat), findsNothing);
        expect(find.byIcon(Icons.repeat_on), findsNothing);
        expect(find.byIcon(Icons.repeat), findsNothing);
        expect(find.byIcon(Icons.chat_bubble_outline), findsOneWidget);
        expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      });

      testWidgets('a private profile post: no Repost', (tester) async {
        await pumpPost(
          tester,
          UserPost(
            id: 'secret',
            authorId: 'sam',
            authorName: 'Sam',
            body: 'Hi',
            isPrivate: true,
            createdAt: DateTime(2026, 11, 2),
          ),
        );
        expect(find.byIcon(Icons.repeat), findsNothing);
        expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      });

      testWidgets('private but already reposted: Reposted shows, taps', (
        tester,
      ) async {
        var taps = 0;
        final post = UserPost(
          id: 'secret',
          authorId: 'sam',
          authorName: 'Sam',
          body: 'Hi',
          isPrivate: true,
          repostedBy: [testUser.uid],
          createdAt: DateTime(2026, 11, 2),
        );
        final actions = PostActions(
          userPostRepository: FakeUserPostRepository(),
          authRepository: FakeAuthRepository(user: testUser),
        );
        addTearDown(actions.dispose);
        actions.track([post]);
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await pumpInApp(
          tester,
          SingleChildScrollView(
            child: UserPostCard(
              post: post,
              loadImage: _bytes,
              actions: actions,
              onRepost: () => taps++,
            ),
          ),
        );
        expect(find.byIcon(Icons.repeat_on), findsOneWidget);
        await tester.tap(find.byIcon(Icons.repeat_on));
        expect(taps, 1);
      });

      testWidgets('no handler: no Repost control', (tester) async {
        await pumpPost(tester, _post(), handler: false);
        expect(find.byIcon(Icons.repeat), findsNothing);
        expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      });

      testWidgets('a repost with no loaded original: no Repost', (
        tester,
      ) async {
        await pumpPost(
          tester,
          UserPost(
            id: 'r9',
            authorId: 'zed',
            authorName: 'Zed',
            body: 'Look',
            repostOf: const RepostOf(postId: 'gone', authorId: 'ana'),
            createdAt: DateTime(2026, 11, 2),
          ),
        );
        expect(find.byIcon(Icons.repeat), findsNothing);
      });

      testWidgets('large text, no Repost: the row has no gap or overflow', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(400, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final post = UserPost(
          id: 'mine',
          authorId: testUser.uid,
          authorName: 'Me',
          body: 'Mine',
          createdAt: DateTime(2026, 11, 2),
        );
        final actions = PostActions(
          userPostRepository: FakeUserPostRepository(),
          authRepository: FakeAuthRepository(user: testUser),
        );
        addTearDown(actions.dispose);
        actions.track([post]);
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await pumpInApp(
          tester,
          MediaQuery(
            data: const MediaQueryData(
              size: Size(400, 900),
              textScaler: TextScaler.linear(2),
            ),
            child: SingleChildScrollView(
              child: UserPostCard(
                post: post,
                loadImage: _bytes,
                actions: actions,
                onRepost: () {},
              ),
            ),
          ),
        );
        expect(tester.takeException(), isNull);
        expect(find.byIcon(Icons.repeat), findsNothing);
        expect(find.byIcon(Icons.send_outlined), findsOneWidget);
      });
    });

    testWidgets('a repost: the quoted post is compact, with no shadow', (
      tester,
    ) async {
      final posts = FakeUserPostRepository();
      final actions = PostActions(
        userPostRepository: posts,
        authRepository: FakeAuthRepository(user: testUser),
      );
      addTearDown(actions.dispose);
      posts.posts.add(
        UserPost(
          id: 'orig',
          authorId: 'ana',
          authorName: 'Ana Ruiz',
          body: _long,
          createdAt: DateTime(2026, 11, 1),
        ),
      );
      final repost = UserPost(
        id: 'r1',
        authorId: 'zed',
        authorName: 'Zed',
        body: 'Look at this',
        repostOf: const RepostOf(postId: 'orig', authorId: 'ana'),
        createdAt: DateTime(2026, 11, 2),
      );
      actions.track([repost]);
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await pumpInApp(tester, card(repost, actions: actions, onOpen: () {}));
      // Only the outer card carries a shadow decoration.
      final shaped = tester
          .widgetList<DecoratedBox>(find.byType(DecoratedBox))
          .map((d) => d.decoration)
          .whereType<ShapeDecoration>()
          .toList();
      expect(shaped, hasLength(1));
      expect(find.text('Ana Ruiz'), findsOneWidget);
      // The quoted text is cut off too, with "…more" for it.
      expect(find.text('…more'), findsOneWidget);
      expect(find.text('Look at this'), findsOneWidget);
    });

    testWidgets('focus order: header, text, photos, footer', (tester) async {
      final handle = tester.ensureSemantics();
      final posts = FakeUserPostRepository();
      final actions = PostActions(
        userPostRepository: posts,
        authRepository: FakeAuthRepository(user: testUser),
      );
      addTearDown(actions.dispose);
      final post = _post(body: 'Hello there', images: _photos(2));
      posts.posts.add(post);
      await pumpInApp(tester, card(post, actions: actions), height: 900);
      await tester.pump();
      double top(Finder f) => tester.getTopLeft(f.first).dy;
      final header = top(find.text('Sam Lee'));
      final text = top(find.byType(SelectableText));
      final photos = top(find.byKey(ValueKey(_photo(0).path)));
      final footer = top(find.byIcon(Icons.thumb_up_outlined));
      expect(header, lessThan(text));
      expect(text, lessThan(photos));
      expect(photos, lessThan(footer));
      // And the screen reader meets the photos in order.
      final labels = _labels(tester);
      expect(
        labels.indexWhere((l) => l.contains('Photo 1 of 2')),
        lessThan(labels.indexWhere((l) => l.contains('Photo 2 of 2'))),
      );
      handle.dispose();
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('200% text at 320 wide: no overflow (${theme.name})', (
        tester,
      ) async {
        await expectNoOverflowWithLargeText(
          tester,
          card(
            _post(body: _long, images: _photos(4)),
            onOpen: () {},
            onEdit: () {},
          ),
          width: 320,
          height: 1400,
          theme: theme,
        );
      });
    }

    testWidgets('tap targets are 48 dp', (tester) async {
      await loadAppFonts(tester);
      await pumpInApp(
        tester,
        card(
          _post(body: _long, images: _photos(2)),
          onOpen: () {},
          onEdit: () {},
        ),
        height: 1100,
      );
      await expectAccessible(tester);
    });

    testWidgets('golden: player cards', (tester) async {
      final png = await tester.runAsync(() => _png(const Color(0xFF7FB5E8)));
      Future<Result<Uint8List>> load(ChatAttachment _) async => Result.ok(png!);
      Widget one(UserPost p, {VoidCallback? onOpen}) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        child: UserPostCard(
          post: p,
          loadImage: load,
          onOpen: onOpen,
          onEdit: () {},
        ),
      );
      await expectGoldens(
        tester,
        SingleChildScrollView(
          child: Column(
            children: [
              const SizedBox(height: 12),
              one(_post(body: 'Great turnout at the clinic.')),
              one(
                _post(body: _long, images: _photos(3)),
                onOpen: () {},
              ),
            ],
          ),
        ),
        'post_card_player',
        height: 1000,
      );
    }, skip: goldenSkip != null);
  });

  group('TeamPostCard (slice 4)', () {
    Widget card(
      TeamPost post, {
      String? teamName = 'Sirens',
      bool showVisibility = false,
      VoidCallback? onEdit,
      VoidCallback? onOpenTeam,
      bool pinned = false,
    }) => SingleChildScrollView(
      child: TeamPostCard(
        post: post,
        loadImage: _bytes,
        teamName: teamName,
        teamId: 'team1',
        showVisibility: showVisibility,
        onEdit: onEdit,
        onOpenTeam: onOpenTeam,
        pinned: pinned,
        now: DateTime(2026, 11, 2, 11, 30),
      ),
    );

    testWidgets('header: initials badge, team name, then author and time', (
      tester,
    ) async {
      await pumpInApp(tester, card(_team()));
      expect(find.byKey(const Key('team-post-badge')), findsOneWidget);
      expect(find.text('S'), findsOneWidget);
      expect(find.text('Sirens'), findsOneWidget);
      expect(find.textContaining('Coach Dee · '), findsOneWidget);
      // A square tile, not a circle.
      final badge = tester.getSize(find.byKey(const Key('team-post-badge')));
      expect(badge.width, badge.height);
    });

    testWidgets('200% text: a long team name and author line wrap in full', (
      tester,
    ) async {
      const long = 'Bay Area Sirens';
      await loadAppFonts(tester);
      await pumpInApp(
        tester,
        card(_team(), teamName: long),
        width: 320,
        height: 2000,
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      final name = tester.renderObject<RenderParagraph>(find.text(long));
      expect(name.didExceedMaxLines, isFalse, reason: 'team name cut off');
      expect(tester.widget<Text>(find.text(long)).maxLines, 2);
      final meta = find.textContaining('Coach Dee · ');
      expect(
        tester.renderObject<RenderParagraph>(meta).didExceedMaxLines,
        isFalse,
        reason: 'author and time cut off',
      );
    });

    testWidgets('on the team page the author is the name; badge from it', (
      tester,
    ) async {
      await pumpInApp(tester, card(_team(), teamName: null));
      expect(find.text('Coach Dee'), findsOneWidget);
      expect(find.text('CD'), findsOneWidget);
    });

    testWidgets('no photo: a plain headline, no hero or label', (tester) async {
      await pumpInApp(tester, card(_team()));
      expect(find.text('TRYOUTS ARE OPEN'), findsOneWidget);
      expect(find.text('TEAM UPDATE'), findsNothing);
      expect(find.byKey(const Key('team-post-hero-scrim')), findsNothing);
      expect(find.text('Sign up by Friday.'), findsOneWidget);
    });

    testWidgets('headline: Barlow Condensed capitals, read in normal case', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, card(_team()));
      final text = tester.widget<Text>(find.text('TRYOUTS ARE OPEN'));
      expect(text.style!.fontFamily, scoreFont);
      expect(text.style!.fontWeight, FontWeight.w800);
      expect(find.bySemanticsLabel('Tryouts are open'), findsOneWidget);
      expect(find.bySemanticsLabel('TRYOUTS ARE OPEN'), findsNothing);
      expect(_labels(tester), isNot(contains('TRYOUTS ARE OPEN')));
      handle.dispose();
    });

    testWidgets('with a photo: a 4:5 hero, the "Team update" label and '
        'headline over it', (tester) async {
      await pumpInApp(
        tester,
        card(_team(images: _photos(1))),
        width: 375,
        height: 900,
      );
      expect(find.text('TEAM UPDATE'), findsOneWidget);
      expect(find.text('TRYOUTS ARE OPEN'), findsOneWidget);
      final hero = tester.getRect(find.byKey(ValueKey(_photo(0).path)));
      expect(hero.width / hero.height, closeTo(4 / 5, 0.001));
      final scrim = tester.getRect(
        find.byKey(const Key('team-post-hero-scrim')),
      );
      final headline = tester.getRect(find.text('TRYOUTS ARE OPEN'));
      expect(hero.contains(scrim.bottomCenter - const Offset(0, 1)), isTrue);
      expect(scrim.bottom, closeTo(hero.bottom, 0.5));
      // The text is on the solid scrim, not on the fade or the photo.
      expect(scrim.top <= headline.top, isTrue);
      expect(headline.bottom <= scrim.bottom, isTrue);
    });

    testWidgets('extra photos go in the grid below the hero', (tester) async {
      await pumpInApp(
        tester,
        card(_team(images: _photos(3))),
        width: 375,
        height: 1200,
      );
      final hero = tester.getRect(find.byKey(ValueKey(_photo(0).path)));
      final second = tester.getRect(find.byKey(ValueKey(_photo(1).path)));
      final third = tester.getRect(find.byKey(ValueKey(_photo(2).path)));
      expect(hero.width, greaterThan(second.width));
      expect(second.top, greaterThanOrEqualTo(hero.bottom));
      expect(third.top, closeTo(second.top, 0.5));
      expect(find.text('TEAM UPDATE'), findsOneWidget);
      // Hero, then the text, then the other photos (website parity).
      final body = tester.getRect(find.text('Sign up by Friday.'));
      expect(body.top, greaterThanOrEqualTo(hero.bottom));
      expect(body.bottom, lessThanOrEqualTo(second.top));
    });

    testWidgets('the hero label reads "Team update" to a screen reader', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, card(_team(images: _photos(1))));
      expect(find.bySemanticsLabel(RegExp('Team update')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('TEAM UPDATE')), findsNothing);
      handle.dispose();
    });

    testWidgets('the Members only chip sits under the author line', (
      tester,
    ) async {
      await pumpInApp(tester, card(_team(), showVisibility: true), width: 320);
      final chip = tester.getRect(find.byKey(const Key('team-post-audience')));
      final meta = tester.getRect(find.textContaining('Coach Dee'));
      expect(chip.top, greaterThanOrEqualTo(meta.bottom));
    });

    testWidgets('a photo and no title: the label alone', (tester) async {
      await pumpInApp(tester, card(_team(title: '', images: _photos(1))));
      expect(find.text('TEAM UPDATE'), findsOneWidget);
    });

    testWidgets('hero text keeps 4.5:1 over a white photo', (tester) async {
      await pumpInApp(tester, card(_team(images: _photos(1))));
      final c = AppColors.of(tester.element(find.byType(TeamPostCard)));
      final scrim = c.media.withValues(alpha: heroScrimOpacity);
      final overWhite = Color.alphaBlend(scrim, const Color(0xFFFFFFFF));
      expect(_contrast(c.onMedia, overWhite), greaterThanOrEqualTo(4.5));
      // The scrim the widget draws is that colour.
      final box = tester.widget<Container>(
        find.byKey(const Key('team-post-hero-scrim')),
      );
      expect(box.color, scrim);
      // The same in dark: the scrim token is the same colour.
      await pumpInApp(
        tester,
        card(_team(images: _photos(1))),
        theme: GoldenTheme.dark,
      );
      final d = AppColors.of(tester.element(find.byType(TeamPostCard)));
      final darkOverWhite = Color.alphaBlend(
        d.media.withValues(alpha: heroScrimOpacity),
        const Color(0xFFFFFFFF),
      );
      expect(_contrast(d.onMedia, darkOverWhite), greaterThanOrEqualTo(4.5));
    });

    testWidgets('the chip shows only where the audience shows today', (
      tester,
    ) async {
      await pumpInApp(tester, card(_team()));
      expect(find.byKey(const Key('team-post-audience')), findsNothing);
      await pumpInApp(tester, card(_team(), showVisibility: true));
      expect(find.text('Members only'), findsOneWidget);
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);
      await pumpInApp(
        tester,
        card(_team(isPublic: true), showVisibility: true),
      );
      // Public posts carry no chip (owner, 2026-12-10, website parity).
      expect(find.byKey(const Key('team-post-audience')), findsNothing);
      expect(find.byIcon(Icons.public), findsNothing);
    });

    testWidgets('pinned label and admin menu are unchanged', (tester) async {
      await pumpInApp(tester, card(_team(), pinned: true, onEdit: () {}));
      expect(find.text('Pinned'), findsOneWidget);
      await tester.tap(find.byTooltip('Post options'));
      await tester.pumpAndSettle();
      expect(find.text('Edit'), findsOneWidget);
    });

    testWidgets('the team name opens the team', (tester) async {
      var opened = 0;
      await pumpInApp(tester, card(_team(), onOpenTeam: () => opened++));
      await tester.tap(find.text('Sirens'));
      expect(opened, 1);
    });

    testWidgets('focus order: header, headline, photo', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, card(_team(images: _photos(2))), height: 1100);
      await tester.pump();
      final labels = _labels(tester);
      int at(String s) => labels.indexWhere((l) => l.contains(s));
      expect(at('Sirens'), greaterThanOrEqualTo(0));
      expect(at('Sirens'), lessThan(at('Tryouts are open')));
      expect(at('Tryouts are open'), lessThan(at('Photo 1 of 2')));
      expect(at('Photo 1 of 2'), lessThan(at('Photo 2 of 2')));
      handle.dispose();
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('200% text at 320 wide: no overflow (${theme.name})', (
        tester,
      ) async {
        await expectNoOverflowWithLargeText(
          tester,
          card(
            _team(
              title: 'Tryouts are open this weekend for every division',
              body: _long,
              images: _photos(4),
            ),
            showVisibility: true,
            onEdit: () {},
            pinned: true,
          ),
          width: 320,
          height: 2000,
          theme: theme,
        );
      });
    }

    testWidgets('tap targets are 48 dp', (tester) async {
      await loadAppFonts(tester);
      await pumpInApp(
        tester,
        card(
          // No body: selectable text is a long-press target, not a tap one.
          _team(images: _photos(2), body: ''),
          showVisibility: true,
          onEdit: () {},
          onOpenTeam: () {},
        ),
        height: 1100,
      );
      await expectAccessible(tester);
    });

    testWidgets('golden: team cards', (tester) async {
      final png = await tester.runAsync(() => _png(const Color(0xFFE9C46A)));
      Future<Result<Uint8List>> load(ChatAttachment _) async => Result.ok(png!);
      Widget one(TeamPost p) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        child: TeamPostCard(
          post: p,
          loadImage: load,
          teamName: 'Sirens',
          teamId: 'team1',
          showVisibility: true,
          now: DateTime(2026, 11, 2, 11, 30),
        ),
      );
      await expectGoldens(
        tester,
        SingleChildScrollView(
          child: Column(
            children: [
              const SizedBox(height: 12),
              one(_team()),
              one(_team(images: _photos(3))),
            ],
          ),
        ),
        'post_card_team',
        height: 1400,
      );
    }, skip: goldenSkip != null);
  });
}
