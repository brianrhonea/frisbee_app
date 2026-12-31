// The tournament dashboard selectors (lib/domain/tournament_dashboard.dart),
// checked against the vectors packages/shared's TypeScript generates
// (fixtures/tournament_dashboard/*.json). Every case of every file runs.
// See fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/tournament_dashboard.dart';

import 'fixture_file.dart';

Map<String, Object?> _m(Object? v) => (v! as Map).cast<String, Object?>();
List<Map<String, Object?>> _cases(Map<String, Object?> doc, String key) => [
  for (final c in doc[key]! as List) _m(c),
];

String? _iso(DateTime? d) => d?.toUtc().toIso8601String();

DashDivision _division(Object? raw) {
  final m = _m(raw);
  return DashDivision(
    id: m['id']! as String,
    division: Division.values.byName(m['division']! as String),
    level: CompetitionLevel.values.byName(m['level']! as String),
    maxTeams: m['maxTeams'] as int?,
    minRoster: m['minRoster'] as int?,
  );
}

DashEntry _entry(Object? raw) {
  final m = _m(raw);
  return DashEntry(
    teamId: m['teamId']! as String,
    teamName: m['teamName']! as String,
    divisionId: m['divisionId']! as String,
    status: EntryStatus.values.byName(m['status']! as String),
    captainIds: [for (final c in (m['captainIds'] as List?) ?? []) '$c'],
    replyBy: instant(m['replyBy']),
    roster: [for (final r in (m['roster'] as List?) ?? []) '$r'],
    rosterSetAt: instant(m['rosterSetAt']),
    updatedAt: instant(m['updatedAt']),
  );
}

List<DashDivision> _divisions(Object? raw) => [
  for (final d in raw! as List) _division(d),
];
List<DashEntry> _entries(Object? raw) => [
  for (final e in raw! as List) _entry(e),
];

/// A fixture game: local wall-clock times, `live` and `report` maps.
GroupGame _game(Object? raw) {
  final m = _m(raw);
  final g = GroupGame.fromMap(m['id']! as String, {
    ...m,
    'pool': m['pool'],
    'startsAt': instant(m['startsAt']),
    'live': m['live'] == null
        ? null
        : {
            ..._m(m['live']),
            'startedAt': instant(_m(m['live'])['startedAt']),
            'updatedAt': instant(_m(m['live'])['updatedAt']),
          },
  });
  return g;
}

List<GroupGame> _games(Object? raw) => [for (final g in raw! as List) _game(g)];

Map<String, List<OtherReport>> _reports(Object? raw) => {
  for (final g in raw! as List)
    if (_m(g)['reports'] case final List rs)
      _m(g)['id']! as String: [
        for (final r in rs)
          (scoreA: _m(r)['scoreA']! as int, scoreB: _m(r)['scoreB']! as int),
      ],
};

HostedTournament _tournament(Object? raw) =>
    HostedTournament.fromMap('t', _m(raw));

