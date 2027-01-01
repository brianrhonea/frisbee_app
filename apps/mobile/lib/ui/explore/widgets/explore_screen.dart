import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderAbstractViewport;
import 'package:go_router/go_router.dart';

import '../../../domain/models/discover.dart';
import '../../../domain/models/hosted_tournament.dart';

import '../../../domain/models/player_profile.dart';
import '../../../domain/models/team.dart';
import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/cover_card.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/filter_chips.dart';
import '../../core/ui/status_pill.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/scoreboard.dart';
import '../../core/ui/status_views.dart';
import '../../teams/view_models/team_search_viewmodel.dart';
import '../../tournaments/view_models/hosted_tournaments_viewmodel.dart';
import '../../tournaments/widgets/hosted_tournament_screen.dart'
    show hostedDates;
import '../../tournaments/widgets/hosted_tournaments_list.dart'
    show HostedStatusFilterBar;
import '../view_models/explore_viewmodel.dart';
import '../view_models/nearby_viewmodel.dart';
import '../view_models/player_search_viewmodel.dart';
import 'explore_cards.dart';
import 'nearby_section.dart';
import '../../core/ui/app_search_field.dart';
import '../../core/ui/skeleton.dart';
import '../../shell/widgets/app_shell.dart' show ProfileButton, SearchField;

/// Discover: one place to find things. Search players, teams, communities,
/// tournaments and leagues in one box, narrowed by the filter chips; with
/// no search, what's live now, the tournaments and leagues coming up (the
/// old Events tab's "Find events", with its status filter and Host), recent
/// results, a rankings preview and ways to jump in (Learn to play, start a
/// team or community).
class ExploreScreen extends StatefulWidget {
  const ExploreScreen({
    super.key,
    required this.viewModel,
    required this.players,
    this.explore,
    this.events,
    this.nearby,
    this.initialQuery = '',
    this.initialFilter,
  });

  final TeamSearchViewModel viewModel;
  final PlayerSearchViewModel players;

  /// Tournaments, results and rankings; null shows search alone.
  final ExploreViewModel? explore;

  /// Every upcoming tournament and league, to filter by status and search
  /// (what "Find events" listed); null shows Explore's preview instead.
  final HostedTournamentsViewModel? events;

  /// "Near you", under the search box with the All chip and an empty box;
  /// null where there's none.
  final NearbyViewModel? nearby;

  /// Search text from the top bar's search field.
  final String initialQuery;

  /// Filter to start with; null for All.
  final ExploreFilter? initialFilter;

  @override
  State<ExploreScreen> createState() => _ExploreScreenState();
}

/// The kinds of hosted event each event filter keeps.
const _eventKinds = {
  ExploreFilter.tournaments: {HostedType.tournament, HostedType.hat},
  ExploreFilter.leagues: {HostedType.league},
};

class _ExploreScreenState extends State<ExploreScreen> {
  TeamSearchViewModel get vm => widget.viewModel;
  PlayerSearchViewModel get players => widget.players;
  late final _text = TextEditingController(text: widget.initialQuery);
  Timer? _debounce;

  /// The picked chip; null for All.
  ExploreFilter? _only;

  bool get _hasEvents => widget.explore != null || widget.events != null;

  /// A refused join (the server's checks, e.g. a club team's age rule).
  void _onJoin() {
    if (vm.join.error) {
      showErrorSnackBar(context, vm.join.result);
      vm.join.clearResult();
    }
  }

  void _search(String text) {
    vm.search.execute(text);
    players.search.execute(text);
    widget.events?.setQuery(_ready(text) ? text.trim() : '');
  }

  static bool _ready(String text) =>
      text.trim().length >= TeamSearchViewModel.minQueryLength;

  @override
  void initState() {
    super.initState();
    vm.join.addListener(_onJoin);
    _applyFilter(widget.initialFilter);
    if (widget.initialQuery.isNotEmpty) _search(widget.initialQuery);
  }

  @override
  void didUpdateWidget(ExploreScreen old) {
    super.didUpdateWidget(old);
    if (widget.initialFilter != old.initialFilter) {
      _applyFilter(widget.initialFilter);
    }
    final q = widget.initialQuery;
    if (q != old.initialQuery && q.isNotEmpty) {
      _text.text = q;
      _search(q);
    }
  }

