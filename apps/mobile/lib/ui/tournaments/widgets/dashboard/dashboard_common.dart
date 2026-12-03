import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

/// Shared building blocks of the tournament dashboard widgets (F1 of the
/// tournament dashboard package). Presentational only: no repositories or
/// view models.

/// The card surface used by every dashboard section: card colour, 1 px border
/// and the card radius. [attention] draws the amber "needs you" outline.
BoxDecoration dashboardCardDecoration(
  AppColors c, {
  bool attention = false,
  Color? fill,
}) => BoxDecoration(
  color: fill ?? c.card,
  borderRadius: BorderRadius.circular(AppRadius.card),
  border: Border.all(color: attention ? c.highlightInk : c.border),
);

/// True once the user's text size is large enough that side-by-side buttons
/// would be cramped (above about 125% of the normal size).
bool dashboardLargeText(BuildContext context) =>
    MediaQuery.textScalerOf(context).scale(14) > 14 * 1.25;

/// A row of equal-width actions: [columns] across, or stacked one per line
/// when the text is large. Each child keeps its own 48 dp minimum height.
class DashboardActionGrid extends StatelessWidget {
  const DashboardActionGrid({
    super.key,
    required this.children,
    this.columns = 2,
  });

  final List<Widget> children;
  final int columns;

  @override
  Widget build(BuildContext context) {
    if (children.isEmpty) return const SizedBox.shrink();
    final stacked = dashboardLargeText(context) || children.length == 1;
    final cols = stacked ? 1 : columns.clamp(1, children.length);
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i += cols) {
      final slice = children.skip(i).take(cols).toList();
      rows.add(
        // Every button in a row as tall as the tallest, so a wrapped label
        // doesn't leave its neighbour short.
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var j = 0; j < cols; j++) ...[
                if (j > 0) const SizedBox(width: AppSpace.sm),
                Expanded(
                  child: j < slice.length ? slice[j] : const SizedBox.shrink(),
                ),
              ],
            ],
          ),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < rows.length; i++) ...[
          if (i > 0) const SizedBox(height: AppSpace.sm),
          rows[i],
        ],
      ],
    );
  }
}

/// A text link in the accent colour with a 48 dp tall tap target.
class DashboardLink extends StatelessWidget {
  const DashboardLink(this.label, {super.key, required this.onTap});

  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      enabled: onTap != null,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.control),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48, minWidth: 48),
          child: Center(
            widthFactor: 1,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
              child: Text(
                label,
                style: AppText.label.copyWith(
                  color: onTap == null ? c.muted : c.accent,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
