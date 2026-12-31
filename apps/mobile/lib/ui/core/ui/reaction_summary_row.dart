import 'package:flutter/material.dart';

import '../../../domain/models/reactions.dart';
import '../themes/theme.dart';

/// The left of a post's counts line: the top reactions as an overlapping
/// stack, then "12", or "You and 11 others" once [mine] (the user has
/// reacted), or "You" alone. Nothing when nobody has reacted. With [onTap] it
/// opens the list of who reacted, as a 48 dp-high target.
class ReactionSummaryRow extends StatelessWidget {
  const ReactionSummaryRow({
    super.key,
    required this.summary,
    this.onTap,
    this.mine = false,
  });

  final ReactionSummary summary;
  final VoidCallback? onTap;
  final bool mine;

  /// What the counts line says: "12", "You" or "You and 11 others".
  static String text(ReactionSummary s, {bool mine = false}) {
    if (!mine) return '${s.total}';
    final others = s.total - 1;
    return switch (others) {
      <= 0 => 'You',
      1 => 'You and 1 other',
      _ => 'You and $others others',
    };
  }

  /// "12 reactions: Like, Fire and Love" for screen readers ("You and 11
  /// others reacted: ..." once [mine]).
  static String describe(ReactionSummary s, {bool mine = false}) {
    final names = [for (final t in s.top) t.label];
    final list = switch (names.length) {
      0 => '',
      1 => names.first,
      _ => '${names.sublist(0, names.length - 1).join(', ')} and ${names.last}',
    };
    final n = mine
        ? '${text(s, mine: true)} reacted'
        : (s.total == 1 ? '1 reaction' : '${s.total} reactions');
    return list.isEmpty ? n : '$n: $list';
  }

  @override
  Widget build(BuildContext context) {
    if (summary.total <= 0) return const SizedBox.shrink();
    final c = AppColors.of(context);
    final top = summary.top;
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Overlapping: each but the last takes 65% of its width.
        for (var i = 0; i < top.length; i++)
          Align(
            widthFactor: i == top.length - 1 ? 1 : 0.65,
            child: Text(
              top[i].emoji,
              style: TextStyle(fontSize: AppText.body.fontSize, height: 1.2),
            ),
          ),
        const SizedBox(width: AppSpace.xs),
        Flexible(
          child: Text(
            text(summary, mine: mine),
            maxLines: MediaQuery.textScalerOf(context).scale(1) >= 1.5 ? 2 : 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.caption.copyWith(color: c.muted),
          ),
        ),
      ],
    );
    return Semantics(
      button: onTap != null,
      label: onTap == null
          ? describe(summary, mine: mine)
          : '${describe(summary, mine: mine)}. Double tap to see who reacted.',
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
