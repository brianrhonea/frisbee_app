import 'package:flutter/material.dart';

import '../../../domain/models/reactions.dart';
import '../themes/theme.dart';

/// "👍🔥❤️ 12": the most used reactions and everyone who reacted. Nothing
/// when nobody has. With [onTap] it opens the list of who reacted, as a
/// 48 dp-high target.
class ReactionSummaryRow extends StatelessWidget {
  const ReactionSummaryRow({super.key, required this.summary, this.onTap});

  final ReactionSummary summary;
  final VoidCallback? onTap;

  /// "12 reactions: Like, Fire and Love" for screen readers.
  static String describe(ReactionSummary s) {
    final names = [for (final t in s.top) t.label];
    final list = switch (names.length) {
      0 => '',
      1 => names.first,
      _ => '${names.sublist(0, names.length - 1).join(', ')} and ${names.last}',
    };
    final n = s.total == 1 ? '1 reaction' : '${s.total} reactions';
    return list.isEmpty ? n : '$n: $list';
  }

  @override
  Widget build(BuildContext context) {
    if (summary.total <= 0) return const SizedBox.shrink();
    final c = AppColors.of(context);
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final t in summary.top)
          Padding(
            padding: const EdgeInsets.only(right: 2),
            child: Text(
              t.emoji,
              style: const TextStyle(fontSize: 15, height: 1.2),
            ),
          ),
        const SizedBox(width: AppSpace.xs),
        Text(
          '${summary.total}',
          style: AppText.caption.copyWith(color: c.muted),
        ),
      ],
    );
    return Semantics(
      button: onTap != null,
      label: onTap == null
          ? describe(summary)
          : '${describe(summary)}. Double tap to see who reacted.',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        key: const Key('reaction-summary'),
        borderRadius: BorderRadius.circular(AppRadius.control),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: onTap == null ? 0 : 48),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            widthFactor: 1,
            heightFactor: 1,
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpace.sm,
                vertical: AppSpace.xs,
              ),
              child: row,
            ),
          ),
        ),
      ),
    );
  }
}
