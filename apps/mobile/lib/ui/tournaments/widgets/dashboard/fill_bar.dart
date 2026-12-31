import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

/// A division's fill: name, "7 of 12" and a bar. When [accepted] reaches
/// [capacity] the bar and text turn amber and read [fullText] (the words
/// carry the meaning, not the colour). [summary] replaces the "7 of 12"
/// text; [showBar] false gives the host's text-only row.
class FillBar extends StatelessWidget {
  const FillBar({
    super.key,
    required this.label,
    required this.accepted,
    required this.capacity,
    this.fullText = 'Full · waitlist',
    this.summary,
    this.showBar = true,
    this.caption,
  });

  final String label;
  final int accepted;
  final int capacity;
  final String fullText;
  final String? summary;
  final bool showBar;

  /// A line under the bar ("3 on the waitlist").
  final String? caption;

  bool get isFull => capacity > 0 && accepted >= capacity;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final shown = isFull ? fullText : (summary ?? '$accepted of $capacity');
    final fraction = capacity <= 0
        ? 0.0
        : (accepted / capacity).clamp(0.0, 1.0).toDouble();
    final fill = isFull ? c.highlightInk : c.accent;
    return Semantics(
      container: true,
      label: label,
      value: [shown, ?caption].join(', '),
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  label,
                  style: AppText.bodyStrong.copyWith(color: c.ink),
                ),
              ),
              const SizedBox(width: AppSpace.sm),
              Flexible(
                child: Text(
                  shown,
                  textAlign: TextAlign.end,
                  style: (isFull ? AppText.label : AppText.secondary).copyWith(
                    color: isFull ? c.highlightInk : c.ink2,
                  ),
                ),
              ),
            ],
          ),
          if (showBar) ...[
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.pill),
              child: SizedBox(
                height: 8,
                child: Stack(
                  children: [
                    Positioned.fill(child: ColoredBox(color: c.field)),
                    FractionallySizedBox(
                      widthFactor: fraction,
                      heightFactor: 1,
                      child: ColoredBox(color: fill),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (caption != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                caption!,
                style: AppText.caption.copyWith(color: c.muted),
              ),
            ),
        ],
      ),
    );
  }
}
