import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/user_post.dart';

void main() {
  group('types', () {
    test('six, in picker order, with the same emoji as the website', () {
      expect(ReactionType.values.map((t) => t.wire), [
        'like',
        'love',
        'fire',
        'clap',
        'haha',
        'wow',
      ]);
      expect(ReactionType.values.map((t) => t.emoji), [
        '👍',
        '❤️',
        '🔥',
        '👏',
        '😂',
        '😮',
      ]);
      expect(defaultReaction, ReactionType.like);
      // The heart carries its emoji variation selector.
      expect(ReactionType.love.emoji.runes.last, 0xFE0F);
    });

    test('parse takes only known names', () {
      expect(ReactionType.parse('fire'), ReactionType.fire);
      expect(ReactionType.parse('Fire'), isNull);
      expect(ReactionType.parse(null), isNull);
      expect(ReactionType.parse(3), isNull);
    });
  });

  group('summarizeReactions', () {
    test('keeps whole counts above 0 of known types', () {
      final s = summarizeReactions({
        'like': 2,
        'fire': 0,
        'love': -1,
        'clap': 1.5,
        'haha': '3',
        'wow': null,
        'bogus': 9,
      });
      expect(s.counts, {ReactionType.like: 2});
      expect(s.total, 2);
    });

    test('a whole double counts, as JSON 2.0 does in JavaScript', () {
      expect(summarizeReactions({'like': 2.0}).counts, {ReactionType.like: 2});
    });

    test('NaN and infinity are dropped', () {
      expect(
        summarizeReactions({'like': double.nan, 'fire': double.infinity}).total,
        0,
      );
    });

    test('anything but a map is empty', () {
      for (final v in [null, 'x', 3, <Object?>[]]) {
        expect(summarizeReactions(v), ReactionSummary.empty);
      }
    });

    test('top is the three most used, ties in picker order', () {
      final s = summarizeReactions({
        'wow': 2,
        'fire': 2,
        'like': 2,
        'clap': 2,
        'love': 7,
      });
      expect(s.top, [ReactionType.love, ReactionType.like, ReactionType.fire]);
      expect(s.total, 15);
    });

    test('equal summaries are equal', () {
      expect(
        summarizeReactions({'like': 1}),
        summarizeReactions({'like': 1.0}),
      );
      expect(
        summarizeReactions({'like': 1}),
        isNot(summarizeReactions({'fire': 1})),
      );
    });
  });

  group('applyReaction', () {
    const base = {ReactionType.like: 1, ReactionType.fire: 2};

    test('reacts, changes and removes', () {
      expect(applyReaction(base, null, ReactionType.love), {
        ...base,
        ReactionType.love: 1,
      });
      expect(applyReaction(base, ReactionType.fire, ReactionType.clap), {
        ReactionType.like: 1,
        ReactionType.fire: 1,
        ReactionType.clap: 1,
      });
      expect(applyReaction(base, ReactionType.like, null), {
        ReactionType.fire: 2,
      });
    });

    test('the same type twice, or none to none, changes nothing', () {
      expect(applyReaction(base, ReactionType.fire, ReactionType.fire), base);
      expect(applyReaction(base, null, null), base);
    });

    test('never goes below 0', () {
      expect(applyReaction(const {}, ReactionType.like, null), isEmpty);
      expect(applyReaction(const {}, ReactionType.like, ReactionType.wow), {
        ReactionType.wow: 1,
      });
    });

    test('does not change the counts it was given', () {
      final mine = {ReactionType.like: 1};
      applyReaction(mine, ReactionType.like, null);
      expect(mine, {ReactionType.like: 1});
    });
  });

  group('state from the API', () {
    test('canListReactors: false only when the API says false', () {
      expect(ReactionState.fromJson({}).canListReactors, isTrue);
      expect(
        ReactionState.fromJson({'canListReactors': true}).canListReactors,
        isTrue,
      );
      expect(
        ReactionState.fromJson({'canListReactors': false}).canListReactors,
        isFalse,
      );
    });

    test('reads reactions and my reaction', () {
      final s = ReactionState.fromJson({
        'myReaction': 'fire',
        'reactions': {
          'counts': {'fire': 2, 'like': 1},
          'total': 3,
          'top': ['fire', 'like'],
        },
        'liked': true,
        'likeCount': 99,
      });
      expect(s.myReaction, ReactionType.fire);
      expect(s.reactions.total, 3);
    });

    test('no reaction is null', () {
      final s = ReactionState.fromJson({
        'myReaction': null,
        'reactions': {'counts': <String, Object?>{}, 'total': 0, 'top': []},
      });
      expect(s.myReaction, isNull);
      expect(s.reactions.total, 0);
    });

    test('an older API (liked and likeCount only) is a 👍 each', () {
      final s = ReactionState.fromJson({
        'liked': true,
        'likeCount': 4,
        'reposted': false,
      });
      expect(s.myReaction, ReactionType.like);
      expect(s.reactions.counts, {ReactionType.like: 4});
      final none = ReactionState.fromJson({'liked': false, 'likeCount': 0});
      expect(none.myReaction, isNull);
      expect(none.reactions.total, 0);
    });

    test('a result and a page of reactors', () {
      final r = ReactionResult.fromJson({
        'reaction': 'wow',
        'counts': {'wow': 1},
        'total': 1,
        'top': ['wow'],
      });
      expect(r.reaction, ReactionType.wow);
      expect(r.reactions.total, 1);
      final page = ReactorPage.fromJson({
        'reactors': [
          {'uid': 'a', 'name': 'Ann', 'photoUrl': 'u', 'type': 'love'},
          {'uid': '', 'name': 'No id', 'type': 'love'},
          {'uid': 'b', 'name': 'Bad type', 'type': 'nope'},
          {'uid': 'c', 'type': 'like'},
        ],
        'next': 'cursor',
      });
      expect([for (final p in page.reactors) p.uid], ['a', 'c']);
      expect(page.reactors.first.photoUrl, 'u');
      expect(page.reactors.last.name, '');
      expect(page.next, 'cursor');
      expect(ReactorPage.fromJson({'reactors': []}).next, isNull);
    });
  });

  group('targets', () {
    test('keys are unique across kinds and a comment knows its post', () {
      const items = <ReactionTarget>[
        ReactionTarget.post('p'),
        ReactionTarget.teamPost('t', 'p'),
        ReactionTarget.comment('p', 'c'),
        ReactionTarget.teamComment('t', 'p', 'c'),
      ];
      expect(items.map((t) => t.key).toSet(), hasLength(4));
      expect(items[2].post, items[0]);
      expect(items[3].post, items[1]);
      expect(items[0].isComment, isFalse);
      expect(items[2].isComment, isTrue);
      expect(teamPostRef('t', 'p'), 't/p');
    });
  });

  group('a post\'s reactions', () {
    test('read from reactionCounts', () {
      final p = UserPost.fromMap('p1', {
        'reactionCounts': {'like': 1, 'fire': 2},
        'reactionCount': 3,
        'likedBy': ['a', 'b', 'c', 'd'],
      });
      expect(p.reactions.counts, {ReactionType.like: 1, ReactionType.fire: 2});
      expect(p.likeCount, 3);
    });

    test('an older post has only likedBy: they count as 👍', () {
      final p = UserPost.fromMap('p1', {
        'likedBy': ['a', 'b'],
      });
      expect(p.reactions.counts, {ReactionType.like: 2});
      expect(p.likeCount, 2);
      expect(p.hasReactionCounts, isFalse);
    });

    test('none of either is empty, and an empty reactionCounts wins', () {
      expect(UserPost.fromMap('p', {}).reactions.total, 0);
      final cleared = UserPost.fromMap('p', {
        'reactionCounts': <String, Object?>{},
        'likedBy': ['a'],
      });
      expect(cleared.reactions.total, 0);
    });

    test('are kept when the post is edited', () {
      final p = UserPost.fromMap('p1', {
        'reactionCounts': {'love': 2},
      }).copyWith(body: 'new');
      expect(p.reactions.counts, {ReactionType.love: 2});
    });
  });
}
