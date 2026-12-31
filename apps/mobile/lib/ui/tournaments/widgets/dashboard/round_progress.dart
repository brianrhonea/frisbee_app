import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

/// "Round 3 of 5 · 6 of 9 games final" with a progress bar of the final
/// games in the round.
class RoundProgress extends StatelessWidget {
  const RoundProgress({
    super.key,
    required this.round,
    required this.totalRounds,
    required this.finalGames,
    required this.totalGames,
  });

  final int round;
  final int totalRounds;
  final int finalGames;
  final int totalGames;

  String get text =>
      'Round $round of $totalRounds · $finalGames of $totalGames games final';

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final fraction = totalGames <= 0
        ? 0.0
        : (finalGames / totalGames).clamp(0.0, 1.0).toDouble();
    return Semantics(
      container: true,
      label: text,
      value: '${(fraction * 100).round()} percent',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(text, style: AppText.label.copyWith(color: c.ink)),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            child: LinearProgressIndicator(
              value: fraction,
              minHeight: 8,
              backgroundColor: c.field,
              color: c.accent,
            ),
          ),
        ],
      ),
    );
  }
}
