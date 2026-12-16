// Shared vectors for the first bracket round after pool play (BR1): the
// pairings packages/shared/test/tournament_pool_brackets_fixtures.test.ts
// checks against the TypeScript engine (tournament_engine.ts), plus the
// rules those pairings must keep, checked here on the app's engine.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/tournament_engine/generator.dart';

import 'fixture_file.dart';

const _formats = ['poolsSingleElim', 'poolsPlacement'];

List<String> _teams(int n) => [for (var i = 1; i <= n; i++) 't$i'];

Map<String, dynamic> _settings(String format, int pools) => {
  'format': format,
  'poolCount': pools,
  'gameMinutes': 40,
  'breakMinutes': 5,
  'fields': 4,
  'startsAt': '2026-07-10T17:00:00.000',
  'laterDays': ['2026-07-11T08:00:00.000', '2026-07-12T09:00:00.000'],
};

String _slot(Map<String, dynamic>? source, String? team) =>
    source == null ? team! : '${source['pool']}${source['rank']}';

/// First-round pairings and byes of the bracket scheduleFor builds.
Map<String, Object?> _bracket(List<String> teams, Map<String, dynamic> s) {
  final plan = scheduleFor(teams, TournamentSettings.fromMap(s));
  final games = [for (final g in plan.games) g.toMap()];
  final bracket = [
    for (final g in games)
      if (g['stage'] != 'pool') g,
  ];
  String side(Map<String, dynamic> g, String k) => _slot(
    (g['source$k'] as Map?)?.cast<String, dynamic>(),
    g['team$k'] as String?,
  );
  return {
    'firstRound': [
      for (final g in bracket)
        if (g['round'] == 1) '${side(g, 'A')} v ${side(g, 'B')}',
    ],
    'byes': [
      for (final g in bracket)
        if (g['round'] != 1)
          for (final k in ['A', 'B'])
            if (g['team$k'] != null ||
                (g['source$k'] as Map?)?['type'] == 'pool')
              side(g, k),
    ],
  };
}

final _cases = [
  for (final format in _formats)
    for (var n = 6; n <= 24; n++)
      for (var pools = 1; pools <= 4; pools++)
        if (pools <= n ~/ 2) {'format': format, 'teams': n, 'pools': pools},
];

void main() {
  test(
    'first-round pairings after pool play (tournament_engine/pool_brackets.json)',
    () {
      checkFixture(
        'tournament_engine/pool_brackets.json',
        'scheduleFor(t1..tN, settings) for poolsSingleElim and poolsPlacement: '
            'the first bracket round as "A1 v B4" (pool letter + finishing '
            'place; team ids when no pools) in game order, and the pool slots '
            'that wait for round 2 (byes).',
        [
          for (final c in _cases)
            {
              ...c,
              ..._bracket(
                _teams(c['teams']! as int),
                _settings(c['format']! as String, c['pools']! as int),
              ),
            },
        ],
      );
    },
  );

  group('no pool rematch in the first round', () {
    for (final c in _cases) {
      final n = c['teams']! as int;
      final pools = c['pools']! as int;
      final format = c['format']! as String;
      test('$format, $n teams in $pools pools', () {
        final out = _bracket(_teams(n), _settings(format, pools));
        final first = (out['firstRound']! as List).cast<String>();
        final byes = (out['byes']! as List).cast<String>();
        // Every team once: in a first-round game or waiting with a bye.
        final all = [for (final g in first) ...g.split(' v '), ...byes];
        expect(all.toSet().length, all.length);
        expect(all.length, n);
        // Byes go to the best finishers, never past a team that plays.
        int place(String s) => int.parse(s.substring(1));
        if (pools > 1 || format == 'poolsSingleElim') {
          final playing = [for (final g in first) ...g.split(' v ')];
          if (byes.isNotEmpty && playing.isNotEmpty) {
            final worstBye = byes.map(place).reduce((a, b) => a > b ? a : b);
            final bestPlaying = playing
                .map(place)
                .reduce((a, b) => a < b ? a : b);
            expect(worstBye, lessThanOrEqualTo(bestPlaying));
          }
          // Pool-mates only meet in round 1 when one pool has more than
          // half of the teams playing it (nothing can avoid that).
          if (pools > 1) {
            final byPool = <String, int>{};
            for (final t in playing) {
              byPool[t[0]] = (byPool[t[0]] ?? 0) + 1;
            }
            final avoidable = byPool.values.every(
              (k) => k * 2 <= playing.length,
            );
            final rematches = [
              for (final g in first)
                if (g.split(' v ')[0][0] == g.split(' v ')[1][0]) g,
            ];
            if (avoidable) {
              expect(rematches, isEmpty, reason: 'pool rematches');
            }
          }
        }
      });
    }
  });

  test('the cases from the bug report', () {
    List<String> first(int n, int pools) =>
        ((_bracket(
                  _teams(n),
                  _settings('poolsPlacement', pools),
                )['firstRound'])!
                as List)
            .cast<String>();
    expect(first(8, 2), ['A1 v B4', 'B2 v A3', 'B1 v A4', 'A2 v B3']);
    // 10 and 16 teams in 2 and 4 pools changed with FMT1 (owner decision
    // 2026-12-15; before: 10 gave B4 v A5, A4 v B5 and 16 a full bracket).
    expect(first(10, 2), ['A2 v B3', 'A3 v B2', 'A4 v B5', 'A5 v B4']);
    expect(first(12, 4), ['C2 v B3', 'B2 v C3', 'D2 v A3', 'A2 v D3']);
    expect(first(16, 4), [
      'A2 v D3',
      'B2 v C3',
      'C2 v B3',
      'D2 v A3',
      'A4 v D4',
      'B4 v C4',
    ]);
  });

  test('12 teams in 3 pools keeps the pairings it had', () {
    for (final format in _formats) {
      final out = _bracket(_teams(12), _settings(format, 3));
      expect((out['firstRound']! as List).toSet(), {
        'B2 v A4',
        'A2 v B4',
        'B3 v C3',
        'A3 v C4',
      });
      expect((out['byes']! as List).toSet(), {'A1', 'B1', 'C1', 'C2'});
    }
  });

  test(
    'a pool with most of the players keeps its rematch and nothing throws',
    () {
      // 7 teams in 2 pools: pool B has 3 of the 6 playing and a bye for A1.
      final out = _bracket(_teams(7), _settings('poolsPlacement', 2));
      expect(out['firstRound'], hasLength(3));
    },
  );
}
