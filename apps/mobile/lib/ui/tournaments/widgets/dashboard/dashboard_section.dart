import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import 'dashboard_common.dart';

/// A dashboard card: [title] (a heading for screen readers), an optional
/// trailing link ("All news") and the [child]. [attention] adds the amber
/// "needs you" outline.
class DashboardSection extends StatelessWidget {
  const DashboardSection({
    super.key,
    required this.title,
    required this.child,
    this.trailingLabel,
    this.onTrailingTap,
    this.attention = false,
  });

  final String title;
  final Widget child;
  final String? trailingLabel;
  final VoidCallback? onTrailingTap;
  final bool attention;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      padding: const EdgeInsets.all(AppSpace.card),
      decoration: dashboardCardDecoration(c, attention: attention),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // At large text the link goes under the title; beside it the title
          // would be squeezed to a few letters per line.
          if (dashboardLargeText(context) && trailingLabel != null)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  header: true,
                  child: Text(
                    title,
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                ),
                DashboardLink(trailingLabel!, onTap: onTrailingTap),
              ],
            )
          else
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      title,
                      style: AppText.bodyStrong.copyWith(color: c.ink),
                    ),
                  ),
                ),
                if (trailingLabel != null)
                  DashboardLink(trailingLabel!, onTap: onTrailingTap),
              ],
            ),
          const SizedBox(height: AppSpace.sm),
          child,
        ],
      ),
    );
  }
}

/// The "Where" row: location text and a Directions action. No map.
class DirectionsRow extends StatelessWidget {
  const DirectionsRow({
    super.key,
    required this.place,
    this.address,
    required this.onDirections,
    this.actionLabel = 'Directions',
  });

  final String place;
  final String? address;
  final VoidCallback? onDirections;
  final String actionLabel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final where = Semantics(
      container: true,
      label: [place, ?address].join(', '),
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(place, style: AppText.bodyStrong.copyWith(color: c.ink)),
          if (address != null)
            Text(address!, style: AppText.secondary.copyWith(color: c.muted)),
        ],
      ),
    );
    return Container(
      padding: const EdgeInsets.all(AppSpace.card),
      decoration: dashboardCardDecoration(c),
      child: dashboardLargeText(context)
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                where,
                DashboardLink(actionLabel, onTap: onDirections),
              ],
            )
          : Row(
              children: [
                Expanded(child: where),
                const SizedBox(width: AppSpace.sm),
                DashboardLink(actionLabel, onTap: onDirections),
              ],
            ),
    );
  }
}