  @override
  void dispose() {
    vm.join.removeListener(_onJoin);
    _debounce?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _applyFilter(ExploreFilter? only) {
    _only = only;
    vm.setKind(switch (only) {
      ExploreFilter.teams => TeamKind.team,
      ExploreFilter.groups || ExploreFilter.pickup => TeamKind.community,
      _ => null,
    });
    widget.events?.setKindsFilter(_eventKinds[only]);
  }

  void _onChanged(String text) {
    // Events are filtered here, so they follow the box at once; the
    // searches wait for a pause in typing.
    widget.events?.setQuery(_ready(text) ? text.trim() : '');
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () => _search(text));
  }

  /// Whether the chip picked shows [f]'s results (All shows every kind).
  /// Events shows tournaments and leagues too.
  bool _shows(ExploreFilter f) =>
      _only == null ||
      _only == f ||
      (_only == ExploreFilter.events &&
          (f == ExploreFilter.tournaments || f == ExploreFilter.leagues));

  bool _showsKind(HostedType type) =>
      _only == null ||
      _only == ExploreFilter.events ||
      (_eventKinds[_only]?.contains(type) ?? false);

  @override
  Widget build(BuildContext context) {
    final mobile = ScreenSize.of(context).isMobile;
    final host = TextButton.icon(
      onPressed: () => context.push(Routes.hostEvent),
      icon: const Icon(Icons.add),
      label: const Text('Host'),
    );
    return Scaffold(
      appBar: mobile
          ? AppBar(
              title: const Text('Discover'),
              actions: [
                if (_hasEvents) host,
                ?ProfileButton.action(context),
                const SizedBox(width: 4),
              ],
            )
          : null,
      body: ListenableBuilder(
        listenable: Listenable.merge([
          vm,
          vm.search,
          players.search,
          _text,
          ?widget.explore,
          ?widget.events,
        ]),
        builder: (context, _) {
          final searching = _ready(_text.text);
          final top = [
            _searchBox(),
            if (widget.nearby case final nearby?
                when _only == null && _text.text.trim().isEmpty)
              NearbySection(key: const ValueKey('nearby'), viewModel: nearby),
            if (searching) ..._results() else ..._browse(context),
          ];
          final side = [
            if (widget.explore case final x? when !searching)
              RankingsPreviewCard(viewModel: x),
            _Shortcuts(),
          ];
          return PageScroll(
            children: [
              if (!mobile)
                PageHeader(
                  eyebrow: 'Discover',
                  title: 'Find your next point.',
                  subtitle:
                      'Tournaments, leagues, pickup, teams, communities '
                      'and players.',
                  action: _hasEvents ? host : null,
                ),
              SideColumnLayout(
                main: top,
                side: side,
                narrow: [...top, ...side],
              ),
            ],
          );
        },
      ),
    );
  }

