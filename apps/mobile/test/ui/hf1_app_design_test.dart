// HF1 design fixes in the app (review 2026-12-15): hero text alignment (S1),
// 16 sp post bodies (S2), offline wording (S7), the outline-grade border on
// the reaction picker and comment pill (S9), the Needs you list at 200% text
// (N11) and no reads of the retired `likedBy` (M2). Website counterparts:
// PostCard.tsx, TeamPostCard.tsx, reactions.css, ReactorsDialog.tsx.
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/comment_reactions.dart';
import 'package:frisbee_app/ui/core/ui/error_message.dart';
import 'package:frisbee_app/ui/core/ui/reaction_picker.dart';
import 'package:frisbee_app/ui/core/ui/reactors_sheet.dart';
import 'package:frisbee_app/ui/home/widgets/home_cards.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_widgets.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:provider/provider.dart';

import '../testing/reaction_fakes.dart';
import '../ui_harness/harness.dart';

ChatAttachment _photo() => const ChatAttachment(
  path: 'posts/p/0.jpg',
  name: 'photo0.jpg',
  contentType: 'image/jpeg',
  size: 1000,
);

Future<Result<Uint8List>> _bytes(ChatAttachment _) async =>
    Result.ok(Uint8List.fromList(const [1, 2, 3]));

/// The font size of the text that shows [text] (selectable or not).
double _fontSize(WidgetTester tester, String text) {
  final w = tester.widget(find.text(text, findRichText: true).first);
  if (w is EditableText) return w.style.fontSize!;
  return (w as RichText).text.style!.fontSize!;
}

