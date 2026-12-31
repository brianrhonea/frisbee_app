import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

import '../../../domain/models/reactions.dart';
import '../../../utils/result.dart';
import '../../posts/view_models/reactions_controller.dart';
import '../themes/theme.dart';
import 'error_message.dart';
import 'reaction_picker.dart';

/// The Like button of a post, team post or comment, with reactions.
///
/// - **Tap** gives 👍, or takes the user's reaction back.
/// - **Hold, then slide** (LinkedIn style): holding opens the
///   [ReactionPicker] with a haptic tick, the emoji under the finger grows,
///   and lifting on one reacts with it ([ReactionHold]). Once the finger
///   has been over the bar, lifting anywhere else closes it with no change.
///   Lifting without ever sliding onto the bar leaves it open to tap.
/// - **A screen reader's long press** opens the picker to tap (no finger to
///   slide).
/// - **Screen readers** hear the current reaction ("Reaction: Fire. Double
///   tap to remove.") and get one custom action per reaction, plus "Remove
///   reaction" while there is one.
///
/// [live] is the item's own counts, which [ReactionsController.summary]
/// adds the user's pending change to. A failed change goes back and shows
/// in a snack bar. With [compact] only the icon shows (a narrow row).
///
/// Reacted, the label is the reaction's emoji and name in its colour:
/// [reactionColor]. With [inline] it is a text-only "Like" for a comment's
/// meta line ("2h · Like · Reply").
class ReactionButton extends StatefulWidget {
  const ReactionButton({
    super.key,
    required this.controller,
    required this.target,
    required this.live,
    this.compact = false,
    this.inline = false,
    this.enabled = true,
  });

  final ReactionsController controller;
  final ReactionTarget target;
  final ReactionSummary live;
  final bool compact;
  final bool inline;
  final bool enabled;

  @override
  State<ReactionButton> createState() => _ReactionButtonState();
}

class _ReactionButtonState extends State<ReactionButton> {
  final _box = GlobalKey();
  ReactionHold? _hold;
  ReactionTarget? _holdTarget;
  ReactionSummary? _holdLive;

  ReactionsController get controller => widget.controller;

  @override
  void initState() {
    super.initState();
    if (widget.enabled) controller.ensureState(widget.target);
  }

  @override
  void didUpdateWidget(ReactionButton old) {
    super.didUpdateWidget(old);
    // The button now stands for another item: a hold on the old one ends.
    if (old.target != widget.target) _holdCancel();
    if (widget.enabled &&
        (old.target != widget.target || old.controller != controller)) {
      controller.ensureState(widget.target);
    }
  }

  @override
  void dispose() {
    _hold?.close();
    super.dispose();
  }

