// Shared vectors for the single Home feed (interleaveSuggested and the feed
// keys in lib/domain/models/feed_item.dart), checked by packages/shared's
// home_feed fixture test against home_feed.ts. The app is the reference. See
// fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/feed_item.dart';

import 'fixture_file.dart';

List<Map<String, Object?>> _mix(
  List<String> main,
  List<String> suggested, {
  int? every,
  required bool ended,
}) => [
  for (final p in interleaveSuggested<String, String>(
    main,
    suggested,
    mainKey: (m) => m,
    suggestedKey: (s) => s,
    every: every ?? suggestedEvery,
    mainEnded: ended,
  ))
    {
      'suggested': p.suggested,
      'item': switch (p) {
        PlacedMain(:final item) => item,
        PlacedSuggested(:final item) => item,
      },
    },
];

void main() {
  test('the numbers and keys', () {
    checkFixture(
      'home_feed/constants.json',
      'How many suggestions the API gives, how far back they look, how often '
          'one is mixed in, and the keys a post is deduped on.',
      [
        {
          'name': 'constants',
          'suggestedMax': suggestedMax,
          'suggestedWindowDays': suggestedWindowDays,
          'suggestedEvery': suggestedEvery,
          'userKey': userFeedKey('p1'),
          'teamKey': teamFeedKey('t1', 'p2'),
          'suggestedUserKey': const SuggestedRef.user('p1').key,
          'suggestedTeamKey': const SuggestedRef.team('t1', 'p2').key,
        },
      ],
    );
  });

  test('mixing suggestions into the feed', () {
    List<String> n(String prefix, int count) => [
      for (var i = 1; i <= count; i++) '$prefix$i',
    ];
    final cases = <(String, List<String>, List<String>, int?, bool)>[
      ('one after every 5 by default', n('m', 12), n('s', 5), null, false),
      (
        'an empty feed, ended: every suggestion',
        const [],
        n('s', 3),
        null,
        true,
      ),
      ('an empty feed, not ended: none yet', const [], n('s', 3), null, false),
      ('leftovers wait for the end', n('m', 6), n('s', 4), null, false),
      ('leftovers follow once ended', n('m', 6), n('s', 4), null, true),
      ('no suggestions', n('m', 7), const [], null, true),
      (
        'a suggestion already in the feed is dropped',
        n('m', 5),
        ['m2', 's1'],
        null,
        true,
      ),
      (
        'a repeated suggestion shows once',
        n('m', 10),
        ['s1', 's1', 's2', 's1'],
        null,
        true,
      ),
      ('every 2', n('m', 5), n('s', 5), 2, false),
      ('every 1', n('m', 3), n('s', 5), 1, true),
      ('every 0 counts as 1', n('m', 3), n('s', 2), 0, false),
      ('a negative every counts as 1', n('m', 2), n('s', 2), -4, false),
      ('exactly every items', n('m', 5), n('s', 2), null, false),
      ('one short of every', n('m', 4), n('s', 2), null, false),
    ];
    checkFixture(
      'home_feed/interleave.json',
      'The Home feed as shown: the main feed in order with one suggested '
          'item after every N main items; suggestions already in the main '
          'feed or repeated are dropped; leftover suggestions come after the '
          'main feed only once it has ended.',
      [
        for (final (name, main, suggested, every, ended) in cases)
          {
            'name': name,
            'main': main,
            'suggested': suggested,
            'every': every,
            'mainEnded': ended,
            'result': _mix(main, suggested, every: every, ended: ended),
          },
      ],
    );
  });

  group('SuggestedRef', () {
    test('reads the API items', () {
      final user = SuggestedRef.fromJson({
        'kind': 'user',
        'post': {'id': 'p1', 'body': 'Hi'},
      })!;
      expect(user.isTeam, isFalse);
      expect(user.key, 'user/p1');
      final team = SuggestedRef.fromJson({
        'kind': 'team',
        'teamId': 't1',
        'teamName': 'Flyers',
        'post': {'id': 'p2'},
      })!;
      expect(team.isTeam, isTrue);
      expect(team.key, 'team/t1/p2');
      expect(team.teamName, 'Flyers');
    });

    test('anything malformed is left out', () {
      for (final bad in <Object?>[
        null,
        'x',
        <String, Object?>{},
        {'kind': 'user'},
        {'kind': 'user', 'post': {}},
        {
          'kind': 'user',
          'post': {'id': ''},
        },
        {
          'kind': 'team',
          'post': {'id': 'p'},
        },
        {
          'kind': 'team',
          'teamId': '',
          'post': {'id': 'p'},
        },
        {
          'kind': 'other',
          'post': {'id': 'p'},
        },
      ]) {
        expect(SuggestedRef.fromJson(bad), isNull, reason: '$bad');
      }
    });
  });

  group('interleaveSuggested', () {
    test('does not change the lists it was given', () {
      final main = ['a', 'b'];
      final extra = ['s'];
      interleaveSuggested<String, String>(
        main,
        extra,
        mainKey: (m) => m,
        suggestedKey: (s) => s,
        mainEnded: true,
      );
      expect(main, ['a', 'b']);
      expect(extra, ['s']);
    });

    test('keys can differ between the two lists', () {
      final out = interleaveSuggested<int, String>(
        [1, 2],
        ['x2', 'x9'],
        mainKey: (m) => 'x$m',
        suggestedKey: (s) => s,
        mainEnded: true,
      );
      expect([for (final p in out) p.suggested], [false, false, true]);
    });
  });
}
