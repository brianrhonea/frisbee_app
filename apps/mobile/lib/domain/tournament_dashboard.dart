// Tournament dashboards: the pure selectors the event page's header action
// and the viewer and host dashboards read. Dart port of
// packages/shared/src/tournament_dashboard.ts, tested on the same vectors
// (packages/shared/fixtures/tournament_dashboard/*.json) so the app and the
// website agree. No I/O, no clock (pass `now`), no fee fields (payments
// aren't in the beta).
import 'models/group_tournament.dart';
import 'models/hosted_tournament.dart';
import 'models/team.dart';
import 'models/tournament_live_gate.dart';
import 'tournament_engine/progress.dart';
import 'tournament_engine/standings.dart';

// ---- Inputs ------------------------------------------------------------------

/// A division as the dashboard reads it.
class DashDivision implements FitDivision {
  const DashDivision({
    required this.id,
    required this.division,
    required this.level,
    this.maxTeams,
    this.minRoster,
  });

  factory DashDivision.of(TournamentDivision d) => DashDivision(
    id: d.id,
    division: d.division,
    level: d.level,
    maxTeams: d.maxTeams,
    minRoster: d.minRoster,
  );

  final String id;
  @override
  final Division division;
  @override
  final CompetitionLevel level;
  final int? maxTeams;
  final int? minRoster;

  /// "Club Mixed" (divisionLabel).
  String get label => '${level.label} ${division.label}';

  int get effectiveMinRoster =>
      minRoster ?? TournamentDivision.defaultMinRoster;
}

/// A team the viewer manages, for entry fit.
class DashTeam {
  const DashTeam({
    required this.id,
    required this.name,
    this.division,
    this.level,
  });

  factory DashTeam.of(Team t) =>
      DashTeam(id: t.id, name: t.name, division: t.division, level: t.level);

  final String id;
  final String name;
  final Division? division;
  final CompetitionLevel? level;

  FitTeam get fit => (name: name, division: division, level: level);
}

/// An entry as the dashboard reads it.
class DashEntry {
  const DashEntry({
    required this.teamId,
    required this.teamName,
    required this.divisionId,
    required this.status,
    this.captainIds = const [],
    this.replyBy,
    this.roster = const [],
    this.rosterSetAt,
    this.updatedAt,
  });

  factory DashEntry.of(TournamentEntry e) => DashEntry(
    teamId: e.teamId,
    teamName: e.teamName,
    divisionId: e.divisionId,
    status: e.status,
    captainIds: e.captainIds,
    replyBy: e.replyBy,
    roster: e.roster,
    rosterSetAt: e.rosterSetAt,
    updatedAt: e.updatedAt,
  );

  final String teamId;
  final String teamName;
  final String divisionId;
  final EntryStatus status;
  final List<String> captainIds;

  /// An invite's answer-by time.
  final DateTime? replyBy;
  final List<String> roster;
  final DateTime? rosterSetAt;
  final DateTime? updatedAt;
}

// ---- primaryAction -----------------------------------------------------------

/// The options besides the primary one that are open to the viewer, in
/// precedence order.
enum OtherAction { apply, reserve, signUp }

enum NoneReason {
  closed,
  inviteOnly,
  entered,
  signedUp,
  inviteExpired,
  noDivisions,
  draft,
  nothingToDo,
}

/// The one action under the event info, on every tab.
sealed class PrimaryAction {
  const PrimaryAction({this.others = const []});

  /// The other open options, in the same order (the secondary button).
  final List<OtherAction> others;
}

/// Signed out, registration open: log in to apply.
class PrimaryLogIn extends PrimaryAction {
  const PrimaryLogIn();
}

/// One of the viewer's teams has an open invite.
class PrimaryRespond extends PrimaryAction {
  const PrimaryRespond({
    required this.teamId,
    required this.teamName,
    this.replyBy,
    super.others,
  });
  final String teamId;
  final String teamName;
  final DateTime? replyBy;
}

/// Apply with a team: [teamIds] are the viewer's teams that fit a division.
class PrimaryApply extends PrimaryAction {
  const PrimaryApply({required this.teamIds, super.others});
  final List<String> teamIds;
}

/// Teams to enter, none fits: greyed, with [reasons].
class PrimaryNotEligible extends PrimaryAction {
  const PrimaryNotEligible({required this.reasons, super.others});
  final List<String> reasons;
}

/// Reserve a team spot (a mixed event).
class PrimaryReserve extends PrimaryAction {
  const PrimaryReserve({super.others});
}

