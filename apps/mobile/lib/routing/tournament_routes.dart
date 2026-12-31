import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../data/repositories/discover/discover_repository.dart';
import '../data/services/shared_preferences_service.dart';
import '../domain/models/hosted_tournament.dart' show HostedType;
import '../ui/core/ui/view_model_host.dart';
import '../ui/tournaments/view_models/hosted_tournament_form_viewmodel.dart';
import '../ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import '../ui/tournaments/view_models/hosted_tournaments_viewmodel.dart';
import '../ui/tournaments/view_models/player_signups_viewmodel.dart';
import '../ui/tournaments/view_models/host_event_viewmodel.dart';
import '../ui/tournaments/view_models/live_draft_viewmodel.dart';
import '../ui/tournaments/view_models/respond_viewmodel.dart';
import '../ui/tournaments/view_models/team_draft_viewmodel.dart';
import '../ui/tournaments/widgets/hosted_bracket_screen.dart';
import '../ui/tournaments/widgets/hosted_tournament_form_screen.dart';
import '../ui/tournaments/widgets/hosted_tournament_screen.dart';
import '../ui/tournaments/widgets/hosted_tournaments_list.dart';
import '../ui/tournaments/widgets/host_event_screen.dart';
import '../ui/tournaments/widgets/live_draft_screen.dart';
import '../ui/tournaments/widgets/respond_screen.dart';
import '../ui/tournaments/widgets/team_draft_screen.dart';
import 'routes.dart';

