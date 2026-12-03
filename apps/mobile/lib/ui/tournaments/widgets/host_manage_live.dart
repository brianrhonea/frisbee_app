import 'package:flutter/material.dart';

import '../../../domain/models/group_tournament.dart';
import '../../../domain/tournament_dashboard.dart' hide RoundProgress;
import '../../../domain/tournament_dashboard.dart' as dash show RoundProgress;
import '../../core/themes/theme.dart';
import '../../core/ui/app_button.dart';
import '../../group_tournaments/widgets/tournament_widgets.dart' show gameTime;
import '../view_models/dashboard_games.dart';
import '../view_models/hosted_tournament_viewmodel.dart';
import 'dashboard/dashboard_common.dart';
import 'dashboard/dashboard_pills.dart';
import 'dashboard/dashboard_section.dart';
import 'dashboard/needs_you_row.dart';
import 'dashboard/round_progress.dart';
import 'dashboard/stat_tile.dart';

/// The host's Manage tab once the event is live (from its first game), in
/// the app host design: round progress, the actions, the scores that need
/// the host, this round's games, the next step (seeding the bracket) and
/// today's counts. It reads the selected division's games (the page's
/// division picker switches it). Only organizers get it (the page checks).
///
/// Every score action opens the page's existing game sheet (where the
/// host's "Set final score" lives, with its live gate and its checks), so a
/// score can't be entered before its game starts. No fees.
class HostManageLive extends StatelessWidget {
  const HostManageLive({
    super.key,
    required this.viewModel,
    required this.onOpenGame,
    required this.onPostUpdate,
    required this.onMessageCaptains,
    required this.onEditSchedule,
    this.picker,
  });

  final HostedTournamentViewModel viewModel;

  /// Opens a game's sheet (the existing one, with the host's score entry).
  final void Function(String divisionId, GroupGame game) onOpenGame;

  final VoidCallback onPostUpdate;

  /// Opens the Captains' channel; null when chats aren't offered.
  final VoidCallback? onMessageCaptains;

  /// Goes to the Schedule tab.
  final VoidCallback onEditSchedule;

  /// The division picker, when there are several.
  final Widget? picker;

  static const _gap = SizedBox(height: AppSpace.md);

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final t = vm.tournament;
    final division = vm.division;
    if (t == null) return const SizedBox.shrink();
    final c = AppColors.of(context);
    final games = division == null
        ? const <GroupGame>[]
        : vm.gamesIn(division.id);
    final dash.RoundProgress progress = roundProgress(games);
    final items = vm.hostScoreItems;
    final today = vm.todayAll;
    final round = division == null
        ? const <GroupGame>[]
        : vm.currentRoundGames(division.id);