  Future<void> _settle(Future<Result<void>> change) async {
    // The messenger first: the card may be gone when the answer comes.
    final messenger = ScaffoldMessenger.maybeOf(context);
    final result = await change;
    if (result is Error<void> && messenger != null) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              "Couldn't save your reaction. ${errorMessage(result.error)}",
            ),
          ),
        );
    }
  }

  void _toggle() =>
      _settle(controller.toggle(widget.target, live: widget.live));

  /// Reacts on [target] (the one captured when the press began, not
  /// whatever this button shows by the time the finger lifts: a list may
  /// have moved another comment under it).
  void _pick(ReactionTarget target, ReactionSummary live, ReactionType? type) =>
      _settle(controller.react(target, type, live: live));

  void _holdStart(LongPressStartDetails d) {
    if (!widget.enabled || _hold != null) return;
    final box = _box.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return;
    HapticFeedback.mediumImpact();
    _holdTarget = widget.target;
    _holdLive = widget.live;
    _hold = ReactionHold.open(
      context,
      anchor: box.localToGlobal(Offset.zero) & box.size,
      selected: controller.myReaction(widget.target),
    );
    _hold?.move(d.globalPosition);
  }

  void _holdMove(LongPressMoveUpdateDetails d) => _hold?.move(d.globalPosition);

  /// Lift. Slid over the bar: on an emoji reacts, anywhere else closes with
  /// no change. Never slid onto the bar: the bar stays open to tap an emoji
  /// (a way to choose without dragging); outside or Back closes it.
  void _holdEnd(LongPressEndDetails d) {
    final hold = _hold;
    final target = _holdTarget;
    final live = _holdLive;
    _hold = null;
    if (hold == null || target == null || live == null) return;
    final picked = hold.finish(d.globalPosition);
    if (!mounted) return;
    if (picked != null) {
      final mine = controller.myReaction(target);
      // Lifting on the reaction the user has takes it back.
      _pick(target, live, picked == mine ? null : picked);
    } else if (!hold.touchedBar) {
      _openPicker(haptic: false);
    }
  }

  void _holdCancel() {
    _hold?.close();
    _hold = null;
  }

  /// The bar to tap: a screen reader's long press, or a hold lifted
  /// without sliding.
  Future<void> _openPicker({bool haptic = true}) async {
    if (!widget.enabled) return;
    final box = _box.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return;
    if (haptic) HapticFeedback.mediumImpact();
    final target = widget.target;
    final live = widget.live;
    final anchor = box.localToGlobal(Offset.zero) & box.size;
    final mine = controller.myReaction(target);
    final picked = await showReactionPicker(
      context,
      anchor: anchor,
      selected: mine,
    );
    if (picked == null || !mounted) return;
    // Choosing the reaction the user has takes it back.
    _pick(target, live, picked == mine ? null : picked);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final c = AppColors.of(context);
        final mine = controller.myReaction(widget.target);
        final label = mine?.label ?? ReactionType.like.label;
        final semantic = mine == null
            ? 'Like. Double tap to react, touch and hold for more reactions.'
            : 'Reaction: ${mine.label}. Double tap to remove.';
        final color = mine == null ? c.muted : reactionColor(c, mine);
        final icon = mine == null
            ? Icon(Icons.thumb_up_outlined, size: 20, color: color)
            : ExcludeSemantics(
                child: Text(
                  mine.emoji,
                  style: const TextStyle(
                    fontSize: AppEmoji.inline,
                    height: 1.1,
                  ),
                ),
              );
        return Semantics(
          container: true,
          button: true,
          enabled: widget.enabled,
          selected: mine != null,
          label: semantic,
          excludeSemantics: true,
          onTap: widget.enabled ? _toggle : null,
          onLongPress: widget.enabled ? _openPicker : null,
          customSemanticsActions: widget.enabled
              ? {
                  for (final t in ReactionType.values)
                    CustomSemanticsAction(label: 'React: ${t.label}'): () =>
                        _pick(widget.target, widget.live, t),
                  if (mine != null)
                    const CustomSemanticsAction(label: 'Remove reaction'): () =>
                        _pick(widget.target, widget.live, null),
                }
              : const {},
          child: GestureDetector(
            onLongPressStart: widget.enabled ? _holdStart : null,
            onLongPressMoveUpdate: widget.enabled ? _holdMove : null,
            onLongPressEnd: widget.enabled ? _holdEnd : null,
            onLongPressCancel: _holdCancel,
            child: TextButton(
              key: _box,
              onPressed: widget.enabled ? _toggle : null,
              style: TextButton.styleFrom(
                foregroundColor: color,
                minimumSize: const Size(48, 48),
                padding: EdgeInsets.symmetric(
                  horizontal: widget.inline ? AppSpace.sm : AppSpace.xs,
                ),
                textStyle: widget.inline
                    ? AppText.caption.copyWith(fontWeight: FontWeight.w600)
                    : AppText.label,
              ),
              child: widget.inline
                  ? Text(label)
                  : Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        icon,
                        if (!widget.compact) ...[
                          const SizedBox(width: AppSpace.xs),
                          Text(label, maxLines: 1, softWrap: false),
                        ],
                      ],
                    ),
            ),
          ),
        );
      },
    );
  }
}

/// The colour of a reacted button and its name: Like in the accent, Love in
/// the error red, the rest in the highlight (all text-grade "ink" tokens).
Color reactionColor(AppColors c, ReactionType type) => switch (type) {
  ReactionType.like => c.accentInk,
  ReactionType.love => c.error,
  _ => c.highlightInk,
};