/// Sign up to play (an event that takes players).
class PrimarySignUp extends PrimaryAction {
  const PrimarySignUp({super.others});
}

/// Nothing to do; [reason] says why.
class PrimaryNone extends PrimaryAction {
  const PrimaryNone(this.reason, {super.others});
  final NoneReason reason;
}

const _activeStatuses = {
  EntryStatus.applied,
  EntryStatus.accepted,
  EntryStatus.waitlisted,
};

/// The reasons teams can't register, one per line; with several teams each
/// leads with its team's name (notEligibleReasonsOf).
List<String> notEligibleReasonsOf(
  List<DashTeam> teams,
  List<FitDivision> divisions,
  HostedKind kind,
) => [
  for (final m in teams)
    if (eventFitProblem(m.fit, divisions, kind) case final r?)
      teams.length > 1 ? '${m.name}: $r' : r,
];

/// The one action under the event info, on every tab, for a viewer or an
/// organizer (an organizer gets what any viewer in their position would:
/// nothing here reads manager). Precedence (first that applies):
///  1. signed out: log in when open, else none.
///  2. respond: one of the viewer's teams has an invite while registration
///     is open (an expired invite: none/inviteExpired).
///  3. one of the viewer's teams is entered: none/entered; a player signup
///     already made: none/signedUp.
///  4. apply (a team to enter that fits a division) or notEligible (teams
///     to enter, none fits), in an event that takes teams.
///  5. sign up, then reserve.
///  6. none.
PrimaryAction primaryAction({
  required HostedTournament tournament,
  required List<FitDivision> divisions,
  required bool signedIn,
  required List<DashTeam> myAdminTeams,
  Iterable<String>? myTeamIds,
  required List<DashEntry> entries,
  required SignupStatus? signup,
  required DateTime now,
}) {
  final t = tournament;
  final entryTeams = t.takesTeams;
  final players = t.takesPlayers;
  final mixed = t.mixedEntry;
  final registration = t.status == HostedStatus.registration;
  final open =
      registration &&
      t.visibility == TournamentVisibility.public &&
      divisions.isNotEmpty;

  final myIds = {...(myTeamIds ?? myAdminTeams.map((m) => m.id))};
  final adminIds = {for (final m in myAdminTeams) m.id};
  final myEntries = entries.where((e) => adminIds.contains(e.teamId));
  final teamsToEnter = [
    for (final m in myAdminTeams)
      if (!entries.any(
        (e) => e.teamId == m.id && e.status != EntryStatus.withdrawn,
      ))
        m,
  ];
  final myActiveEntry = entries
      .where(
        (e) => myIds.contains(e.teamId) && _activeStatuses.contains(e.status),
      )
      .firstOrNull;
  final signupIn = signup != null && signup != SignupStatus.withdrawn;

  final canApply =
      entryTeams && open && teamsToEnter.isNotEmpty && myActiveEntry == null;
  final fits = [
    for (final m in teamsToEnter)
      if (eventFitProblem(m.fit, divisions, t.kind) == null) m,
  ];
  final canReserve = mixed && open && myActiveEntry == null;
  final canSignUp =
      players && open && !signupIn && !(mixed && myActiveEntry != null);

  final options = [
    if (canApply && fits.isNotEmpty) OtherAction.apply,
    if (canSignUp) OtherAction.signUp,
    if (canReserve) OtherAction.reserve,
  ];
  List<OtherAction> without(OtherAction a) => [
    for (final o in options)
      if (o != a) o,
  ];

  NoneReason noneReason() {
    if (t.status == HostedStatus.draft) return NoneReason.draft;
    if (t.visibility != TournamentVisibility.public) {
      return NoneReason.inviteOnly;
    }
    if (t.status != HostedStatus.registration) return NoneReason.closed;
    if (divisions.isEmpty) return NoneReason.noDivisions;
    return NoneReason.nothingToDo;
  }

  if (!signedIn) {
    return open ? const PrimaryLogIn() : PrimaryNone(noneReason());
  }

  if (entryTeams && registration) {
    final invite = myEntries
        .where((e) => e.status == EntryStatus.invited)
        .firstOrNull;
    if (invite != null) {
      final by = invite.replyBy;
      if (by != null && now.isAfter(by)) {
        return const PrimaryNone(NoneReason.inviteExpired);
      }
      return PrimaryRespond(
        teamId: invite.teamId,
        teamName: invite.teamName,
        replyBy: by,
      );
    }
  }
  if (myActiveEntry != null) return const PrimaryNone(NoneReason.entered);
  if (players && signupIn && !mixed) {
    return const PrimaryNone(NoneReason.signedUp);
  }

  if (canApply) {
    if (fits.isNotEmpty) {
      return PrimaryApply(
        teamIds: [for (final m in fits) m.id],
        others: without(OtherAction.apply),
      );
    }
    return PrimaryNotEligible(
      reasons: notEligibleReasonsOf(teamsToEnter, divisions, t.kind),
      others: options,
    );
  }
  if (canSignUp) return PrimarySignUp(others: without(OtherAction.signUp));
  if (canReserve) return PrimaryReserve(others: without(OtherAction.reserve));
  if (players && signupIn) return const PrimaryNone(NoneReason.signedUp);
  return PrimaryNone(noneReason());
}

