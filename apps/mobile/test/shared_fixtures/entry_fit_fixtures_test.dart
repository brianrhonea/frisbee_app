// Whether a team fits an event division (entryFitProblem, fittingDivision,
// eventFitProblem in hosted_tournament.dart), checked by
// packages/shared/test/entry_fit_fixtures.test.ts against tournaments.ts.
// See fixture_file.dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';

import 'fixture_file.dart';

class _Div implements FitDivision {
  const _Div(this.division, this.level);
  @override
  final Division division;
  @override
  final CompetitionLevel level;

  Map<String, Object?> toJson() => {'division': division, 'level': level};
}

void main() {
  const teams = <FitTeam>[
    (name: 'Sirens', division: Division.women, level: CompetitionLevel.college),
    (name: 'Riot', division: Division.women, level: CompetitionLevel.club),
    (
      name: 'Old Guard',
      division: Division.masters,
      level: CompetitionLevel.club,
    ),
    (name: 'Legacy', division: null, level: null),
  ];
  const lists = <List<_Div>>[
    [
      _Div(Division.mixed, CompetitionLevel.club),
      _Div(Division.open, CompetitionLevel.club),
    ],
    [
      _Div(Division.women, CompetitionLevel.college),
      _Div(Division.open, CompetitionLevel.college),
    ],
    [_Div(Division.women, CompetitionLevel.league)],
    [],
  ];
  Map<String, Object?> teamJson(FitTeam t) => {
    'name': t.name,
    'division': t.division,
    'level': t.level,
  };

  test('entry fit (entry_fit/cases.json)', () {
    checkFixture(
      'entry_fit/cases.json',
      'Entry fit: whether a team (division and level; none reads as mixed '
          'and club) can enter an event division, the first division it '
          'fits, and why it can\'t enter the event at all.',
      [
        for (final kind in HostedKind.values)
          for (final team in teams)
            for (final division in Division.values)
              for (final level in CompetitionLevel.values)
                {
                  'kind': kind.name,
                  'team': teamJson(team),
                  'divisionDoc': _Div(division, level).toJson(),
                  'problem': entryFitProblem(team, _Div(division, level), kind),
                },
        for (final kind in HostedKind.values)
          for (final team in teams)
            for (final divisions in lists)
              {
                'kind': kind.name,
                'team': teamJson(team),
                'divisions': [for (final d in divisions) d.toJson()],
                'fits': fittingDivision(team, divisions, kind)?.toJson(),
                'eventProblem': eventFitProblem(team, divisions, kind),
              },
        {'notEligibleLabel': notEligibleLabel},
      ],
    );
  });
}
