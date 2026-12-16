// FMT1: the pool and bracket formats for 6, 8, 10, 12 and 16 teams (owner
// decisions 2026-12-15, docs/specifications/tournament-formats-research.md).
// The same cases as packages/shared/test/tournament_formats_fmt1.test.ts, on
// the app's engine, the reference. packages/shared/fixtures/tournament_engine/
// format_baseline.json was written from the engine at 9a55c187, before the
// change: 8 and 12 teams must still match it row for row.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/tournament_engine/generator.dart';
import 'package:frisbee_app/domain/tournament_engine/progress.dart';

const _six = [
  'g016 r1 winners Semifinal p-: A1 v A4',
  'g017 r1 winners Semifinal p-: A2 v A3',
  'g018 r1 placement 5th place p5: A5 v A6',
  'g019 r2 winners Final p1: wg016 v wg017',
  'g020 r2 placement 3rd place p3: lg016 v lg017',
];
const _ten = [
  'g021 r1 crossover Crossover p-: A2 v B3',
  'g022 r1 crossover Crossover p-: A3 v B2',
  'g023 r1 crossover Crossover p-: A4 v B5',
  'g024 r1 crossover Crossover p-: A5 v B4',
  'g025 r2 winners Quarterfinal p-: wg022 v wg023',
  'g026 r2 winners Quarterfinal p-: wg021 v wg024',
  'g027 r2 placement 7th–10th semifinal p-: lg021 v lg024',
  'g028 r2 placement 7th–10th semifinal p-: lg022 v lg023',
  'g029 r3 winners Semifinal p-: A1 v wg025',
  'g030 r3 winners Semifinal p-: B1 v wg026',
  'g031 r3 placement 7th place p7: wg027 v wg028',
  'g032 r3 placement 9th place p9: lg027 v lg028',
  'g033 r4 winners Final p1: wg029 v wg030',
  'g034 r4 placement 3rd place p3: lg029 v lg030',
  'g035 r4 placement 5th place p5: lg025 v lg026',
];
const _sixteen = [
  'g025 r1 crossover Crossover p-: A2 v D3',
  'g026 r1 crossover Crossover p-: B2 v C3',
  'g027 r1 crossover Crossover p-: C2 v B3',
  'g028 r1 crossover Crossover p-: D2 v A3',
  'g029 r1 placement 13th–16th semifinal p-: A4 v D4',
  'g030 r1 placement 13th–16th semifinal p-: B4 v C4',
  'g031 r2 winners Quarterfinal p-: A1 v wg026',
  'g032 r2 winners Quarterfinal p-: D1 v wg027',
  'g033 r2 winners Quarterfinal p-: B1 v wg025',
  'g034 r2 winners Quarterfinal p-: C1 v wg028',
  'g035 r2 placement 9th–12th semifinal p-: lg025 v lg026',
  'g036 r2 placement 9th–12th semifinal p-: lg027 v lg028',
  'g037 r2 placement 13th place p13: wg029 v wg030',
  'g038 r2 placement 15th place p15: lg029 v lg030',
  'g039 r3 winners Semifinal p-: wg031 v wg032',
  'g040 r3 winners Semifinal p-: wg033 v wg034',
  'g041 r3 placement 5th–8th semifinal p-: lg031 v lg032',
  'g042 r3 placement 5th–8th semifinal p-: lg033 v lg034',
  'g043 r3 placement 9th place p9: wg035 v wg036',
  'g044 r3 placement 11th place p11: lg035 v lg036',
  'g045 r4 winners Final p1: wg039 v wg040',
  'g046 r4 placement 3rd place p3: lg039 v lg040',
  'g047 r4 placement 5th place p5: wg041 v wg042',
  'g048 r4 placement 7th place p7: lg041 v lg042',
];

List<String> _teams(int n) => [for (var i = 1; i <= n; i++) 't$i'];

SchedulePlan _plan(int n, int pools, {int days = 3, int fields = 4}) =>
    scheduleFor(
      _teams(n),
      TournamentSettings(
        startsAt: DateTime(2026, 7, 10, 17),
        format: TournamentFormat.poolsPlacement,
        poolCount: pools,
        gameMinutes: 40,
        breakMinutes: 5,
        fields: fields,
        laterDays: [
          DateTime(2026, 7, 11, 8),
          DateTime(2026, 7, 12, 9),
        ].take(days - 1).toList(),
      ),
    );

List<GroupGame> _games(int n, int pools) => _plan(n, pools).games;
List<GroupGame> _bracket(int n, int pools) => [
  for (final g in _games(n, pools))
    if (g.stage != GameStage.pool) g,
];