/// Hosted tournaments: finding them, hosting one, its page and editing
/// it. Shared by the app and the website's signed-in routes.
List<GoRoute> hostedTournamentRoutes() => [
  GoRoute(
    path: Routes.tournaments,
    builder: (_, _) => ViewModelHost(
      key: const ValueKey('find-tournaments'),
      create: (c) => HostedTournamentsViewModel(
        tournamentRepository: c.read(),
        authRepository: c.read(),
        discoverRepository: c.read<DiscoverRepository?>(),
      ),
      builder: (_, vm) => FindTournamentsScreen(viewModel: vm),
    ),
    routes: [
      GoRoute(
        path: 'host',
        builder: (_, _) => ViewModelHost(
          key: const ValueKey('host-event'),
          create: (c) => HostEventViewModel(
            teamRepository: c.read(),
            authRepository: c.read(),
            prefs: _devicePrefs(),
          ),
          builder: (_, vm) => HostEventScreen(viewModel: vm),
        ),
      ),
      GoRoute(
        path: 'new',
        builder: (_, state) {
          final host = state.uri.queryParameters['host'] ?? '';
          final type = HostedType.values
              .asNameMap()[state.uri.queryParameters['type']];
          return ViewModelHost(
            key: ValueKey('host-tournament-$host-${type?.name}'),
            create: (c) => HostedTournamentFormViewModel(
              hostId: host,
              type: type,
              tournamentRepository: c.read(),
              teamRepository: c.read(),
              authRepository: c.read(),
              profileRepository: c.read(),
            ),
            builder: (_, vm) => HostedTournamentFormScreen(viewModel: vm),
          );
        },
      ),
      GoRoute(
        path: ':tournamentId',
        builder: (_, state) {
          final id = state.pathParameters['tournamentId']!;
          return ViewModelHost(
            key: ValueKey('tournament-$id'),
            create: (c) => HostedTournamentViewModel(
              tournamentId: id,
              tournamentRepository: c.read(),
              teamRepository: c.read(),
              authRepository: c.read(),
              postRepository: c.read(),
              followRepository: c.read(),
              notificationRepository: c.read(),
              paymentRepository: readOptional(c),
              chatRepository: readOptional(c),
            ),
            builder: (_, vm) => ViewModelHost(
              key: ValueKey('tournament-signups-$id'),
              create: (c) => PlayerSignupsViewModel(
                tournamentId: id,
                tournamentRepository: c.read(),
                authRepository: c.read(),
                paymentRepository: readOptional(c),
              ),
              builder: (_, signups) => HostedTournamentScreen(
                viewModel: vm,
                signups: signups,
                fallbackHostId: state.uri.queryParameters['host'],
                openGameId: state.uri.queryParameters['game'],
                openDivisionId: state.uri.queryParameters['division'],
                initialTab: state.uri.queryParameters['tab'],
              ),
            ),
          );
        },
        routes: [
          // The respond flow (invite notifications link here, as on the
          // website): Respond, Roster, Payment, then Request confirmed!
          GoRoute(
            path: 'respond',
            builder: (_, state) {
              final id = state.pathParameters['tournamentId']!;
              final team = state.uri.queryParameters['team'];
              final step = state.uri.queryParameters['step'];
              return ViewModelHost(
                key: ValueKey('respond-$id-$team-$step'),
                create: (c) => RespondViewModel(
                  tournamentId: id,
                  teamId: team,
                  step: step,
                  tournamentRepository: c.read(),
                  teamRepository: c.read(),
                  authRepository: c.read(),
                ),
                builder: (_, vm) => RespondScreen(viewModel: vm),
              );
            },
          ),
          GoRoute(
            path: 'draft/:divisionId',
            builder: (_, state) {
              final id = state.pathParameters['tournamentId']!;
              final division = state.pathParameters['divisionId']!;
              return ViewModelHost(
                key: ValueKey('draft-$id-$division'),
                create: (c) => TeamDraftViewModel(
                  tournamentId: id,
                  divisionId: division,
                  tournamentRepository: c.read(),
                ),
                builder: (_, vm) => TeamDraftScreen(viewModel: vm),
              );
            },
          ),
          GoRoute(
            path: 'live-draft/:divisionId',
            builder: (_, state) {
              final id = state.pathParameters['tournamentId']!;
              final division = state.pathParameters['divisionId']!;
              return ViewModelHost(
                key: ValueKey('live-draft-$id-$division'),
                create: (c) => LiveDraftViewModel(
                  tournamentId: id,
                  divisionId: division,
                  tournamentRepository: c.read(),
                  teamRepository: c.read(),
                  authRepository: c.read(),
                ),
                builder: (_, vm) => LiveDraftScreen(viewModel: vm),
              );
            },
          ),
          GoRoute(
            path: 'bracket/:divisionId',
            builder: (_, state) {
              final id = state.pathParameters['tournamentId']!;
              final division = state.pathParameters['divisionId']!;
              return ViewModelHost(
                key: ValueKey('bracket-$id-$division'),
                create: (c) => HostedTournamentViewModel(
                  tournamentId: id,
                  tournamentRepository: c.read(),
                  teamRepository: c.read(),
                  authRepository: c.read(),
                  postRepository: c.read(),
                  followRepository: c.read(),
                  notificationRepository: c.read(),
                ),
                builder: (_, vm) =>
                    HostedBracketScreen(viewModel: vm, divisionId: division),
              );
            },
          ),
          GoRoute(
            path: 'edit',
            builder: (_, state) {
              final id = state.pathParameters['tournamentId']!;
              return ViewModelHost(
                key: ValueKey('edit-tournament-$id'),
                create: (c) => HostedTournamentFormViewModel(
                  tournamentId: id,
                  tournamentRepository: c.read(),
                  teamRepository: c.read(),
                  authRepository: c.read(),
                  profileRepository: c.read(),
                ),
                builder: (_, vm) => HostedTournamentFormScreen(viewModel: vm),
              );
            },
          ),
        ],
      ),
    ],
  ),
];

/// Device storage for the host picker's remembered choice, or null where it
/// is not set up (it then keeps the default host).
SharedPreferencesService? _devicePrefs() {
  try {
    return SharedPreferencesService();
  } catch (_) {
    return null;
  }
}
