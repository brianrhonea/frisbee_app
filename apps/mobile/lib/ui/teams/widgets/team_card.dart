import 'package:flutter/material.dart';

import '../../../domain/models/team.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/cover_strip.dart';
import '../../core/ui/status_pill.dart';
import 'team_initials.dart';

/// One of the user's teams or communities on the Teams tab: its cover, its
/// initials over the cover's edge, the user's role, the whole name, then what
/// and where it is and how many are on it.
///
/// A community's teams sit inside its card, folded behind an "N teams" row.
/// The top of the card opens the team; the row and each team under it keep
/// their own targets. Nothing is written on the artwork, and everything wraps
/// at large text sizes.
///
/// Website counterpart: `TeamCard` (apps/web).
class TeamCard extends StatelessWidget {
  const TeamCard({
    super.key,
    required this.team,
    required this.role,
    required this.onOpen,
    this.teams = const [],
    this.isOn,
    this.open = false,
    this.onToggle,
  });

  final Team team;

  /// The user's role; null shows no pill.
  final TeamRole? role;

  /// Opens the team with this id: [team], or one of [teams].
  final ValueChanged<String> onOpen;

  /// A community's linked teams.
  final List<LinkedTeam> teams;

  /// Whether the user is on the team with this id.
  final bool Function(String teamId)? isOn;

  /// Whether [teams] are shown, and what folds or opens them. The screen
  /// keeps it, so a change in the lists or scrolling away doesn't fold them.
  final bool open;
  final VoidCallback? onToggle;

  static const coverHeight = 104.0;
  static const _mark = 56.0;
  static const _ring = 3.0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final tokens = PostCardTokens.of(context);
    final radius = BorderRadius.circular(AppRadius.postCard);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: radius,
        border: Border.all(color: c.border),
        boxShadow: tokens.shadow,
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: Material(
          type: MaterialType.transparency,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _head(context),
              if (teams.isNotEmpty) _teamsRow(context),
              if (open)
                for (final t in teams) _linked(context, t),
            ],
          ),
        ),
      ),
    );
  }

  Widget _head(BuildContext context) {
    final c = AppColors.of(context);
    final tokens = PostCardTokens.of(context);
    final t = team;
    final listing = TeamListing.of(t);
    final muted = AppText.secondary.copyWith(color: c.muted);
    final role = this.role;
    final n = t.members.length;
    Widget fact(IconData icon, String text) => Text.rich(
      TextSpan(
        children: [
          WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: Padding(
              padding: const EdgeInsetsDirectional.only(end: AppSpace.xs),
              child: Icon(icon, size: 16, color: c.muted),
            ),
          ),
          TextSpan(text: text),
        ],
      ),
      style: muted,
    );
    return Semantics(
      button: true,
      child: InkWell(
        onTap: () => onOpen(t.id),
        child: Stack(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CoverStrip(
                  docId: t.id,
                  coverPreset: t.coverPreset,
                  height: TeamCard.coverHeight,
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpace.lg,
                    AppSpace.sm,
                    AppSpace.lg,
                    AppSpace.lg,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // The role, beside the lower half of the initials.
                      ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: _mark / 2),
                        child: Padding(
                          padding: const EdgeInsetsDirectional.only(
                            start: _mark + AppSpace.md,
                          ),
                          child: Align(
                            alignment: AlignmentDirectional.centerEnd,
                            heightFactor: 1,
                            child: role == null
                                ? const SizedBox.shrink()
                                : StatusPill(
                                    role.labelFor(t.kind),
                                    tone: role.canEdit
                                        ? PillTone.accent
                                        : PillTone.neutral,
                                    background: role.canEdit ? null : c.border,
                                  ),
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpace.xs),
                      Text(
                        t.name,
                        style: AppText.section.copyWith(
                          fontSize: 18,
                          height: 24 / 18,
                          color: c.ink,
                        ),
                      ),
                      const SizedBox(height: AppSpace.xs),
                      Wrap(
                        spacing: AppSpace.md,
                        children: [
                          Text(listing.details, style: muted),
                          if (t.city.isNotEmpty)
                            fact(Icons.place_outlined, t.city),
                          if (n > 0)
                            fact(
                              Icons.group_outlined,
                              '$n ${n == 1 ? 'member' : 'members'}',
                            ),
                          if (t.inCommunity && t.orgName.isNotEmpty)
                            Text('Part of ${t.orgName}', style: muted),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            PositionedDirectional(
              top: TeamCard.coverHeight - _mark / 2 - _ring,
              start: AppSpace.lg - _ring,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: tokens.surface,
                  borderRadius: BorderRadius.circular(
                    t.kind == TeamKind.team ? _mark * 0.27 + _ring : _mark,
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(_ring),
                  child: TeamInitials(name: t.name, kind: t.kind, size: _mark),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// "3 teams", which opens and folds the list.
  Widget _teamsRow(BuildContext context) {
    final c = AppColors.of(context);
    final n = teams.length;
    return Semantics(
      button: true,
      expanded: open,
      child: InkWell(
        onTap: onToggle,
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpace.lg,
            vertical: AppSpace.sm,
          ),
          decoration: BoxDecoration(
            border: Border(top: BorderSide(color: c.border)),
          ),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  '$n ${n == 1 ? 'team' : 'teams'}',
                  semanticsLabel:
                      '$n ${n == 1 ? 'team' : 'teams'} in ${team.name}',
                  style: AppText.label.copyWith(color: c.ink),
                ),
              ),
              Icon(
                open ? Icons.expand_less : Icons.expand_more,
                color: c.muted,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _linked(BuildContext context, LinkedTeam t) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      child: InkWell(
        onTap: () => onOpen(t.id),
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpace.lg,
            vertical: AppSpace.sm,
          ),
          decoration: BoxDecoration(
            border: Border(top: BorderSide(color: c.border)),
          ),
          child: Row(
            children: [
              TeamInitials(name: t.name, kind: TeamKind.team, size: 32),
              const SizedBox(width: AppSpace.md),
              Expanded(
                // The tick goes under the name when they don't fit side by side.
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: AppSpace.sm,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          t.name,
                          style: AppText.label.copyWith(color: c.ink),
                        ),
                        Text(
                          t.division.label,
                          style: AppText.caption.copyWith(color: c.muted),
                        ),
                      ],
                    ),
                    if (isOn?.call(t.id) ?? false)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.check, size: 16, color: c.positive),
                          const SizedBox(width: AppSpace.xs),
                          Flexible(
                            child: Text(
                              "You're on it",
                              style: AppText.caption.copyWith(
                                fontWeight: FontWeight.w700,
                                color: c.positive,
                              ),
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpace.sm),
              Icon(Icons.chevron_right, size: 20, color: c.muted),
            ],
          ),
        ),
      ),
    );
  }
}
