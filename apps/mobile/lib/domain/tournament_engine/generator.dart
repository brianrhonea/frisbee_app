import 'dart:math';

import '../models/group_tournament.dart';
import '../models/hosted_tournament.dart';
import 'standings.dart';

part 'season.dart';

/// A generated schedule: every game with a field and start time.
class SchedulePlan {
  const SchedulePlan({required this.games, required this.days});

  final List<GroupGame> games;

  /// Each day of play, in order.
  final List<ScheduleDay> days;

  /// When the last game should finish (including an if-needed final).
  DateTime get endsAt => days.last.endsAt;

  /// Minutes the plan runs past [idealEndsAt]; 0 if it fits or has none.
  int overrunMinutes(DateTime? idealEndsAt) => idealEndsAt == null
      ? 0
      : max(0, endsAt.difference(idealEndsAt).inMinutes);
}

/// One day of a [SchedulePlan].
class ScheduleDay {
  const ScheduleDay({
    required this.startsAt,
    required this.endsAt,
    required this.games,
  });

  final DateTime startsAt;

  /// When the day's last game should finish; [startsAt] if it has none.
  final DateTime endsAt;
  final int games;

  /// Minutes this day runs into [next]'s start; 0 if it doesn't.
  int overlapMinutes(DateTime? next) =>
      next == null ? 0 : max(0, endsAt.difference(next).inMinutes);
}

class ScheduleException implements Exception {
  const ScheduleException(this.message);
  final String message;

  @override
  String toString() => message;
}

/// Generates and schedules every game of [tournament] for its teams, in
/// their current order (which seeds pools and brackets).
SchedulePlan generateSchedule(GroupTournament tournament) =>
    scheduleFor([for (final t in tournament.teams) t.id], tournament.settings);

/// Generates and schedules every game for [teams] in seed order (seed 1
/// first) under [s]. Used for a group tournament's teams and for each
/// division of a hosted tournament.
SchedulePlan scheduleFor(List<String> teams, TournamentSettings s) {
  if (teams.length < 2) {
    throw const ScheduleException('A tournament needs at least two teams.');
  }
  final b = _Builder();
  switch (s.format) {
    case TournamentFormat.roundRobin:
      _pools(b, teams, 1);
    case TournamentFormat.poolsSingleElim:
      final pools = _pools(b, teams, s.poolCount.clamp(1, teams.length ~/ 2));
      _singleElim(b, _crossSeed(pools));
    case TournamentFormat.singleElim:
      _singleElim(b, [for (final t in teams) _Entrant.team(t)]);
    case TournamentFormat.doubleElim:
      _doubleElim(b, [for (final t in teams) _Entrant.team(t)]);
    case TournamentFormat.poolsPlacement:
      final count = s.poolCount.clamp(1, teams.length ~/ 2);
      if (_poolsPlacementFormat(b, teams, count)) break;
      _placement(
        b,
        count == 1
            ? [for (final t in teams) _Entrant.team(t)]
            : _crossSeed(_pools(b, teams, count)),
      );
  }
  return _schedule(b.games, s);
}

/// Snake-seeds [teams] into [count] pools (A gets seeds 1, 2n, 2n+1...)
/// and adds each pool's round robin. Returns pool id → teams by seed.
Map<String, List<String>> _pools(_Builder b, List<String> teams, int count) {
  final pools = {for (var i = 0; i < count; i++) poolName(i): <String>[]};
  final ids = pools.keys.toList();
  for (var i = 0; i < teams.length; i++) {
    final lap = i ~/ count;
    final at = i % count;
    pools[ids[lap.isEven ? at : count - 1 - at]]!.add(teams[i]);
  }
  final rounds = {for (final p in ids) p: roundRobin(pools[p]!)};
  final most = rounds.values.map((r) => r.length).fold(0, max);
  // Round by round across pools, so pools finish together.
  for (var r = 0; r < most; r++) {
    for (final p in ids) {
      if (r >= rounds[p]!.length) continue;
      for (final (a, c) in rounds[p]!.elementAt(r)) {
        b.add(
          stage: GameStage.pool,
          round: r + 1,
          label: count == 1 ? 'Round ${r + 1}' : 'Pool $p · Round ${r + 1}',
          poolId: p,
          a: _Entrant.team(a),
          c: _Entrant.team(c),
        );
      }
    }
  }
  return pools;
}

