import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';

/// A game in progress: live label (with the period, "2nd half"), field,
/// division, and two team rows with scores in the score font. The leading
/// team's name is bold and its score at full ink; the other is lighter. The
/// score numbers are always shown, so the lead never rests on colour alone.
class LiveGameCard extends StatelessWidget {
  const LiveGameCard({
    super.key,
    required this.liveLabel,
    this.field,
    this.division,
    required this.teamA,
    required this.scoreA,
    required this.teamB,
    required this.scoreB,
    this.onTap,
    this.width = 220,
  });

  /// For example "2nd half" or "Live".
  final String liveLabel;
  final String? field;
  final String? division;
  final String teamA;
  final int scoreA;
  final String teamB;
  final int scoreB;
  final VoidCallback? onTap;
  final double? width;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final aLeads = scoreA >= scoreB;
    final bLeads = scoreB >= scoreA;
    Widget row(String team, int score, bool leads) => Row(
      children: [
        Expanded(
          child: Text(
            team,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: (leads ? AppText.bodyStrong : AppText.body).copyWith(
              color: leads ? c.ink : c.ink2,
            ),
          ),
        ),
        const SizedBox(width: AppSpace.sm),
        Text(
          '$score',
          style: AppText.score.copyWith(
            fontSize: 32,
            height: 1,
            color: leads ? c.ink : c.muted,
          ),
        ),
      ],
    );
    final card = Container(
      width: width,
      padding: const EdgeInsets.all(AppSpace.card),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: c.live),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppSpace.sm,
            runSpacing: AppSpace.xs,
            children: [
              StatusPill(liveLabel, tone: PillTone.live, dot: true),
              if (field != null)
                Text(field!, style: AppText.caption.copyWith(color: c.muted)),
            ],
          ),
          const SizedBox(height: AppSpace.sm),
          row(teamA, scoreA, aLeads),
          const SizedBox(height: AppSpace.xs),
          row(teamB, scoreB, bLeads),
          if (division != null) ...[
            const SizedBox(height: AppSpace.sm),
            Text(division!, style: AppText.caption.copyWith(color: c.muted)),
          ],
        ],
      ),
    );
    return Semantics(
      container: true,
      button: onTap != null,
      label: [
        'Live, $liveLabel',
        '$teamA $scoreA, $teamB $scoreB',
        ?field,
        ?division,
      ].join('. '),
      excludeSemantics: true,
      onTap: onTap,
      child: onTap == null
          ? card
          : InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(AppRadius.card),
              child: card,
            ),
    );
  }
}

/// A finished game in the Scores & posts list: "Final" pill, "A 13–11 B"
/// (winner in bold, scores in the score font) and a meta line.
class ScorePostTile extends StatelessWidget {
  const ScorePostTile({
    super.key,
    required this.teamA,
    required this.scoreA,
    required this.teamB,
    required this.scoreB,
    this.meta,
    this.onTap,
    this.showDivider = true,
    this.finalLabel = 'Final',
  });

  final String teamA;
  final int scoreA;
  final String teamB;
  final int scoreB;

  /// "Club Women · Pool A · 18 min ago".
  final String? meta;
  final VoidCallback? onTap;
  final bool showDivider;
  final String finalLabel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final aWins = scoreA > scoreB;
    final bWins = scoreB > scoreA;
    TextStyle name(bool wins) => (wins ? AppText.bodyStrong : AppText.body)
        .copyWith(color: wins ? c.ink : c.ink2);
    TextStyle num(bool wins) => AppText.scoreSmall.copyWith(
      fontSize: 20,
      color: wins || scoreA == scoreB ? c.ink : c.muted,
    );
    final body = Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpace.md),
      child: Row(
        children: [
          StatusPill(finalLabel, tone: PillTone.success),
          const SizedBox(width: AppSpace.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: teamA, style: name(aWins)),
                      TextSpan(text: ' $scoreA', style: num(aWins)),
                      TextSpan(
                        text: '–',
                        style: AppText.body.copyWith(color: c.ink2),
                      ),
                      TextSpan(text: '$scoreB ', style: num(bWins)),
                      TextSpan(text: teamB, style: name(bWins)),
                    ],
                  ),
                ),
                if (meta != null)
                  Text(meta!, style: AppText.caption.copyWith(color: c.muted)),
              ],
            ),
          ),
        ],
      ),
    );
    return Semantics(
      container: true,
      button: onTap != null,
      label: [finalLabel, '$teamA $scoreA, $teamB $scoreB', ?meta].join('. '),
      excludeSemantics: true,
      onTap: onTap,
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: showDivider ? Border(top: BorderSide(color: c.border)) : null,
        ),
        child: onTap == null
            ? body
            : InkWell(
                onTap: onTap,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: body,
                ),
              ),
      ),
    );
  }
}
