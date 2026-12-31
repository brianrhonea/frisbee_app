// Automatic score posts (lib/domain/models/score_post.dart and TeamPost),
// checked against the vectors packages/shared's TypeScript generates
// (fixtures/score_post/cases.json). See fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/score_post.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';

import 'fixture_file.dart';

Map<String, Object?> _m(Object? v) => (v! as Map).cast<String, Object?>();

void main() {
  final doc = readFixture('score_post/cases.json');
  final cases = [for (final c in doc['cases']! as List) _m(c)];

  for (final c in cases) {
    test('buildScorePost: ${c['name']}', () {
      final i = _m(c['input']);
      final tournament = _m(i['tournament']);
      final division = _m(i['division']);
      final game = _m(i['game']);
      final names = _m(i['names']);
      final built = buildScorePost(
        tournamentId: tournament['id']! as String,
        hostId: tournament['hostId']! as String,
        tournamentName: tournament['name']! as String,
        visibility: tournament['visibility']! as String,
        tournamentStatus: tournament['status']! as String,
        divisionId: division['id']! as String,
        division: Division.values.byName(division['division']! as String),
        level: CompetitionLevel.values.byName(division['level']! as String),
        divisionLabelOverride: division['label'] as String?,
        gameId: game['id']! as String,
        teamA: game['teamA']! as String,
        teamB: game['teamB']! as String,
        scoreA: game['scoreA']! as int,
        scoreB: game['scoreB']! as int,
        gameLabel: game['label'] as String?,
        field: game['field'] as int?,
        startsAt: instant(game['startsAt']),
        nameA: names['a']! as String,
        nameB: names['b']! as String,
        finalAt: instant(i['finalAt'])!,
      );
      expect(built, c['expected']);
      // What the function wrote, the app reads back as a score post.
      expect(isScorePost(built['kind'], built['score']), c['isScorePost']);
      final post = TeamPost.fromMap('p', built);
      expect(post.isScore, isTrue);
      expect(post.score!.toMap(), built['score']);
      expect(post.score!.finalAt, instant(i['finalAt']));
    });
  }

  for (final c in [for (final c in doc['ids']! as List) _m(c)]) {
    test('scorePostId: ${c['name']}', () {
      expect(
        scorePostId(
          c['tournamentId']! as String,
          c['divisionId']! as String,
          c['gameId']! as String,
        ),
        c['expected'],
      );
    });
  }

  for (final c in [for (final c in doc['kinds']! as List) _m(c)]) {
    test('isScorePost: ${c['name']}', () {
      final post = _m(c['post']);
      expect(isScorePost(post['kind'], post['score']), c['isScorePost']);
      // A post of an unknown kind, or with a bad score, is an ordinary
      // post in the app.
      expect(TeamPost.fromMap('p', post).isScore, c['isScorePost']);
    });
  }

  test('clipText counts code points, not UTF-16 units', () {
    // Emoji are two UTF-16 units each; JS Array.from counts one.
    final s = List.filled(5, '\u{1F3C6}').join();
    expect(clipText(s, 5), s);
    expect(clipText(s, 4), '\u{1F3C6}\u{1F3C6}\u{1F3C6}…');
    expect(clipText('  a \n b  ', 10), 'a b');
    expect(clipText(null, 10), '');
  });
}