  /// The search box and the filter chips under it.
  Widget _searchBox() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      AppSearchField(
        controller: _text,
        hint: SearchField.hint,
        onChanged: _onChanged,
        onSubmitted: _search,
      ),
      const SizedBox(height: 10),
      _FilterChips(
        filters: [
          ('All', null),
          if (_hasEvents) ...[
            ('Events', ExploreFilter.events),
            ('Tournaments', ExploreFilter.tournaments),
            ('Leagues', ExploreFilter.leagues),
          ],
          ('Pickup', ExploreFilter.pickup),
          ('Teams', ExploreFilter.teams),
          ('Communities', ExploreFilter.groups),
          ('Athletes', ExploreFilter.players),
        ],
        selected: _only,
        onSelect: (f) => setState(() => _applyFilter(f)),
      ),
    ],
  );

  /// With no search: what's live, what's coming up and recent results; for
  /// a filter that needs a search, how to search it.
  List<Widget> _browse(BuildContext context) {
    final c = AppColors.of(context);
    final x = widget.explore;
    final events = widget.events;
    final eventsShown =
        _only == null ||
        _only == ExploreFilter.events ||
        _only == ExploreFilter.tournaments ||
        _only == ExploreFilter.leagues;
    // Public team events (pickup games) under All and Pickup, as the
    // website's Discover lists them.
    final publicShown =
        x != null &&
        x.discoversPublicEvents &&
        (_only == null ||
            _only == ExploreFilter.events ||
            _only == ExploreFilter.pickup);
    if (!_hasEvents || !eventsShown) {
      final what = switch (_only) {
        ExploreFilter.pickup => 'pickup communities and pickup games',
        ExploreFilter.teams => 'teams',
        ExploreFilter.groups => 'communities, schools and clubs',
        ExploreFilter.players => 'athletes by name or username',
        ExploreFilter.events => 'tournaments, leagues and events',
        _ => 'athletes, teams, communities and tournaments',
      };
      return [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Text(
            'Type at least ${TeamSearchViewModel.minQueryLength} letters '
            'to search $what.',
            textAlign: TextAlign.center,
            style: TextStyle(color: c.muted),
          ),
        ),
        if (publicShown) PublicEventsCard(viewModel: x, only: _only),
      ];
    }
    final live = [
      for (final t in x?.upcoming ?? const <HostedTournament>[])
        if (x!.isLive(t) && _showsKind(t.type)) t,
    ];
    return [
      if (live.isNotEmpty)
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SectionHeader('Live now', leading: LiveDot()),
            ...spaced([
              for (final t in live)
                _LiveCard(tournament: t, games: x!.liveGamesOf(t.id)),
            ], gap: 10),
          ],
        ),
      if (events != null)
        _ComingUp(viewModel: events)
      else if (x != null)
        UpcomingTournamentsCard(viewModel: x),
      if (publicShown) PublicEventsCard(viewModel: x, only: _only),
      if (x != null &&
          _only != ExploreFilter.leagues &&
          _only != ExploreFilter.events)
        RecentResultsCard(viewModel: x),
    ];
  }

  /// Search results, grouped by kind: tournaments, leagues, teams,
  /// communities and players, as the chip picked allows.
  List<Widget> _results() {
    final events = widget.events;
    final hosted = events != null
        ? events.matches
        : widget.explore?.matching(_text.text) ?? const <HostedTournament>[];
    final tournaments = [
      if (_hasEvents && _shows(ExploreFilter.tournaments))
        for (final t in hosted)
          if (t.type != HostedType.league) t,
    ];
    final leagues = [
      if (_hasEvents && _shows(ExploreFilter.leagues))
        for (final t in hosted)
          if (t.type == HostedType.league) t,
    ];
    final teamsShown = _shows(ExploreFilter.teams);
    final pickup = _only == ExploreFilter.pickup;
    final groupsShown = _shows(ExploreFilter.groups) || pickup;
    final teams = [
      if (teamsShown)
        for (final t in vm.results)
          if (t.kind == TeamKind.team) t,
    ];
    final groups = [
      if (groupsShown)
        for (final t in vm.results)
          if (pickup ? t.kind == TeamKind.community : t.kind.isGroupLike) t,
    ];
    final playersShown = _shows(ExploreFilter.players);
    final people = playersShown ? players.results : const <PlayerProfile>[];
    // Public team events: every one under All, pickup games under Pickup.
    final teamEvents =
        widget.explore?.matchingEvents(_text.text, _only) ??
        const <PublicTeamEvent>[];
    TournamentSpots? spotsOf(String id) =>
        events?.spotsOf(id) ?? widget.explore?.spotsOf(id);

    final searchesTeams = teamsShown || groupsShown;
    final running =
        (searchesTeams && vm.search.running) ||
        (playersShown && players.search.running) ||
        (events != null && !events.loaded);
    final failed = (searchesTeams && vm.search.error)
        ? vm.search.result
        : (playersShown && players.search.error)
        ? players.search.result
        : null;
    final nothing =
        tournaments.isEmpty &&
        leagues.isEmpty &&
        teams.isEmpty &&
        groups.isEmpty &&
        people.isEmpty &&
        teamEvents.isEmpty;
    // From the lists shown, not the searches' own: a search can match only
    // what the chip hides (schools and clubs under Pickup).
    final noMatches =
        nothing &&
        !running &&
        (!searchesTeams || vm.search.completed) &&
        (!playersShown || players.search.completed);

    Widget group(String title, List<Widget> rows) => SectionCard(
      title: title,
      child: Column(children: rows),
    );

    // Teams, communities and athletes are cover cards (COV-3): a heading
    // over spaced cards, not rows inside another card.
    Widget cardGroup(String title, List<Widget> cards) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(title),
        for (final (i, w) in cards.indexed) ...[
          if (i > 0) const SizedBox(height: AppSpace.md),
          w,
        ],
      ],
    );

    return [
      if (running && nothing)
        const SkeletonList(count: 4, padding: EdgeInsets.zero)
      else if (failed != null && nothing)
        ErrorState(error: failed)
      else if (noMatches)
        const EmptyState(
          icon: Icons.search_off,
          title: 'Nothing found',
          message:
              'Try another word from a name, username, city, school, team, '
              'tournament or league.',
        ),
      if (tournaments.isNotEmpty)
        group('Tournaments', [
          for (final t in tournaments)
            TournamentTile(tournament: t, spots: spotsOf(t.id)),
        ]),
      if (leagues.isNotEmpty)
        group('Leagues', [
          for (final t in leagues)
            TournamentTile(tournament: t, spots: spotsOf(t.id)),
        ]),
      if (teams.isNotEmpty)
        cardGroup('Teams', [
          for (final t in teams) _ResultTile(listing: t, vm: vm),
        ]),
      if (groups.isNotEmpty)
        cardGroup(pickup ? 'Pickup' : 'Communities', [
          for (final t in groups) _ResultTile(listing: t, vm: vm),
        ]),
      if (people.isNotEmpty)
        cardGroup('Athletes', [for (final p in people) PlayerTile(profile: p)]),
      if (teamEvents.isNotEmpty)
        group(pickup ? 'Pickup games' : 'Events', [
          for (final e in teamEvents)
            PublicEventRow(event: e, viewModel: widget.explore!),
        ]),
    ];
  }
}