// ---- Host: stage and key dates -----------------------------------------------

class HostStage {
  const HostStage(this.stage);
  final HostedStatus stage;

  /// Draft, Registration open, Seeding, Scheduled, Live, Final.
  String get label => stage.label;

  /// 0 to 5, in [HostedStatus] order.
  int get index => stage.index;
}

/// Where the event stands for its host. An event whose status is live shows
/// as scheduled until its first game's time ([isTournamentLive]).
HostStage hostStage(LiveGateTournament t, DateTime now) {
  final status = t.status ?? HostedStatus.draft;
  final first = effectiveFirstGameAt(t);
  return HostStage(
    status == HostedStatus.live && (first == null || first.isAfter(now))
        ? HostedStatus.scheduled
        : status,
  );
}

class KeyDates {
  const KeyDates({
    required this.registrationCloses,
    required this.schedulePosted,
    required this.firstGame,
  });

  /// The entry deadline; null without one.
  final DateTime? registrationCloses;

  /// The event is scheduled or beyond, or a division has games.
  final bool schedulePosted;

  /// The first game, when the event goes live.
  final DateTime? firstGame;
}

/// The dates an event page lists. [divisionGameCounts] is each division's
/// game count (null when unknown).
KeyDates keyDates(
  HostedTournament t, {
  Iterable<int?> divisionGameCounts = const [],
}) => KeyDates(
  registrationCloses: t.effectiveDeadline,
  schedulePosted:
      t.status.index >= HostedStatus.scheduled.index ||
      divisionGameCounts.any((c) => (c ?? 0) > 0),
  firstGame: effectiveFirstGameAt(t.liveGate),
);

// ---- Registration counts -----------------------------------------------------

int _countOf(
  Iterable<DashEntry> entries,
  EntryStatus status, [
  String? divisionId,
]) => entries
    .where(
      (e) =>
          e.status == status &&
          (divisionId == null || e.divisionId == divisionId),
    )
    .length;

class DivisionFill {
  const DivisionFill({
    required this.accepted,
    required this.capacity,
    required this.applied,
    required this.waitlist,
  });
  final int accepted;
  final int capacity;
  final int applied;
  final int waitlist;

  /// Accepted has reached capacity.
  bool get full => accepted >= capacity;
}

/// A division's places: accepted of capacity, with the applications and
/// waitlist behind.
DivisionFill divisionFill(DashDivision division, List<DashEntry> entries) =>
    DivisionFill(
      accepted: _countOf(entries, EntryStatus.accepted, division.id),
      capacity: division.maxTeams ?? 0,
      applied: _countOf(entries, EntryStatus.applied, division.id),
      waitlist: _countOf(entries, EntryStatus.waitlisted, division.id),
    );

class TeamChecklist {
  const TeamChecklist({
    required this.rosterCount,
    required this.rosterMin,
    required this.captains,
  });
  final int rosterCount;
  final int rosterMin;
  final int captains;

  bool get rosterReady => rosterCount >= rosterMin;
}

/// What a team still has to do: name its roster (at least the division's
/// minimum) and its captains. No fees.
TeamChecklist teamChecklist(DashEntry entry, DashDivision division) =>
    TeamChecklist(
      rosterCount: entry.roster.length,
      rosterMin: division.effectiveMinRoster,
      captains: entry.captainIds.length,
    );

class HostCounts {
  const HostCounts({
    required this.accepted,
    required this.capacity,
    required this.toReview,
    required this.waitlist,
    required this.rostersReady,
    required this.rostersTotal,
  });
  final int accepted;

  /// Sum of the divisions' maxTeams.
  final int capacity;