/// Every pairing of [teams], by round (circle method). With an odd count
/// one team sits out each round.
List<List<(T, T)>> roundRobin<T>(List<T> teams) {
  final list = <T?>[...teams, if (teams.length.isOdd) null];
  final n = list.length;
  if (n < 2) return const [];
  final rounds = <List<(T, T)>>[];
  for (var r = 0; r < n - 1; r++) {
    final round = <(T, T)>[];
    for (var i = 0; i < n ~/ 2; i++) {
      final a = list[i];
      final c = list[n - 1 - i];
      if (a != null && c != null) round.add((a, c));
    }
    rounds.add(round);
    // Keep the first fixed, rotate the rest.
    list.insert(1, list.removeLast());
  }
  return rounds;
}

/// Bracket seeds from pool finish: every pool's 1st, then every 2nd, and
/// so on. Pool-mates must not meet in the first round (a rematch of a pool
/// game), so this tries a snake (2nds in reverse pool order) and a straight
/// order (A, B, C... each rank) and keeps the one with fewer same-pool
/// first-round games, the snake on a tie; then swaps teams between games to clear any that are left, when it can. With two pools
/// the straight order gives A1 v B4, B2 v A3, B1 v A4, A2 v B3.
List<_Entrant> _crossSeed(Map<String, List<String>> pools) {
  final ids = pools.keys.toList();
  final deepest = pools.values.map((p) => p.length).fold(0, max);
  List<_Entrant> seeds(bool snake) => [
    for (var rank = 1; rank <= deepest; rank++)
      for (final p in snake && rank.isEven ? ids.reversed : ids)
        if (pools[p]!.length >= rank) _Entrant.source(PoolRank(p, rank)),
  ];
  final snake = seeds(true);
  final straight = seeds(false);
  final best = _clashes(straight) < _clashes(snake) ? straight : snake;
  return _separatePools(best);
}

PoolRank _pool(_Entrant e) => e.source! as PoolRank;

/// First-round games of a bracket of [seeds] as seed-index pairs (byes
/// left out).
List<(int, int)> _firstGames(int n) {
  final order = seedOrder(_bracketSize(n));
  return [
    for (var i = 0; i < order.length; i += 2)
      if (order[i] <= n && order[i + 1] <= n) (order[i] - 1, order[i + 1] - 1),
  ];
}

/// First-round games between two teams of one pool.
int _clashes(List<_Entrant> seeds) => [
  for (final (a, b) in _firstGames(seeds.length))
    if (_pool(seeds[a]).poolId == _pool(seeds[b]).poolId) 1,
].length;

/// Swaps teams between first-round games while that lowers the number of
/// same-pool games: a team of the same pool finish first, then one a place
/// either side, the nearest seed first. Byes stay put.
List<_Entrant> _separatePools(List<_Entrant> start) {
  final seeds = [...start];
  var now = _clashes(seeds);
  final playing = {
    for (final (a, b) in _firstGames(seeds.length)) ...[a, b],
  };
  while (now > 0) {
    var improved = false;
    for (final (a, b) in _firstGames(seeds.length)) {
      if (_pool(seeds[a]).poolId != _pool(seeds[b]).poolId) continue;
      for (final i in [b, a]) {
        int apart(int j) => (_pool(seeds[j]).rank - _pool(seeds[i]).rank).abs();
        final others =
            [
              for (final j in playing)
                if (j != a && j != b && apart(j) <= 1) j,
            ]..sort((x, y) {
              final byRank = apart(x) - apart(y);
              if (byRank != 0) return byRank;
              final byDistance = (x - i).abs() - (y - i).abs();
              return byDistance != 0 ? byDistance : x - y;
            });
        for (final j in others) {
          final t = seeds[i];
          seeds[i] = seeds[j];
          seeds[j] = t;
          final after = _clashes(seeds);
          if (after < now) {
            now = after;
            improved = true;
            break;
          }
          seeds[j] = seeds[i];
          seeds[i] = t;
        }
        if (improved) break;
      }
      if (improved) break;
    }
    if (!improved) break;
  }
  return seeds;
}