    return ListenableBuilder(
      listenable: vm,
      builder: (context, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: AppSpace.sm,
            runSpacing: AppSpace.xs,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: const [HostBadge(), LiveStatusPill('Live')],
          ),
          _gap,
          ?picker,
          if (progress.total > 0) ...[
            RoundProgress(
              key: const Key('manage-round-progress'),
              round: progress.round,
              totalRounds: progress.rounds,
              finalGames: progress.final_,
              totalGames: progress.total,
            ),
            _gap,
          ],
          DashboardActionGrid(
            key: const Key('manage-actions'),
            children: [
              if (vm.canPostNews)
                AppButton.secondary(
                  'Post an update',
                  key: const Key('manage-post'),
                  onPressed: onPostUpdate,
                ),
              if (onMessageCaptains != null)
                AppButton.secondary(
                  'Message all captains',
                  key: const Key('manage-captains'),
                  icon: Icons.chat_bubble_outline,
                  onPressed: onMessageCaptains,
                ),
              AppButton.secondary(
                'Edit schedule',
                key: const Key('manage-schedule'),
                onPressed: onEditSchedule,
              ),
            ],
          ),
          _gap,
          if (items.isNotEmpty) ...[_needsYou(context, vm, items), _gap],
          if (games.isEmpty)
            DashboardSection(
              title: 'Games this round',
              child: Text(
                'No games yet.',
                key: const Key('round-empty'),
                style: AppText.secondary.copyWith(color: c.ink2),
              ),
            )
          else
            _roundGames(context, vm, round, items),
          _gap,
          _nextStep(context, vm),
          StatTileGrid(
            key: const Key('manage-today'),
            tiles: [
              StatTile(label: 'Final', value: '${today.final_}'),
              StatTile(label: 'Live', value: '${today.live}'),
              StatTile(
                label: 'To settle',
                value: '${items.length}',
                emphasis: items.isNotEmpty
                    ? StatEmphasis.attention
                    : StatEmphasis.normal,
              ),
              StatTile(label: 'Left today', value: '${today.upcoming}'),
            ],
          ),
          _gap,
          _scoresAndPosts(context, vm),
        ],
      ),
    );
  }

  // ---- Needs you ---------------------------------------------------------------

  String _vs(HostedTournamentViewModel vm, DivGame e) {
    final g = e.game;
    return '${vm.slotLabel(g, a: true, among: vm.gamesIn(e.division.id))} vs '
        '${vm.slotLabel(g, a: false, among: vm.gamesIn(e.division.id))}'
        ' · F${g.field}';
  }

  /// Whether the host can enter [e]'s score now, and why not.
  ({bool ok, String? reason}) _can(HostedTournamentViewModel vm, DivGame e) {
    final gate = vm.scoreGateReason(e.game);
    if (gate != null) return (ok: false, reason: gate);
    if (!vm.canSetScoreIn(e.division.id, e.game)) {
      return (
        ok: false,
        reason: 'A later game has been played, so this score is locked.',
      );
    }
    return (ok: true, reason: null);
  }

  Widget _needsYou(
    BuildContext context,
    HostedTournamentViewModel vm,
    List<HostScoreItem> items,
  ) {
    final c = AppColors.of(context);
    return DashboardSection(
      key: const Key('manage-needs-you'),
      title: 'Needs you · ${items.length}',
      attention: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, item) in items.indexed)
            Builder(
              builder: (context) {
                final e = item.entry;
                final g = e.game;
                final can = _can(vm, e);
                final differs = item.kind == LiveNeedsYouKind.scoresDiffer;
                final r = g.report;
                final live = g.live;
                final detail = differs
                    ? [
                        if (r != null)
                          '${vm.teamName(r.byTeamId)} reported '
                              '${vm.teamName(g.teamA)} ${r.scoreA}, '
                              '${vm.teamName(g.teamB)} ${r.scoreB}',
                        if (live != null)
                          'Live count ${live.scoreA}–${live.scoreB}',
                      ].join(' · ')
                    : 'Ended about ${item.minutesSinceEnd} min ago';
                return Column(
                  key: ValueKey('needs-${e.key}'),
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    NeedsYouRow.score(
                      scoreKind: differs
                          ? NeedsYouScoreKind.scoresDiffer
                          : NeedsYouScoreKind.noScore,
                      title: _vs(vm, e),
                      subtitle: detail,
                      showDivider: i > 0,
                      primaryLabel: differs ? 'Set final score' : 'Enter score',
                      onPrimary: can.ok
                          ? () => onOpenGame(e.division.id, g)
                          : null,
                      secondaryLabel: onMessageCaptains == null
                          ? null
                          : 'Message captains',
                      onSecondary: onMessageCaptains,
                    ),
                    if (can.reason != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpace.sm),
                        child: Text(
                          can.reason!,
                          key: ValueKey('needs-reason-${e.key}'),
                          style: AppText.secondary.copyWith(color: c.ink2),
                        ),
                      ),
                  ],
                );
              },
            ),
        ],
      ),
    );
  }

  // ---- This round ------------------------------------------------------------------

  Widget _roundGames(
    BuildContext context,
    HostedTournamentViewModel vm,
    List<GroupGame> round,
    List<HostScoreItem> items,
  ) {
    final c = AppColors.of(context);
    final division = vm.division!;
    HostScoreItem? flagged(GroupGame g) =>
        items.where((i) => i.entry.game.id == g.id).firstOrNull;
    return DashboardSection(
      key: const Key('manage-round'),
      title: 'Games this round',
      trailingLabel: 'Full schedule',
      onTrailingTap: onEditSchedule,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, g) in round.indexed)
            Builder(
              builder: (context) {
                final e = DivGame(division, g);
                final live = vm.liveOfIn(division.id, g);
                final flag = flagged(g);
                final can = _can(vm, e);
                final String status;
                String? score;
                String? link;
                if (g.isDone) {
                  status = 'Final';
                  score = '${g.scoreA}–${g.scoreB}';
                  link = 'Edit';
                } else if (flag?.kind == LiveNeedsYouKind.scoresDiffer) {
                  status = 'Scores differ';
                  link = 'Settle';
                } else if (flag?.kind == LiveNeedsYouKind.noScore) {
                  status = 'No score';
                  link = 'Enter';
                } else if (live != null) {
                  status = 'Live';
                  score = '${live.scoreA}–${live.scoreB}';
                  // Edit opens the game sheet, where the live score is kept.
                  link = 'Edit';
                } else {
                  status = g.startsAt == null
                      ? 'Scheduled'
                      : gameTime(g.startsAt);
                }
                final names =
                    '${vm.slotLabel(g, a: true, among: vm.gamesIn(division.id))}'
                    ' vs '
                    '${vm.slotLabel(g, a: false, among: vm.gamesIn(division.id))}';
                final meta = [status, 'F${g.field}'].join(' · ');
                final info = Semantics(
                  container: true,
                  label: [names, meta, ?score].join(', '),
                  excludeSemantics: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        names,
                        style: AppText.bodyStrong.copyWith(color: c.ink),
                      ),
                      Text(
                        live != null ? '● $meta' : meta,
                        style: AppText.secondary.copyWith(
                          color: live != null ? c.live : c.muted,
                        ),
                      ),
                    ],
                  ),
                );
                final action = link == null
                    ? null
                    : DashboardLink(
                        link,
                        onTap: can.ok ? () => onOpenGame(division.id, g) : null,
                      );
                return Container(
                  key: ValueKey('round-${g.id}'),
                  decoration: BoxDecoration(
                    border: i > 0
                        ? Border(top: BorderSide(color: c.border))
                        : null,
                  ),
                  padding: const EdgeInsets.symmetric(vertical: AppSpace.sm),
                  child: dashboardLargeText(context)
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            info,
                            if (score != null)
                              Text(
                                score,
                                style: AppText.scoreSmall.copyWith(
                                  fontSize: 20,
                                  color: c.ink,
                                ),
                              ),
                            ?action,
                          ],
                        )
                      : Row(
                          children: [
                            Expanded(child: info),
                            if (score != null) ...[
                              const SizedBox(width: AppSpace.sm),
                              Text(
                                score,
                                style: AppText.scoreSmall.copyWith(
                                  fontSize: 20,
                                  color: c.ink,
                                ),
                              ),
                            ],
                            ?action,
                          ],
                        ),
                );
              },
            ),
          if (round.isEmpty)
            Text(
              'Nothing in this round.',
              style: AppText.secondary.copyWith(color: c.ink2),
            ),
        ],
      ),
    );
  }

  // ---- Scores & posts ----------------------------------------------------------

  Widget _scoresAndPosts(BuildContext context, HostedTournamentViewModel vm) {
    final c = AppColors.of(context);
    final last = vm.latestHostPosts(1).firstOrNull;
    final text = last == null
        ? null
        : [
            if (last.title.trim().isNotEmpty) '${last.title.trim()}.',
            if (last.body.trim().isNotEmpty) last.body.trim(),
          ].join(' ');
    return DashboardSection(
      key: const Key('manage-scores-posts'),
      title: 'Scores & posts',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Final scores post automatically.',
            style: AppText.secondary.copyWith(color: c.ink2),
          ),
          const SizedBox(height: AppSpace.xs),
          Text(
            text == null || text.isEmpty
                ? 'No updates yet.'
                : 'Your last update: $text',
            key: const Key('manage-last-update'),
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: AppText.body.copyWith(color: c.ink),
          ),
        ],
      ),
    );
  }

  // ---- Next step --------------------------------------------------------------------

  Widget _nextStep(BuildContext context, HostedTournamentViewModel vm) {
    final can = vm.canSeedBracket;
    if (!can && !vm.awaitingBracketSeeds) return const SizedBox.shrink();
    final c = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.md),
      child: DashboardSection(
        key: const Key('manage-next-step'),
        title: 'Next: seed the bracket',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Available when pools are final.',
              key: const Key('next-step-text'),
              style: AppText.secondary.copyWith(color: c.ink2),
            ),
            const SizedBox(height: AppSpace.sm),
            ListenableBuilder(
              listenable: vm.seedBracket,
              builder: (context, _) => AppButton.primary(
                'Seed bracket',
                key: const Key('manage-seed-bracket'),
                loading: vm.seedBracket.running,
                onPressed: can && !vm.seedBracket.running
                    ? vm.seedBracket.execute
                    : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
