// G3: automatic score posts render as a final-score tile (tournament News,
// the Home feed) and open the tournament on that game; a malformed score is
// an ordinary text post; the host team's own page leaves them out.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/ui/teams/view_models/team_home_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_widgets.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/live_game_card.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  final now = DateTime(2026, 12, 5, 15);

  TeamPost scorePost({
    Object? score,
    String body = 'Final: A 13, B 11',
    String? tournamentKey,
  }) => TeamPost.fromMap('score_d1_g1', {
    'tournamentKey': ?tournamentKey,
    'kind': 'score',
    'body': body,
    'public': true,
    'authorName': 'Final scores',
    'createdAt': now,
    'score':
        score ??
        {
          'tournamentId': 'x9',
          'divisionId': 'd1',
          'gameId': 'g1',
          'teamAName': 'Boulder Gold',
          'teamBName': 'Northside Flyers',
          'scoreA': 13,
          'scoreB': 11,
          'divisionLabel': 'Club Mixed',
          'roundLabel': 'Pool A',
          'finalAt': now.subtract(const Duration(minutes: 18)),
        },
  });

  Widget routed(
    TeamPost post,
    List<String> visited, {
    VoidCallback? onEdit,
    VoidCallback? onDelete,
  }) => MaterialApp.router(
    theme: ThemeData(),
    routerConfig: GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => Scaffold(
            body: TeamPostCard(
              post: post,
              teamName: 'Front Range Ultimate',
              teamId: 'host',
              now: now,
              loadImage: (_) async => throw UnimplementedError(),
              onEdit: onEdit,
              onDelete: onDelete,
            ),
          ),
        ),
        GoRoute(
          path: '/tournaments/:id',
          builder: (_, s) {
            visited.add(s.uri.toString());
            return const Scaffold(body: Text('tournament page'));
          },
        ),
      ],
    ),
  );

  testWidgets('a score post shows the final tile, not the text body', (
    tester,
  ) async {
    await tester.pumpWidget(routed(scorePost(), []));
    expect(find.byType(ScorePostTile), findsOneWidget);
    expect(find.textContaining('Boulder Gold'), findsOneWidget);
    expect(find.textContaining('Northside Flyers'), findsOneWidget);
    expect(find.text('Final'), findsOneWidget);
    expect(find.textContaining('Club Mixed · Pool A · '), findsOneWidget);
    // The generated text is not shown beside it.
    expect(find.text('Final: A 13, B 11'), findsNothing);
  });

  testWidgets('tapping it opens the tournament on that game', (tester) async {
    final visited = <String>[];
    await tester.pumpWidget(routed(scorePost(), visited));
    await tester.tap(find.byType(ScorePostTile));
    await tester.pumpAndSettle();
    expect(find.text('tournament page'), findsOneWidget);
    expect(visited, ['/tournaments/x9?division=d1&game=g1']);
  });

  testWidgets('a malformed score renders as a normal text post', (
    tester,
  ) async {
    await tester.pumpWidget(
      routed(scorePost(score: {'tournamentId': 'x9', 'scoreA': 'many'}), []),
    );
    expect(find.byType(ScorePostTile), findsNothing);
    expect(find.text('Final: A 13, B 11'), findsOneWidget);
  });

  testWidgets('the link carries ?host= when the tournament key matches', (
    tester,
  ) async {
    final visited = <String>[];
    await tester.pumpWidget(
      routed(scorePost(tournamentKey: 'tournament_grp1_x9'), visited),
    );
    await tester.tap(find.byType(ScorePostTile));
    await tester.pumpAndSettle();
    expect(visited, ['/tournaments/x9?host=grp1&division=d1&game=g1']);
  });

  test('scoreLinkHost: only a key for the same tournament names a host', () {
    expect(scoreLinkHost('tournament_grp1_x9', 'x9'), 'grp1');
    expect(scoreLinkHost('tournament_grp1_other', 'x9'), isNull);
    expect(scoreLinkHost('team_grp1', 'x9'), isNull);
    expect(scoreLinkHost(null, 'x9'), isNull);
  });

  testWidgets('a score post has no Edit or Delete menu, even for editors', (
    tester,
  ) async {
    await tester.pumpWidget(
      routed(scorePost(), [], onEdit: () {}, onDelete: () {}),
    );
    expect(find.byType(ScorePostTile), findsOneWidget);
    expect(find.byType(PopupMenuButton), findsNothing);
    expect(find.text('Edit'), findsNothing);
    expect(find.text('Delete'), findsNothing);
    expect(find.byIcon(Icons.more_vert), findsNothing);
  });

  testWidgets('a score missing a team name reads as plain text, not Team A/B', (
    tester,
  ) async {
    await tester.pumpWidget(
      routed(
        scorePost(
          score: {
            'tournamentId': 'x9',
            'divisionId': 'd1',
            'gameId': 'g1',
            'teamAName': '',
            'teamBName': 'Northside Flyers',
            'scoreA': 13,
            'scoreB': 11,
          },
        ),
        [],
      ),
    );
    expect(find.byType(ScorePostTile), findsNothing);
    expect(find.text('Team A'), findsNothing);
    expect(find.text('Final: A 13, B 11'), findsOneWidget);
  });

  testWidgets('an ordinary post is unchanged', (tester) async {
    final post = TeamPost.fromMap('p1', {
      'body': 'Practice moved to 6',
      'authorName': 'Sam',
      'createdAt': now,
    });
    await tester.pumpWidget(routed(post, []));
    expect(find.byType(ScorePostTile), findsNothing);
    expect(find.text('Practice moved to 6'), findsOneWidget);
  });

  testWidgets('the score tile fits at 360 in light and dark', (tester) async {
    for (final theme in GoldenTheme.values) {
      await pumpInApp(
        tester,
        TeamPostCard(
          post: scorePost(),
          teamName: 'Front Range Ultimate',
          loadImage: (_) async => throw UnimplementedError(),
          now: now,
        ),
        theme: theme,
      );
      expect(find.byType(ScorePostTile), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });

  test("the host team's own page leaves score posts out", () async {
    final teams = FakeTeamRepository();
    final team = teamWith({
      'owner': TeamRole.owner,
      testUser.uid: TeamRole.player,
    });
    teams.teams[team.id] = team;
    teams.listings[team.id] = TeamListing.of(team);
    final posts = FakeTeamPostRepository();
    posts.posts[team.id] = [
      scorePost(),
      TeamPost.fromMap('p1', {
        'body': 'Welcome',
        'public': true,
        'createdAt': now.subtract(const Duration(days: 1)),
      }),
    ];
    final vm = TeamHomeViewModel(
      teamId: team.id,
      teamRepository: teams,
      eventRepository: FakeEventRepository(),
      teamPostRepository: posts,
      authRepository: FakeAuthRepository(user: testUser),
      filePicker: FakeFilePickerService(),
      chatRepository: FakeChatRepository(),
      clock: () => now,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect([for (final p in vm.posts) p.id], ['p1']);
    expect(vm.posts.any((p) => p.isScore), isFalse);
  });

  test(
    "the host team's page hides every kind=score post, malformed or not",
    () async {
      final teams = FakeTeamRepository();
      final team = teamWith({
        'owner': TeamRole.owner,
        testUser.uid: TeamRole.player,
      });
      teams.teams[team.id] = team;
      teams.listings[team.id] = TeamListing.of(team);
      final posts = FakeTeamPostRepository();
      posts.posts[team.id] = [
        scorePost(score: {'tournamentId': 'x9', 'scoreA': 'many'}),
        TeamPost.fromMap('p1', {
          'body': 'Welcome',
          'public': true,
          'createdAt': now.subtract(const Duration(days: 1)),
        }),
      ];
      final vm = TeamHomeViewModel(
        teamId: team.id,
        teamRepository: teams,
        eventRepository: FakeEventRepository(),
        teamPostRepository: posts,
        authRepository: FakeAuthRepository(user: testUser),
        filePicker: FakeFilePickerService(),
        chatRepository: FakeChatRepository(),
        clock: () => now,
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect([for (final p in vm.posts) p.id], ['p1']);
    },
  );
}
