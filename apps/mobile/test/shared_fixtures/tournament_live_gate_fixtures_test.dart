// The live gate (lib/domain/models/tournament_live_gate.dart and
// GroupGame.inLiveWindow), checked against the vectors packages/shared's
// TypeScript generates (fixtures/tournament_live_gate/cases.json). See
// fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/tournament_live_gate.dart';

import 'fixture_file.dart';

LiveGateTournament _gate(Object? raw) {
  final m = raw! as Map;
  return (
    status: m['status'] == null
        ? null
        : HostedStatus.values.byName(m['status']! as String),
    firstGameAt: instant(m['firstGameAt']),
    startsOn: instant(m['startsOn']),
  );
}

String? _iso(DateTime? d) => d?.toUtc().toIso8601String();

void main() {
  final doc = readFixture('tournament_live_gate/cases.json');
  final cases = [
    for (final c in doc['cases']! as List) (c as Map).cast<String, Object?>(),
  ];
  final limits = (doc['limits']! as Map).cast<String, Object?>();

  test('the limits match (earlyMs 0, lateMs 24 h)', () {
    expect(LiveScore.earlyBy.inMilliseconds, limits['earlyMs']);
    expect(LiveScore.lateBy.inMilliseconds, limits['lateMs']);
  });

  test('every function in the fixture has a Dart port under test', () {
    const known = {
      'effectiveFirstGameAt',
      'isTournamentLive',
      'gameStartAt',
      'canScoreGame',
      'firstGameAtOf',
      'inLiveWindow',
    };
    expect({for (final c in cases) c['fn']}, known);
  });

  for (final c in cases) {
    test('${c['fn']}: ${c['name']}', () {
      final expected = c['expected'];
      switch (c['fn']) {
        case 'effectiveFirstGameAt':
          expect(_iso(effectiveFirstGameAt(_gate(c['tournament']))), expected);
        case 'isTournamentLive':
          expect(
            isTournamentLive(_gate(c['tournament']), instant(c['now'])!),
            expected,
          );
        case 'gameStartAt':
          final g = c['game']! as Map;
          expect(
            _iso(gameStartAt(instant(g['startsAt']), _gate(c['tournament']))),
            expected,
          );
        case 'canScoreGame':
          final g = c['game']! as Map;
          expect(
            canScoreGame(
              instant(g['startsAt']),
              _gate(c['tournament']),
              instant(c['now'])!,
            ),
            expected,
          );
        case 'firstGameAtOf':
          expect(
            _iso(
              firstGameAtOf([
                for (final g in c['games']! as List)
                  instant((g as Map)['startsAt']),
              ], startsOn: instant(c['startsOn'])),
            ),
            expected,
          );
        case 'inLiveWindow':
          final game = GroupGame(
            id: 'g001',
            order: 0,
            stage: GameStage.pool,
            round: 1,
            label: 'x',
            startsAt: instant(c['startsAt']),
          );
          expect(
            game.inLiveWindow(
              instant(c['now'])!,
              fallbackStart: instant(c['fallbackStart']),
            ),
            expected,
          );
        default:
          fail('unknown fn ${c['fn']}');
      }
    });
  }
}
