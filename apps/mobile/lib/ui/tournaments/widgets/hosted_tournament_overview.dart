import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/layout.dart' show Tag, timeAgo;
import '../../core/ui/status_pill.dart';
import '../../teams/widgets/team_post_widgets.dart' show openPostLink;
import '../view_models/hosted_tournament_viewmodel.dart';
import 'dashboard/checklist_card.dart';
import 'dashboard/dashboard_section.dart';
import 'dashboard/fill_bar.dart';
import 'dashboard/key_dates_timeline.dart';
import 'dashboard/stat_tile.dart';
import 'dashboard/team_strip.dart';

/// The viewer's Overview tab while registration is on (and before the event
/// is live), in the app registration design: "Your team" for a team admin
/// with an entered team, the key details, divisions with how full they are,
/// the team's checklist, key dates, the latest from the host, where, and the
/// director. Each card is left out when it has nothing to show. No fees
/// (payments aren't in the beta) and no other team's roster.
///
/// The header's primary action sits above the tabs on every tab, so it isn't
/// repeated here. [extras] are cards the page keeps from before (a fee still
/// owed, an invite to answer, a player's own signup), shown after "Your
/// team".
class HostedTournamentOverview extends StatelessWidget {
  const HostedTournamentOverview({
    super.key,
    required this.viewModel,
    required this.onCaptainsChat,
    required this.onRoster,
    required this.onWithdraw,
    required this.onAllNews,
    this.onDirections,
    this.director,
    this.extras = const [],
  });

  final HostedTournamentViewModel viewModel;

  /// Opens the captains' chat (the existing tournament chat).
  final void Function(TournamentEntry entry) onCaptainsChat;

  /// Opens the roster step of the respond flow.
  final void Function(TournamentEntry entry) onRoster;

  /// Withdraws the team (the page confirms first).
  final void Function(TournamentEntry entry) onWithdraw;

  /// Goes to the News tab.
  final VoidCallback onAllNews;

  /// Opens directions to the location; defaults to a maps link.
  final void Function(String place)? onDirections;

  /// The director card, when the event has one.
  final Widget? director;

  final List<Widget> extras;

  static const _gap = SizedBox(height: AppSpace.md);

  /// The entries shown in "Your team": a team the user runs that is in
  /// (applied, accepted or waitlisted) and not an expired invite.
  static List<TournamentEntry> teamEntries(HostedTournamentViewModel vm) => [
    for (final e in vm.myEntries)
      if (const {
            EntryStatus.applied,
            EntryStatus.accepted,
            EntryStatus.waitlisted,
          }.contains(e.status) &&
          !e.isExpired(vm.now()))
        e,
  ];

  static PillTone _tone(EntryStatus s) => switch (s) {
    EntryStatus.accepted => PillTone.success,
    EntryStatus.applied => PillTone.warning,
    _ => PillTone.neutral,
  };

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
    final entries = vm.dashEntries;
    final divisions = vm.dashDivisions;
    final mine = t.takesTeams ? teamEntries(vm) : const <TournamentEntry>[];
    final dates = keyDates(t, divisionGameCounts: vm.divisionGameCounts);
    final posts = vm.latestHostPosts();
    final day = DateFormat('EEE, MMM d');

