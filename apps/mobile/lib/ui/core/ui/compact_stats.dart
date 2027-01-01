import 'package:flutter/material.dart';

import '../themes/theme.dart';

/// One cell of [CompactStats]: a bold [value] over a small muted [label].
/// [onTap] makes it a button (at least 44 x 44).
class CompactStat {
  const CompactStat({required this.value, required this.label, this.onTap});

  final String value;
  final String label;
  final VoidCallback? onTap;
}

/// A compact card of two or three numbers separated by hairlines, e.g.
/// "12 Posts | 340 Followers | 85 Following", sized to sit on the same row
/// as a name. It never shrinks: the row's text beside it flexes, and
/// [CoverHeader] drops it below the name when there's no room.
///
/// Each cell reads as "value, label".
///
/// Website counterpart: `CompactStats` (apps/web).
class CompactStats extends StatelessWidget {
  const CompactStats({super.key, required this.stats});

  final List<CompactStat> stats;

  /// Rough width at text scale 1 for [cells] cells, so a row can tell
  /// whether it fits beside a name.
  static double estimatedWidth(int cells) => cells * 63.0 + (cells - 1) + 2;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.card,
        border: Border.all(color: c.border),
        borderRadius: BorderRadius.circular(14),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(13),
        child: IntrinsicHeight(
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < stats.length; i++) ...[
                if (i > 0)
                  VerticalDivider(width: 1, thickness: 1, color: c.border),
                _Cell(stat: stats[i]),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell({required this.stat});

  final CompactStat stat;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final body = ConstrainedBox(
      // A tappable cell stays 48 px tall even when a narrow header scales
      // the card down a little.
      constraints: BoxConstraints(
        minWidth: 56,
        minHeight: stat.onTap == null ? 44 : 50,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              stat.value,
              maxLines: 1,
              softWrap: false,
              style: AppText.bodyStrong.copyWith(
                fontSize: 17,
                height: 22 / 17,
                fontWeight: FontWeight.w700,
                color: c.ink,
              ),
            ),
            Text(
              stat.label,
              maxLines: 1,
              softWrap: false,
              style: AppText.caption.copyWith(
                fontSize: 12,
                height: 14 / 12,
                color: c.muted,
              ),
            ),
          ],
        ),
      ),
    );
    return Semantics(
      container: true,
      button: stat.onTap != null,
      label: '${stat.value}, ${stat.label}',
      excludeSemantics: true,
      onTap: stat.onTap,
      child: stat.onTap == null
          ? body
          : InkWell(onTap: stat.onTap, child: body),
    );
  }
}