/// A tournament or league being played now, on a navy scoreboard card.
/// No running scores yet: its name, host, place and divisions.
class _LiveCard extends StatelessWidget {
  const _LiveCard({required this.tournament, this.games = const []});

  final HostedTournament tournament;

  /// Its games being played now, with their running scores.
  final List<LiveGameRow> games;

  /// Live games a card lists before "+N more".
  static const shown = 3;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final t = tournament;
    final divisions = t.divisions.map((d) => d.label).join(', ');
    return FeatureCard(
      padding: const EdgeInsets.all(AppSpace.lg),
      onTap: () => context.push(Routes.tournament(t.id, tab: 'schedule')),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          BoardLabel(
            [
              if (t.type != HostedType.tournament) t.type.label,
              t.hostName,
              if (t.location.isNotEmpty) t.location,
            ].join(' · ').toUpperCase(),
            live: true,
          ),
          const SizedBox(height: 8),
          Text(
            t.name,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppText.section.copyWith(color: c.onFeature),
          ),
          const SizedBox(height: 4),
          Text(
            [hostedDates(t), if (divisions.isNotEmpty) divisions].join(' · '),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppText.secondary.copyWith(color: c.onFeatureMuted),
          ),
          if (games.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (final row in games.take(shown))
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: _LiveGameLine(row: row),
              ),
            if (games.length > shown)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  '+${games.length - shown} more live',
                  style: AppText.secondary.copyWith(color: c.onFeatureMuted),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// A live game on a navy card: its dot, the teams around the running
/// score, and its field.
class _LiveGameLine extends StatelessWidget {
  const _LiveGameLine({required this.row});

  final LiveGameRow row;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final name = AppText.label.copyWith(color: c.onFeature);
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
      decoration: BoxDecoration(
        color: c.featureHighlight,
        borderRadius: BorderRadius.circular(controlRadius),
      ),
      child: Row(
        children: [
          const LiveDot(size: 7),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              row.nameA,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.end,
              style: name,
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: ScoreText(
              '${row.live.scoreA}–${row.live.scoreB}',
              size: 20,
              color: c.onFeature,
            ),
          ),
          Expanded(
            child: Text(
              row.nameB,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: name,
            ),
          ),
          const SizedBox(width: 8),
          Text(
            'Field ${row.game.field}',
            style: AppText.caption.copyWith(color: c.onFeatureMuted),
          ),
        ],
      ),
    );
  }
}

/// Every upcoming tournament and league (what "Find events" listed), with
/// its status filter, and a way to host one when there are none. Live ones
/// are under "Live now" unless the Live status is picked.
class _ComingUp extends StatelessWidget {
  const _ComingUp({required this.viewModel});