  /// Applications waiting on the host.
  final int toReview;
  final int waitlist;

  /// Accepted teams whose roster is at the division's minimum.
  final int rostersReady;

  /// Accepted teams.
  final int rostersTotal;
}

/// The host registration dashboard's numbers across all divisions.
HostCounts hostCounts(List<DashDivision> divisions, List<DashEntry> entries) {
  final byId = {for (final d in divisions) d.id: d};
  final accepted = [
    for (final e in entries)
      if (e.status == EntryStatus.accepted && byId.containsKey(e.divisionId)) e,
  ];
  int inDivisions(EntryStatus s) => entries
      .where((e) => e.status == s && byId.containsKey(e.divisionId))
      .length;
  return HostCounts(
    accepted: accepted.length,
    capacity: divisions.fold(0, (n, d) => n + (d.maxTeams ?? 0)),
    toReview: inDivisions(EntryStatus.applied),
    waitlist: inDivisions(EntryStatus.waitlisted),
    rostersReady: accepted
        .where((e) => teamChecklist(e, byId[e.divisionId]!).rosterReady)
        .length,
    rostersTotal: accepted.length,
  );
}

class RegistrationNeedsYou {
  const RegistrationNeedsYou({
    required this.teamId,
    required this.teamName,
    required this.divisionId,
    required this.divisionLabel,
    required this.canAccept,
    this.reason,
  });
  final String teamId;
  final String teamName;
  final String divisionId;
  final String divisionLabel;

  /// False when the division is full: the host waitlists, or makes room,
  /// first.
  final bool canAccept;

  /// Why it can't be accepted (the division is full), or null.
  final String? reason;
}

/// The applications waiting on the host (input order), each with whether it
/// can be accepted now.
List<RegistrationNeedsYou> needsYouRegistration(
  List<DashEntry> entries,
  List<DashDivision> divisions,
) {
  final byId = {for (final d in divisions) d.id: d};
  final rows = <RegistrationNeedsYou>[];
  for (final e in entries) {
    final d = byId[e.divisionId];
    if (e.status != EntryStatus.applied || d == null) continue;
    final fill = divisionFill(d, entries);
    rows.add(
      RegistrationNeedsYou(
        teamId: e.teamId,
        teamName: e.teamName,
        divisionId: d.id,
        divisionLabel: d.label,
        canAccept: !fill.full,
        reason: fill.full
            ? '${d.label} is full (${fill.accepted} of ${fill.capacity}).'
            : null,
      ),
    );
  }
  return rows;
}

// ---- Live: games -------------------------------------------------------------

/// How long after a game's scheduled end a missing score is flagged to the
/// host.
const noScoreAfter = Duration(minutes: 20);

/// The game length when a division has none (engineSettings' default).
const defaultGameMinutes = 40;

enum LiveNeedsYouKind { scoresDiffer, noScore }

class LiveNeedsYou {
  const LiveNeedsYou({
    required this.kind,
    required this.gameId,
    this.teamA,
    this.teamB,
  });
  final LiveNeedsYouKind kind;
  final String gameId;
  final String? teamA;
  final String? teamB;
}

/// Another captain's report of a game (a `reports` entry).
typedef OtherReport = ({int scoreA, int scoreB});

/// Games that need the host. The scheduled end is startsAt plus the game's
/// length ([gameMinutes], the division's; 40 if unknown; breaks aren't
/// counted).
///  - noScore: still scheduled, both teams known, and its scheduled end
///    plus 20 minutes is past. A game without a time is never flagged.
///  - scoresDiffer: reported, and the report disagrees with another score
///    for the game: its running score, or another report in [reports]
///    (keyed by game id).
/// Rows come in game order.
List<LiveNeedsYou> needsYouLive(
  List<GroupGame> games,
  DateTime now, {
  int gameMinutes = defaultGameMinutes,
  Map<String, List<OtherReport>> reports = const {},
}) {
  final rows = <LiveNeedsYou>[];
  final ordered = [for (var i = 0; i < games.length; i++) (i, games[i])]
    ..sort((a, b) {
      final c = a.$2.order.compareTo(b.$2.order);
      return c != 0 ? c : a.$1.compareTo(b.$1);
    });
  for (final (_, g) in ordered) {
    if (g.teamA == null || g.teamB == null) continue;
    final r = g.report;
    if (g.status == GameStatus.reported && r != null) {
      final live = g.live;
      final liveDiffers =
          live != null && (live.scoreA != r.scoreA || live.scoreB != r.scoreB);
      final otherDiffers = (reports[g.id] ?? const []).any(
        (x) => x.scoreA != r.scoreA || x.scoreB != r.scoreB,
      );
      if (liveDiffers || otherDiffers) {
        rows.add(
          LiveNeedsYou(
            kind: LiveNeedsYouKind.scoresDiffer,
            gameId: g.id,
            teamA: g.teamA,
            teamB: g.teamB,
          ),
        );
      }
    } else if (g.status == GameStatus.scheduled && g.startsAt != null) {
      final due = g.startsAt!.add(
        Duration(minutes: gameMinutes) + noScoreAfter,
      );
      if (!now.isBefore(due)) {
        rows.add(
          LiveNeedsYou(
            kind: LiveNeedsYouKind.noScore,
            gameId: g.id,
            teamA: g.teamA,
            teamB: g.teamB,
          ),
        );
      }
    }
  }
  return rows;
}