String _side(String? team, SlotSource? s) =>
    team ??
    switch (s) {
      null => '-',
      PoolRank(:final poolId, :final rank) => '$poolId$rank',
      WinnerOf(:final gameId) => 'w$gameId',
      LoserOf(:final gameId) => 'l$gameId',
    };

String _line(GroupGame g) =>
    '${g.id} r${g.round} ${g.stage.name} ${g.label} p${g.place ?? '-'}: '
    '${_side(g.teamA, g.sourceA)} v ${_side(g.teamB, g.sourceB)}';

List<Object?> _row(GroupGame g) => [
  g.id,
  g.order,
  g.stage.name,
  g.round,
  g.label,
  g.poolId,
  g.field,
  g.startsAt?.toIso8601String(),
  g.teamA,
  g.teamB,
  g.sourceA?.toMap(),
  g.sourceB?.toMap(),
  g.ifNeeded,
  g.place,
];

Map<String, Set<String>> _poolTeams(List<GroupGame> gs) {
  final pools = <String, Set<String>>{};
  for (final g in gs.where((g) => g.stage == GameStage.pool)) {
    pools.putIfAbsent(g.poolId!, () => {}).addAll([g.teamA!, g.teamB!]);
  }
  return pools;
}

/// Plays every game, the lower seed number winning.
List<GroupGame> _playOut(List<GroupGame> games) {
  var list = [...games];
  List<GroupGame> apply(List<GroupGame> l, List<SlotFill> fills) => [
    for (final g in l)
      if (fills.where((f) => f.gameId == g.id).firstOrNull case final f?)
        g.copyWith(
          teamA: f.teamA == null ? null : () => f.teamA,
          teamB: f.teamB == null ? null : () => f.teamB,
        )
      else
        g,
  ];
  int n(String t) => int.parse(t.substring(1));
  for (var guard = 0; guard < 1000; guard++) {
    list = apply(list, bracketSeeds(list));
    final next = gamesToPlay(list).where((g) => g.hasTeams).firstOrNull;
    if (next == null) break;
    final aWins = n(next.teamA!) < n(next.teamB!);
    final done = next.copyWith(
      status: GameStatus.done,
      scoreA: () => aWins ? 15 : 10,
      scoreB: () => aWins ? 10 : 15,
    );
    list = [for (final g in list) g.id == done.id ? done : g];
    list = apply(list, fillsAfter(done, list));
  }
  return list;
}

List<dynamic> _baseline() =>
    (jsonDecode(
              File(
                '../../packages/shared/fixtures/tournament_engine/format_baseline.json',
              ).readAsStringSync(),
            )
            as Map)['cases']
        as List;

List<GroupGame> _legacy(int n, int pools) {
  final c = _baseline().firstWhere(
    (c) =>
        c['format'] == 'poolsPlacement' &&
        c['teams'] == n &&
        c['pools'] == pools,
  );
  return [
    for (final r in c['rows'] as List)
      () {
        final x = jsonDecode(r as String) as List;
        return GroupGame(
          id: x[0] as String,
          order: x[1] as int,
          stage: GameStage.values.byName(x[2] as String),
          round: x[3] as int,
          label: x[4] as String,
          poolId: x[5] as String?,
          field: x[6] as int,
          teamA: x[8] as String?,
          teamB: x[9] as String?,
          sourceA: SlotSource.fromMap(x[10]),
          sourceB: SlotSource.fromMap(x[11]),
          ifNeeded: x[12] as bool,
          place: x[13] as int?,
        );
      }(),
  ];
}

class _Case {
  const _Case(this.n, this.pools, this.sizes, this.total);
  final int n;
  final int pools;
  final List<int> sizes;
  final int total;
}

const _cases = [
  _Case(6, 1, [6], 20),
  _Case(8, 2, [4, 4], 0),
  _Case(10, 2, [5, 5], 35),
  _Case(12, 3, [4, 4, 4], 0),
  _Case(16, 4, [4, 4, 4, 4], 48),
];

bool _isPool(String s) => RegExp(r'^[A-D]\d$').hasMatch(s);

List<String> _entering(int n, int pools, int round) => [
  for (final g in _bracket(n, pools))
    if (g.round == round) ...[
      _side(g.teamA, g.sourceA),
      _side(g.teamB, g.sourceB),
    ],
].where(_isPool).toList()..sort();