  final HostedTournamentsViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final list = [
      for (final t in vm.tournaments)
        // Live ones are under "Live now"; one whose first game is still
        // ahead isn't live yet and stays here, with its date.
        if (vm.statusFilter == HostedStatus.live ||
            vm.statusOf(t) != HostedStatus.live)
          t,
    ];
    return SectionCard(
      title: 'Coming up',
      action: CardLink(
        label: 'See all',
        onTap: () => context.push(Routes.tournaments),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!vm.loaded)
            const SkeletonList(count: 3, padding: EdgeInsets.zero)
          else if (vm.error != null)
            ErrorState(error: vm.error)
          else ...[
            if (vm.filtersByStatus) HostedStatusFilterBar(viewModel: vm),
            if (list.isEmpty && list.length < vm.tournaments.length)
              Text(
                'Nothing else coming up yet.',
                style: AppText.secondary.copyWith(
                  color: AppColors.of(context).muted,
                ),
              )
            else if (list.isEmpty)
              EmptyState(
                icon: Icons.emoji_events_outlined,
                title: 'No upcoming events',
                message:
                    'Teams and communities host tournaments, hat '
                    'tournaments and leagues. Start one with Host.',
                action: FilledButton(
                  onPressed: () => context.push(Routes.hostEvent),
                  child: const Text('Host an event'),
                ),
              ),
            for (final t in list)
              TournamentTile(tournament: t, spots: vm.spotsOf(t.id)),
          ],
        ],
      ),
    );
  }
}

/// The filter chips in one row that scrolls sideways when it's wider than
/// the screen (rather than wrapping onto a second line), keeping the
/// selected chip in view.
class _FilterChips extends StatefulWidget {
  const _FilterChips({
    required this.filters,
    required this.selected,
    required this.onSelect,
  });

  final List<(String, ExploreFilter?)> filters;
  final ExploreFilter? selected;
  final ValueChanged<ExploreFilter?> onSelect;

  @override
  State<_FilterChips> createState() => _FilterChipsState();
}

class _FilterChipsState extends State<_FilterChips> {
  final _keys = <ExploreFilter?, GlobalKey>{};
  final _scroll = ScrollController();

  GlobalKey _keyOf(ExploreFilter? f) => _keys[f] ??= GlobalKey();

  @override
  void initState() {
    super.initState();
    _reveal();
  }

  @override
  void didUpdateWidget(_FilterChips old) {
    super.didUpdateWidget(old);
    if (widget.selected != old.selected) _reveal();
  }

  /// Scrolls the row (only the row, not the page) so the selected chip is
  /// fully in view, once it's laid out.
  void _reveal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final chip = _keys[widget.selected]?.currentContext?.findRenderObject();
      if (!mounted || chip == null || !_scroll.hasClients) return;
      final viewport = RenderAbstractViewport.maybeOf(chip);
      if (viewport == null) return;
      final pos = _scroll.position;
      final start = viewport.getOffsetToReveal(chip, 0).offset;
      final end = viewport.getOffsetToReveal(chip, 1).offset;
      final target = pos.pixels > start
          ? start
          : pos.pixels < end
          ? end
          : pos.pixels;
      final clamped = target.clamp(pos.minScrollExtent, pos.maxScrollExtent);
      if (clamped != pos.pixels) {
        _scroll.animateTo(
          clamped,
          duration: AppMotion.of(context, AppMotion.base),
          curve: AppMotion.easing,
        );
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    controller: _scroll,
    scrollDirection: Axis.horizontal,
    child: Row(
      children: [
        for (final (i, (label, filter)) in widget.filters.indexed) ...[
          if (i > 0) const SizedBox(width: AppSpace.sm),
          // The shared chip: indigo fill plus a check, 48 px tall.
          KeyedSubtree(
            key: _keyOf(filter),
            child: AppFilterChip(
              label: label,
              selected: widget.selected == filter,
              onSelected: () => widget.onSelect(filter),
            ),
          ),
        ],
      ],
    ),
  );
}

class _ResultTile extends StatelessWidget {
  const _ResultTile({required this.listing, required this.vm});

  final TeamListing listing;
  final TeamSearchViewModel vm;

  /// Widest the Join button or pill gets, so the name keeps room.
  static const _trailingMax = 140.0;

