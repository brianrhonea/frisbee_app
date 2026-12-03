// The live gate: nothing shows (or takes a score) as live before the
// event's first game. Dart port of "The live gate" in
// packages/shared/src/tournaments.ts, tested on the same vectors
// (packages/shared/fixtures/tournament_live_gate/cases.json).
//
// Every time is a real instant: a game's startsAt and an event's startsOn
// (the host's local midnight of its first day) are both stored as
// Timestamps, so comparing them with `DateTime.now()` is right.
import 'hosted_tournament.dart';

/// What the gate reads of an event (LiveGateTournament in shared).
typedef LiveGateTournament = ({
  HostedStatus? status,
  DateTime? firstGameAt,
  DateTime? startsOn,
});

/// When the event's first game starts: its firstGameAt, else (older
/// events, or no timed game) the start of its first day, else null
/// (effectiveFirstGameAt).
DateTime? effectiveFirstGameAt(LiveGateTournament t) =>
    t.firstGameAt ?? t.startsOn;

/// The earliest game start of [gameStarts] (one per game, null when it has
/// no time); none timed: [startsOn]; no games: null (firstGameAtOf).
DateTime? firstGameAtOf(Iterable<DateTime?> gameStarts, {DateTime? startsOn}) {
  if (gameStarts.isEmpty) return null;
  DateTime? min;
  for (final at in gameStarts) {
    if (at != null && (min == null || at.isBefore(min))) min = at;
  }
  return min ?? startsOn;
}

/// Whether to show an event as live: its status is live and its first
/// game's time has come (isTournamentLive).
bool isTournamentLive(LiveGateTournament t, DateTime now) {
  if (t.status != HostedStatus.live) return false;
  final first = effectiveFirstGameAt(t);
  return first != null && !first.isAfter(now);
}

/// When a game starts: its own [startsAt], else the event's first game
/// time (gameStartAt).
DateTime? gameStartAt(DateTime? startsAt, LiveGateTournament t) =>
    startsAt ?? effectiveFirstGameAt(t);

/// Whether a score (running, reported, confirmed or host-set) can be
/// entered for a game at [now]: not before it starts (canScoreGame).
bool canScoreGame(DateTime? startsAt, LiveGateTournament t, DateTime now) {
  final at = gameStartAt(startsAt, t);
  return at != null && !now.isBefore(at);
}

extension HostedTournamentLiveGate on HostedTournament {
  LiveGateTournament get liveGate =>
      (status: status, firstGameAt: firstGameAt, startsOn: startsOn);

  /// When its first game starts (see [effectiveFirstGameAt]).
  DateTime? get firstGameTime => effectiveFirstGameAt(liveGate);

  /// Whether to show it as live at [now]: status live and its first game's
  /// time has come.
  bool isLiveAt(DateTime now) => isTournamentLive(liveGate, now);

  /// The status to show at [now]: an event whose status is live shows as
  /// scheduled (with its date) until its first game's time (hostStage).
  HostedStatus statusAt(DateTime now) =>
      status == HostedStatus.live && !isLiveAt(now)
      ? HostedStatus.scheduled
      : status;
}
