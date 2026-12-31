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
    required this.onMessageOrganizers,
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

  /// Opens the team's private thread with the organizers.
  final void Function(TournamentEntry entry) onMessageOrganizers;

  /// Opens the Captains' channel (shown only to someone in it).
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
        ?picker,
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
                      _postRow(vm, p, now, showDivider: i > 0),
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
        if (t.location.trim().isNotEmpty || director != null) ...[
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
    var label = 'Report score';
    var showReport = false;
    var text = 'No game coming up';
    if (next != null) {
      final g = next.game;
      text = [
        'Next: vs ${vm.teamName(next.opponent)}',
        if (g.startsAt != null) gameTime(g.startsAt),
        'Field ${g.field}',
      ].join(' · ');
      final action = vm.actionForIn(e.divisionId, g);
      // Only a captain reports or confirms a score; anyone else sees no
      // score button.
      showReport = action != null;
      if (action == HostedGameAction.confirm) label = 'Confirm score';
      reason = vm.scoreGateReason(g);
      if (reason == null && action == HostedGameAction.awaiting) {
        reason = 'Waiting for the other captain to confirm.';
      }
      if (division != null) report = () => onOpenGame(division.id, g);
    }
    final chats = vm.offersChats && HostedTournamentViewModel.inChats(e);
    return TeamStrip.live(
      key: ValueKey('team-strip-${e.teamId}'),
      teamName: e.teamName,
      nextText: text,
      showReport: showReport,
      reportLabel: label,
      onReportScore: report,
      reportDisabledReason: reason,
      onMessageOrganizers: chats ? () => onMessageOrganizers(e) : null,
      onCaptainsChat: chats && vm.inCaptainsChannel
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

  Widget _postRow(
    HostedTournamentViewModel vm,
    TeamPost p,
    DateTime now, {
    required bool showDivider,
  }) {
    final s = p.scoreRow;
    if (s == null) {
      return HostPostRow(key: ValueKey('post-${p.id}'), post: p, now: now);
    }
    final at = s.finalAt ?? p.createdAt;
    final game = vm.gamesIn(s.divisionId).where((g) => g.id == s.gameId);
    return ScorePostTile(
      key: ValueKey('post-${p.id}'),
      teamA: s.teamAName,
      scoreA: s.scoreA,
      teamB: s.teamBName,
      scoreB: s.scoreB,
      meta: [
        if (s.divisionLabel.isNotEmpty) s.divisionLabel,
        if (s.roundLabel.isNotEmpty) s.roundLabel,
        if (at != null) timeAgo(at, now),
      ].join(' · '),
      showDivider: showDivider,
      // The row opens the game (its sheet), when that game's games are in.
      onTap: game.isEmpty ? null : () => onOpenGame(s.divisionId, game.first),
    );
  }

  // ---- Up next -------------------------------------------------------------------

  Widget _upNextRow(HostedTournamentViewModel vm, DivGame e) {
    final g = e.game;
    final mineIds = vm.myTeamIds;
    return _UpNextRow(
      key: ValueKey('next-${e.key}'),
      time: g.startsAt == null ? 'Time to come' : gameTime(g.startsAt),
      teamA: vm.teamName(g.teamA),
      teamB: vm.teamName(g.teamB),
      field: 'F${g.field}',
      mineA: mineIds.contains(g.teamA),
      mineB: mineIds.contains(g.teamB),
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
      // The pool's name (the division's, when it has a single pool).
      title: s.multiplePools ? 'Pool ${s.pool}' : s.division.label,
      trailingLabel: 'Full standings',
      onTrailingTap: onStandings,
      child: Column(
        key: const Key('standings-snapshot'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (s.multiplePools) ...[
            Text(
              s.division.label,
              style: AppText.secondary.copyWith(color: c.ink2),
            ),
            const SizedBox(height: AppSpace.xs),
          ],
          Row(
            children: [
              SizedBox(width: 24, child: Text('#', style: head())),
              Expanded(child: Text('TEAM', style: head())),
              cell('W–L', 56, head()),
              cell('+/−', 48, head()),
            ],
          ),
          for (final r in shown)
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
    required this.teamA,
    required this.teamB,
    required this.field,
    required this.mineA,
    required this.mineB,
  });

  final String time;
  final String teamA;
  final String teamB;
  final String field;

  /// The viewer's team is [teamA] or [teamB]: its name is in bold.
  final bool mineA;
  final bool mineB;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      container: true,
      label: '$time, $teamA vs $teamB, $field',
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
                      text: teamA,
                      style: (mineA ? AppText.bodyStrong : AppText.body)
                          .copyWith(color: c.ink),
                    ),
                    TextSpan(
                      text: ' vs ',
                      style: AppText.body.copyWith(color: c.ink),
                    ),
                    TextSpan(
                      text: teamB,
                      style: (mineB ? AppText.bodyStrong : AppText.body)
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
