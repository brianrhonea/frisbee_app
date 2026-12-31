// A tournament page on the in-memory fakes, for the viewer's live dashboard
// and the host's Manage tabs (the tournament dashboard package, wave 4).
// Synthetic data only.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/tournament_chat/tournament_chat_repository.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:go_router/go_router.dart';

import '../../../testing/fakes.dart';
import '../../../testing/hosted_tournament_fakes.dart';

class FakeChats implements TournamentChatRepository {
  final opened = <String>[];

  @override
  bool get available => true;

  @override
  Future<Result<String>> openCaptains(String tournamentId) async {
    opened.add('captains');
    return const Result.ok('c');
  }

  @override
  Future<Result<String>> openTeam(String tournamentId, String teamId) async {
    opened.add('team $teamId');
    return const Result.ok('t');
  }
}

/// Two divisions (Club Women, Club Mixed) of "Spring Fling 2027", hosted by
/// "Mesa Ultimate Club" (the host team's owner is `director`).
class PageKit {
  PageKit({DateTime? now}) : now = now ?? DateTime(2027, 1, 16, 10) {
    teams.teams['host'] = team('host', 'director', kind: TeamKind.organization);
  }

  final DateTime now;
  static const id = 'e1';
  final teams = FakeTeamRepository();
  final repo = FakeHostedTournamentRepository();
  final posts = FakeTeamPostRepository();
  final chats = FakeChats();

  /// Where the page pushed to.
  final visited = <String>[];

  Team team(String tid, String owner, {TeamKind? kind, String? name}) => Team(
    id: tid,
    name: name ?? (tid == 'mine' ? 'Northside Flyers' : 'Team $tid'),
    division: Division.women,
    level: CompetitionLevel.club,
    ownerId: owner,
    members: {owner: TeamRole.owner},
    memberNames: {owner: 'Name $owner'},
    kind: kind ?? TeamKind.team,
  );

  TournamentDivision div(String did, Division d, {int max = 12}) =>
      TournamentDivision(
        id: did,
        division: d,
        level: CompetitionLevel.club,
        maxTeams: max,
        seeds: [for (var i = 0; i < 4; i++) '$did$i'],
        settings: TournamentSettings(startsAt: DateTime(2027, 1, 16, 8)),
      );

  /// The event with Club Women ('w') and Club Mixed ('m'); [entries] are
  /// accepted teams per division unless [fill] says otherwise.
  void event({
    HostedStatus status = HostedStatus.live,
    DateTime? firstGameAt,
    int women = 4,
    int mixed = 4,
    int womenMax = 12,
    int mixedMax = 12,
    String location = 'Riverside Fields',
    HostedKind kind = HostedKind.tournament,
    bool spotFee = false,
  }) {
    final w = div('w', Division.women, max: womenMax);
    final m = div('m', Division.mixed, max: mixedMax);
    repo.tournaments[id] = HostedTournament(
      id: id,
      hostId: 'host',
      hostName: 'Mesa Ultimate Club',
      name: 'Spring Fling 2027',
      startsOn: DateTime(2027, 1, 16),
      endsOn: DateTime(2027, 1, 17),
      location: location,
      status: status,
      kind: kind,
      entryDeadline: DateTime(2026, 12, 11),
      firstGameAt: firstGameAt ?? DateTime(2027, 1, 16, 8),
      divisions: [w.summary, m.summary],
      bidFee: spotFee
          ? const BidFee(amountCents: 5000, instructions: 'Pay the director.')
          : null,
    );
    repo.divisions[id] = {'w': w, 'm': m};
    repo.entries[id] = {
      for (var i = 0; i < women; i++)
        'w$i': TournamentEntry(
          teamId: 'w$i',
          teamName: 'Women $i',
          divisionId: 'w',
          status: EntryStatus.accepted,
          roster: [for (var k = 0; k < 8; k++) 'p$k'],
        ),
      for (var i = 0; i < mixed; i++)
        'm$i': TournamentEntry(
          teamId: 'm$i',
          teamName: 'Mixed $i',
          divisionId: 'm',
          status: EntryStatus.accepted,
          roster: [for (var k = 0; k < 8; k++) 'p$k'],
        ),
    };
  }

  /// The signed-in user `cap` runs Northside Flyers, which is in Club Women
  /// (seeded, captained by `cap`).
  void myTeam({EntryStatus status = EntryStatus.accepted}) {
    teams.teams['mine'] = team('mine', 'cap');
    final w = repo.divisions[id]!['w']!;
    repo.divisions[id]!['w'] = w.copyWith(
      seeds: ['mine', ...w.seeds],
      captains: {
        'mine': ['cap'],
      },
    );
    repo.entries[id]!['mine'] = TournamentEntry(
      teamId: 'mine',
      teamName: 'Northside Flyers',
      divisionId: 'w',
      status: status,
      roster: [for (var k = 0; k < 8; k++) 'p$k'],
      captainIds: const ['cap'],
    );
  }

