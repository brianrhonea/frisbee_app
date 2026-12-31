import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/tournament_live_gate.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/app_button.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/layout.dart' show timeAgo;
import '../view_models/event_guide.dart';
import '../view_models/hosted_tournament_viewmodel.dart';
import '../../../utils/invite_links.dart';
import 'dashboard/checklist_card.dart';
import 'dashboard/dashboard_common.dart';
import 'dashboard/dashboard_pills.dart';
import 'dashboard/dashboard_section.dart';
import 'dashboard/fill_bar.dart';
import 'dashboard/needs_you_row.dart';
import 'dashboard/stage_bar.dart';
import 'dashboard/stat_tile.dart';

/// The stages the Manage tab's bar shows (the status, with "live" and
/// "final" together as the last).
const hostStageLabels = [
  'Draft',
  'Registration',
  'Seeding',
  'Schedule published',
  'Live at first game',
];

/// The host's Manage tab while registration is on (before the first
/// game), in the app host design: "You're hosting", the stage bar, the
/// actions, the counts, the applications that need the host, divisions with
/// how full they are, recent activity, "Run your event", the chats, and the
/// registration link. Only organizers get it (the page checks).
///
/// Everything it does goes through the page's existing actions: the status
/// change, the invite dialog, posting an update, the event form, accepting,
/// waitlisting and declining (the view model's `decide`), the guide's
/// buttons and sharing. No fees.
class HostManageRegistration extends StatefulWidget {
  const HostManageRegistration({
    super.key,
    required this.viewModel,
    required this.guide,
    required this.onGuideAction,
    required this.onInvite,
    required this.onPostUpdate,
    required this.onEditFormat,
    required this.onReviewTeams,
    this.chats,
  });

  final HostedTournamentViewModel viewModel;
  final EventGuide guide;

  /// Does what a guide button says (the page's existing handler).
  final void Function(GuideButton) onGuideAction;

  /// Opens the invite dialog (then invites).
  final VoidCallback onInvite;

  /// Opens the post-an-update dialog.
  final VoidCallback onPostUpdate;

  /// Opens the event form (format and divisions).
  final VoidCallback onEditFormat;

  /// Goes to the Teams tab.
  final VoidCallback onReviewTeams;

  /// The chats with captains (the existing card), when offered.
  final Widget? chats;

  /// Applications shown before "See N more".
  static const shownApplications = 3;

  @override
  State<HostManageRegistration> createState() => _HostManageRegistrationState();
}

class _HostManageRegistrationState extends State<HostManageRegistration> {
  bool _copied = false;

  HostedTournamentViewModel get vm => widget.viewModel;

  static const _gap = SizedBox(height: AppSpace.md);

  Future<void> _closeRegistration() async {
    if (await confirmDialog(
      context,
      title: 'Close registration?',
      message: 'Teams can no longer apply until you reopen it.',
      confirmLabel: 'Close registration',
    )) {
      await vm.setStatus.execute(HostedStatus.seeding);
    }
  }

  Future<void> _copy(Uri link) async {
    await Clipboard.setData(ClipboardData(text: link.toString()));
    if (mounted) setState(() => _copied = true);
  }

