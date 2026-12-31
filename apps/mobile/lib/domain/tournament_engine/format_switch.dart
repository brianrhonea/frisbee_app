import '../models/group_tournament.dart';

/// One-line description of the FMT1 format a pool-play division gets, or
/// null when [settings] and [teams] still play the generic placement
/// bracket (6 teams in 1 pool, 10 in 2, 16 in 4 have their own shapes).
String? newFormatDescription(TournamentSettings settings, int teams) {
  if (settings.format != TournamentFormat.poolsPlacement || teams < 2) {
    return null;
  }
  // The engine clamps the pool count the same way.
  final pools = settings.poolCount.clamp(1, teams ~/ 2);
  return switch ((teams, pools)) {
    (6, 1) => 'one pool of 6, then semifinals, a final and placement games.',
    (10, 2) =>
      'two pools of 5 and four crossovers; pool winners enter at the '
          'semifinals.',
    (16, 4) =>
      'four pools of 4, crossovers into the quarterfinals, and a game for '
          'every place.',
    _ => null,
  };
}

String _shape(GroupGame g) => '${g.stage.name}|${g.round}';

/// Whether [published] and [fresh] games differ in structure (total game
/// count and the multiset of stage and round), ignoring teams, times and
/// scores.
bool scheduleShapeChanged(List<GroupGame> published, List<GroupGame> fresh) {
  if (published.length != fresh.length) return true;
  final a = published.map(_shape).toList()..sort();
  final b = fresh.map(_shape).toList()..sort();
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return true;
  }
  return false;
}

/// The extra sentence for the "Regenerate the schedule?" dialog: "This
/// division will switch to the new format for N teams: ...". Null when the
/// division has no new format. When both [published] and [fresh] games are
/// given and have the same shape, it is null too (already on the new
/// format); without them the format alone decides.
String? formatSwitchSentence(
  TournamentSettings settings,
  int teams, {
  List<GroupGame>? published,
  List<GroupGame>? fresh,
}) {
  final description = newFormatDescription(settings, teams);
  if (description == null) return null;
  if (published != null &&
      fresh != null &&
      !scheduleShapeChanged(published, fresh)) {
    return null;
  }
  return 'This division will switch to the new format for $teams teams: '
      '$description';
}
