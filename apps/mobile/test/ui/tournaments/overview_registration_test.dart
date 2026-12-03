// D1: the viewer's registration dashboard on the tournament page's Overview
// tab (before the event is live). Web counterpart: the TournamentPage
// registration overview. No fees; no other team's roster; no captains chat
// for visitors.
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
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/checklist_card.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/dashboard_section.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/fill_bar.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/key_dates_timeline.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/stat_tile.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/team_strip.dart';
import 'package:frisbee_app/ui/tournaments/widgets/event_guide_cards.dart'
    show EventHeader;
import 'package:frisbee_app/ui/tournaments/widgets/hosted_live_dashboard.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_overview.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:go_router/go_router.dart';

import '../../testing/fakes.dart';
import '../../testing/hosted_tournament_fakes.dart';
import '../../ui_harness/harness.dart';

class _Chats implements TournamentChatRepository {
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

void main() {
  final now = DateTime(2026, 12, 5, 12);
  const id = 'e1';
  late FakeTeamRepository teams;
  late FakeHostedTournamentRepository repo;
  late FakeTeamPostRepository posts;
  late _Chats chats;

  Team team(String tid, String owner, {TeamKind? kind}) => Team(
    id: tid,
    name: tid == 'mine' ? 'Northside Flyers' : 'Team $tid',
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
        settings: TournamentSettings(startsAt: DateTime(2027, 1, 16, 8)),
      );

  /// Club Women (7 of 12), Club Mixed (12 of 12: full).
  void event({
    String location = 'Riverside Fields',
    String description = '',
    TournamentDirector? director,
    HostedStatus status = HostedStatus.registration,
    DateTime? firstGameAt,
    bool divisions = true,
  }) {
    final women = div('w', Division.women);
    final mixed = div('m', Division.mixed);
    repo.tournaments[id] = HostedTournament(
      id: id,
      hostId: 'host',
      hostName: 'Mesa Ultimate Club',
      name: 'Spring Fling 2027',
      startsOn: DateTime(2027, 1, 16),
      endsOn: DateTime(2027, 1, 17),
      location: location,
      description: description,
      status: status,
      director: director,
      entryDeadline: DateTime(2026, 12, 11),
      firstGameAt: firstGameAt ?? DateTime(2027, 1, 16, 8),
      divisions: divisions ? [women.summary, mixed.summary] : const [],
    );
    repo.divisions[id] = divisions ? {'w': women, 'm': mixed} : {};
    repo.entries[id] = {
      for (var i = 0; i < 7; i++)
        'w$i': TournamentEntry(
          teamId: 'w$i',
          teamName: 'Women $i',
          divisionId: 'w',
          status: EntryStatus.accepted,
        ),
      for (var i = 0; i < 12; i++)
        'm$i': TournamentEntry(
          teamId: 'm$i',
          teamName: 'Mixed $i',
          divisionId: 'm',
          status: EntryStatus.accepted,
        ),
    };
  }

  TeamPost hostPost(String pid, String body, {Map<String, Object?>? score}) =>
      TeamPost.fromMap(pid, {
        'body': body,
        'public': true,
        'authorName': 'Mesa Ultimate Club',
        'tournamentKey': repo.tournaments[id]!.followKey,
        'createdAt': now.subtract(const Duration(days: 2)),
        if (score != null) ...{'kind': 'score', 'score': score},
      });

  setUp(() {
    teams = FakeTeamRepository();
    repo = FakeHostedTournamentRepository();
    posts = FakeTeamPostRepository();
    chats = _Chats();
    teams.teams['host'] = team('host', 'director', kind: TeamKind.organization);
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

  /// Pumps the whole tournament page as [uid], on its Overview tab.
  Future<List<String>> showPage(WidgetTester tester, String uid) async {
    tester.view.physicalSize = const Size(400, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = await vmFor(tester, uid);
    final visited = <String>[];
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => HostedTournamentScreen(viewModel: vm),
        ),
        GoRoute(
          path: '/tournaments/:id/respond',
          builder: (_, s) {
            visited.add(s.uri.toString());
            return const Scaffold(body: Text('respond'));
          },
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light, routerConfig: router),
    );
    await tester.pumpAndSettle();
    return visited;
  }

  Future<void> openOverview(
    WidgetTester tester, {
    String label = 'Overview',
  }) async {
    final tab = find.widgetWithText(Tab, label);
    await tester.ensureVisible(tab);
    await tester.pumpAndSettle();
    await tester.tap(tab);
    await tester.pumpAndSettle();
  }

  /// A phone-width Overview alone (for the golden and the card checks).
  Widget overview(HostedTournamentViewModel vm, {Widget? director}) =>
      SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: HostedTournamentOverview(
          viewModel: vm,
          onMessageOrganizers: (_) {},
          onCaptainsChat: (_) {},
          onRoster: (_) {},
          onWithdraw: (_) {},
          onRespond: (_) {},
          onAllNews: () {},
          onDirections: (_) {},
          director: director,
        ),
      );

  void enter(String status) {
    repo.entries[id]!['mine'] = TournamentEntry(
      teamId: 'mine',
      teamName: 'Northside Flyers',
      divisionId: 'w',
      status: EntryStatus.values.byName(status),
      roster: [for (var i = 0; i < 4; i++) 'p$i'],
      captainIds: const ['cap'],
    );
    teams.teams['mine'] = team('mine', 'cap');
  }

  group('a viewer', () {
    testWidgets('sees the key details, divisions, dates, news and where', (
      tester,
    ) async {
      event(description: 'Two days of mixed and women play.');
      posts.posts['host'] = [
        hostPost('p1', 'Fields are confirmed at Riverside.'),
        hostPost('p2', 'Parking opens at 7.'),
      ];
      await showPage(tester, 'viewer');

      // Key details: first game, format, registration closes, roster; no fee.
      expect(find.byType(StatTile), findsNWidgets(4));
      expect(find.text('FIRST GAME'), findsOneWidget);
      expect(find.text('Sat 8:00 AM'), findsOneWidget);
      expect(find.text('Pool play + single elimination'), findsOneWidget);
      expect(find.text('REGISTRATION CLOSES'), findsOneWidget);
      expect(find.text('Fri, Dec 11'), findsWidgets);
      expect(find.text('At least 7 players'), findsOneWidget);
      expect(find.textContaining(r'$'), findsNothing);
      expect(find.textContaining('fee'), findsNothing);

      // Divisions with how full each is.
      expect(find.byType(FillBar), findsNWidgets(2));
      expect(find.text('Club Women'), findsOneWidget);
      expect(find.text('7 of 12'), findsOneWidget);
      expect(find.text('Full · waitlist'), findsOneWidget);

      // Key dates.
      expect(find.byType(KeyDatesTimeline), findsOneWidget);
      expect(find.text('Registration closes'), findsOneWidget);
      expect(find.text('Schedule posted'), findsOneWidget);
      expect(find.text('First game · goes live'), findsOneWidget);

      // Latest from the host, with a link to News.
      expect(find.text('Latest from the host'), findsOneWidget);
      expect(find.text('Fields are confirmed at Riverside.'), findsOneWidget);
      expect(find.text('Parking opens at 7.'), findsOneWidget);
      expect(find.text('All news'), findsOneWidget);

      // Where, and the description.
      expect(find.byType(DirectionsRow), findsOneWidget);
      expect(find.text('Riverside Fields'), findsWidgets);
      expect(find.text('Directions'), findsOneWidget);
      expect(find.text('Two days of mixed and women play.'), findsOneWidget);

      // Not a team admin: no strip, no checklist, no captains chat.
      expect(find.byType(TeamStrip), findsNothing);
      expect(find.byType(ChecklistCard), findsNothing);
      expect(find.text('Captains chat'), findsNothing);
    });

    testWidgets("never sees another team's roster names", (tester) async {
      event();
      repo.entries[id]!['w0'] = TournamentEntry(
        teamId: 'w0',
        teamName: 'Women 0',
        divisionId: 'w',
        status: EntryStatus.accepted,
        roster: const ['kid-uid-1', 'kid-uid-2'],
      );
      await showPage(tester, 'viewer');
      expect(find.textContaining('kid-uid'), findsNothing);
      expect(find.textContaining('roster'), findsNothing);
    });

    testWidgets('score posts stay out of "Latest from the host"', (
      tester,
    ) async {
      event();
      posts.posts['host'] = [
        hostPost(
          's1',
          'Final: A 13, B 11',
          score: const {
            'tournamentId': 'e1',
            'divisionId': 'w',
            'gameId': 'g1',
            'scoreA': 13,
            'scoreB': 11,
          },
        ),
      ];
      await showPage(tester, 'viewer');
      expect(find.text('Latest from the host'), findsNothing);
      expect(find.text('Final: A 13, B 11'), findsNothing);
    });

    testWidgets('shows only three posts, newest first', (tester) async {
      event();
      posts.posts['host'] = [
        for (var i = 0; i < 5; i++)
          TeamPost.fromMap('p$i', {
            'body': 'Post number $i',
            'public': true,
            'authorName': 'Mesa Ultimate Club',
            'tournamentKey': repo.tournaments[id]!.followKey,
            'createdAt': now.subtract(Duration(hours: i + 1)),
          }),
      ];
      await showPage(tester, 'viewer');
      expect(find.text('Post number 0'), findsOneWidget);
      expect(find.text('Post number 2'), findsOneWidget);
      expect(find.text('Post number 3'), findsNothing);
    });

    testWidgets('cards with no data are left out', (tester) async {
      event(location: '');
      repo.entries[id] = {};
      await showPage(tester, 'viewer');
      expect(find.text('Latest from the host'), findsNothing);
      expect(find.byType(DirectionsRow), findsNothing);
      // About stays: it always says who can play.
      expect(find.byKey(const Key('overview-who')), findsOneWidget);
      expect(find.text('Teams apply; the host accepts them.'), findsOneWidget);
      expect(find.byType(TeamStrip), findsNothing);
      expect(find.byKey(const Key('director-card')), findsNothing);
      // The divisions still show, with nobody in yet.
      expect(find.text('0 of 12'), findsNWidgets(2));
    });

    testWidgets('an event with no divisions has no divisions card', (
      tester,
    ) async {
      event(divisions: false);
      await showPage(tester, 'viewer');
      expect(find.byType(FillBar), findsNothing);
      expect(find.text('Divisions'), findsNothing);
    });

    testWidgets('the director shows when the event has one', (tester) async {
      event(director: const TournamentDirector(name: 'Dana Director'));
      await showPage(tester, 'viewer');
      expect(find.byKey(const Key('director-card')), findsOneWidget);
      expect(find.text('Dana Director'), findsOneWidget);
    });

    testWidgets('once registration closes the tile says so', (tester) async {
      event(status: HostedStatus.seeding);
      await showPage(tester, 'viewer');
      expect(find.text('Closed'), findsOneWidget);
    });
  });

  group('a team admin with an entered team', () {
    testWidgets('sees the team strip, with chat, roster and withdraw', (
      tester,
    ) async {
      event();
      enter('applied');
      await showPage(tester, 'cap');
      expect(find.byType(TeamStrip), findsOneWidget);
      expect(find.text('Northside Flyers'), findsWidgets);
      expect(
        find.descendant(
          of: find.byType(TeamStrip),
          matching: find.text('Applied'),
        ),
        findsOneWidget,
      );
      expect(find.textContaining('Club Women · roster 4'), findsOneWidget);
      expect(find.text('Captains chat'), findsOneWidget);
      expect(find.text('Roster'), findsWidgets);
      expect(find.text('Withdraw'), findsOneWidget);
      // No fee anywhere.
      expect(find.textContaining(r'$'), findsNothing);
      expect(find.textContaining('fee'), findsNothing);
    });

    testWidgets('the checklist follows the entry', (tester) async {
      event();
      enter('applied');
      await showPage(tester, 'cap');
      expect(find.byType(ChecklistCard), findsOneWidget);
      expect(find.text("Northside Flyers's checklist"), findsOneWidget);
      expect(find.text('Roster named'), findsOneWidget);
      expect(find.text('4 of 7 players'), findsOneWidget);
      expect(find.text('Captains'), findsOneWidget);
      expect(find.text('Name your captains'), findsNothing);
      expect(find.text('Name your roster'), findsOneWidget);
    });

    testWidgets('an accepted team with a full roster has nothing left', (
      tester,
    ) async {
      event();
      enter('accepted');
      repo.entries[id]!['mine'] = repo.entries[id]!['mine']!.copyWith(
        roster: [for (var i = 0; i < 9; i++) 'p$i'],
      );
      await showPage(tester, 'cap');
      expect(find.text('Roster named'), findsOneWidget);
      expect(find.text('9 players'), findsOneWidget);
      expect(find.text('Edit roster'), findsOneWidget);
    });

    testWidgets('Captains chat opens the existing tournament chat', (
      tester,
    ) async {
      event();
      enter('accepted');
      await showPage(tester, 'cap');
      await tester.tap(find.text('Captains chat'));
      await tester.pump();
      await tester.runAsync(() => pumpEventQueue());
      expect(chats.opened, isNotEmpty);
    });

    testWidgets('Roster opens the respond flow at the roster step', (
      tester,
    ) async {
      event();
      enter('accepted');
      final visited = await showPage(tester, 'cap');
      await tester.tap(find.widgetWithText(OutlinedButton, 'Roster'));
      await tester.pumpAndSettle();
      expect(visited, hasLength(1));
      expect(visited.single, contains('step=next'));
      expect(visited.single, contains('team=mine'));
    });

    testWidgets('Withdraw asks first, then withdraws the team', (tester) async {
      event();
      enter('accepted');
      await showPage(tester, 'cap');
      await tester.tap(find.text('Withdraw'));
      await tester.pumpAndSettle();
      expect(find.text('Withdraw Northside Flyers?'), findsOneWidget);
      // Cancelling changes nothing.
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(repo.entries[id]!['mine']!.status, EntryStatus.accepted);
      await tester.tap(find.text('Withdraw'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Withdraw'));
      await tester.pumpAndSettle();
      expect(repo.entries[id]!['mine']!.status, EntryStatus.withdrawn);
    });

    testWidgets('a withdrawn team has no strip', (tester) async {
      event();
      enter('withdrawn');
      await showPage(tester, 'cap');
      expect(find.byType(TeamStrip), findsNothing);
      expect(find.byType(ChecklistCard), findsNothing);
    });
  });

  group('invites: one Respond, as a strip (parity)', () {
    void invite(String teamId, {DateTime? replyBy}) {
      repo.entries[id]![teamId] = TournamentEntry(
        teamId: teamId,
        teamName: teamId == 'mine' ? 'Northside Flyers' : 'Southside Sirens',
        divisionId: 'w',
        status: EntryStatus.invited,
        replyBy: replyBy ?? DateTime(2026, 12, 10, 9),
      );
      teams.teams[teamId] = team(teamId, 'cap');
    }

    testWidgets('the invite the header answers has a strip and no second '
        'Respond', (tester) async {
      event();
      invite('mine');
      await showPage(tester, 'cap');
      // The header's button, once; no Respond link on the strip.
      expect(find.text('Respond to invite'), findsOneWidget);
      expect(find.text('Respond'), findsNothing);
      final strip = find.byType(TeamStrip);
      expect(strip, findsOneWidget);
      expect(
        find.descendant(of: strip, matching: find.text('Invited')),
        findsOneWidget,
      );
      expect(find.textContaining('Club Women · Reply by'), findsOneWidget);
      // No entry card with its own Respond or roster actions.
      expect(find.text('Roster & fee'), findsNothing);
      expect(find.text('Withdraw'), findsNothing);
      // An invite has neither chat link.
      expect(find.text('Captains chat'), findsNothing);
      expect(find.text('Message organizers'), findsNothing);
    });

    testWidgets('a second invite keeps its own Respond link', (tester) async {
      event();
      invite('mine');
      invite('other');
      final visited = await showPage(tester, 'cap');
      expect(find.byType(TeamStrip), findsNWidgets(2));
      expect(find.text('Respond'), findsOneWidget);
      await tester.tap(find.text('Respond'));
      await tester.pumpAndSettle();
      expect(visited, hasLength(1));
      expect(visited.single, contains('team='));
    });

    testWidgets('an expired invite says so and has no Respond', (tester) async {
      event();
      invite('mine', replyBy: DateTime(2026, 12, 1));
      await showPage(tester, 'cap');
      expect(
        find.descendant(
          of: find.byType(TeamStrip),
          matching: find.text('Invite expired'),
        ),
        findsOneWidget,
      );
      expect(find.text('Respond'), findsNothing);
      expect(find.textContaining('Reply by'), findsNothing);
    });
  });

  group('chat links on the team strip (parity)', () {
    testWidgets('a captain in the channel gets both, Captains chat first', (
      tester,
    ) async {
      event();
      enter('accepted');
      await showPage(tester, 'cap');
      final cap = find.text('Captains chat');
      final msg = find.text('Message organizers');
      expect(cap, findsOneWidget);
      expect(msg, findsOneWidget);
      expect(
        tester.getTopLeft(cap).dx < tester.getTopLeft(msg).dx ||
            tester.getTopLeft(cap).dy < tester.getTopLeft(msg).dy,
        isTrue,
      );
      await tester.tap(msg);
      await tester.pump();
      await tester.runAsync(() => pumpEventQueue());
      expect(chats.opened, ['team mine']);
    });

    testWidgets('Captains chat opens the Captains channel', (tester) async {
      event();
      enter('accepted');
      await showPage(tester, 'cap');
      await tester.tap(find.text('Captains chat'));
      await tester.pump();
      await tester.runAsync(() => pumpEventQueue());
      expect(chats.opened, ['captains']);
    });

    testWidgets('a team admin who is not a captain only has the private '
        'thread', (tester) async {
      event();
      enter('accepted');
      repo.entries[id]!['mine'] = repo.entries[id]!['mine']!.copyWith(
        captainIds: const ['someone-else'],
      );
      await showPage(tester, 'cap');
      expect(find.text('Message organizers'), findsOneWidget);
      expect(find.text('Captains chat'), findsNothing);
    });

    testWidgets('a visitor gets neither', (tester) async {
      event();
      enter('accepted');
      await showPage(tester, 'viewer');
      expect(find.text('Message organizers'), findsNothing);
      expect(find.text('Captains chat'), findsNothing);
    });
  });

  group('the registration dashboard, as decided (parity)', () {
    testWidgets('has no tags row; About says who can play', (tester) async {
      event(description: 'Two days.');
      await showPage(tester, 'viewer');
      expect(find.byKey(const Key('overview-tags')), findsNothing);
      expect(find.text('Teams apply; the host accepts them.'), findsOneWidget);
    });

    testWidgets('the strip eyebrow and the checklist read as decided', (
      tester,
    ) async {
      event();
      enter('accepted');
      await showPage(tester, 'cap');
      expect(find.text('Your team'), findsOneWidget);
      expect(find.text('Club Women · roster 4'), findsOneWidget);
      expect(find.text('Name your roster'), findsOneWidget);
    });

    testWidgets('divisions show the waitlist, and stat tiles the format sub', (
      tester,
    ) async {
      event();
      repo.entries[id]!['wl1'] = TournamentEntry(
        teamId: 'wl1',
        teamName: 'Waiting',
        divisionId: 'm',
        status: EntryStatus.waitlisted,
      );
      await showPage(tester, 'viewer');
      expect(find.text('1 on the waitlist'), findsOneWidget);
      expect(find.text('Games to 11'), findsOneWidget);
    });

    testWidgets('an event with no first-game time says "Start time to come"', (
      tester,
    ) async {
      event();
      final t = repo.tournaments[id]!;
      repo.tournaments[id] = HostedTournament(
        id: t.id,
        hostId: t.hostId,
        hostName: t.hostName,
        name: t.name,
        startsOn: t.startsOn,
        endsOn: t.endsOn,
        location: t.location,
        status: t.status,
        entryDeadline: t.entryDeadline,
        divisions: t.divisions,
      );
      await showPage(tester, 'viewer');
      expect(find.text('Start time to come'), findsOneWidget);
    });

    testWidgets('Latest from the host shows an error when the posts fail', (
      tester,
    ) async {
      event();
      posts.failTournamentPosts = true;
      await showPage(tester, 'viewer');
      expect(find.byKey(const Key('latest-error')), findsOneWidget);
    });
  });

  group('who gets the dashboard', () {
    testWidgets('the host sees the host overview, not the viewer one', (
      tester,
    ) async {
      event();
      await showPage(tester, 'director');
      await openOverview(tester);
      expect(find.byType(HostedTournamentOverview), findsNothing);
      expect(find.byType(EventHeader), findsOneWidget);
    });

    testWidgets('a live event shows the live dashboard (D2)', (tester) async {
      event(
        status: HostedStatus.live,
        firstGameAt: now.subtract(const Duration(hours: 1)),
      );
      await showPage(tester, 'viewer');
      await openOverview(tester, label: 'Live');
      expect(find.byType(HostedTournamentOverview), findsNothing);
      expect(find.byType(HostedLiveDashboard), findsOneWidget);
    });

    testWidgets('a live event before its first game still shows it', (
      tester,
    ) async {
      event(status: HostedStatus.live);
      await showPage(tester, 'viewer');
      await openOverview(tester);
      expect(find.byType(HostedTournamentOverview), findsOneWidget);
    });
  });

  group('the overview card by card', () {
    testWidgets('fits at text scale 2.0 without overflow', (tester) async {
      event(description: 'About the event.');
      enter('applied');
      posts.posts['host'] = [hostPost('p1', 'Parking opens at 7.')];
      final vm = await vmFor(tester, 'cap');
      await expectNoOverflowWithLargeText(tester, overview(vm), height: 2400);
    });

    testWidgets('meets accessibility guidelines', (tester) async {
      event();
      enter('applied');
      posts.posts['host'] = [hostPost('p1', 'Parking opens at 7.')];
      final vm = await vmFor(tester, 'cap');
      for (final theme in GoldenTheme.values) {
        await pumpInApp(tester, overview(vm), theme: theme, height: 2000);
        await expectAccessible(tester);
      }
    });
  });

  testWidgets(
    'golden: the registration overview, 360, light and dark',
    (tester) async {
      event(description: 'Two days of mixed and women play.');
      enter('applied');
      posts.posts['host'] = [
        hostPost(
          'p1',
          'Fields are confirmed at Riverside. Parking opens at 7:00 AM.',
        ),
      ];
      final vm = await vmFor(tester, 'cap');
      await expectGoldens(
        tester,
        overview(vm),
        'overview_registration',
        height: 1560,
      );
    },
    skip: goldenSkip != null,
  );
}