/// Bracket positions for [size] seeds (a power of two), in match order:
/// 1 v 8, 4 v 5, 2 v 7, 3 v 6 for 8.
List<int> seedOrder(int size) {
  var order = [1];
  while (order.length < size) {
    final n = order.length * 2;
    order = [
      for (final s in order) ...[s, n + 1 - s],
    ];
  }
  return order;
}

int _bracketSize(int n) {
  var p = 1;
  while (p < n) {
    p *= 2;
  }
  return p;
}

String _roundName(int matches, int round) => switch (matches) {
  1 => 'Final',
  2 => 'Semifinal',
  4 => 'Quarterfinal',
  _ => 'Round $round',
};

/// First-round entrants of a bracket of [entrants] in seed order; null is
/// a bye.
List<_Entrant?> _firstRound(List<_Entrant> entrants) {
  final size = _bracketSize(entrants.length);
  return [
    for (final seed in seedOrder(size))
      seed <= entrants.length ? entrants[seed - 1] : null,
  ];
}

/// Single elimination; byes go to the top seeds.
void _singleElim(_Builder b, List<_Entrant> entrants) {
  var current = _firstRound(entrants);
  var round = 1;
  while (current.length > 1) {
    final matches = current.length ~/ 2;
    current = [
      for (var i = 0; i < matches; i++)
        b
            .match(
              stage: GameStage.winners,
              round: round,
              label: _roundName(matches, round),
              a: current[2 * i],
              c: current[2 * i + 1],
            )
            .winner,
    ];
    round++;
  }
}

/// Suggested pool count for [teams] teams, after the usual club formats:
/// one round robin up to 6, pools of 4 or 5 above that (8 → 2, 12 → 3,
/// 16 → 4, 20 → 4).
int suggestedPools(int teams) => teams <= 6 ? 1 : max(2, (teams / 4.5).round());

/// Suggested format for [teams] teams: a round robin for small fields,
/// otherwise pools and a placement bracket.
TournamentFormat suggestedFormat(int teams) =>
    teams <= 5 ? TournamentFormat.roundRobin : TournamentFormat.poolsPlacement;

String ordinal(int n) {
  final teen = n % 100 >= 11 && n % 100 <= 13;
  final suffix = teen
      ? 'th'
      : switch (n % 10) {
          1 => 'st',
          2 => 'nd',
          3 => 'rd',
          _ => 'th',
        };
  return '$n$suffix';
}

/// A bracket for 1st place where every loser keeps playing in brackets
/// for the places below, so each team ends with one final place. Byes go
/// to the top seeds; when the field isn't a power of two the first round
/// is a crossover. Games are added round by round across all brackets.
void _placement(_Builder b, List<_Entrant> entrants) {
  final crossover = entrants.length < _bracketSize(entrants.length);
  // Each bracket: its slots in match order and the best place it decides.
  var level = [(_firstRound(entrants), 1)];
  var round = 1;
  while (level.isNotEmpty) {
    final next = <(List<_Entrant?>, int)>[];
    for (final (slots, place) in level) {
      if (slots.length < 2) continue;
      final matches = slots.length ~/ 2;
      final name = _roundName(matches, round);
      final label = place == 1
          ? (round == 1 && crossover ? 'Crossover' : name)
          : matches == 1
          ? '${ordinal(place)} place'
          : '${ordinal(place)}–${ordinal(place + slots.length - 1)} '
                '${name.toLowerCase()}';
      final stage = round == 1 && crossover
          ? GameStage.crossover
          : place == 1
          ? GameStage.winners
          : GameStage.placement;
      final results = [
        for (var i = 0; i < matches; i++)
          b.match(
            stage: stage,
            round: round,
            label: label,
            a: slots[2 * i],
            c: slots[2 * i + 1],
            place: matches == 1 ? place : null,
          ),
      ];
      if (matches == 1) continue;
      next
        ..add(([for (final r in results) r.winner], place))
        ..add(([for (final r in results) r.loser], place + matches));
    }
    level = next;
    round++;
  }
}

/// A bracket for [_playBrackets]: its slots in match order, the best place
/// it decides and the round it starts in.
typedef _Bracket = ({List<_Entrant?> slots, int place, int start});