class RoundProgress {
  const RoundProgress({
    required this.round,
    required this.rounds,
    required this.final_,
    required this.total,
  });

  /// The round being played (the last one once every game is final); 0 with
  /// no games.
  final int round;

  /// The rounds in that stage.
  final int rounds;

  /// Games final.
  final int final_;

  /// Games that count (an if-needed game that isn't needed is left out).
  final int total;
}

/// "Round 2 of 4 · 9 of 16 games final". The round is that of the first
/// unfinished game in game order, counted within its own stage; rounds is
/// the stage's last round.
RoundProgress roundProgress(List<GroupGame> games) {
  final counted = [
    for (final g in games)
      if (!skippedGame(g, games)) g,
  ];
  if (counted.isEmpty) {
    return const RoundProgress(round: 0, rounds: 0, final_: 0, total: 0);
  }
  final ordered = [for (var i = 0; i < counted.length; i++) (i, counted[i])]
    ..sort((a, b) {
      final c = a.$2.order.compareTo(b.$2.order);
      return c != 0 ? c : a.$1.compareTo(b.$1);
    });
  final list = [for (final (_, g) in ordered) g];
  final current = list.where((g) => !g.isDone).firstOrNull ?? list.last;
  final stage = list.where((g) => g.stage == current.stage);
  return RoundProgress(
    round: current.round,
    rounds: stage.map((g) => g.round).reduce((a, b) => a > b ? a : b),
    final_: counted.where((g) => g.isDone).length,
    total: counted.length,
  );
}

class TodayCounts {
  const TodayCounts({
    required this.total,
    required this.final_,
    required this.live,
    required this.upcoming,
  });

  /// Games starting today (the device's local day).
  final int total;
  final int final_;

  /// Being played now.
  final int live;

  /// Still to play.
  final int upcoming;
}

int _dayKey(DateTime d) {
  final l = d.toLocal();
  return l.year * 10000 + l.month * 100 + l.day;
}

/// Today's games by state. A game without a time isn't counted; neither is
/// an if-needed game that isn't needed.
TodayCounts todayCounts(List<GroupGame> games, DateTime now) {
  final today = _dayKey(now);
  final mine = [
    for (final g in games)
      if (g.startsAt != null &&
          _dayKey(g.startsAt!) == today &&
          !skippedGame(g, games))
        g,
  ];
  final final_ = mine.where((g) => g.isDone).length;
  final live = mine.where((g) => g.liveAt(now) != null).length;
  return TodayCounts(
    total: mine.length,
    final_: final_,
    live: live,
    upcoming: mine.length - final_ - live,
  );
}

// ---- Registration activity ---------------------------------------------------

enum ActivityKind { applied, accepted, waitlisted, rosterNamed, inviteAccepted }

class ActivityRow {
  const ActivityRow({
    required this.kind,
    required this.teamId,
    required this.teamName,
    required this.at,
  });
  final ActivityKind kind;
  final String teamId;
  final String teamName;
  final DateTime at;
}

