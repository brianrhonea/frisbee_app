import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import 'dashboard_common.dart';

/// The event's stages (for example Draft, Registration, Seeding, Schedule,
/// Live) with the current one marked. Past stages show a check, the current
/// one is bold; the full variant labels every segment, the [compact] one
/// (phones) reads "Step 2 of 5 · Registration · next: Seeding".
class StageBar extends StatelessWidget {
  const StageBar({
    super.key,
    required this.labels,
    required this.currentIndex,
    this.compact,
  });

  final List<String> labels;
  final int currentIndex;

  /// True for the phone variant, false for the labelled one. Null picks by
  /// width: compact below [fullMinWidth].
  final bool? compact;

  /// Narrowest width that fits five labelled segments.
  static const fullMinWidth = 480.0;

  String get summary {
    final i = currentIndex.clamp(0, labels.length - 1);
    final next = i + 1 < labels.length ? ' · next: ${labels[i + 1]}' : '';
    return 'Step ${i + 1} of ${labels.length} · ${labels[i]}$next';
  }

  @override
  Widget build(BuildContext context) {
    if (labels.isEmpty) return const SizedBox.shrink();
    if (compact == null) {
      return LayoutBuilder(
        builder: (context, box) => _build(
          context,
          compact: box.maxWidth < fullMinWidth || dashboardLargeText(context),
        ),
      );
    }
    return _build(context, compact: compact!);
  }

  Widget _build(BuildContext context, {required bool compact}) {
    final c = AppColors.of(context);
    final cur = currentIndex.clamp(0, labels.length - 1);
    Widget segment(int i) => Container(
      height: 4,
      decoration: BoxDecoration(
        color: i <= cur ? c.accent : c.field,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
    );
    final bars = Row(
      children: [
        for (var i = 0; i < labels.length; i++) ...[
          if (i > 0) const SizedBox(width: AppSpace.xs),
          Expanded(child: segment(i)),
        ],
      ],
    );
    return Semantics(
      container: true,
      label: 'Event stage',
      value: summary,
      excludeSemantics: true,
      child: compact
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                bars,
                const SizedBox(height: AppSpace.sm),
                Text(summary, style: AppText.secondary.copyWith(color: c.ink2)),
              ],
            )
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (var i = 0; i < labels.length; i++) ...[
                  if (i > 0) const SizedBox(width: AppSpace.xs),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        segment(i),
                        const SizedBox(height: 6),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (i < cur) ...[
                              Icon(Icons.check, size: 12, color: c.positive),
                              const SizedBox(width: 2),
                            ],
                            Expanded(
                              child: Text(
                                labels[i],
                                style: AppText.caption.copyWith(
                                  color: i == cur ? c.ink : c.muted,
                                  fontWeight: i == cur
                                      ? FontWeight.w700
                                      : FontWeight.w500,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}
