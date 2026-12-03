import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';

import 'dashboard_common.dart';

/// "Your team" strip on the tournament page, in two variants.
///
/// * [TeamStrip.registration]: team name, a status pill (Applied, Accepted,
///   Waitlisted), a subtitle and Captains chat / Roster / Withdraw. An
///   action whose callback is null is left out.
/// * [TeamStrip.live]: "Next: vs X · time · field", Report score (disabled,
///   with a reason line, when [reportDisabledReason] is set), Captains chat
///   and Our games.
class TeamStrip extends StatelessWidget {
  const TeamStrip.registration({
    super.key,
    required this.teamName,
    required String this.statusLabel,
    this.statusTone = PillTone.warning,
    this.subtitle,
    this.onCaptainsChat,
    this.onRoster,
    this.onWithdraw,
  }) : nextText = null,
       onOurGames = null,
       onReportScore = null,
       reportDisabledReason = null,
       _live = false;

  const TeamStrip.live({
    super.key,
    required this.teamName,
    required String this.nextText,
    this.onReportScore,
    this.reportDisabledReason,
    this.onCaptainsChat,
    this.onOurGames,
  }) : statusLabel = null,
       statusTone = PillTone.neutral,
       subtitle = null,
       onRoster = null,
       onWithdraw = null,
       _live = true;

  final bool _live;
  final String teamName;
  final String? statusLabel;
  final PillTone statusTone;
  final String? subtitle;
  final String? nextText;
  final VoidCallback? onCaptainsChat;
  final VoidCallback? onRoster;
  final VoidCallback? onWithdraw;
  final VoidCallback? onReportScore;

  /// Live variant: opens the team's games (the schedule); left out when
  /// null.
  final VoidCallback? onOurGames;

  /// When set, Report score is disabled and this explains why.
  final String? reportDisabledReason;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final actions = <Widget>[];
    if (_live) {
      final reportEnabled =
          onReportScore != null && reportDisabledReason == null;
      actions.add(
        AppButton.primary(
          'Report score',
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
            if (!_live && onWithdraw != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpace.sm),
                child: AppButton.ghost(
                  'Withdraw',
                  onPressed: onWithdraw,
                  expand: true,
                ),
              ),
            if (_live && reportDisabledReason != null)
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
