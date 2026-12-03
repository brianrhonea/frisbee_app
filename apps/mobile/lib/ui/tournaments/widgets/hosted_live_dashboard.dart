import 'package:flutter/material.dart';

import '../../../domain/models/group_tournament.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/layout.dart' show timeAgo;
import '../../group_tournaments/widgets/tournament_widgets.dart' show gameTime;
import '../../teams/widgets/team_post_widgets.dart' show openPostLink;
import '../view_models/dashboard_games.dart';
import '../view_models/hosted_tournament_viewmodel.dart';
import 'dashboard/dashboard_section.dart';
import 'dashboard/live_game_card.dart';
import 'dashboard/team_strip.dart';
import 'hosted_tournament_overview.dart' show HostPostRow;

/// The viewer's first view of an event that is live (its Overview tab, once
/// the first game's time has come), in the app live design: the user's team
/// (next game, Report score, Captains chat, Our games), Live now, Scores &
/// posts, Up next, a standings snapshot, and Fields & info. It reads every
/// division's games. Each card is left out when it has nothing to show,
/// except Live now, which says so. No fees.
///
/// Reporting a score, opening a game and the chats go through the page's
/// existing flows, passed in; this widget starts none of its own.
class HostedLiveDashboard extends StatelessWidget {
  const HostedLiveDashboard({
    super.key,
    required this.viewModel,
    required this.onCaptainsChat,
    required this.onOpenGame,
    required this.onSchedule,
    required this.onStandings,
    required this.onAllNews,
    this.onDirections,
    this.director,
    this.picker,
    this.extras = const [],
  });

  final HostedTournamentViewModel viewModel;

  /// Opens the captains' chat (the existing tournament chat) for a team.
  final void Function(TournamentEntry entry) onCaptainsChat;

  /// Opens a game's sheet (the existing one: report, confirm, host score).
  final void Function(String divisionId, GroupGame game) onOpenGame;

  /// Goes to the Schedule tab.
  final VoidCallback onSchedule;

  /// Goes to the Results (Standings) tab.
  final VoidCallback onStandings;

  /// Goes to the News tab.
  final VoidCallback onAllNews;

  /// Opens directions to the location; defaults to a maps link.
  final void Function(String place)? onDirections;

  /// The director card, when the event has one.
  final Widget? director;

  /// Cards the page keeps from before (an invite to answer, a player's own
  /// signup), shown after the team strip.
  final List<Widget> extras;

  /// The division picker (shown by the page when there are several); the
  /// dashboard reads the selected division.
  final Widget? picker;

  static const _gap = SizedBox(height: AppSpace.md);

  /// The user's teams that are in and so have a live strip.
  static List<TournamentEntry> teamEntries(HostedTournamentViewModel vm) => [
    for (final e in vm.myEntries)
      if (e.status == EntryStatus.accepted && e.divisionId == vm.division?.id)
        e,
  ];