void main() {
  test('the suggestion for each field size', () {
    expect([6, 8, 10, 12, 16].map(suggestedPools), [1, 2, 2, 3, 4]);
    for (final n in [6, 8, 10, 12, 16]) {
      expect(suggestedFormat(n), TournamentFormat.poolsPlacement);
    }
  });

  for (final c in _cases) {
    final n = c.n;
    group('$n teams', () {
      test('$n teams: pool count and sizes', () {
        final pools = _poolTeams(_games(n, c.pools));
        expect(pools.keys.toList(), [
          for (var i = 0; i < c.pools; i++) String.fromCharCode(65 + i),
        ]);
        expect([for (final p in pools.values) p.length], c.sizes);
      });

      test('$n teams: every team plays the right number of pool games', () {
        final gs = _games(n, c.pools);
        final pools = _poolTeams(gs);
        for (final t in _teams(n)) {
          final size = pools.values.firstWhere((p) => p.contains(t)).length;
          final played = gs
              .where(
                (g) =>
                    g.stage == GameStage.pool && (g.teamA == t || g.teamB == t),
              )
              .length;
          expect(played, size - 1, reason: t);
        }
      });

      test('$n teams: no same-pool game in the first bracket round', () {
        final bracket = _bracket(n, c.pools);
        final first = bracket
            .map((g) => g.round)
            .reduce((a, b) => a < b ? a : b);
        for (final g in bracket.where(
          (g) =>
              g.round == first &&
              g.sourceA is PoolRank &&
              g.sourceB is PoolRank,
        )) {
          if (c.pools > 1) {
            expect(
              (g.sourceA! as PoolRank).poolId,
              isNot((g.sourceB! as PoolRank).poolId),
              reason: _line(g),
            );
          }
        }
      });

      test('$n teams: every final place 1 to $n is decided once', () {
        final seeds = _teams(n);
        final played = _playOut(_games(n, c.pools));
        expect(gamesToPlay(played), isEmpty);
        expect(championOf(TournamentFormat.poolsPlacement, played), 't1');
        final places = placementsOf(
          TournamentFormat.poolsPlacement,
          seeds,
          played,
        );
        expect([...places]..sort(), [...seeds]..sort());
        expect(places.take(2).toList(), ['t1', 't2']);
        if (n == 6) expect(places, seeds);
        final decided = [
          for (final g in _games(n, c.pools))
            if (g.place != null) ...[g.place!, g.place! + 1],
        ]..sort();
        if (c.total > 0) {
          expect(decided, [for (var i = 1; i <= n; i++) i]);
        } else {
          expect(decided.toSet().length, decided.length);
        }
      });

      test('$n teams: generation is deterministic', () {
        expect(
          _games(n, c.pools).map(_row).toList(),
          _games(n, c.pools).map(_row).toList(),
        );
      });

      test('$n teams: schedules on 1, 2 and 3 days and on 1 and 4 fields', () {
        for (final days in [1, 2, 3]) {
          for (final fields in [1, 4]) {
            final p = _plan(n, c.pools, days: days, fields: fields);
            expect(p.games, hasLength(_games(n, c.pools).length));
            expect(p.days, hasLength(days));
            final byId = {for (final g in p.games) g.id: g};
            for (final g in p.games) {
              for (final s in [g.sourceA, g.sourceB]) {
                final from = switch (s) {
                  WinnerOf(:final gameId) || LoserOf(:final gameId) => gameId,
                  _ => null,
                };
                if (from == null) continue;
                expect(
                  g.startsAt!.isAfter(byId[from]!.startsAt!),
                  isTrue,
                  reason: '${g.id} after $from',
                );
              }
            }
          }
        }
      });
    });
  }

  group('6 teams: one pool of 6, then the top four play off', () {
    test('6 teams: bracket slots come from pool places', () {
      expect(_bracket(6, 1).map(_line).toList(), _six);
    });
    test('6 teams: nobody has a bye', () {
      expect(_entering(6, 1, 1), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
    });
    test('6 teams: 20 games', () => expect(_games(6, 1), hasLength(20)));
  });

  group(
    '10 teams: two pools of 5, four crossovers, only pool winners wait',
    () {
      test('10 teams: crossovers and bracket slots come from pool places', () {
        expect(_bracket(10, 2).map(_line).toList(), _ten);
      });
      test(
        '10 teams: only A1 and B1 have byes (they enter at the semifinals)',
        () {
          expect(_entering(10, 2, 1), [
            'A2', 'A3', 'A4', 'A5', 'B2', 'B3', 'B4', 'B5', //
          ]);
          expect(_entering(10, 2, 2), isEmpty);
          expect(_entering(10, 2, 3), ['A1', 'B1']);
        },
      );
      test('10 teams: 35 games', () => expect(_games(10, 2), hasLength(35)));
    },
  );

  group('16 teams: four pools of 4, crossovers, a quarterfinal of 8', () {
    test('16 teams: crossovers and bracket slots come from pool places', () {
      expect(_bracket(16, 4).map(_line).toList(), _sixteen);
    });
    test(
      '16 teams: only the pool winners wait; 4th places play in round 1',
      () {
        expect(_entering(16, 4, 1), [
          'A2',
          'A3',
          'A4',
          'B2',
          'B3',
          'B4',
          'C2',
          'C3',
          'C4',
          'D2',
          'D3',
          'D4', //
        ]);
        expect(_entering(16, 4, 2), ['A1', 'B1', 'C1', 'D1']);
      },
    );
    test(
      '16 teams: no pool winner meets a crossover that has a team of its own pool',
      () {
        final bracket = _bracket(16, 4);
        final byId = {for (final g in bracket) g.id: g};
        for (final g in bracket.where(
          (g) => g.stage == GameStage.winners && g.round == 2,
        )) {
          final own = (g.sourceA! as PoolRank).poolId;
          final cross = byId[(g.sourceB! as WinnerOf).gameId]!;
          expect(
            [
              (cross.sourceA! as PoolRank).poolId,
              (cross.sourceB! as PoolRank).poolId,
            ],
            isNot(contains(own)),
            reason: _line(g),
          );
        }
      },
    );
    test(
      '16 teams: crossover losers and 4th places never play a pool-mate',
      () {
        final bracket = _bracket(16, 4);
        for (final g in bracket.where((g) => g.place != null && g.round == 1)) {
          expect(
            (g.sourceA! as PoolRank).poolId,
            isNot((g.sourceB! as PoolRank).poolId),
          );
        }
        final byId = {for (final g in bracket) g.id: g};
        for (final g in bracket.where((g) => g.label == '9th–12th semifinal')) {
          List<String> pools(String id) => [
            (byId[id]!.sourceA! as PoolRank).poolId,
            (byId[id]!.sourceB! as PoolRank).poolId,
          ];
          final a = pools((g.sourceA! as LoserOf).gameId);
          final b = pools((g.sourceB! as LoserOf).gameId);
          expect(a.where(b.contains), isEmpty);
        }
      },
    );
    test('16 teams: 48 games', () => expect(_games(16, 4), hasLength(48)));
  });

  group('8 and 12 teams are what they were', () {
    List<Object?> baselineRows(int n, int pools) => [
      for (final r
          in _baseline().firstWhere(
                (c) =>
                    c['format'] == 'poolsPlacement' &&
                    c['teams'] == n &&
                    c['pools'] == pools,
              )['rows']
              as List)
        jsonDecode(r as String),
    ];
    List<Object?> rowsNow(int n, int pools) => [
      for (final g in _games(n, pools)) jsonDecode(jsonEncode(_row(g))),
    ];
    test('8 teams: identical to the baseline', () {
      expect(rowsNow(8, 2), baselineRows(8, 2));
    });
    test('12 teams: identical to the baseline', () {
      expect(rowsNow(12, 3), baselineRows(12, 3));
    });
  });

  group('an event generated before the change keeps playing as it was', () {
    for (final (n, pools) in [(10, 2), (16, 4)]) {
      test(
        '$n teams (old format): an already-seeded slot is never overwritten',
        () {
          var list = _legacy(n, pools);
          final slot = list.firstWhere(
            (g) =>
                g.stage != GameStage.pool &&
                (g.sourceA is PoolRank || g.sourceB is PoolRank),
          );
          list = [
            for (final g in list)
              if (g.id == slot.id)
                g.copyWith(
                  teamA: slot.sourceA is PoolRank ? () => 't99' : null,
                  teamB: slot.sourceB is PoolRank ? () => 't99' : null,
                )
              else
                g,
          ];
          int num(String t) => int.parse(t.substring(1));
          list = [
            for (final g in list)
              if (g.stage == GameStage.pool)
                g.copyWith(
                  status: GameStatus.done,
                  scoreA: () => num(g.teamA!) < num(g.teamB!) ? 15 : 10,
                  scoreB: () => num(g.teamA!) < num(g.teamB!) ? 10 : 15,
                )
              else
                g,
          ];
          for (final f in bracketSeeds(
            list,
          ).where((f) => f.gameId == slot.id)) {
            final was = list.firstWhere((g) => g.id == slot.id);
            if (was.teamA != null) expect(f.teamA, isNull);
            if (was.teamB != null) expect(f.teamB, isNull);
          }
        },
      );
      test('$n teams (old format): plays out to a place for everyone', () {
        final seeds = _teams(n);
        final played = _playOut(_legacy(n, pools));
        expect(gamesToPlay(played), isEmpty);
        expect(
          placementsOf(TournamentFormat.poolsPlacement, seeds, played),
          seeds,
        );
      });
    }
  });
}