    final first = t.firstGameAt;
    final firstValue = first != null
        ? DateFormat('EEE h:mm a').format(first.toLocal())
        : day.format(t.startsOn);
    final registering = t.status == HostedStatus.registration;
    final minRoster = divisions.isEmpty
        ? null
        : divisions
              .map((d) => d.effectiveMinRoster)
              .reduce((a, b) => a < b ? a : b);
    final format = divisions.isEmpty
        ? t.format?.settings.format.label
        : t.formatOr(vm.divisions.first).settings.format.label;
    final tiles = <Widget>[
      StatTile(label: 'First game', value: firstValue),
      if (format != null) StatTile(label: 'Format', value: format),
      if (t.takesTeams || t.takesPlayers)
        StatTile(
          label: 'Registration closes',
          value: registering ? day.format(t.effectiveDeadline) : 'Closed',
        ),
      if (t.season case final s?)
        StatTile(label: 'Season', value: '${s.weeks} weeks'),
      if (minRoster != null)
        StatTile(label: 'Roster', value: 'At least $minRoster players'),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final e in mine) ...[
          TeamStrip.registration(
            key: ValueKey('team-strip-${e.teamId}'),
            teamName: e.teamName,
            statusLabel: e.status.label,
            statusTone: _tone(e.status),
            subtitle: [
              if (vm.divisionById(e.divisionId) case final d?) d.label,
              e.roster.isEmpty ? 'no roster yet' : 'roster ${e.roster.length}',
            ].join(' · '),
            onCaptainsChat: vm.offersChats ? () => onCaptainsChat(e) : null,
            onRoster: () => onRoster(e),
            onWithdraw: () => onWithdraw(e),
          ),
          _gap,
        ],
        for (final w in extras) ...[w, _gap],
        // What kind of event it is, as before (type, who signs up, invite
        // only), then the host's own description.
        Wrap(
          key: const Key('overview-tags'),
          spacing: 6,
          runSpacing: 6,
          children: [
            Tag(t.type.label),
            if (t.mixedEntry) const Tag('Teams can reserve a spot'),
            if (t.takesPlayers)
              Tag(
                t.draftMode == DraftMode.captains
                    ? "Players sign up · captains' draft"
                    : 'Players sign up · balanced teams',
              ),
            if (t.visibility == TournamentVisibility.inviteOnly)
              const Tag('Invite only'),
          ],
        ),
        _gap,
        if (t.description.trim().isNotEmpty) ...[
          DashboardSection(
            title: 'About',
            child: Text(
              t.description.trim(),
              style: AppText.body.copyWith(color: c.ink),
            ),
          ),
          _gap,
        ],
        if (tiles.isNotEmpty) ...[
          _TileGrid(key: const Key('overview-stats'), tiles: tiles),
          _gap,
        ],
        if (divisions.isNotEmpty) ...[
          DashboardSection(
            title: 'Divisions',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final d in divisions)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: _divisionFill(t, d, entries),
                  ),
              ],
            ),
          ),
          _gap,
        ],
        for (final e in mine)
          if (vm.divisionById(e.divisionId) case final d?) ...[
            _checklist(e, d, c),
            _gap,
          ],
        if (dates.registrationCloses != null ||
            dates.firstGame != null ||
            dates.schedulePosted) ...[
          KeyDatesTimeline(
            dates: [
              if (dates.registrationCloses case final at?)
                KeyDate(
                  title: 'Registration closes',
                  subtitle: day.format(at.toLocal()),
                  done: !registering || at.isBefore(now),
                ),
              KeyDate(
                title: 'Schedule posted',
                subtitle: dates.schedulePosted ? 'Posted' : 'Not yet',
                done: dates.schedulePosted,
              ),
              if (dates.firstGame case final at?)
                KeyDate(
                  title: 'First game · goes live',
                  subtitle: first != null
                      ? '${day.format(at.toLocal())} · '
                            '${DateFormat('h:mm a').format(at.toLocal())}'
                      : day.format(at.toLocal()),
                  done: !at.isAfter(now),
                ),
            ],
          ),
          _gap,
        ],
        if (posts.isNotEmpty) ...[
          DashboardSection(
            title: 'Latest from the host',
            trailingLabel: 'All news',
            onTrailingTap: onAllNews,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [for (final p in posts) _HostPost(post: p, now: now)],
            ),
          ),
          _gap,
        ],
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

  Widget _divisionFill(
    HostedTournament t,
    DashDivision d,
    List<DashEntry> entries,
  ) {
    final fill = divisionFill(d, entries);
    if (!t.takesTeams || fill.capacity <= 0) {
      return Text(
        d.label,
        style: AppText.bodyStrong,
        key: ValueKey('fill-${d.id}'),
      );
    }
    return FillBar(
      key: ValueKey('fill-${d.id}'),
      label: d.label,
      accepted: fill.accepted,
      capacity: fill.capacity,
    );
  }

  Widget _checklist(TournamentEntry e, TournamentDivision d, AppColors c) {
    final list = teamChecklist(DashEntry.of(e), DashDivision.of(d));
    final accepted = e.status == EntryStatus.accepted;
    final states = <bool>[true, accepted, list.rosterReady, list.captains > 0];
    final firstOpen = states.indexOf(false);
    ChecklistState at(int i) => states[i]
        ? ChecklistState.done
        : (i == firstOpen ? ChecklistState.current : ChecklistState.todo);
    return ChecklistCard(
      key: ValueKey('checklist-${e.teamId}'),
      title: '${e.teamName} checklist',
      items: [
        ChecklistItem('Applied', at(0)),
        ChecklistItem(
          accepted
              ? 'Accepted by the host'
              : e.status == EntryStatus.waitlisted
              ? 'On the waitlist'
              : 'Waiting for the host to accept',
          at(1),
        ),
        ChecklistItem(
          list.rosterReady
              ? 'Roster named (${list.rosterCount} players)'
              : 'Name your roster (${list.rosterCount} of '
                    '${list.rosterMin} players)',
          at(2),
        ),
        ChecklistItem(
          list.captains > 0 ? 'Captains named' : 'Name your captains',
          at(3),
        ),
      ],
    );
  }
}

/// Two tiles to a row, each row as tall as its taller tile.
class _TileGrid extends StatelessWidget {
  const _TileGrid({super.key, required this.tiles});

  final List<Widget> tiles;

  @override
  Widget build(BuildContext context) {
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final cols = large ? 1 : 2;
    final rows = <Widget>[];
    for (var i = 0; i < tiles.length; i += cols) {
      final slice = tiles.skip(i).take(cols).toList();
      rows.add(
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var j = 0; j < cols; j++) ...[
                if (j > 0) const SizedBox(width: AppSpace.sm),
                Expanded(child: j < slice.length ? slice[j] : const SizedBox()),
              ],
            ],
          ),
        ),
      );
    }
    return Column(
      children: [
        for (var i = 0; i < rows.length; i++) ...[
          if (i > 0) const SizedBox(height: AppSpace.sm),
          rows[i],
        ],
      ],
    );
  }
}

/// One of the host's latest posts: who and when, then the text.
class _HostPost extends StatelessWidget {
  const _HostPost({required this.post, required this.now});

  final TeamPost post;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final when = post.createdAt;
    final author = post.authorName.isEmpty ? 'Host' : post.authorName;
    final text = post.body.trim().isNotEmpty ? post.body.trim() : post.title;
    return Padding(
      key: ValueKey('host-post-${post.id}'),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            [author, if (when != null) timeAgo(when, now)].join(' · '),
            style: AppText.caption.copyWith(color: c.muted),
          ),
          if (text.isNotEmpty)
            Text(
              text,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: AppText.body.copyWith(color: c.ink),
            ),
        ],
      ),
    );
  }
}