/// Plays several brackets side by side, round by round (a game is always
/// listed after the games it waits for): each bracket's losers go on to a
/// bracket for the places below, as in [_placement], so every team ends
/// with one final place. A bracket starts in its own round: a crossover
/// bracket waits for the games that feed it.
void _playBrackets(_Builder b, List<_Bracket> brackets) {
  var pending = brackets;
  for (var round = 1; pending.isNotEmpty; round++) {
    final active = [
      for (final w in pending)
        if (w.start <= round) w,
    ];
    final next = <_Bracket>[];
    for (final (:slots, :place, start: _) in active) {
      if (slots.length < 2) continue;
      final matches = slots.length ~/ 2;
      final name = _roundName(matches, round);
      final label = place == 1
          ? name
          : matches == 1
          ? '${ordinal(place)} place'
          : '${ordinal(place)}–${ordinal(place + slots.length - 1)} '
                '${name.toLowerCase()}';
      final stage = place == 1 ? GameStage.winners : GameStage.placement;
      final results = [
        for (var i = 0; i < matches; i++)
          b.match(
            stage: stage,
            round: round,
            label: label,
            a: slots[2 * i],
            c: slots[2 * i + 1],
            place: matches == 1 ? place : null,
          ),
      ];
      if (matches == 1) continue;
      next
        ..add((
          slots: [for (final r in results) r.winner],
          place: place,
          start: round + 1,
        ))
        ..add((
          slots: [for (final r in results) r.loser],
          place: place + matches,
          start: round + 1,
        ));
    }
    pending = [
      for (final w in pending)
        if (w.start > round) w,
      ...next,
    ];
  }
}

_Entrant _poolRank(String pool, int rank) =>
    _Entrant.source(PoolRank(pool, rank));

/// Pool placement formats (FMT1) for the field sizes that have one: 6
/// teams in one pool, 10 in two, 16 in four. Anything else returns false
/// and plays the generic [_placement].
bool _poolsPlacementFormat(_Builder b, List<String> teams, int count) {
  _Match cross(_Entrant a, _Entrant c) => b.match(
    stage: GameStage.crossover,
    round: 1,
    label: 'Crossover',
    a: a,
    c: c,
  );
  if (teams.length == 6 && count == 1) {
    // One pool of 6; the top four play semifinals, a final and a 3rd place
    // game; 5th plays 6th.
    _pools(b, teams, 1);
    _playBrackets(b, [
      (
        slots: [
          _poolRank('A', 1),
          _poolRank('A', 4),
          _poolRank('A', 2),
          _poolRank('A', 3),
        ],
        place: 1,
        start: 1,
      ),
      (slots: [_poolRank('A', 5), _poolRank('A', 6)], place: 5, start: 1),
    ]);
    return true;
  }
  if (teams.length == 10 && count == 2) {
    // Two pools of 5. Four crossovers; only the pool winners wait, then
    // enter at the semifinals; the crossover losers play for 7th to 10th.
    _pools(b, teams, 2);
    final x = [
      cross(_poolRank('A', 2), _poolRank('B', 3)),
      cross(_poolRank('A', 3), _poolRank('B', 2)),
      cross(_poolRank('A', 4), _poolRank('B', 5)),
      cross(_poolRank('A', 5), _poolRank('B', 4)),
    ];
    final w = [for (final m in x) m.winner];
    final l = [for (final m in x) m.loser];
    _playBrackets(b, [
      // An 8-slot bracket: A1 and B1 are byes (seeds 1 and 2).
      (
        slots: [
          _poolRank('A', 1),
          null,
          w[1],
          w[2],
          _poolRank('B', 1),
          null,
          w[0],
          w[3],
        ],
        place: 1,
        start: 2,
      ),
      (slots: [l[0], l[3], l[1], l[2]], place: 7, start: 2),
    ]);
    return true;
  }
  if (teams.length == 16 && count == 4) {
    // Four pools of 4. Pool winners wait; 2nd v 3rd of another pool cross
    // over for the other four quarterfinal places; every team then plays
    // on for its place (4th places and crossover losers included).
    _pools(b, teams, 4);
    final ad = cross(_poolRank('A', 2), _poolRank('D', 3));
    final bc = cross(_poolRank('B', 2), _poolRank('C', 3));
    final cb = cross(_poolRank('C', 2), _poolRank('B', 3));
    final da = cross(_poolRank('D', 2), _poolRank('A', 3));
    // Each pool winner meets a crossover winner from two other pools: A1 v
    // the B2 v C3 winner, D1 v C2 v B3, B1 v A2 v D3, C1 v D2 v A3.
    _playBrackets(b, [
      (
        slots: [
          _poolRank('A', 1),
          bc.winner,
          _poolRank('D', 1),
          cb.winner,
          _poolRank('B', 1),
          ad.winner,
          _poolRank('C', 1),
          da.winner,
        ],
        place: 1,
        start: 2,
      ),
      (slots: [ad.loser, bc.loser, cb.loser, da.loser], place: 9, start: 2),
      (
        slots: [
          _poolRank('A', 4),
          _poolRank('D', 4),
          _poolRank('B', 4),
          _poolRank('C', 4),
        ],
        place: 13,
        start: 1,
      ),
    ]);
    return true;
  }
  return false;
}

