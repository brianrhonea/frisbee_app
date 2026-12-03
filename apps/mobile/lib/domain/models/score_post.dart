// Automatic score posts: one post per final game, kept by a Cloud Function
// in the host's posts (`teams/{hostId}/posts/score_{tournamentId}_{divisionId}_{gameId}`).
// Dart port of packages/shared/src/score_posts.ts, tested on the same
// vectors (packages/shared/fixtures/score_post/cases.json).
//
// It is an ordinary team post with two extra fields, `kind: "score"` and a
// `score` map, so an older app still shows it as a post. A post with any
// other `kind` is an ordinary post ([isScorePost] is false).
import 'model_utils.dart';
import 'team.dart';

/// The post's `kind` for a final score.
const scorePostKind = 'score';

/// Who a score post is by (no person: the system).
const scorePostAuthorId = 'system';
const scorePostAuthorName = 'Final scores';
const scorePostTitle = 'Final score';

/// Longest strings in a score post (clipped with an ellipsis).
abstract final class ScorePostLimits {
  static const teamName = 60;
  static const divisionLabel = 60;
  static const roundLabel = 60;
  static const tournamentName = 100;

  /// Each id part of the post id.
  static const idPart = 100;
  static const body = 300;
}

/// The `score` map of a score post.
class ScorePostScore {
  const ScorePostScore({
    required this.tournamentId,
    required this.divisionId,
    required this.gameId,
    required this.scoreA,
    required this.scoreB,
    this.teamAId = '',
    this.teamAName = '',
    this.teamBId = '',
    this.teamBName = '',
    this.divisionLabel = '',
    this.roundLabel = '',
    this.field,
    this.startsAt,
    this.finalAt,
  });

  final String tournamentId;
  final String divisionId;
  final String gameId;
  final String teamAId;
  final String teamAName;
  final String teamBId;
  final String teamBName;
  final int scoreA;
  final int scoreB;
  final String divisionLabel;
  final String roundLabel;
  final int? field;
  final DateTime? startsAt;
  final DateTime? finalAt;

  /// The score map of a stored post, or null when it isn't a well-formed
  /// one (the same test as [isScorePost]).
  static ScorePostScore? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final tournamentId = raw['tournamentId'];
    final divisionId = raw['divisionId'];
    final gameId = raw['gameId'];
    final a = raw['scoreA'];
    final b = raw['scoreB'];
    if (tournamentId is! String ||
        divisionId is! String ||
        gameId is! String ||
        a is! num ||
        b is! num) {
      return null;
    }
    String text(String key) => raw[key] is String ? raw[key] as String : '';
    return ScorePostScore(
      tournamentId: tournamentId,
      divisionId: divisionId,
      gameId: gameId,
      scoreA: a.toInt(),
      scoreB: b.toInt(),
      teamAId: text('teamAId'),
      teamAName: text('teamAName'),
      teamBId: text('teamBId'),
      teamBName: text('teamBName'),
      divisionLabel: text('divisionLabel'),
      roundLabel: text('roundLabel'),
      field: (raw['field'] as num?)?.toInt(),
      startsAt: parseDate(raw['startsAt']),
      finalAt: parseDate(raw['finalAt']),
    );
  }

  Map<String, Object?> toMap() => {
    'tournamentId': tournamentId,
    'divisionId': divisionId,
    'gameId': gameId,
    'teamAId': teamAId,
    'teamAName': teamAName,
    'teamBId': teamBId,
    'teamBName': teamBName,
    'scoreA': scoreA,
    'scoreB': scoreB,
    'divisionLabel': divisionLabel,
    'roundLabel': roundLabel,
    'field': field,
    'startsAt': startsAt?.toUtc().toIso8601String(),
    'finalAt': finalAt?.toUtc().toIso8601String(),
  };
}

/// Whether a stored post (its `kind` and `score` fields) is an automatic
/// score post: kind "score" with a well-formed score map. Any other kind is
/// an ordinary post.
bool isScorePost(Object? kind, Object? score) =>
    kind == scorePostKind && ScorePostScore.fromMap(score) != null;

/// [s] trimmed, whitespace collapsed, and at most [max] characters (code
/// points, as the TypeScript side counts them); a cut ends in "…".
String clipText(Object? s, int max) {
  final t = (s is String ? s : '').replaceAll(RegExp(r'\s+'), ' ').trim();
  final runes = t.runes.toList();
  if (runes.length <= max) return t;
  return '${String.fromCharCodes(runes.take(max - 1)).trimRight()}…';
}

String _idPart(String s) => clipText(
  s,
  ScorePostLimits.idPart,
).replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');

/// The post's id: `score_{tournamentId}_{divisionId}_{gameId}` (one per game).
String scorePostId(String tournamentId, String divisionId, String gameId) =>
    'score_${_idPart(tournamentId)}_${_idPart(divisionId)}_${_idPart(gameId)}';

/// "Pool A · Round 2" becomes "Pool A"; other labels stay.
String scoreRoundLabel(String? label) => clipText(
  (label ?? '').replaceFirst(RegExp(r' · Round \d+$'), ''),
  ScorePostLimits.roundLabel,
);

/// A score post's body: "Sirens 13–11 Kestrel · Club Women · Pool A" (the
/// division and round parts left out when empty).
String scorePostBody(ScorePostScore s) => clipText(
  [
    '${s.teamAName} ${s.scoreA}–${s.scoreB} ${s.teamBName}',
    s.divisionLabel,
    s.roundLabel,
  ].where((p) => p.isNotEmpty).join(' · '),
  ScorePostLimits.body,
);

/// The post fields for a final game, as the Cloud Function writes them
/// (buildScorePost). The app only reads score posts; this port keeps the
/// text rules testable against the shared vectors.
Map<String, Object?> buildScorePost({
  required String tournamentId,
  required String hostId,
  required String tournamentName,
  required String visibility,
  required String tournamentStatus,
  required String divisionId,
  required Division division,
  required CompetitionLevel level,
  String? divisionLabelOverride,
  required String gameId,
  required String teamA,
  required String teamB,
  required int scoreA,
  required int scoreB,
  String? gameLabel,
  int? field,
  DateTime? startsAt,
  required String nameA,
  required String nameB,
  required DateTime finalAt,
}) {
  final score = ScorePostScore(
    tournamentId: tournamentId,
    divisionId: divisionId,
    gameId: gameId,
    teamAId: teamA,
    teamAName: clipText(nameA, ScorePostLimits.teamName),
    teamBId: teamB,
    teamBName: clipText(nameB, ScorePostLimits.teamName),
    scoreA: scoreA,
    scoreB: scoreB,
    divisionLabel: clipText(
      divisionLabelOverride ?? '${level.label} ${division.label}',
      ScorePostLimits.divisionLabel,
    ),
    roundLabel: scoreRoundLabel(gameLabel),
    field: field,
    startsAt: startsAt,
    finalAt: finalAt,
  );
  return {
    'kind': scorePostKind,
    'score': score.toMap(),
    'tournamentKey': 'tournament_${hostId}_$tournamentId',
    'tournamentName': clipText(tournamentName, ScorePostLimits.tournamentName),
    'public': visibility == 'public' && tournamentStatus != 'draft',
    'title': scorePostTitle,
    'body': scorePostBody(score),
    'location': '',
    'links': <String>[],
    'images': <Object>[],
    'authorId': scorePostAuthorId,
    'authorName': scorePostAuthorName,
  };
}