void main() {
  group('primaryAction (primary_action.json)', () {
    final doc = readFixture('tournament_dashboard/primary_action.json');
    final cases = _cases(doc, 'cases');
    final seen = <String>{};

    for (final c in cases) {
      test(c['name']! as String, () {
        final input = _m(c['input']);
        final expected = _m(c['expected']);
        final divisions = _divisions(input['divisions']);
        final admin = [
          for (final t in input['myAdminTeams']! as List)
            DashTeam(
              id: _m(t)['id']! as String,
              name: _m(t)['name']! as String,
              division: _m(t)['division'] == null
                  ? null
                  : Division.values.byName(_m(t)['division']! as String),
              level: _m(t)['level'] == null
                  ? null
                  : CompetitionLevel.values.byName(_m(t)['level']! as String),
            ),
        ];
        final result = primaryAction(
          tournament: _tournament(input['tournament']),
          divisions: divisions,
          signedIn: input['signedIn']! as bool,
          myAdminTeams: admin,
          myTeamIds: input['myTeamIds'] == null
              ? null
              : [for (final i in input['myTeamIds']! as List) '$i'],
          entries: _entries(input['entries']),
          signup: input['signup'] == null
              ? null
              : SignupStatus.values.byName(input['signup']! as String),
          now: instant(input['now'])!,
        );
        seen.add(expected['kind']! as String);
        expect(_describe(result), expected);
      });
    }

    test('every kind of action is covered', () {
      expect(seen, {
        'logIn',
        'respond',
        'apply',
        'notEligible',
        'reserve',
        'signUp',
        'none',
      });
    });
  });

  group('host stage and key dates (host_stage_dates.json)', () {
    final doc = readFixture('tournament_dashboard/host_stage_dates.json');
    for (final c in _cases(doc, 'hostStage')) {
      test('hostStage: ${c['name']}', () {
        final t = _m(c['tournament']);
        final s = hostStage((
          // An unknown status reads as a draft (enumByName's fallback).
          status: HostedStatus.values
              .where((v) => v.name == t['status'])
              .firstOrNull,
          firstGameAt: instant(t['firstGameAt']),
          startsOn: instant(t['startsOn']),
        ), instant(c['now'])!);
        expect({
          'stage': s.stage.name,
          'label': s.label,
          'index': s.index,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'keyDates')) {
      test('keyDates: ${c['name']}', () {
        if (!_m(c['tournament']).containsKey('startsOn')) {
          // HostedTournament.startsOn is required (an event always has a
          // start date), so "no dates at all" can't be built in the app:
          // the TypeScript side reads a missing one as null. Check what
          // Dart can: the rest of the expectation holds for a draft.
          expect(_m(c['expected'])['registrationCloses'], isNull);
          expect(_m(c['expected'])['firstGame'], isNull);
          expect(_m(c['expected'])['schedulePosted'], isFalse);
          expect(
            keyDates(_tournament(c['tournament'])).schedulePosted,
            isFalse,
          );
          return;
        }
        final k = keyDates(
          _tournament(c['tournament']),
          divisionGameCounts: [
            for (final d in c['divisions']! as List) _m(d)['gameCount'] as int?,
          ],
        );
        expect({
          'registrationCloses': _iso(k.registrationCloses),
          'schedulePosted': k.schedulePosted,
          'firstGame': _iso(k.firstGame),
        }, c['expected']);
      });
    }
  });

  group('host registration (host_registration.json)', () {
    final doc = readFixture('tournament_dashboard/host_registration.json');
    for (final c in _cases(doc, 'divisionFill')) {
      test('divisionFill: ${c['name']}', () {
        final f = divisionFill(
          _division(c['division']),
          _entries(c['entries']),
        );
        expect({
          'accepted': f.accepted,
          'capacity': f.capacity,
          'applied': f.applied,
          'waitlist': f.waitlist,
          'full': f.full,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'teamChecklist')) {
      test('teamChecklist: ${c['name']}', () {
        final e = _m(c['entry']);
        final r = teamChecklist(
          DashEntry(
            teamId: 't',
            teamName: 't',
            divisionId: 'd',
            status: EntryStatus.accepted,
            roster: [for (final p in (e['roster'] as List?) ?? []) '$p'],
            captainIds: [
              for (final p in (e['captainIds'] as List?) ?? []) '$p',
            ],
          ),
          _division(c['division']),
        );
        expect({
          'rosterCount': r.rosterCount,
          'rosterMin': r.rosterMin,
          'rosterReady': r.rosterReady,
          'captains': r.captains,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'hostCounts')) {
      test('hostCounts: ${c['name']}', () {
        final h = hostCounts(
          _divisions(c['divisions']),
          _entries(c['entries']),
        );
        expect({
          'accepted': h.accepted,
          'capacity': h.capacity,
          'toReview': h.toReview,
          'waitlist': h.waitlist,
          'rostersReady': h.rostersReady,
          'rostersTotal': h.rostersTotal,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'needsYouRegistration')) {
      test('needsYouRegistration: ${c['name']}', () {
        final rows = needsYouRegistration(
          _entries(c['entries']),
          _divisions(c['divisions']),
        );
        expect([
          for (final r in rows)
            {
              'teamId': r.teamId,
              'teamName': r.teamName,
              'divisionId': r.divisionId,
              'divisionLabel': r.divisionLabel,
              'canAccept': r.canAccept,
              'reason': r.reason,
            },
        ], c['expected']);
      });
    }
    for (final c in _cases(doc, 'recentActivity')) {
      test('recentActivity: ${c['name']}', () {
        final rows = recentActivity(_entries(c['entries']), c['limit']! as int);
        expect([
          for (final r in rows)
            {
              'kind': r.kind.name,
              'teamId': r.teamId,
              'teamName': r.teamName,
              'at': _iso(r.at),
            },
        ], c['expected']);
      });
    }
  });

  group('live (live.json)', () {
    final doc = readFixture('tournament_dashboard/live.json');
    for (final c in _cases(doc, 'needsYouLive')) {
      test('needsYouLive: ${c['name']}', () {
        final rows = needsYouLive(
          _games(c['games']),
          instant(c['now'])!,
          gameMinutes: c['gameMinutes']! as int,
          reports: _reports(c['games']),
        );
        expect([
          for (final r in rows)
            {
              'kind': r.kind.name,
              'gameId': r.gameId,
              'teamA': r.teamA,
              'teamB': r.teamB,
            },
        ], c['expected']);
      });
    }
    for (final c in _cases(doc, 'roundProgress')) {
      test('roundProgress: ${c['name']}', () {
        final p = roundProgress(_games(c['games']));
        expect({
          'round': p.round,
          'rounds': p.rounds,
          'final': p.final_,
          'total': p.total,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'todayCounts')) {
      test('todayCounts: ${c['name']}', () {
        final t = todayCounts(_games(c['games']), instant(c['now'])!);
        expect({
          'total': t.total,
          'final': t.final_,
          'live': t.live,
          'upcoming': t.upcoming,
        }, c['expected']);
      });
    }
    for (final c in _cases(doc, 'nextGameForTeam')) {
      test('nextGameForTeam: ${c['name']}', () {
        final n = nextGameForTeam(
          _games(c['games']),
          c['teamId']! as String,
          instant(c['now'])!,
        );
        expect(
          n == null
              ? null
              : {
                  'gameId': n.game.id,
                  'opponent': n.opponent,
                  'startsInMs': n.startsInMs,
                },
          c['expected'],
        );
      });
    }
    for (final c in _cases(doc, 'standingsPick')) {
      test('standingsPick: ${c['name']}', () {
        final p = standingsPick(
          [
            for (final d in c['divisions']! as List)
              StandingsDivision(
                id: _m(d)['id']! as String,
                seeds: [for (final s in _m(d)['seeds']! as List) '$s'],
                teamIds: [
                  for (final t in (_m(d)['teams'] as List?) ?? [])
                    _m(t)['id']! as String,
                ],
                games: _m(d)['games'] == null ? [] : _games(_m(d)['games']),
              ),
          ],
          [for (final v in c['viewerTeamIds']! as List) '$v'],
        );
        expect({
          'divisionId': p.divisionId,
          'teamId': p.teamId,
          'pool': p.pool,
        }, c['expected']);
      });
    }
  });
}

/// A [PrimaryAction] as the fixture writes it.
Map<String, Object?> _describe(PrimaryAction a) => switch (a) {
  PrimaryLogIn() => {'kind': 'logIn', 'others': _others(a)},
  PrimaryRespond() => {
    'kind': 'respond',
    'teamId': a.teamId,
    'teamName': a.teamName,
    'replyBy': _iso(a.replyBy),
    'others': _others(a),
  },
  PrimaryApply() => {
    'kind': 'apply',
    'teamIds': a.teamIds,
    'others': _others(a),
  },
  PrimaryNotEligible() => {
    'kind': 'notEligible',
    'reasons': a.reasons,
    'others': _others(a),
  },
  PrimaryReserve() => {'kind': 'reserve', 'others': _others(a)},
  PrimarySignUp() => {'kind': 'signUp', 'others': _others(a)},
  PrimaryNone() => {
    'kind': 'none',
    'reason': a.reason.name,
    'others': _others(a),
  },
};

List<String> _others(PrimaryAction a) => [for (final o in a.others) o.name];