/// Double elimination: a winners' bracket, a losers' bracket fed by its
/// losers, then a final between the two champions. If the losers'
/// bracket team wins it, a second final decides it.
void _doubleElim(_Builder b, List<_Entrant> entrants) {
  var winners = _firstRound(entrants);
  final droppedByRound = <List<_Entrant?>>[];
  var round = 1;
  while (winners.length > 1) {
    final matches = winners.length ~/ 2;
    final results = [
      for (var i = 0; i < matches; i++)
        b.match(
          stage: GameStage.winners,
          round: round,
          label: "Winners' ${_roundName(matches, round).toLowerCase()}",
          a: winners[2 * i],
          c: winners[2 * i + 1],
        ),
    ];
    winners = [for (final r in results) r.winner];
    droppedByRound.add([for (final r in results) r.loser]);
    round++;
  }
  final wbChampion = winners.single;

  var lbRound = 0;
  List<_Entrant?> lbMatches(List<_Entrant?> sideA, List<_Entrant?> sideB) {
    lbRound++;
    return [
      for (var i = 0; i < sideA.length; i++)
        b
            .match(
              stage: GameStage.losers,
              round: lbRound,
              label: "Losers' round $lbRound",
              a: sideA[i],
              c: sideB[i],
            )
            .winner,
    ];
  }

  // Losers of the first round play each other, then each later round's
  // losers drop in to face the survivors (reversed every other round to
  // avoid rematches), with a round among the survivors in between.
  var losers = droppedByRound.first;
  if (losers.length > 1) {
    losers = lbMatches(
      [for (var i = 0; i < losers.length; i += 2) losers[i]],
      [for (var i = 1; i < losers.length; i += 2) losers[i]],
    );
  }
  for (var r = 1; r < droppedByRound.length; r++) {
    final drop = droppedByRound[r];
    losers = lbMatches(losers, r.isOdd ? drop.reversed.toList() : drop);
    if (losers.length > 1) {
      losers = lbMatches(
        [for (var i = 0; i < losers.length; i += 2) losers[i]],
        [for (var i = 1; i < losers.length; i += 2) losers[i]],
      );
    }
  }
  final lbChampion = losers.single;

  final finalRound = droppedByRound.length + 1;
  final grand = b.match(
    stage: GameStage.grandFinal,
    round: finalRound,
    label: 'Final',
    a: wbChampion,
    c: lbChampion,
  );
  final grandId = grand.gameId;
  if (grandId == null) return;
  // Played only if the losers' bracket champion (team B) wins the final:
  // then both teams have one loss.
  b.add(
    stage: GameStage.reset,
    round: finalRound + 1,
    label: 'Final (if needed)',
    a: _Entrant.source(LoserOf(grandId)),
    c: _Entrant.source(WinnerOf(grandId)),
    ifNeeded: true,
  );
}

/// A known team or a team decided by an earlier result.
class _Entrant {
  const _Entrant.team(String this.team) : source = null;
  const _Entrant.source(SlotSource this.source) : team = null;

  final String? team;
  final SlotSource? source;
}

class _Match {
  const _Match({this.winner, this.loser, this.gameId});

  final _Entrant? winner;
  final _Entrant? loser;

  /// Null when a bye decided it without a game.
  final String? gameId;
}

class _Builder {
  final games = <GroupGame>[];

  String _nextId() => 'g${(games.length + 1).toString().padLeft(3, '0')}';