  /// An application (or another status) from [teamId] into [divisionId].
  void entry(
    String teamId,
    String name,
    String divisionId, {
    EntryStatus status = EntryStatus.applied,
    int roster = 4,
    DateTime? updatedAt,
  }) {
    repo.entries[id]![teamId] = TournamentEntry(
      teamId: teamId,
      teamName: name,
      divisionId: divisionId,
      status: status,
      roster: [for (var k = 0; k < roster; k++) 'p$k'],
      captainIds: const ['cap'],
      updatedAt: updatedAt,
    );
  }

  GroupGame game(
    String gid,
    String a,
    String b, {
    int order = 0,
    int round = 1,
    int field = 1,
    DateTime? startsAt,
    GameStatus status = GameStatus.scheduled,
    int? scoreA,
    int? scoreB,
    String? pool = 'A',
    GameStage stage = GameStage.pool,
    ScoreReport? report,
    LiveScore? live,
  }) => GroupGame(
    id: gid,
    order: order,
    stage: stage,
    round: round,
    label: 'Pool $pool · Round $round',
    poolId: stage == GameStage.pool ? pool : null,
    field: field,
    startsAt: startsAt,
    teamA: a,
    teamB: b,
    status: status,
    scoreA: scoreA,
    scoreB: scoreB,
    report: report,
    live: live,
  );

  /// A running score updated a minute before [now].
  LiveScore running(int a, int b) => LiveScore(
    scoreA: a,
    scoreB: b,
    startedAt: now.subtract(const Duration(minutes: 30)),
    updatedAt: now.subtract(const Duration(minutes: 1)),
  );

  void games(String divisionId, List<GroupGame> list) =>
      repo.games['$id/$divisionId'] = list;

  TeamPost hostPost(
    String pid,
    String body, {
    Duration ago = const Duration(),
  }) => TeamPost.fromMap(pid, {
    'body': body,
    'public': true,
    'authorName': 'Mesa Ultimate Club',
    'tournamentKey': repo.tournaments[id]!.followKey,
    'createdAt': now.subtract(ago),
  });

  TeamPost scorePost(
    String pid, {
    required String a,
    required int sa,
    required String b,
    required int sb,
    Duration ago = const Duration(minutes: 18),
  }) => TeamPost.fromMap(pid, {
    'body': '$a $sa, $b $sb',
    'public': true,
    'authorName': 'Final scores',
    'kind': 'score',
    'tournamentKey': repo.tournaments[id]!.followKey,
    'createdAt': now.subtract(ago),
    'score': {
      'tournamentId': id,
      'divisionId': 'w',
      'gameId': pid,
      'teamAName': a,
      'teamBName': b,
      'scoreA': sa,
      'scoreB': sb,
      'divisionLabel': 'Club Women',
      'roundLabel': 'Pool A',
    },
  });

  Future<HostedTournamentViewModel> vmFor(
    WidgetTester tester,
    String uid,
  ) async {
    late HostedTournamentViewModel vm;
    await tester.runAsync(() async {
      vm = HostedTournamentViewModel(
        tournamentId: id,
        tournamentRepository: repo,
        teamRepository: teams,
        postRepository: posts,
        chatRepository: chats,
        authRepository: FakeAuthRepository(
          user: AppUser(uid: uid, email: '$uid@x.com', displayName: uid),
        ),
        now: () => now,
      );
      await pumpEventQueue();
    });
    addTearDown(vm.dispose);
    return vm;
  }

  /// Pumps the whole tournament page as [uid] on a tall phone.
  Future<HostedTournamentViewModel> showPage(
    WidgetTester tester,
    String uid, {
    String? initialTab,
  }) async {
    tester.view.physicalSize = const Size(400, 3200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = await vmFor(tester, uid);
    Widget stub(String text) => Scaffold(body: Text(text));
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              HostedTournamentScreen(viewModel: vm, initialTab: initialTab),
        ),
        GoRoute(
          path: '/tournaments/:id/respond',
          builder: (_, s) {
            visited.add(s.uri.toString());
            return stub('respond');
          },
        ),
        GoRoute(
          path: '/tournaments/:id/edit',
          builder: (_, s) {
            visited.add(s.uri.toString());
            return stub('edit');
          },
        ),
        GoRoute(
          path: '/messages/:id',
          builder: (_, s) {
            visited.add(s.uri.toString());
            return stub('conversation');
          },
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light, routerConfig: router),
    );
    await tester.pumpAndSettle();
    return vm;
  }
}