/// The latest registration happenings, newest first (ties by team name, then
/// kind): an entry's last status change (applied, accepted, waitlisted; an
/// accepted entry that carries an invite's replyBy is an accepted invite) at
/// its updatedAt, and a named roster at rosterSetAt. When the roster was the
/// last write (updatedAt not after rosterSetAt) only the roster row shows.
/// Invited, declined and withdrawn entries have no row.
List<ActivityRow> recentActivity(List<DashEntry> entries, int limit) {
  final rows = <ActivityRow>[];
  for (final e in entries) {
    final updated = e.updatedAt;
    final rosterAt = e.rosterSetAt;
    if (rosterAt != null && e.roster.isNotEmpty) {
      rows.add(
        ActivityRow(
          kind: ActivityKind.rosterNamed,
          teamId: e.teamId,
          teamName: e.teamName,
          at: rosterAt,
        ),
      );
    }
    if (updated == null || (rosterAt != null && !updated.isAfter(rosterAt))) {
      continue;
    }
    final kind = switch (e.status) {
      EntryStatus.applied => ActivityKind.applied,
      EntryStatus.accepted =>
        e.replyBy != null ? ActivityKind.inviteAccepted : ActivityKind.accepted,
      EntryStatus.waitlisted => ActivityKind.waitlisted,
      _ => null,
    };
    if (kind != null) {
      rows.add(
        ActivityRow(
          kind: kind,
          teamId: e.teamId,
          teamName: e.teamName,
          at: updated,
        ),
      );
    }
  }
  rows.sort((a, b) {
    final t = b.at.compareTo(a.at);
    if (t != 0) return t;
    final n = a.teamName.compareTo(b.teamName);
    return n != 0 ? n : a.kind.name.compareTo(b.kind.name);
  });
  return rows.take(limit < 0 ? 0 : limit).toList();
}

// ---- Viewer: my team's next game, standings ----------------------------------

class NextGame {
  const NextGame({required this.game, this.opponent, this.startsInMs});
  final GroupGame game;
  final String? opponent;

  /// Ms from now to its start (negative once it's due); null without a time.
  final int? startsInMs;
}

int _byTime(GroupGame a, GroupGame b) {
  final x = a.startsAt;
  final y = b.startsAt;
  if (x != null && y != null && x != y) return x.compareTo(y);
  if ((x == null) != (y == null)) return x == null ? 1 : -1;
  return a.order.compareTo(b.order);
}

/// [teamId]'s next game: the earliest unfinished one by time then order, or
/// null.
NextGame? nextGameForTeam(List<GroupGame> games, String teamId, DateTime now) {
  final mine = [
    for (final g in gamesToPlay(games))
      if (g.teamA == teamId || g.teamB == teamId) g,
  ];
  if (mine.isEmpty) return null;
  // List.sort isn't stable: fall back to input position on a full tie.
  final indexed = [for (var i = 0; i < mine.length; i++) (i, mine[i])]
    ..sort((a, b) {
      final c = _byTime(a.$2, b.$2);
      return c != 0 ? c : a.$1.compareTo(b.$1);
    });
  final next = indexed.first.$2;
  return NextGame(
    game: next,
    opponent: next.teamA == teamId ? next.teamB : next.teamA,
    startsInMs: next.startsAt?.difference(now).inMilliseconds,
  );
}

/// A division as the standings pick reads it.
class StandingsDivision {
  const StandingsDivision({
    required this.id,
    this.seeds = const [],
    this.teamIds = const [],
    this.games = const [],
  });
  final String id;
  final List<String> seeds;

  /// Ids of teams built from individual signups.
  final List<String> teamIds;
  final List<GroupGame> games;
}

class StandingsPick {
  const StandingsPick({this.divisionId, this.teamId, this.pool});

  /// The division to show: the viewer's team's, else the first; null
  /// without divisions.
  final String? divisionId;

  /// The viewer's team there, if any.
  final String? teamId;

  /// The pool to show: the viewer's team's, else the first pool; null with
  /// no pools.
  final String? pool;
}

/// Which division's (and pool's) standings a viewer sees first.
StandingsPick standingsPick(
  List<StandingsDivision> divisions,
  Iterable<String> viewerTeamIds,
) {
  final mine = viewerTeamIds.toSet();
  String? own(StandingsDivision d) =>
      d.seeds.where(mine.contains).firstOrNull ??
      d.teamIds.where(mine.contains).firstOrNull;
  final division =
      divisions.where((d) => own(d) != null).firstOrNull ??
      divisions.firstOrNull;
  if (division == null) return const StandingsPick();
  final teamId = own(division);
  final pools = poolTeams(division.games);
  final pool = teamId == null
      ? pools.keys.firstOrNull
      : pools.entries
                .where((e) => e.value.contains(teamId))
                .map((e) => e.key)
                .firstOrNull ??
            pools.keys.firstOrNull;
  return StandingsPick(divisionId: division.id, teamId: teamId, pool: pool);
}