  @override
  Widget build(BuildContext context) {
    final t = vm.tournament;
    if (t == null) return const SizedBox.shrink();
    final c = AppColors.of(context);
    final now = vm.now();
    final entries = vm.dashEntries;
    final divisions = vm.dashDivisions;
    final teams = t.takesTeams;
    String day(DateTime d) => _fmt(d);
    final stage = hostStage(t.liveGate, now);
    final stageIndex = stage.index.clamp(0, hostStageLabels.length - 1);
    final registering = t.status == HostedStatus.registration;
    final counts = hostCounts(divisions, entries);
    final needs = teams
        ? needsYouRegistration(entries, divisions)
        : const <RegistrationNeedsYou>[];
    final activity = teams ? recentActivity(entries, 5) : const <ActivityRow>[];

    return ListenableBuilder(
      listenable: Listenable.merge([vm.setStatus, vm.decide]),
      builder: (context, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: AppSpace.sm,
            runSpacing: AppSpace.xs,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const HostBadge(),
              RegistrationPill(
                registering
                    ? '${stage.label} · closes ${day(t.effectiveDeadline)}'
                    : stage.label,
              ),
            ],
          ),
          _gap,
          StageBar(labels: hostStageLabels, currentIndex: stageIndex),
          _gap,
          _actions(t),
          _gap,
          if (teams) ...[
            StatTileGrid(
              key: const Key('manage-counts'),
              tiles: [
                StatTile(
                  label: 'Accepted',
                  value: '${counts.accepted}',
                  sub: counts.capacity > 0 ? 'of ${counts.capacity}' : null,
                ),
                StatTile(
                  label: 'To review',
                  value: '${counts.toReview}',
                  sub: counts.toReview > 0 ? 'Waiting on you' : null,
                  emphasis: counts.toReview > 0
                      ? StatEmphasis.attention
                      : StatEmphasis.normal,
                ),
                StatTile(label: 'Waitlist', value: '${counts.waitlist}'),
                // Mixed events (players plus a team spot) don't require rosters.
                if (!t.mixedEntry)
                  StatTile(
                    label: 'Rosters ready',
                    value: '${counts.rostersReady}',
                    sub: 'of ${counts.rostersTotal}',
                  ),
              ],
            ),
            _gap,
          ],
          if (needs.isNotEmpty) ...[
            _needsYou(context, needs, entries, now),
            _gap,
          ],
          if (teams) ...[_divisions(divisions, entries), _gap],
          if (teams) ...[
            DashboardSection(
              title: 'Recent activity',
              child: activity.isEmpty
                  ? Text(
                      'New applications and roster changes show here as they come in.',
                      key: const Key('activity-empty'),
                      style: AppText.secondary.copyWith(color: c.ink2),
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (final a in activity)
                          _activity(a, now, entries, divisions),
                      ],
                    ),
            ),
            _gap,
          ],
          _runYourEvent(),
          _gap,
          if (widget.chats != null) widget.chats!,
          if (t.status.isPublished) _share(t),
        ],
      ),
    );
  }

  /// "Mon, Jan 4".
  static String _fmt(DateTime d) =>
      DateFormat('EEE, MMM d').format(d.toLocal());

  // ---- Actions -----------------------------------------------------------------

  Widget _actions(HostedTournament t) {
    final busy = vm.setStatus.running;
    final status = t.status;
    final buttons = <Widget>[
      if (status == HostedStatus.draft)
        AppButton.primary(
          'Publish and open registration',
          key: const Key('manage-status'),
          loading: busy,
          onPressed: busy || vm.divisions.isEmpty
              ? null
              : () => vm.setStatus.execute(HostedStatus.registration),
        )
      else if (status == HostedStatus.registration)
        AppButton.primary(
          'Close registration',
          key: const Key('manage-status'),
          loading: busy,
          onPressed: busy ? null : _closeRegistration,
        )
      else if (status == HostedStatus.seeding)
        AppButton.primary(
          'Reopen registration',
          key: const Key('manage-status'),
          loading: busy,
          onPressed: busy
              ? null
              : () => vm.setStatus.execute(HostedStatus.registration),
        ),
      if (t.takesTeams &&
          const {
            HostedStatus.draft,
            HostedStatus.registration,
            HostedStatus.seeding,
          }.contains(status))
        AppButton.secondary(
          'Invite teams',
          key: const Key('manage-invite'),
          onPressed: widget.onInvite,
        ),
      if (vm.canPostNews && status.isPublished)
        AppButton.secondary(
          'Post an update',
          key: const Key('manage-post'),
          onPressed: widget.onPostUpdate,
        ),
      AppButton.secondary(
        'Format & divisions',
        key: const Key('manage-format'),
        onPressed: widget.onEditFormat,
      ),
    ];
    return DashboardActionGrid(
      key: const Key('manage-actions'),
      children: buttons,
    );
  }

  // ---- Needs you -----------------------------------------------------------------

  Widget _needsYou(
    BuildContext context,
    List<RegistrationNeedsYou> needs,
    List<DashEntry> entries,
    DateTime now,
  ) {
    final shown = needs.take(HostManageRegistration.shownApplications).toList();
    final more = needs.length - shown.length;
    final pending = vm.decide.running;
    void decide(RegistrationNeedsYou r, EntryStatus status) {
      final e = vm.entryOf(r.teamId);
      if (e == null || vm.decide.running) return;
      vm.decide.execute((entry: e, status: status));
    }

    return DashboardSection(
      key: const Key('manage-needs-you'),
      title:
          'Needs you · ${needs.length} '
          '${needs.length == 1 ? 'application' : 'applications'}',
      attention: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, r) in shown.indexed)
            NeedsYouRow.application(
              key: ValueKey('needs-${r.teamId}'),
              title: r.teamName,
              subtitle: _detail(r, entries, now),
              canAccept: r.canAccept,
              cannotAcceptReason: r.reason,
              showDivider: i > 0,
              onAccept: pending ? null : () => decide(r, EntryStatus.accepted),
              onWaitlist: pending
                  ? null
                  : () => decide(r, EntryStatus.waitlisted),
              onDecline: pending ? null : () => decide(r, EntryStatus.declined),
            ),
          if (more > 0)
            Align(
              alignment: Alignment.centerLeft,
              child: DashboardLink(
                'See $more more',
                onTap: widget.onReviewTeams,
              ),
            ),
        ],
      ),
    );
  }

  String _detail(
    RegistrationNeedsYou r,
    List<DashEntry> entries,
    DateTime now,
  ) {
    final e = entries.firstWhere((x) => x.teamId == r.teamId);
    return [
      r.divisionLabel,
      'roster ${e.roster.length}',
      if (e.updatedAt != null) 'applied ${timeAgo(e.updatedAt!, now)}',
    ].join(' · ');
  }

  // ---- Divisions -----------------------------------------------------------------

  Widget _divisions(List<DashDivision> divisions, List<DashEntry> entries) {
    return DashboardSection(
      title: 'Divisions',
      child: divisions.isEmpty
          ? Text(
              'No divisions yet. Add them in Format & divisions.',
              key: const Key('divisions-empty'),
              style: AppText.secondary.copyWith(
                color: AppColors.of(context).ink2,
              ),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final d in divisions)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: _fill(d, entries),
                  ),
              ],
            ),
    );
  }

  Widget _fill(DashDivision d, List<DashEntry> entries) {
    final f = divisionFill(d, entries);
    if (f.capacity <= 0) {
      return FillBar(
        key: ValueKey('fill-${d.id}'),
        label: d.label,
        accepted: f.accepted,
        capacity: 0,
        summary:
            '${f.accepted} in'
            '${f.applied > 0 ? ' · ${f.applied} applied' : ''}',
        showBar: false,
      );
    }
    return FillBar(
      key: ValueKey('fill-${d.id}'),
      label: d.label,
      accepted: f.accepted,
      capacity: f.capacity,
      summary:
          '${f.accepted}/${f.capacity}'
          '${f.applied > 0 ? ' · ${f.applied} applied' : ''}',
      fullText: 'Full${f.waitlist > 0 ? ' · ${f.waitlist} waitlist' : ''}',
      showBar: false,
    );
  }

  // ---- Recent activity ---------------------------------------------------------------

  Widget _activity(
    ActivityRow a,
    DateTime now,
    List<DashEntry> entries,
    List<DashDivision> divisions,
  ) {
    final c = AppColors.of(context);
    final entry = entries.where((e) => e.teamId == a.teamId).firstOrNull;
    final division = divisions
        .where((d) => d.id == entry?.divisionId)
        .firstOrNull
        ?.label;
    final players = entry?.roster.length ?? 0;
    final verb = switch (a.kind) {
      ActivityKind.applied =>
        division == null ? 'applied' : 'applied to $division',
      ActivityKind.accepted => 'was accepted',
      ActivityKind.waitlisted => 'was waitlisted',
      ActivityKind.rosterNamed =>
        'named their roster ($players ${players == 1 ? 'player' : 'players'})',
      ActivityKind.inviteAccepted => 'accepted your invite',
    };
    final text = '${a.teamName} $verb';
    final ago = timeAgo(a.at, now);
    return Semantics(
      container: true,
      label: '$text, $ago',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(text, style: AppText.body.copyWith(color: c.ink)),
            ),
            const SizedBox(width: AppSpace.sm),
            Text(ago, style: AppText.caption.copyWith(color: c.muted)),
          ],
        ),
      ),
    );
  }

  // ---- Run your event -----------------------------------------------------------------

  Widget _runYourEvent() {
    final steps = widget.guide.steps;
    // The current step's buttons; opening and closing registration are the
    // actions above.
    final current = steps
        .where((s) => s.state == GuideStepState.current)
        .firstOrNull;
    const skipped = {
      GuideAction.openRegistration,
      GuideAction.closeRegistration,
    };
    final buttons = <GuideButton>[
      for (final b in [current?.button, current?.secondary])
        if (b != null && !skipped.contains(b.action)) b,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ChecklistCard(
          key: const Key('manage-checklist'),
          items: [
            for (final s in steps)
              ChecklistItem(s.title, switch (s.state) {
                GuideStepState.done => ChecklistState.done,
                GuideStepState.current => ChecklistState.current,
                GuideStepState.todo => ChecklistState.todo,
              }),
          ],
        ),
        if (buttons.isNotEmpty) ...[
          const SizedBox(height: AppSpace.sm),
          DashboardActionGrid(
            key: const Key('manage-step-actions'),
            children: [
              for (final (i, b) in buttons.indexed)
                i == 0
                    ? AppButton.primary(
                        b.label,
                        onPressed: () => widget.onGuideAction(b),
                      )
                    : AppButton.secondary(
                        b.label,
                        onPressed: () => widget.onGuideAction(b),
                      ),
            ],
          ),
        ],
      ],
    );
  }

  // ---- Share ---------------------------------------------------------------------------

  Widget _share(HostedTournament t) {
    final link = InviteLinks.tournament(t.id);
    final c = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpace.md),
      child: DashboardSection(
        title: 'Share registration',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              link.toString(),
              style: AppText.secondary.copyWith(color: c.ink2),
            ),
            const SizedBox(height: AppSpace.sm),
            AppButton.secondary(
              _copied ? 'Link copied' : 'Copy link',
              key: const Key('manage-copy-link'),
              icon: _copied ? Icons.check : Icons.link,
              onPressed: () => _copy(link),
            ),
          ],
        ),
      ),
    );
  }
}
