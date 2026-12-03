import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/app_button.dart';
import '../../core/ui/layout.dart' show timeAgo;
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
/// is live), in the app registration design, in the order of the parity
/// decisions (tournament-dashboard-parity.md): a team strip for each of the
/// user's teams in (or invited), About, the key details, divisions with how
/// full they are, the latest from the host, each team's checklist, key
/// dates, where, and the director. Each card is left out when it has nothing
/// to show. No fees (payments aren't in the beta) and no other team's roster.
///
/// The header's primary action sits above the tabs on every tab, so it isn't
/// repeated here: an invite that the header answers has a strip with no
/// second Respond. [extras] are cards the page keeps from before (a fee
/// still owed, a player's own signup), shown after the team strips.
class HostedTournamentOverview extends StatelessWidget {
  const HostedTournamentOverview({
    super.key,
    required this.viewModel,
    required this.onMessageOrganizers,
    required this.onCaptainsChat,
    required this.onRoster,
    required this.onWithdraw,
    required this.onRespond,
    required this.onAllNews,
    this.answeredInviteTeamId,
    this.onDirections,
    this.director,
    this.extras = const [],
  });

  final HostedTournamentViewModel viewModel;

  /// Opens the team's private thread with the organizers.
  final void Function(TournamentEntry entry) onMessageOrganizers;

  /// Opens the Captains' channel (shown only to someone in it).
  final void Function(TournamentEntry entry) onCaptainsChat;

  /// Opens the roster step of the respond flow.
  final void Function(TournamentEntry entry) onRoster;

  /// Withdraws the team (the page confirms first).
  final void Function(TournamentEntry entry) onWithdraw;

  /// Opens the respond flow for an invite.
  final void Function(TournamentEntry entry) onRespond;

  /// The team whose invite the header's primary action answers: its strip
  /// has no Respond link of its own.
  final String? answeredInviteTeamId;

  /// Goes to the News tab.
  final VoidCallback onAllNews;

  /// Opens directions to the location; defaults to a maps link.
  final void Function(String place)? onDirections;

  /// The director card, when the event has one.
  final Widget? director;

  final List<Widget> extras;

  static const _gap = SizedBox(height: AppSpace.md);

  /// The entries that get a team strip: a team the user runs that is in
  /// (applied, accepted or waitlisted) or has an invite, open or expired.
  static List<TournamentEntry> teamEntries(HostedTournamentViewModel vm) => [
    for (final e in vm.myEntries)
      if (isActive(e) || e.status == EntryStatus.invited) e,
  ];

  /// Whether [e] is in (applied, accepted or waitlisted): it has a
  /// checklist and the chats.
  static bool isActive(TournamentEntry e) => const {
    EntryStatus.applied,
    EntryStatus.accepted,
    EntryStatus.waitlisted,
  }.contains(e.status);

  static PillTone _tone(EntryStatus s) => switch (s) {
    EntryStatus.accepted => PillTone.success,
    EntryStatus.applied => PillTone.warning,
    _ => PillTone.neutral,
  };

  /// "Mon, Jan 4, 9:00 AM".
  static String _dayTime(DateTime d) =>
      DateFormat('EEE, MMM d, h:mm a').format(d.toLocal());

  /// The registration team strip of [entry]: its status, "{Division} ·
  /// roster n" (or "· Reply by …" for an invite), and what the user can do:
  /// for an invite a Respond link (unless the header answers it); for a team
  /// that is in, Message organizers and (in the Captains' channel) Captains
  /// chat, and Withdraw. Also used by the live dashboard for an invite.
  static Widget strip({
    required HostedTournamentViewModel vm,
    required TournamentEntry entry,
    required String? answeredInviteTeamId,
    required void Function(TournamentEntry) onMessageOrganizers,
    required void Function(TournamentEntry) onCaptainsChat,
    required void Function(TournamentEntry) onWithdraw,
    required void Function(TournamentEntry) onRespond,
    void Function(TournamentEntry)? onRoster,
  }) {
    final e = entry;
    final division = vm.divisionById(e.divisionId)?.label;
    final invited = e.status == EntryStatus.invited;
    final expired = e.isExpired(vm.now());
    final String status;
    final PillTone tone;
    final String subtitle;
    if (invited) {
      status = expired ? 'Invite expired' : 'Invited';
      tone = expired ? PillTone.neutral : PillTone.warning;
      subtitle = [
        ?division,
        if (!expired && e.replyBy != null) 'Reply by ${_dayTime(e.replyBy!)}',
      ].join(' · ');
    } else {
      status = e.status.label;
      tone = _tone(e.status);
      subtitle = [
        ?division,
        e.roster.isEmpty ? 'no roster yet' : 'roster ${e.roster.length}',
      ].join(' · ');
    }
    final chats =
        !invited && vm.offersChats && HostedTournamentViewModel.inChats(e);
    return TeamStrip.registration(
      key: ValueKey('team-strip-${e.teamId}'),
      teamName: e.teamName,
      statusLabel: status,
      statusTone: tone,
      subtitle: subtitle.isEmpty ? null : subtitle,
      onMessageOrganizers: chats ? () => onMessageOrganizers(e) : null,
      onCaptainsChat: chats && vm.inCaptainsChannel
          ? () => onCaptainsChat(e)
          : null,
      onRoster: !invited && onRoster != null ? () => onRoster(e) : null,
      onRespond:
          invited &&
              !expired &&
              (vm.tournament?.status.acceptsEntries ?? false) &&
              answeredInviteTeamId != e.teamId
          ? () => onRespond(e)
          : null,
      onWithdraw: invited ? null : () => onWithdraw(e),
    );
  }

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
    final registering = t.status == HostedStatus.registration;
    final closes = dates.registrationCloses;
    final closed = !registering || (closes != null && !closes.isAfter(now));

