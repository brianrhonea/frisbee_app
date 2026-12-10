import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../domain/models/reactions.dart';
import '../themes/theme.dart';

/// The reactions to choose from, in a pill: tap one. [selected] is the
/// user's current one (marked). Each is a 48 dp target a screen reader
/// reads as its name.
class ReactionPicker extends StatelessWidget {
  const ReactionPicker({super.key, required this.onPick, this.selected});

  final ValueChanged<ReactionType> onPick;
  final ReactionType? selected;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    void pick(ReactionType type) {
      HapticFeedback.selectionClick();
      onPick(type);
    }

    // The emoji keep their 48 dp boxes at large text sizes.
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.2,
      child: Material(
        key: const Key('reaction-picker'),
        color: c.card,
        elevation: 6,
        shape: StadiumBorder(side: BorderSide(color: c.border)),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.xs),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final type in ReactionType.values)
                Semantics(
                  button: true,
                  selected: type == selected,
                  label: type == selected
                      ? '${type.label}, your reaction. Double tap to remove.'
                      : type.label,
                  excludeSemantics: true,
                  onTap: () => pick(type),
                  child: Tooltip(
                    message: type.label,
                    child: InkResponse(
                      key: Key('reaction-${type.wire}'),
                      radius: 26,
                      onTap: () => pick(type),
                      child: Container(
                        width: 48,
                        height: 48,
                        alignment: Alignment.center,
                        decoration: type == selected
                            ? BoxDecoration(
                                color: c.accentSoft,
                                shape: BoxShape.circle,
                              )
                            : null,
                        child: Text(
                          type.emoji,
                          style: const TextStyle(fontSize: 26, height: 1),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Opens the [ReactionPicker] over [anchor] (the button's rectangle on the
/// screen), above it where there's room. Completes with the reaction
/// chosen, or null when dismissed.
Future<ReactionType?> showReactionPicker(
  BuildContext context, {
  required Rect anchor,
  ReactionType? selected,
}) => showGeneralDialog<ReactionType>(
  context: context,
  barrierDismissible: true,
  barrierLabel: 'Close reactions',
  barrierColor: Colors.transparent,
  transitionDuration: AppMotion.of(context, AppMotion.fast),
  transitionBuilder: (context, animation, _, child) =>
      FadeTransition(opacity: animation, child: child),
  pageBuilder: (context, _, _) => SafeArea(
    child: CustomSingleChildLayout(
      delegate: _AbovePlace(anchor),
      child: ReactionPicker(
        selected: selected,
        onPick: (t) => Navigator.of(context).pop(t),
      ),
    ),
  ),
);

class _AbovePlace extends SingleChildLayoutDelegate {
  const _AbovePlace(this.anchor);

  final Rect anchor;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      constraints.loosen();

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    final x = anchor.left
        .clamp(
          AppSpace.sm,
          (size.width - childSize.width - AppSpace.sm).clamp(
            AppSpace.sm,
            double.infinity,
          ),
        )
        .toDouble();
    final above = anchor.top - childSize.height - AppSpace.xs;
    final y = above >= 0 ? above : anchor.bottom + AppSpace.xs;
    return Offset(x, y);
  }

  @override
  bool shouldRelayout(_AbovePlace old) => old.anchor != anchor;
}
