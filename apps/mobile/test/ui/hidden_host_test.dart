// A hidden host (`tournaments/{id}.hostHidden`, API 0.62.0): the event shows
// the host's name and verified badge as plain text, with no link to its page.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/layout.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/event_guide_cards.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';

HostedTournament _event({bool hidden = false, bool official = false}) =>
    HostedTournament(
      id: 'e1',
      hostId: 'org',
      hostName: 'Hylite Events',
      name: 'Opening Day',
      startsOn: DateTime(2027, 6, 3),
      hostOfficial: official,
      hostHidden: hidden,
    );

/// Teams whose watch fails the way a non-member's read of a private team
/// does under the rules.
class _DeniedTeams extends FakeTeamRepository {
  @override
  Stream<Team?> watchTeam(String teamId) =>
      Stream.error(Exception('permission-denied'));
}

void main() {
  test('hostHidden reads from the document and defaults to false', () {
    final base = {
      'hostId': 'org',
      'hostName': 'Hylite Events',
      'name': 'Opening Day',
    };
    expect(HostedTournament.fromMap('e', base).hostHidden, isFalse);
    expect(
      HostedTournament.fromMap('e', {...base, 'hostHidden': true}).hostHidden,
      isTrue,
    );
    expect(
      HostedTournament.fromMap('e', {...base, 'hostHidden': 'yes'}).hostHidden,
      isFalse,
    );
    // The app never writes it, and a copy keeps it.
    expect(_event(hidden: true).toMap().containsKey('hostHidden'), isFalse);
    expect(_event(hidden: true).copyWith(name: 'x').hostHidden, isTrue);
  });

  group('the event header', () {
    String? opened;

    Future<void> show(WidgetTester tester, HostedTournament t) async {
      opened = null;
      await tester.pumpWidget(
        MaterialApp.router(
          theme: AppTheme.light,
          routerConfig: GoRouter(
            initialLocation: '/',
            routes: [
              GoRoute(
                path: '/',
                builder: (_, _) => Scaffold(
                  body: ListView(children: [EventHeader(tournament: t)]),
                ),
              ),
              GoRoute(
                path: '/over/teams/:id',
                builder: (_, state) {
                  opened = state.uri.toString();
                  return const Scaffold(body: Text('team page'));
                },
              ),
            ],
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pumpAndSettle();
    }

    testWidgets('a normal host is a link to its page', (tester) async {
      await show(tester, _event());
      expect(find.text('Hosted by Hylite Events'), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right), findsOneWidget);
      expect(find.byType(OfficialBadge), findsNothing);
      await tester.tap(find.text('Hosted by Hylite Events'));
      await tester.pumpAndSettle();
      expect(opened, isNotNull);
      expect(find.text('team page'), findsOneWidget);
    });

    testWidgets('a hidden host is plain text with the verified badge', (
      tester,
    ) async {
      await show(tester, _event(hidden: true, official: true));
      expect(find.text('Hosted by Hylite Events'), findsOneWidget);
      expect(find.byType(OfficialBadge), findsOneWidget);
      expect(find.text('Hylite verified'), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right), findsNothing);
      await tester.tap(find.text('Hosted by Hylite Events'));
      await tester.pumpAndSettle();
      expect(opened, isNull);
      expect(find.text('team page'), findsNothing);
    });

    testWidgets('hidden shows the badge even if hostOfficial is missing', (
      tester,
    ) async {
      await show(tester, _event(hidden: true));
      expect(find.byType(OfficialBadge), findsOneWidget);
    });
  });

  group('the event page view model', () {
    test('a non-member failing to read the host team shows no error', () async {
      final repo = FakeHostedTournamentRepository();
      repo.tournaments['e1'] = _event(hidden: true, official: true);
      final vm = HostedTournamentViewModel(
        tournamentId: 'e1',
        tournamentRepository: repo,
        teamRepository: _DeniedTeams(),
        authRepository: FakeAuthRepository(
          user: const AppUser(uid: 'u', email: 'u@x.com', displayName: 'U'),
        ),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.loaded, isTrue);
      expect(vm.error, isNull, reason: 'the host read fails quietly');
      expect(vm.tournament?.hostHidden, isTrue);
      expect(vm.tournament?.hostName, 'Hylite Events');
      expect(vm.isManager, isFalse);
    });

    test('a missing host team (null) is quiet too', () async {
      final repo = FakeHostedTournamentRepository();
      repo.tournaments['e1'] = _event(hidden: true);
      final vm = HostedTournamentViewModel(
        tournamentId: 'e1',
        tournamentRepository: repo,
        teamRepository: FakeTeamRepository(),
        authRepository: FakeAuthRepository(
          user: const AppUser(uid: 'u', email: 'u@x.com', displayName: 'U'),
        ),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.error, isNull);
      expect(vm.isManager, isFalse);
    });
  });
}
