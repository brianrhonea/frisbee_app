// What the live dashboards (the viewer's and the host's Manage) read across
// all of an event's divisions: the games being played, the next ones, the
// standings to show, and what needs the host. Derived from the page's view
// model (which keeps every division's games), through the pure selectors in
// domain/tournament_dashboard.dart. Game ids repeat across divisions, so a
// game always travels with its division.
import '../../../domain/models/group_tournament.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../../domain/tournament_engine/progress.dart';
import '../../../domain/tournament_engine/standings.dart';
import 'hosted_tournament_viewmodel.dart';

/// A game with the division it is in.
class DivGame {
  const DivGame(this.division, this.game);

  final TournamentDivision division;
  final GroupGame game;

  String get key => '${division.id}/${game.id}';
}

/// One host "Needs you" item on a score.
class HostScoreItem {
  const HostScoreItem({
    required this.kind,
    required this.entry,
    required this.minutesSinceEnd,
  });

  final LiveNeedsYouKind kind;
  final DivGame entry;

  /// For a missing score: minutes since the game's scheduled end (0 or more).
  final int minutesSinceEnd;
}

/// A division's standings in one pool.
class StandingsSnapshot {
  const StandingsSnapshot({
    required this.division,
    required this.pool,
    required this.multiplePools,
    required this.rows,
  });

  final TournamentDivision division;
  final String pool;
  final bool multiplePools;
  final List<Standing> rows;

  /// "Club Women · Pool A" (the pool only when the division has several).
  String get title =>
      multiplePools ? '${division.label} · Pool $pool' : division.label;
}

extension DashboardGames on HostedTournamentViewModel {
  /// The divisions the live views read: the selected one (the page's
  /// division picker switches it), as on the website.
  List<TournamentDivision> get scoped => [?division];

  /// Every game of every division, in division then game order.
  List<DivGame> get allGames => [
    for (final d in scoped)
      for (final g in gamesIn(d.id)) DivGame(d, g),
  ];

  /// Games being played now (a running score, from the game's start).
  List<DivGame> get liveNow => [
    for (final e in allGames)
      if (liveOfIn(e.division.id, e.game) != null) e,
  ];

  /// The next games to be played, soonest first: still scheduled, both
  /// teams known, not already being played; a game without a time after
  /// the timed ones. At most [limit].
  List<DivGame> upNext([int limit = 4]) {
    final rows = <DivGame>[];
    for (final d in scoped) {
      final games = gamesIn(d.id);
      for (final g in gamesToPlay(games)) {
        if (g.status != GameStatus.scheduled || !g.hasTeams) continue;
        if (liveOfIn(d.id, g) != null) continue;
        rows.add(DivGame(d, g));
      }
    }
    final indexed = [for (var i = 0; i < rows.length; i++) (i, rows[i])]
      ..sort((a, b) {
        final x = a.$2.game.startsAt;
        final y = b.$2.game.startsAt;
        if (x != null && y != null && x != y) return x.compareTo(y);
        if ((x == null) != (y == null)) return x == null ? 1 : -1;
        final o = a.$2.game.order.compareTo(b.$2.game.order);
        return o != 0 ? o : a.$1.compareTo(b.$1);
      });
    return [for (final (_, e) in indexed.take(limit)) e];
  }

  /// The pool to show: the viewer's team's, else the first division's
  /// first pool ([standingsPick]); null when no division has pools yet.
  StandingsSnapshot? get standingsSnapshot {
    final byId = {for (final d in scoped) d.id: d};
    final pick = standingsPick([
      for (final d in scoped)
        StandingsDivision(
          id: d.id,
          seeds: d.seeds,
          teamIds: [for (final t in d.teams) t.id],
          games: gamesIn(d.id),
        ),
    ], myTeamIds);
    final division = byId[pick.divisionId];
    final pool = pick.pool;
    if (division == null || pool == null) return null;
    final games = gamesIn(division.id);
    final pools = poolTeams(games);
    final teams = pools[pool];
    if (teams == null) return null;
    return StandingsSnapshot(
      division: division,
      pool: pool,
      multiplePools: pools.length > 1,
      rows: standings(teams, games.where((g) => g.poolId == pool)),
    );
  }

  /// The scheduled length of [d]'s games.
  int gameMinutesOf(TournamentDivision d) => d.settings.gameMinutes;

  /// Scores the host has to settle, across divisions: reports that differ
  /// from the running score, and games with no score 20 minutes after their
  /// scheduled end (needsYouLive, with each division's game length).
  List<HostScoreItem> get hostScoreItems {
    final now = this.now();
    final rows = <HostScoreItem>[];
    for (final d in scoped) {
      final games = gamesIn(d.id);
      final minutes = gameMinutesOf(d);
      for (final r in needsYouLive(games, now, gameMinutes: minutes)) {
        final g = games.firstWhere((x) => x.id == r.gameId);
        final end = g.startsAt?.add(Duration(minutes: minutes));
        rows.add(
          HostScoreItem(
            kind: r.kind,
            entry: DivGame(d, g),
            minutesSinceEnd: end == null
                ? 0
                : now.difference(end).inMinutes.clamp(0, 100000),
          ),
        );
      }
    }
    return rows;
  }

  /// Today's counts over every division (todayCounts, summed).
  TodayCounts get todayAll {
    final now = this.now();
    var total = 0, done = 0, live = 0, upcoming = 0;
    for (final d in scoped) {
      final c = todayCounts(gamesIn(d.id), now);
      total += c.total;
      done += c.final_;
      live += c.live;
      upcoming += c.upcoming;
    }
    return TodayCounts(
      total: total,
      final_: done,
      live: live,
      upcoming: upcoming,
    );
  }

  /// The games of [divisionId]'s round being played (the first unfinished
  /// game's round, within its stage); the last round once all are final.
  List<GroupGame> currentRoundGames(String divisionId) {
    final games = gamesIn(divisionId);
    final counted = [
      for (final g in games)
        if (!skippedGame(g, games)) g,
    ];
    if (counted.isEmpty) return const [];
    final indexed = [for (var i = 0; i < counted.length; i++) (i, counted[i])]
      ..sort((a, b) {
        final c = a.$2.order.compareTo(b.$2.order);
        return c != 0 ? c : a.$1.compareTo(b.$1);
      });
    final list = [for (final (_, g) in indexed) g];
    final current = list.where((g) => !g.isDone).firstOrNull ?? list.last;
    return [
      for (final g in list)
        if (g.stage == current.stage && g.round == current.round) g,
    ];
  }
}