  @override
  Widget build(BuildContext context) {
    final t = listing;
    return CoverCard(
      docId: t.id,
      coverPreset: t.coverPreset,
      leading: TeamBadge(community: t.isCommunity),
      title: t.name,
      subtitle: t.isCommunity
          ? '${t.subtitle} · '
                '${t.requiresApproval ? 'Approval required' : 'Open to join'}'
          : t.subtitle,
      trailing: vm.isMine(t.id)
          ? StatusPill(
              'Joined',
              tone: PillTone.success,
              icon: Icons.check,
              maxWidth: _trailingMax,
            )
          : vm.requested(t.id)
          ? const StatusPill(
              'Requested',
              icon: Icons.hourglass_top,
              maxWidth: _trailingMax,
            )
          : vm.canJoin(t)
          ? ListenableBuilder(
              listenable: vm.join,
              // Capped so big text wraps the label, not the row.
              builder: (context, _) => ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: _trailingMax),
                child: FilledButton(
                  onPressed: vm.join.running ? null : () => vm.join.execute(t),
                  child: Text(vm.joinLabel(t), textAlign: TextAlign.center),
                ),
              ),
            )
          : Icon(Icons.chevron_right, color: AppColors.of(context).muted),
      onTap: () => context.go(Routes.team(t.id)),
    );
  }
}

/// A player in search results; opens their profile.
class PlayerTile extends StatelessWidget {
  const PlayerTile({super.key, required this.profile});

  final PlayerProfile profile;

  @override
  Widget build(BuildContext context) {
    final p = profile;
    final team = p.summary.teams
        .where((t) => t.kind == TeamKind.team)
        .firstOrNull;
    final subtitle = [
      if (p.username case final u?) '@$u',
      if (team != null)
        [team.name, if (team.number != null) '#${team.number}'].join(' '),
      if (p.details.school.isNotEmpty) p.details.school,
      if (p.details.hometown.isNotEmpty) p.details.hometown,
    ].join(' · ');
    // Draw a strip only when the result carries a cover field: an older API
    // response has none, and a default would show the wrong cover.
    final hasCover =
        (p.headerUrl ?? '').trim().isNotEmpty ||
        (p.coverPreset ?? '').isNotEmpty;
    return CoverCard(
      docId: p.uid,
      headerUrl: p.headerUrl,
      coverPreset: p.coverPreset,
      showCover: hasCover,
      leading: PersonAvatar(name: p.name, photoUrl: p.photoUrl),
      title: p.name,
      subtitle: subtitle.isEmpty ? null : subtitle,
      trailing: Icon(Icons.chevron_right, color: AppColors.of(context).muted),
      onTap: () => context.push(Routes.player(p.uid)),
    );
  }
}

class _Shortcuts extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final items = [
      (
        Icons.menu_book_outlined,
        'Learn to play',
        'The rules of ultimate in five minutes',
        () => context.push(Routes.learn),
      ),
      (
        Icons.emoji_events_outlined,
        'Find a tournament or league',
        'Apply with your team, sign up to play, or follow results',
        () => context.push(Routes.tournaments),
      ),
      (
        Icons.sports_score_outlined,
        'Host a league or tournament',
        'Run it from your team or community',
        () => context.push(Routes.hostEvent),
      ),
      (
        Icons.add_circle_outline,
        'Start a team',
        'Roster, playbook, stats and chat',
        () => context.go(Routes.createTeam),
      ),
      (
        Icons.diversity_3_outlined,
        'Start a pickup community',
        'Open sign-ups, pickup and tournaments',
        () => context.go(Routes.createGroup),
      ),
    ];
    return SectionCard(
      title: 'Jump in',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, (icon, title, subtitle, onTap)) in items.indexed) ...[
            if (i > 0) const SizedBox(height: 10),
            _ShortcutButton(
              icon: icon,
              title: title,
              subtitle: subtitle,
              onTap: onTap,
            ),
          ],
        ],
      ),
    );
  }
}

/// One Jump in option: an outlined button, as the website's.
class _ShortcutButton extends StatelessWidget {
  const _ShortcutButton({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      child: Material(
        color: c.field,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(controlRadius),
          side: BorderSide(color: c.border2, width: 2),
        ),
        clipBehavior: Clip.antiAlias,
        child: ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 14,
            vertical: 4,
          ),
          minLeadingWidth: 0,
          leading: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: c.accentSoft,
              borderRadius: BorderRadius.circular(controlRadius),
            ),
            child: Icon(icon, size: 19, color: c.ink),
          ),
          title: Text(title, style: AppText.label),
          subtitle: Text(subtitle, style: AppText.caption),
          trailing: Icon(Icons.chevron_right, color: c.muted),
          onTap: onTap,
        ),
      ),
    );
  }
}
