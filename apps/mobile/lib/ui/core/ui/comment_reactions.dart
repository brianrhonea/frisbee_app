import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../domain/models/reactions.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../posts/view_models/reactions_controller.dart';
import '../themes/theme.dart';
import 'reaction_button.dart';
import 'reaction_summary_row.dart';
import 'reactors_sheet.dart';

/// A comment's age the short way: "now", "5m", "2h", "3d", then "Oct 3".
String commentAge(DateTime time, DateTime now) {
  final d = now.difference(time);
  if (d.inMinutes < 1) return 'now';
  if (d.inMinutes < 60) return '${d.inMinutes}m';
  if (d.inHours < 24) return '${d.inHours}h';
  if (d.inDays < 7) return '${d.inDays}d';
  return DateFormat.MMMd().format(time);
}

/// The line under a comment, Facebook style: "2h · Like · Reply". [items]
/// are its parts in order; a dot goes between them.
class CommentMetaLine extends StatelessWidget {
  const CommentMetaLine({super.key, required this.items});

  final List<Widget> items;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0)
            ExcludeSemantics(
              child: Text('·', style: AppText.caption.copyWith(color: c.muted)),
            ),
          items[i],
        ],
      ],
    );
  }
}

/// A comment's "Like" in its meta line: it becomes the reaction's name in
/// its colour once the user reacts. Tap toggles 👍; press and hold opens the
/// picker, to slide to an emoji and lift, or (lifting without sliding) to
/// tap one. A [ReactionButton] without the icon.
class CommentLikeButton extends StatelessWidget {
  const CommentLikeButton({
    super.key,
    required this.controller,
    required this.target,
    required this.live,
  });

  final ReactionsController controller;
  final ReactionTarget target;
  final ReactionSummary live;

  @override
  Widget build(BuildContext context) => ReactionButton(
    controller: controller,
    target: target,
    live: live,
    inline: true,
  );
}

/// The speech bubble of a comment with its reactions pill on the bottom
/// corner: the top emoji and the total; a tap opens who reacted. Without a
/// [controller], or with nobody reacting, it is just [child].
class CommentBubble extends StatelessWidget {
  const CommentBubble({
    super.key,
    required this.child,
    this.controller,
    this.target,
    this.live = ReactionSummary.empty,
  });

  final Widget child;
  final ReactionsController? controller;
  final ReactionTarget? target;
  final ReactionSummary live;

  /// How far the 48 dp box of the pill hangs below the bubble.
  static const _hang = 24.0;

  @override
  Widget build(BuildContext context) {
    final ctrl = controller;
    final t = target;
    if (ctrl == null || t == null) return child;
    return ListenableBuilder(
      listenable: ctrl,
      builder: (context, _) {
        final summary = ctrl.summary(t, live);
        if (summary.total <= 0) return child;
        return Stack(
          children: [
            Padding(
              padding: const EdgeInsets.only(bottom: _hang),
              child: child,
            ),
            PositionedDirectional(
              end: AppSpace.sm,
              bottom: 0,
              child: CommentReactionPill(
                summary: summary,
                onTap: () => showReactorsSheet(
                  context,
                  backend: ctrl.backend,
                  target: t,
                  summary: summary,
                  onOpenProfile: (uid) => openPage(context, Routes.player(uid)),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// The small pill on a comment's corner: the top reaction and the total.
/// A 48 dp-high target around the (smaller) pill; read as "12 reactions:
/// Like, Fire and Love".
class CommentReactionPill extends StatelessWidget {
  const CommentReactionPill({
    super.key,
    required this.summary,
    required this.onTap,
  });

  final ReactionSummary summary;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    if (summary.total <= 0 || summary.top.isEmpty) {
      return const SizedBox.shrink();
    }
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      label:
          '${ReactionSummaryRow.describe(summary)}. Double tap to see who reacted.',
      excludeSemantics: true,
      onTap: onTap,
      child: InkResponse(
        key: const Key('comment-reaction-pill'),
        onTap: onTap,
        radius: 28,
        child: SizedBox(
          height: 48,
          child: Center(
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.card,
                border: Border.all(color: c.borderStrong),
                borderRadius: BorderRadius.circular(AppRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpace.sm,
                  vertical: AppSpace.xs / 2,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      summary.top.first.emoji,
                      style: const TextStyle(
                        fontSize: AppEmoji.pill,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(width: AppSpace.xs),
                    Text(
                      '${summary.total}',
                      style: AppText.caption.copyWith(color: c.muted),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