  /// A game between [a] and [c], or a bye if either is missing.
  _Match match({
    required GameStage stage,
    required int round,
    required String label,
    required _Entrant? a,
    required _Entrant? c,
    int? place,
  }) {
    if (a == null || c == null) return _Match(winner: a ?? c);
    final id = add(
      stage: stage,
      round: round,
      label: label,
      a: a,
      c: c,
      place: place,
    );
    return _Match(
      winner: _Entrant.source(WinnerOf(id)),
      loser: _Entrant.source(LoserOf(id)),
      gameId: id,
    );
  }

  String add({
    required GameStage stage,
    required int round,
    required String label,
    required _Entrant a,
    required _Entrant c,
    String? poolId,
    bool ifNeeded = false,
    int? place,
  }) {
    final id = _nextId();
    games.add(
      GroupGame(
        id: id,
        order: games.length,
        stage: stage,
        round: round,
        label: label,
        poolId: poolId,
        teamA: a.team,
        teamB: c.team,
        sourceA: a.source,
        sourceB: c.source,
        ifNeeded: ifNeeded,
        place: place,
      ),
    );
    return id;
  }
}

/// Games each game must wait for: the games its teams come from, and for
/// pool-rank seeds every game of that pool.
Map<String, Set<String>> _dependencies(List<GroupGame> games) {
  final byPool = <String, Set<String>>{};
  for (final g in games) {
    if (g.stage == GameStage.pool) {
      byPool.putIfAbsent(g.poolId ?? '', () => {}).add(g.id);
    }
  }
  Set<String> from(SlotSource? s) => switch (s) {
    WinnerOf(:final gameId) || LoserOf(:final gameId) => {gameId},
    PoolRank(:final poolId) => byPool[poolId] ?? const {},
    null => const {},
  };
  return {
    for (final g in games) g.id: {...from(g.sourceA), ...from(g.sourceB)},
  };
}

/// How many of [total] games each of [days] days gets: as even as
/// possible, earlier days taking the extra ones.
List<int> gamesPerDay(int total, int days) => [
  for (var d = 0; d < days; d++) total ~/ days + (d < total % days ? 1 : 0),
];

/// Splits the games evenly over the days (in order, so a game never
/// lands on a day before the games it waits for), then puts each day's
/// games into time slots from that day's start, [TournamentSettings.fields]
/// at a time, once the games they wait for are over and no team plays
/// twice in a slot.
SchedulePlan _schedule(List<GroupGame> games, TournamentSettings s) {
  final fields = max(1, s.fields);
  final slotLength = Duration(minutes: s.gameMinutes + s.breakMinutes);
  final deps = _dependencies(games);
  final starts = s.days;
  final quotas = gamesPerDay(games.length, starts.length);
  final scheduled = <GroupGame>[];
  final days = <ScheduleDay>[];
  final earlier = <String>{};
  var next = 0;
  for (var d = 0; d < starts.length; d++) {
    final pending = games.sublist(next, next + quotas[d]);
    next += quotas[d];
    final slotOf = <String, int>{};
    var slot = 0;
    var last = -1;
    while (pending.isNotEmpty) {
      final busy = <String>{};
      var used = 0;
      for (final g in [...pending]) {
        if (used == fields) break;
        final ready = deps[g.id]!.every(
          (dep) => earlier.contains(dep) || (slotOf[dep] ?? slot) < slot,
        );
        final teams = [?g.teamA, ?g.teamB];
        if (!ready || teams.any(busy.contains)) continue;
        busy.addAll(teams);
        slotOf[g.id] = slot;
        pending.remove(g);
        used++;
        last = slot;
        scheduled.add(
          g.copyWith(
            order: scheduled.length,
            field: used,
            startsAt: starts[d].add(slotLength * slot),
          ),
        );
      }
      slot++;
      if (slot > games.length * 2 + 2) {
        throw const ScheduleException("These games can't be scheduled.");
      }
    }
    earlier.addAll(slotOf.keys);
    days.add(
      ScheduleDay(
        startsAt: starts[d],
        endsAt: last < 0
            ? starts[d]
            : starts[d].add(
                slotLength * last + Duration(minutes: s.gameMinutes),
              ),
        games: quotas[d],
      ),
    );
  }
  return SchedulePlan(games: scheduled, days: days);
}
