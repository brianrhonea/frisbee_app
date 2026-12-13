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
///   and lifting on one reacts with it ([ReactionHold]). Lifting anywhere
///   else, or without sliding, just closes the bar.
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

  ReactionsController get controller => widget.controller;

  @override
  void initState() {
    super.initState();
    if (widget.enabled) controller.ensureState(widget.target);
  }

  @override
  void didUpdateWidget(ReactionButton old) {
    super.didUpdateWidget(old);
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

  void _pick(ReactionType? type) =>
      _settle(controller.react(widget.target, type, live: widget.live));

  void _holdStart(LongPressStartDetails d) {
    if (!widget.enabled || _hold != null) return;
    final box = _box.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return;
    HapticFeedback.mediumImpact();
    _hold = ReactionHold.open(
      context,
      anchor: box.localToGlobal(Offset.zero) & box.size,
      selected: controller.myReaction(widget.target),
    );
    _hold?.move(d.globalPosition);
  }

  void _holdMove(LongPressMoveUpdateDetails d) => _hold?.move(d.globalPosition);

  void _holdEnd(LongPressEndDetails d) {
    final picked = _hold?.finish(d.globalPosition);
    _hold = null;
    if (picked == null || !mounted) return;
    final mine = controller.myReaction(widget.target);
    // Lifting on the reaction the user has takes it back.
    _pick(picked == mine ? null : picked);
  }

  void _holdCancel() {
    _hold?.close();
    _hold = null;
  }

  /// The screen reader's long press: a bar to tap.
  Future<void> _openPicker() async {
    if (!widget.enabled) return;
    final box = _box.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return;
    HapticFeedback.mediumImpact();
    final anchor = box.localToGlobal(Offset.zero) & box.size;
    final mine = controller.myReaction(widget.target);
    final picked = await showReactionPicker(
      context,
      anchor: anchor,
      selected: mine,
    );
    if (picked == null || !mounted) return;
    // Choosing the reaction the user has takes it back.
    _pick(picked == mine ? null : picked);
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
                  style: const TextStyle(fontSize: 18, height: 1.1),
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
                        _pick(t),
                  if (mine != null)
                    const CustomSemanticsAction(label: 'Remove reaction'): () =>
                        _pick(null),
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
