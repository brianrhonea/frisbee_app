import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';

import 'dashboard_common.dart';

/// Why a game needs the host.
enum NeedsYouScoreKind {
  scoresDiffer('Scores differ', PillTone.error),
  noScore('No score yet', PillTone.warning);

  const NeedsYouScoreKind(this.label, this.tone);
  final String label;
  final PillTone tone;
}

/// One item in the host's "Needs you" list, in two variants.
///
/// * [NeedsYouRow.application]: a team's application with Accept / Waitlist /
///   Decline. When [canAccept] is false, Accept is not shown and
///   [cannotAcceptReason] is shown in its place.
/// * [NeedsYouRow.score]: a game with a [NeedsYouScoreKind] pill, title,
///   detail and a primary and secondary action.
///
/// Put these inside a `DashboardSection(attention: true)`; rows draw their
/// own top divider.
class NeedsYouRow extends StatelessWidget {
  const NeedsYouRow.application({
    super.key,
    required this.title,
    this.subtitle,
    this.canAccept = true,
    this.cannotAcceptReason,
    this.onAccept,
    this.onWaitlist,
    this.onDecline,
    this.showDivider = true,
  }) : scoreKind = null,
       primaryLabel = null,
       onPrimary = null,
       secondaryLabel = null,
       onSecondary = null;

  const NeedsYouRow.score({
    super.key,
    required NeedsYouScoreKind this.scoreKind,
    required this.title,
    this.subtitle,
    required String this.primaryLabel,
    this.onPrimary,
    this.secondaryLabel,
    this.onSecondary,
    this.showDivider = true,
  }) : canAccept = true,
       cannotAcceptReason = null,
       onAccept = null,
       onWaitlist = null,
       onDecline = null;

  final NeedsYouScoreKind? scoreKind;
  final String title;

  /// Application: "Club Women · roster 16 · 2 h ago". Score: the detail line.
  final String? subtitle;
  final bool canAccept;
  final String? cannotAcceptReason;
  final VoidCallback? onAccept;
  final VoidCallback? onWaitlist;
  final VoidCallback? onDecline;
  final String? primaryLabel;
  final VoidCallback? onPrimary;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;
  final bool showDivider;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final kind = scoreKind;
    final List<Widget> actions;
    if (kind == null) {
      actions = [
        if (canAccept) AppButton.primary('Accept', onPressed: onAccept),
        AppButton.secondary('Waitlist', onPressed: onWaitlist),
        AppButton.secondary('Decline', onPressed: onDecline),
      ];
    } else {
      actions = [
        AppButton.primary(primaryLabel!, onPressed: onPrimary),
        if (secondaryLabel != null)
          AppButton.secondary(secondaryLabel!, onPressed: onSecondary),
      ];
    }
    return Container(
      padding: const EdgeInsets.symmetric(vertical: AppSpace.md),
      decoration: BoxDecoration(
        border: showDivider ? Border(top: BorderSide(color: c.border)) : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (kind != null)
            Align(
              alignment: Alignment.centerLeft,
              child: Padding(
                padding: const EdgeInsets.only(bottom: AppSpace.xs),
                child: StatusPill(kind.label, tone: kind.tone),
              ),
            ),
          Semantics(
            container: true,
            label: [?kind?.label, title, ?subtitle].join(', '),
            excludeSemantics: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.bodyStrong.copyWith(color: c.ink)),
                if (subtitle != null)
                  Text(
                    subtitle!,
                    style: AppText.secondary.copyWith(color: c.ink2),
                  ),
              ],
            ),
          ),
          if (kind == null && !canAccept && cannotAcceptReason != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpace.xs),
              child: Text(
                cannotAcceptReason!,
                style: AppText.secondary.copyWith(color: c.highlightInk),
              ),
            ),
          const SizedBox(height: AppSpace.md),
          DashboardActionGrid(
            columns: actions.length >= 3 ? 3 : 2,
            children: actions,
          ),
        ],
      ),
    );
  }
}
