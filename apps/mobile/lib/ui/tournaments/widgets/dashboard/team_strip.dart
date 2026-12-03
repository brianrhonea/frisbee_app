import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';

import 'dashboard_common.dart';

/// "Your team" strip on the tournament page, in two variants.
///
/// * [TeamStrip.registration]: the eyebrow "Your team", the team name below
///   it, a status pill (Applied, Accepted, Waitlisted, Invited), a subtitle
///   and Message organizers / Captains chat / Respond / Withdraw. An action
///   whose callback is null is left out.
/// * [TeamStrip.live]: "Next: vs X · time · field", the score button
///   ([reportLabel]: "Report score" or "Confirm score"; disabled, with a
///   reason line, when [reportDisabledReason] is set; left out for someone
///   who can't report, [showReport] false), Message organizers, Captains
///   chat and Our games.
class TeamStrip extends StatelessWidget {
  const TeamStrip.registration({
    super.key,
    required this.teamName,
    required String this.statusLabel,
    this.statusTone = PillTone.warning,
    this.subtitle,
    this.onMessageOrganizers,
    this.onCaptainsChat,
    this.onRoster,
    this.onRespond,
    this.onWithdraw,
  }) : nextText = null,
       onOurGames = null,
       onReportScore = null,
       reportDisabledReason = null,
       reportLabel = 'Report score',
       showReport = false,
       _live = false;

  const TeamStrip.live({
    super.key,
    required this.teamName,
    required String this.nextText,
    this.onReportScore,
    this.reportDisabledReason,
    this.reportLabel = 'Report score',
    this.showReport = true,
    this.onMessageOrganizers,
    this.onCaptainsChat,
    this.onOurGames,
  }) : statusLabel = null,
       statusTone = PillTone.neutral,
       subtitle = null,
       onRoster = null,
       onRespond = null,
       onWithdraw = null,
       _live = true;

  final bool _live;
  final String teamName;
  final String? statusLabel;
  final PillTone statusTone;
  final String? subtitle;
  final String? nextText;
  final VoidCallback? onMessageOrganizers;
  final VoidCallback? onCaptainsChat;
  final VoidCallback? onRoster;
  final VoidCallback? onRespond;
  final VoidCallback? onWithdraw;
  final VoidCallback? onReportScore;

  /// Live variant: the score button's words and whether it shows at all
  /// (only a captain can report or confirm).
  final String reportLabel;
  final bool showReport;

  /// Live variant: opens the team's games (the schedule); left out when
  /// null.
  final VoidCallback? onOurGames;

  /// When set, Report score is disabled and this explains why.
  final String? reportDisabledReason;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final actions = <Widget>[];
    if (_live && showReport) {
      final reportEnabled =
          onReportScore != null && reportDisabledReason == null;
      actions.add(
        AppButton.primary(
          reportLabel,
          onPressed: reportEnabled ? onReportScore : null,
        ),
      );
    }
    if (onCaptainsChat != null) {
      actions.add(
        AppButton.secondary(
          'Captains chat',
          icon: Icons.chat_bubble_outline,
          onPressed: onCaptainsChat,
        ),
      );
    }
    if (onMessageOrganizers != null) {
      actions.add(
        AppButton.secondary(
          'Message organizers',
          icon: Icons.mail_outline,
          onPressed: onMessageOrganizers,
        ),
      );
    }
    if (!_live && onRoster != null) {
      actions.add(AppButton.secondary('Roster', onPressed: onRoster));
    }
    if (_live && onOurGames != null) {
      actions.add(AppButton.secondary('Our games', onPressed: onOurGames));
    }
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: _live
          ? 'Your team, $teamName'
          : 'Your team, $teamName, $statusLabel',
      child: Container(
        padding: const EdgeInsets.all(AppSpace.md + 2),
        decoration: BoxDecoration(
          color: c.accentSoft,
          borderRadius: BorderRadius.circular(AppRadius.card),
          border: Border.all(color: c.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_live) ...[
              Text(
                'YOUR TEAM · ${teamName.toUpperCase()}',
                style: AppText.caption.copyWith(
                  color: c.accentInk,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: AppSpace.xs),
              Text(nextText!, style: AppText.bodyStrong.copyWith(color: c.ink)),
            ] else ...[
              Text(
                'Your team',
                style: AppText.caption.copyWith(
                  color: c.accentInk,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: AppSpace.xs),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      teamName,
                      style: AppText.bodyStrong.copyWith(color: c.ink),
                    ),
                  ),
                  const SizedBox(width: AppSpace.sm),
                  StatusPill(statusLabel!, tone: statusTone, maxWidth: 140),
                ],
              ),
              if (subtitle != null)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpace.xs),
                  child: Text(
                    subtitle!,
                    style: AppText.secondary.copyWith(color: c.ink2),
                  ),
                ),
            ],
            if (actions.isNotEmpty) ...[
              const SizedBox(height: AppSpace.md),
              DashboardActionGrid(columns: 2, children: actions),
            ],
            if (!_live && onRespond != null)
              Align(
                alignment: Alignment.centerLeft,
                child: DashboardLink('Respond', onTap: onRespond),
              ),
            if (!_live && onWithdraw != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpace.sm),
                child: AppButton.ghost(
                  'Withdraw',
                  onPressed: onWithdraw,
                  expand: true,
                ),
              ),
            if (_live && showReport && reportDisabledReason != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpace.sm),
                child: Text(
                  reportDisabledReason!,
                  style: AppText.secondary.copyWith(color: c.ink2),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
