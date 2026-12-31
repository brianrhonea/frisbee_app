// Shared vectors for reactions (summarizeReactions, applyReaction and the
// reaction types in lib/domain/models/reactions.dart), checked by
// packages/shared's reactions fixture test against reactions.ts. The app is
// the reference. See fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';

import 'fixture_file.dart';

Map<String, int> _wire(ReactionCounts c) => {
  for (final t in ReactionType.values)
    if (c[t] != null) t.wire: c[t]!,
};

void main() {
  test('the reactions offered', () {
    checkFixture(
      'post_reactions/types.json',
      'The reactions in picker order with their emoji and names; the first '
          'is what a plain tap gives.',
      [
        {
          'name': 'offered',
          'types': [
            for (final t in ReactionType.values)
              {'type': t.wire, 'emoji': t.emoji, 'label': t.label},
          ],
          'default': defaultReaction.wire,
          'topMax': reactionTopMax,
        },
      ],
    );
  });

  test('summarizing stored counts', () {
    const inputs = <(String, Object?)>[
      ('nothing', null),
      ('empty', <String, Object?>{}),
      ('not a map', 'like'),
      ('a list', <Object?>[1, 2]),
      ('one type', {'like': 3}),
      (
        'all six',
        {'like': 6, 'love': 5, 'fire': 4, 'clap': 3, 'haha': 2, 'wow': 1},
      ),
      ('ties go in picker order', {'wow': 2, 'fire': 2, 'like': 2, 'clap': 2}),
      ('most first', {'like': 1, 'fire': 9, 'love': 4}),
      ('zero dropped', {'like': 0, 'fire': 2}),
      ('negative dropped', {'like': -3, 'fire': 2}),
      ('fraction dropped', {'like': 1.5, 'fire': 2}),
      ('text dropped', {'like': '3', 'fire': 2}),
      ('null dropped', {'like': null, 'fire': 2}),
      ('unknown type dropped', {'bogus': 4, 'like': 1}),
      ('a big count', {'like': 20000}),
    ];
    checkFixture(
      'post_reactions/summarize.json',
      'A parent document\'s reactionCounts as everyone sees them: only '
          'whole counts above 0 of known types, the total, and the most used '
          'types (up to 3, ties in picker order).',
      [
        for (final (name, input) in inputs)
          {
            'name': name,
            'input': input,
            'counts': _wire(summarizeReactions(input).counts),
            'total': summarizeReactions(input).total,
            'top': [for (final t in summarizeReactions(input).top) t.wire],
          },
      ],
    );
  });

  test('applying a change of reaction', () {
    const base = {ReactionType.like: 1, ReactionType.fire: 2};
    final cases = <(String, ReactionCounts, ReactionType?, ReactionType?)>[
      ('react from nothing', base, null, ReactionType.love),
      ('react again', base, null, ReactionType.like),
      ('change type', base, ReactionType.fire, ReactionType.clap),
      ('remove a shared type', base, ReactionType.fire, null),
      ('remove the last of a type', base, ReactionType.like, null),
      ('same type twice', base, ReactionType.fire, ReactionType.fire),
      ('nothing to nothing', base, null, null),
      ('from an empty item', const {}, ReactionType.like, null),
      (
        'change on an empty item',
        const {},
        ReactionType.like,
        ReactionType.wow,
      ),
      ('first reaction', const {}, null, ReactionType.like),
    ];
    checkFixture(
      'post_reactions/apply.json',
      'The counts after one person goes from one reaction to another (null '
          'is none): the same type twice changes nothing and no count goes '
          'below 0 or stays at 0.',
      [
        for (final (name, counts, from, to) in cases)
          {
            'name': name,
            'counts': _wire(counts),
            'from': from?.wire,
            'to': to?.wire,
            'result': _wire(applyReaction(counts, from, to)),
          },
      ],
    );
  });
}