  Future<void> _directions(BuildContext context, String place) async {
    if (onDirections != null) return onDirections!(place);
    await openPostLink(
      context,
      Uri.https('www.google.com', '/maps/search/', {
        'api': '1',
        'query': place,
      }),
    );
  }

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final t = vm.tournament;
    if (t == null) return const SizedBox.shrink();
    final c = AppColors.of(context);
    final now = vm.now();
    final live = vm.liveNow;
    final next = vm.upNext();
    final standing = vm.standingsSnapshot;
    final posts = _scoresAndPosts(vm);
    final mine = teamEntries(vm);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (picker != null) picker!,
        for (final e in mine) ...[_teamStrip(context, vm, e, now), _gap],
        for (final w in extras) ...[w, _gap],
        _liveNow(context, vm, live),
        _gap,
        DashboardSection(
          title: 'Scores & posts',
          trailingLabel: 'All news',
          onTrailingTap: onAllNews,
          child: posts.isEmpty
              ? Text(
                  'No scores or posts yet. Final scores post here automatically.',
                  key: const Key('scores-empty'),
                  style: AppText.secondary.copyWith(color: c.ink2),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (i, p) in posts.indexed)
                      _postRow(p, now, showDivider: i > 0),
                  ],
                ),
        ),
        _gap,
        DashboardSection(
          title: 'Up next',
          trailingLabel: 'Schedule',
          onTrailingTap: onSchedule,
          child: next.isEmpty
              ? Text(
                  'No more games to play.',
                  key: const Key('next-empty'),
                  style: AppText.secondary.copyWith(color: c.ink2),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [for (final e in next) _upNextRow(vm, e)],
                ),
        ),
        _gap,
        if (standing != null) ...[_standings(context, vm, standing), _gap],
        Semantics(
          header: true,
          child: Text(
            'Fields & info',
            style: AppText.bodyStrong.copyWith(color: c.ink),
          ),
        ),
        const SizedBox(height: AppSpace.sm),
        if (t.location.trim().isNotEmpty) ...[
          DirectionsRow(
            place: t.location.trim(),
            onDirections: () => _directions(context, t.location.trim()),
          ),
          _gap,
        ],
        ?director,
      ],
    );
  }

  // ---- Your team -------------------------------------------------------------

  Widget _teamStrip(
    BuildContext context,
    HostedTournamentViewModel vm,
    TournamentEntry e,
    DateTime now,
  ) {
    final division = vm.divisionById(e.divisionId);
    final next = nextGameForTeam(vm.gamesIn(e.divisionId), e.teamId, now);
    String? reason;
    VoidCallback? report;
    var text = 'No game coming up';
    if (next != null) {
      final g = next.game;
      text = [
        'Next: vs ${vm.teamName(next.opponent)}',
        if (g.startsAt != null) gameTime(g.startsAt),
        'Field ${g.field}',
      ].join(' · ');
      final action = vm.actionForIn(e.divisionId, g);
      reason =
          vm.scoreGateReason(g) ??
          switch (action) {
            HostedGameAction.report || HostedGameAction.confirm => null,
            HostedGameAction.awaiting =>
              'Waiting for the other captain to confirm.',
            null => 'Only a team captain can report a score.',
          };
      if (division != null) report = () => onOpenGame(division.id, g);
    }
    return TeamStrip.live(
      key: ValueKey('team-strip-${e.teamId}'),
      teamName: e.teamName,
      nextText: text,
      onReportScore: report,
      reportDisabledReason: reason,
      onCaptainsChat: vm.offersChats && vm.inCaptainsChannel
          ? () => onCaptainsChat(e)
          : null,
      onOurGames: onSchedule,
    );
  }

  // ---- Live now --------------------------------------------------------------

  Widget _liveNow(
    BuildContext context,
    HostedTournamentViewModel vm,
    List<DivGame> live,
  ) {
    final c = AppColors.of(context);
    Widget card(DivGame e, {double? width}) {
      final g = e.game;
      final l = vm.liveOfIn(e.division.id, g)!;
      return LiveGameCard(
        key: ValueKey('live-${e.key}'),
        liveLabel: 'Live',
        field: 'Field ${g.field}',
        division: [
          e.division.label,
          if (g.poolId != null) 'Pool ${g.poolId}',
        ].join(' · '),
        teamA: vm.slotLabel(g, a: true, among: vm.gamesIn(e.division.id)),
        scoreA: l.scoreA,
        teamB: vm.slotLabel(g, a: false, among: vm.gamesIn(e.division.id)),
        scoreB: l.scoreB,
        width: width,
        onTap: () => onOpenGame(e.division.id, g),
      );
    }

    final Widget body;
    if (live.isEmpty) {
      body = vm.allGamesLoaded
          ? Text(
              'No games live right now',
              key: const Key('live-empty'),
              style: AppText.secondary.copyWith(color: c.ink2),
            )
          : const Align(
              alignment: Alignment.centerLeft,
              child: SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            );
    } else if (live.length == 1) {
      body = card(live.first);
    } else {
      // Side by side, each as tall as the tallest, so cards in a row align
      // whatever their names' length.
      body = SingleChildScrollView(
        key: const Key('live-row'),
        scrollDirection: Axis.horizontal,
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final (i, e) in live.indexed) ...[
                if (i > 0) const SizedBox(width: AppSpace.sm),
                card(e, width: 240),
              ],
            ],
          ),
        ),
      );
    }
    return DashboardSection(
      title: live.isEmpty
          ? 'Live now'
          : 'Live now · ${live.length} ${live.length == 1 ? 'game' : 'games'}',
      trailingLabel: 'All games',
      onTrailingTap: onSchedule,
      child: body,
    );
  }

  // ---- Scores & posts ----------------------------------------------------------

  static List<TeamPost> _scoresAndPosts(HostedTournamentViewModel vm) {
    final all = [...vm.news]..sort(TeamPost.newestFirst);
    return all.take(4).toList();
  }

  Widget _postRow(TeamPost p, DateTime now, {required bool showDivider}) {
    final s = p.score;
    if (s == null) {
      return HostPostRow(key: ValueKey('post-${p.id}'), post: p, now: now);
    }
    final at = s.finalAt ?? p.createdAt;
    return ScorePostTile(
      key: ValueKey('post-${p.id}'),
      teamA: s.teamAName.isEmpty ? 'Team A' : s.teamAName,
      scoreA: s.scoreA,
      teamB: s.teamBName.isEmpty ? 'Team B' : s.teamBName,
      scoreB: s.scoreB,
      meta: [
        if (s.divisionLabel.isNotEmpty) s.divisionLabel,
        if (s.roundLabel.isNotEmpty) s.roundLabel,
        if (at != null) timeAgo(at, now),
      ].join(' · '),
      showDivider: showDivider,
    );
  }

  // ---- Up next -------------------------------------------------------------------

  Widget _upNextRow(HostedTournamentViewModel vm, DivGame e) {
    final g = e.game;
    final mineIds = vm.myTeamIds;
    final isMine = mineIds.contains(g.teamA) || mineIds.contains(g.teamB);
    return _UpNextRow(
      key: ValueKey('next-${e.key}'),
      time: g.startsAt == null ? '–' : gameTime(g.startsAt),
      text: '${vm.teamName(g.teamA)} vs ${vm.teamName(g.teamB)}',
      field: 'F${g.field}',
      mine: isMine,
    );
  }

  // ---- Standings --------------------------------------------------------------------

  Widget _standings(
    BuildContext context,
    HostedTournamentViewModel vm,
    StandingsSnapshot s,
  ) {
    final c = AppColors.of(context);
    final mine = vm.myTeamIds;
    // The top four, and the viewer's team too if it is further down.
    final shown = [
      ...s.rows.take(4),
      for (final r in s.rows.skip(4))
        if (mine.contains(r.teamId)) r,
    ];
    TextStyle head() => AppText.caption.copyWith(
      color: c.muted,
      fontWeight: FontWeight.w600,
      letterSpacing: 0.4,
    );
    String diff(int d) => d > 0 ? '+$d' : (d < 0 ? '−${-d}' : '0');
    Widget cell(String text, double width, TextStyle style) => SizedBox(
      width: width,
      child: Text(text, textAlign: TextAlign.end, style: style),
    );
    return DashboardSection(
      title: 'Standings',
      trailingLabel: 'Full standings',
      onTrailingTap: onStandings,
      child: Column(
        key: const Key('standings-snapshot'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(s.title, style: AppText.secondary.copyWith(color: c.ink2)),
          const SizedBox(height: AppSpace.xs),
          Row(
            children: [
              SizedBox(width: 24, child: Text('#', style: head())),
              Expanded(child: Text('TEAM', style: head())),
              cell('W–L', 56, head()),
              cell('+/−', 48, head()),
            ],
          ),
          for (final (rank, r) in shown.indexed)
            Semantics(
              container: true,
              label:
                  '${vm.teamName(r.teamId)}, ${r.wins} wins, ${r.losses} '
                  'losses, point difference ${diff(r.pointDiff)}',
              excludeSemantics: true,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  children: [
                    SizedBox(
                      width: 24,
                      child: Text(
                        '${s.rows.indexOf(r) + 1}',
                        style: AppText.body.copyWith(color: c.muted),
                      ),
                    ),
                    Expanded(
                      child: Text(
                        vm.teamName(r.teamId),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style:
                            (mine.contains(r.teamId)
                                    ? AppText.bodyStrong
                                    : AppText.body)
                                .copyWith(color: c.ink),
                      ),
                    ),
                    cell(
                      '${r.wins}–${r.losses}',
                      56,
                      AppText.body.copyWith(color: c.ink),
                    ),
                    cell(
                      diff(r.pointDiff),
                      48,
                      AppText.body.copyWith(color: c.ink2),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _UpNextRow extends StatelessWidget {
  const _UpNextRow({
    super.key,
    required this.time,
    required this.text,
    required this.field,
    required this.mine,
  });

  final String time;
  final String text;
  final String field;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      container: true,
      label: '$time, $text, $field',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 92,
              child: Text(
                time,
                style: AppText.bodyStrong.copyWith(color: c.ink),
              ),
            ),
            Expanded(
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: text,
                      style: (mine ? AppText.bodyStrong : AppText.body)
                          .copyWith(color: c.ink),
                    ),
                    TextSpan(
                      text: ' · $field',
                      style: AppText.secondary.copyWith(color: c.muted),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