    final first = t.firstGameAt;
    final minRoster = divisions.isEmpty
        ? null
        : divisions
              .map((d) => d.effectiveMinRoster)
              .reduce((a, b) => a < b ? a : b);
    final tiles = <Widget>[
      StatTile(
        label: 'First game',
        value: first != null
            ? DateFormat('EEE h:mm a').format(first.toLocal())
            : day.format(t.startsOn),
        sub: first == null ? 'Start time to come' : null,
      ),
      ?_formatTile(t, vm.divisions),
      if (t.takesTeams || t.takesPlayers)
        StatTile(
          label: 'Registration closes',
          value: closed ? 'Closed' : day.format(t.effectiveDeadline),
        ),
      if (t.takesTeams && minRoster != null)
        StatTile(label: 'Roster', value: 'At least $minRoster players'),
    ];

    final active = [
      for (final e in mine)
        if (isActive(e)) e,
    ];
    final upcoming = _nextKeyDate(dates, now, registering);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final e in mine) ...[
          strip(
            vm: vm,
            entry: e,
            answeredInviteTeamId: answeredInviteTeamId,
            onMessageOrganizers: onMessageOrganizers,
            onCaptainsChat: onCaptainsChat,
            onWithdraw: onWithdraw,
            onRespond: onRespond,
            onRoster: onRoster,
          ),
          _gap,
        ],
        for (final w in extras) ...[w, _gap],
        DashboardSection(
          title: 'About',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (t.description.trim().isNotEmpty)
                Text(
                  t.description.trim(),
                  style: AppText.body.copyWith(color: c.ink),
                ),
              Text(
                _who(t),
                key: const Key('overview-who'),
                style: AppText.secondary.copyWith(color: c.ink2),
              ),
              if (t.isLeague && t.season != null)
                Text(
                  '${t.season!.weeks} weeks'
                  '${t.season!.playoffTeams > 0 ? ', then playoffs for the top ${t.season!.playoffTeams}' : ''}.',
                  key: const Key('overview-season'),
                  style: AppText.secondary.copyWith(color: c.ink2),
                ),
            ],
          ),
        ),
        _gap,
        if (tiles.isNotEmpty) ...[
          StatTileGrid(key: const Key('overview-stats'), tiles: tiles),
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
        _latest(context, vm, posts, now),
        for (final e in active)
          if (vm.divisionById(e.divisionId) case final d?) ...[
            _checklist(e, d),
            _gap,
          ],
        if (closes != null || dates.firstGame != null) ...[
          KeyDatesTimeline(
            dates: [
              if (closes != null)
                KeyDate(
                  title: 'Registration closes',
                  subtitle: '${day.format(closes.toLocal())} · Rosters due',
                  done: closed,
                  next: upcoming == _KeyDateKind.closes,
                ),
              KeyDate(
                title: 'Schedule posted',
                subtitle: dates.schedulePosted ? 'Posted' : 'Not posted yet',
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
                  next: upcoming == _KeyDateKind.firstGame,
                ),
            ],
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

  /// "Teams apply; the host accepts them.": who can play.
  static String _who(HostedTournament t) => t.mixedEntry
      ? 'Players sign up, and teams can reserve a spot.'
      : t.takesPlayers
      ? 'Players sign up and are drafted onto teams.'
      : t.visibility == TournamentVisibility.inviteOnly
      ? 'Teams the host invites.'
      : 'Teams apply; the host accepts them.';

  /// The Format tile: the format every division plays (else "Varies by
  /// division") and how long a game is ("Games to 15", "Games 40 min,
  /// timed"); null without a format.
  static Widget? _formatTile(
    HostedTournament t,
    List<TournamentDivision> divisions,
  ) {
    if (divisions.isEmpty) {
      final f = t.format?.settings.format.label;
      return f == null ? null : StatTile(label: 'Format', value: f);
    }
    final names = {
      for (final d in divisions) t.formatOr(d).settings.format.label,
    };
    final lengths = {for (final d in divisions) d.settings.scoreLabel};
    final st = divisions.first.settings;
    return StatTile(
      label: 'Format',
      value: names.length == 1 ? names.first : 'Varies by division',
      sub: lengths.length == 1
          ? (st.timed
                ? 'Games ${st.gameMinutes} min, timed'
                : 'Games ${st.scoreLabel}')
          : null,
    );
  }

  /// The first date still ahead: registration closing while it is open,
  /// else the first game.
  static _KeyDateKind? _nextKeyDate(
    KeyDates dates,
    DateTime now,
    bool registering,
  ) {
    final closes = dates.registrationCloses;
    if (registering && closes != null && closes.isAfter(now)) {
      return _KeyDateKind.closes;
    }
    final first = dates.firstGame;
    if (first != null && first.isAfter(now)) return _KeyDateKind.firstGame;
    return null;
  }

  Widget _latest(
    BuildContext context,
    HostedTournamentViewModel vm,
    List<TeamPost> posts,
    DateTime now,
  ) {
    final c = AppColors.of(context);
    final Widget body;
    if (vm.newsError != null) {
      body = Text(
        "Couldn't load the host's news. Try again later.",
        key: const Key('latest-error'),
        style: AppText.secondary.copyWith(color: c.ink2),
      );
    } else if (!vm.newsLoaded) {
      body = const Align(
        key: Key('latest-loading'),
        alignment: Alignment.centerLeft,
        child: SizedBox(
          width: 24,
          height: 24,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      );
    } else if (posts.isEmpty) {
      return const SizedBox.shrink();
    } else {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [for (final p in posts) HostPostRow(post: p, now: now)],
      );
    }
    final loading = vm.newsError == null && !vm.newsLoaded;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.md),
      child: DashboardSection(
        title: 'Latest from the host',
        trailingLabel: loading ? null : 'All news',
        onTrailingTap: loading ? null : onAllNews,
        child: body,
      ),
    );
  }

  Widget _divisionFill(
    HostedTournament t,
    DashDivision d,
    List<DashEntry> entries,
  ) {
    if (!t.takesTeams) {
      // An event players sign up for: no team count to fill.
      return Column(
        key: ValueKey('fill-${d.id}'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(d.label, style: AppText.bodyStrong),
          if ((d.maxTeams ?? 0) > 0)
            Text(
              'Up to ${d.maxTeams} teams · rosters of '
              '${d.effectiveMinRoster}+',
              style: AppText.caption,
            ),
        ],
      );
    }
    final fill = divisionFill(d, entries);
    if (fill.capacity <= 0) {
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
      caption: fill.waitlist > 0 ? '${fill.waitlist} on the waitlist' : null,
    );
  }

  Widget _checklist(TournamentEntry e, TournamentDivision d) {
    final list = teamChecklist(DashEntry.of(e), DashDivision.of(d));
    final team = viewModel.myTeam(e.teamId);
    final names = [
      for (final id in e.captainIds) team?.nameOf(id) ?? 'a member',
    ].join(', ');
    return ChecklistCard(
      key: ValueKey('checklist-${e.teamId}'),
      title: "${e.teamName}'s checklist",
      items: [
        ChecklistItem(
          'Roster named',
          list.rosterReady ? ChecklistState.done : ChecklistState.current,
          detail: list.rosterReady
              ? '${list.rosterCount} players'
              : '${list.rosterCount} of ${list.rosterMin} players',
        ),
        ChecklistItem(
          'Captains',
          list.captains > 0 ? ChecklistState.done : ChecklistState.current,
          detail: names.isEmpty ? 'Name your captains' : names,
        ),
      ],
      action: list.rosterReady
          ? AppButton.secondary(
              'Edit roster',
              key: ValueKey('checklist-roster-${e.teamId}'),
              onPressed: () => onRoster(e),
            )
          : AppButton.primary(
              'Name your roster',
              key: ValueKey('checklist-roster-${e.teamId}'),
              onPressed: () => onRoster(e),
            ),
    );
  }
}

enum _KeyDateKind { closes, firstGame }

/// One of the host's latest posts: who and when, then the text. Also on
/// the live dashboard.
class HostPostRow extends StatelessWidget {
  const HostPostRow({super.key, required this.post, required this.now});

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