double _lum(Color c) {
  double ch(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

double _ratio(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  group('S1 the team hero text reads from the left', () {
    testWidgets('a short body starts at the photo\'s left edge', (
      tester,
    ) async {
      await pumpInApp(
        tester,
        SingleChildScrollView(
          child: TeamPostCard(
            post: TeamPost(
              id: 't1',
              authorId: 'coach',
              authorName: 'Coach Dee',
              title: 'Tryouts are open',
              body: 'Sign up by Friday.',
              images: [_photo()],
              createdAt: DateTime(2026, 11, 2, 9, 30),
            ),
            loadImage: _bytes,
            teamName: 'Sirens',
            teamId: 'team1',
            now: DateTime(2026, 11, 2, 11, 30),
          ),
        ),
        width: 360,
        height: 900,
      );
      final hero = tester.getRect(find.byKey(ValueKey(_photo().path)));
      final body = tester.getRect(
        find.text('Sign up by Friday.', findRichText: true),
      );
      expect(body.left, closeTo(hero.left, 0.5));
    });
  });

  group('S2 post bodies are 16 sp', () {
    testWidgets('a team post body', (tester) async {
      await pumpInApp(
        tester,
        SingleChildScrollView(
          child: TeamPostCard(
            post: TeamPost(
              id: 't1',
              authorId: 'coach',
              authorName: 'Coach Dee',
              title: 'Tryouts',
              body: 'Sign up by Friday.',
              createdAt: DateTime(2026, 11, 2, 9, 30),
            ),
            loadImage: _bytes,
            teamName: 'Sirens',
            teamId: 'team1',
            now: DateTime(2026, 11, 2, 11, 30),
          ),
        ),
      );
      expect(_fontSize(tester, 'Sign up by Friday.'), 16);
    });

    testWidgets('a player post body', (tester) async {
      await pumpInApp(
        tester,
        SingleChildScrollView(
          child: UserPostCard(
            post: UserPost(
              id: 'p1',
              authorId: 'sam',
              authorName: 'Sam Lee',
              body: 'Good game today.',
              // With a photo: a text-only post is set larger (18).
              images: [_photo()],
              createdAt: DateTime(2026, 11, 2, 9, 30),
            ),
            loadImage: _bytes,
          ),
        ),
      );
      expect(_fontSize(tester, 'Good game today.'), 16);
    });
  });

  group('S7 offline wording', () {
    test('is the same sentence as the website', () {
      expect(
        offlineMessage,
        "You're offline. Check your connection and try "
        'again.',
      );
    });

    Future<void> open(
      WidgetTester tester,
      FakeReactionBackend backend, {
      ConnectivityService? connectivity,
    }) async {
      Widget app(Widget child) => connectivity == null
          ? child
          : ChangeNotifierProvider<ConnectivityService>.value(
              value: connectivity,
              child: child,
            );
      await tester.pumpWidget(
        app(
          MaterialApp(
            theme: AppTheme.light,
            home: Builder(
              builder: (context) => Scaffold(
                body: TextButton(
                  onPressed: () => showReactorsSheet(
                    context,
                    backend: backend,
                    target: const ReactionTarget.teamPost('t1', 'p1'),
                    summary: summarizeReactions(const {'like': 1}),
                    onOpenProfile: (_) {},
                  ),
                  child: const Text('open'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
    }

    testWidgets('the reactors sheet says so when offline', (tester) async {
      final network = StreamController<bool>.broadcast();
      addTearDown(network.close);
      final connectivity = ConnectivityService(
        networkChanges: network.stream,
        probe: () async => true,
        probeEvery: const Duration(hours: 1),
        grace: Duration.zero,
      );
      final backend = FakeReactionBackend()..failReactors = Exception('x');
      await open(tester, backend, connectivity: connectivity);
      // Online while the error first shows ...
      expect(find.text(offlineMessage), findsNothing);
      expect(find.textContaining("Couldn't load"), findsOneWidget);
      // ... then the connection drops: the words follow.
      network.add(false);
      await tester.pump();
      await tester.pump();
      expect(connectivity.online, isFalse);
      expect(find.text(offlineMessage), findsOneWidget);
      expect(find.textContaining("Couldn't load"), findsNothing);
      expect(find.text('Try again'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      connectivity.dispose();
    });

    testWidgets('and keeps the plain failure text when online', (tester) async {
      final backend = FakeReactionBackend()..failReactors = Exception('x');
      await open(tester, backend);
      expect(find.text(offlineMessage), findsNothing);
      expect(find.textContaining("Couldn't load"), findsOneWidget);
    });
  });

  group('S9 outline-grade border on the picker and the comment pill', () {
    testWidgets('picker and pill use borderStrong, in both themes', (
      tester,
    ) async {
      for (final theme in [AppTheme.light, AppTheme.dark]) {
        final c = theme.extension<AppColors>()!;
        await tester.pumpWidget(
          MaterialApp(
            theme: theme,
            home: Scaffold(
              body: Column(
                children: [
                  ReactionPicker(onPick: (_) {}),
                  CommentReactionPill(
                    summary: summarizeReactions(const {'like': 2}),
                    onTap: () {},
                  ),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final picker = tester.widget<Material>(
          find.byKey(const Key('reaction-picker')),
        );
        expect((picker.shape! as StadiumBorder).side.color, c.borderStrong);
        final pill = tester.widget<DecoratedBox>(
          find.descendant(
            of: find.byKey(const Key('comment-reaction-pill')),
            matching: find.byType(DecoratedBox),
          ),
        );
        expect(
          ((pill.decoration as BoxDecoration).border! as Border).top.color,
          c.borderStrong,
        );
      }
    });

    test('is at least 3:1 on the card, in light and dark', () {
      final light = AppColors.light;
      final dark = AppColors.dark;
      expect(_ratio(light.borderStrong, light.card), greaterThanOrEqualTo(3));
      expect(_ratio(dark.borderStrong, dark.card), greaterThanOrEqualTo(3));
      // The first choice, zinc 400, would not be (2.56:1 on white).
      expect(_ratio(const Color(0xFFA1A1AA), light.card), lessThan(3));
    });
  });

  group('N11 Needs you at 200% text', () {
    testWidgets('several cards in a row do not overflow at 360 wide', (
      tester,
    ) async {
      Team team(String id, String name) => Team(
        id: id,
        name: name,
        division: Division.open,
        level: CompetitionLevel.club,
        ownerId: 'u1',
        members: const {'u1': TeamRole.owner},
      );
      await pumpInApp(
        tester,
        SingleChildScrollView(
          child: NeedsYouCard(
            items: [
              (team: team('a', 'Bay Area Sirens'), count: 3),
              (team: team('b', 'Second Team With A Long Name'), count: 1),
            ],
            onOpen: (_) {},
          ),
        ),
        width: 360,
        height: 900,
        textScale: 2,
      );
      expect(tester.takeException(), isNull);
      final list = tester.getRect(find.byType(ListView));
      final card = tester.getRect(find.byType(Material).last);
      expect(card.bottom, lessThanOrEqualTo(list.bottom + 0.5));
      expect(find.text('3 people are asking to join'), findsOneWidget);
    });
  });

  group('M2 the app no longer reads likedBy', () {
    test('a document\'s likedBy is ignored', () {
      final p = UserPost.fromMap('p', {
        'likedBy': ['a', 'b'],
      });
      expect(p.likeCount, 0);
    });

    test('no code under lib/ reads or writes it', () {
      final hits = <String>[];
      for (final f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        for (final line in f.readAsLinesSync()) {
          final code = line.trimLeft();
          if (code.startsWith('//')) continue;
          if (code.contains('likedBy')) hits.add('${f.path}: $line');
        }
      }
      expect(hits, isEmpty);
    });
  });
}
