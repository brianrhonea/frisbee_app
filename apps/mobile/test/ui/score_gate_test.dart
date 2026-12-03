// G2: the app's score writes under the live gate. Nothing takes a reported,
// confirmed or host-set score before its game starts, and the app never
// sends firstGameAt (it is server-only).
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/ui/error_message.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import 'package:frisbee_app/utils/command.dart';
import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';

void main() {
  // g3 (bg v t1) started ten minutes ago; g5 (t1 v me) is in two hours.
  final now = DateTime(2026, 11, 21, 11);
  late FakeHostedTournamentRepository repo;
  late FakeTeamRepository teams;

  Team team(String id, Map<String, TeamRole> members, {TeamKind? kind}) => Team(
    id: id,
    name: id,
    division: Division.mixed,
    level: CompetitionLevel.club,
    ownerId: members.keys.first,
    members: members,
    memberNames: {for (final m in members.keys) m: 'Name $m'},
    kind: kind ?? TeamKind.team,
  );

  setUp(() {
    repo = FakeHostedTournamentRepository()
      ..liveClock = (() => now)
      ..enforceScoreGate = true;
    teams = FakeTeamRepository();
    teams.teams['t1'] = team('t1', {'cap': TeamRole.owner});
    teams.teams['host'] = team('host', {
      'director': TeamRole.owner,
    }, kind: TeamKind.community);
    seedLiveTournament(repo, now: now, captains: ['cap']);
    repo.tournaments['x9'] = repo.tournaments['x9']!.copyWith(
      divisions: const [
        DivisionSummary(
          id: 'd1',
          division: Division.mixed,
          level: CompetitionLevel.club,
        ),
      ],
    );
  });

  Future<HostedTournamentViewModel> page(String uid, {DateTime? at}) async {
    final vm = HostedTournamentViewModel(
      tournamentId: 'x9',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: FakeAuthRepository(
        user: AppUser(uid: uid, email: '$uid@x.com'),
      ),
      postRepository: FakeTeamPostRepository(),
      now: () => at ?? now,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    return vm;
  }

  GroupGame gameOf(HostedTournamentViewModel vm, String id) =>
      vm.games.firstWhere((g) => g.id == id);

  String messageOf(Command<void> c) => errorMessage((c.result as Error).error);

  test(
    'a captain cannot report before the game starts, with the message',
    () async {
      final vm = await page('cap');
      final g = gameOf(vm, 'g5');
      expect(vm.scoreGateReason(g), "This game hasn't started yet.");
      await vm.report.execute((gameId: 'g5', scoreA: 13, scoreB: 9));
      expect(vm.report.error, isTrue);
      expect(messageOf(vm.report), "This game hasn't started yet.");
      expect(repo.log, isNot(contains('report g5')));
    },
  );

  test('after its start the report goes through', () async {
    final vm = await page('cap');
    expect(vm.scoreGateReason(gameOf(vm, 'g3')), isNull);
    await vm.report.execute((gameId: 'g3', scoreA: 13, scoreB: 9));
    expect(vm.report.completed, isTrue);
    expect(repo.log, contains('report g3'));
  });

  test('the host cannot set a final score before the game starts', () async {
    final vm = await page('director');
    await vm.setFinalScore.execute((gameId: 'g5', scoreA: 13, scoreB: 9));
    expect(messageOf(vm.setFinalScore), "This game hasn't started yet.");
    expect(repo.log, isNot(contains('set g5')));
    await vm.setFinalScore.execute((gameId: 'g3', scoreA: 13, scoreB: 9));
    expect(vm.setFinalScore.completed, isTrue);
    expect(repo.log, contains('set g3'));
  });

  test(
    'a confirm before the start is blocked, after it goes through',
    () async {
      // The other captain's report is already on the game.
      final list = repo.games['x9/d1']!;
      for (final id in ['g3', 'g5']) {
        final i = list.indexWhere((g) => g.id == id);
        list[i] = list[i].copyWith(
          status: GameStatus.reported,
          report: () =>
              const ScoreReport(scoreA: 9, scoreB: 13, byTeamId: 'bg'),
        );
      }
      list[list.indexWhere((g) => g.id == 'g5')] = list
          .firstWhere((g) => g.id == 'g5')
          .copyWith(
            report: () =>
                const ScoreReport(scoreA: 9, scoreB: 13, byTeamId: 'me'),
          );
      final vm = await page('cap');
      await vm.confirm.execute(gameOf(vm, 'g5'));
      expect(messageOf(vm.confirm), "This game hasn't started yet.");
      expect(repo.log, isNot(contains('confirm g5')));
      await vm.confirm.execute(gameOf(vm, 'g3'));
      expect(vm.confirm.completed, isTrue);
      expect(repo.log, contains('confirm g3'));
    },
  );

  test(
    'a rules refusal just after the start reads as the same message',
    () async {
      // g3 started four minutes ago by the phone's clock; the server's clock
      // is behind and still refuses.
      final list = repo.games['x9/d1']!;
      final i = list.indexWhere((g) => g.id == 'g3');
      list[i] = list[i].copyWith(
        startsAt: now.subtract(const Duration(minutes: 4)),
      );
      repo.liveClock = () => now.subtract(const Duration(hours: 1));
      final vm = await page('cap');
      expect(vm.scoreGateReason(gameOf(vm, 'g3')), isNull);
      await vm.report.execute((gameId: 'g3', scoreA: 13, scoreB: 9));
      expect(messageOf(vm.report), "This game hasn't started yet.");
    },
  );

  test(
    'a rules refusal long after the start keeps the generic message',
    () async {
      repo.liveClock = () => now.subtract(const Duration(hours: 1));
      final vm = await page('cap', at: now.add(const Duration(hours: 1)));
      await vm.report.execute((gameId: 'g3', scoreA: 13, scoreB: 9));
      expect(messageOf(vm.report), "You don't have permission to do that.");
    },
  );

  test('a game without a time follows the event first game', () async {
    final list = repo.games['x9/d1']!;
    final i = list.indexWhere((g) => g.id == 'g5');
    final g = list[i];
    list[i] = GroupGame(
      id: g.id,
      order: g.order,
      stage: g.stage,
      round: g.round,
      label: g.label,
      field: g.field,
      teamA: g.teamA,
      teamB: g.teamB,
    );
    // No firstGameAt: the event's first day starts at midnight, now is past.
    final vm = await page('cap');
    expect(vm.scoreGateReason(gameOf(vm, 'g5')), isNull);
    final before = await page('cap', at: DateTime(2026, 11, 20, 12));
    expect(before.scoreGateReason(gameOf(before, 'g5')), isNotNull);
  });

  test('going live waits for the first game', () async {
    repo.tournaments['x9'] = repo.tournaments['x9']!.copyWith(
      status: HostedStatus.scheduled,
      firstGameAt: () => now.add(const Duration(hours: 1)),
    );
    // A final score exists (from before), but the first game is in an hour.
    await page('director');
    await pumpEventQueue();
    expect(repo.tournaments['x9']!.status, HostedStatus.scheduled);

    repo.tournaments['x9'] = repo.tournaments['x9']!.copyWith(
      firstGameAt: () => now.subtract(const Duration(hours: 3)),
    );
    await page('director');
    await pumpEventQueue();
    expect(repo.tournaments['x9']!.status, HostedStatus.live);
  });

  test('the app never writes firstGameAt back', () {
    final t = repo.tournaments['x9']!.copyWith(
      firstGameAt: () => now.add(const Duration(hours: 1)),
    );
    expect(t.firstGameAt, isNotNull);
    expect(t.toMap().containsKey('firstGameAt'), isFalse);
  });
}
