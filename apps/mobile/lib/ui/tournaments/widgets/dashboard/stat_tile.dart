import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import 'dashboard_common.dart';

enum StatEmphasis { normal, attention }

/// A small count tile: label, big value, optional sub line. [attention]
/// (amber fill, outline and ink) marks what is the host's to do, such as
/// "To review"; the label still says what it is.
class StatTile extends StatelessWidget {
  const StatTile({
    super.key,
    required this.label,
    required this.value,
    this.sub,
    this.emphasis = StatEmphasis.normal,
  });

  final String label;
  final String value;
  final String? sub;
  final StatEmphasis emphasis;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final attention = emphasis == StatEmphasis.attention;
    final ink = attention ? c.highlightInk : c.ink;
    final soft = attention ? c.highlightInk : c.muted;
    return Semantics(
      container: true,
      label: [label, value, ?sub].join(', '),
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpace.md),
        decoration: dashboardCardDecoration(
          c,
          attention: attention,
          fill: attention ? c.highlightSoft : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              label.toUpperCase(),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: AppText.caption.copyWith(
                color: soft,
                fontWeight: FontWeight.w600,
                letterSpacing: 0.4,
              ),
            ),
            Text(value, style: AppText.section.copyWith(color: ink)),
            if (sub != null)
              Text(sub!, style: AppText.caption.copyWith(color: soft)),
          ],
        ),
      ),
    );
  }
}
