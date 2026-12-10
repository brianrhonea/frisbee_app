import 'package:flutter/material.dart';

import '../../../domain/models/reactions.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../posts/view_models/reactions_controller.dart';
import '../themes/theme.dart';
import 'reaction_button.dart';
import 'reaction_summary_row.dart';
import 'reactors_sheet.dart';

/// Under this card width (dp), or at this text scale and over, the action
/// row shows icons only. Every button keeps its full name for screen readers.
const postFooterNarrowWidth = 320.0;
const postFooterNarrowScale = 1.5;

/// The Repost button of a [PostFooter]: [onTap] null shows it disabled.
class PostFooterRepost {
  const PostFooterRepost({required this.reposted, required this.onTap});

  final bool reposted;
  final VoidCallback? onTap;
}

/// The footer of a player post or a team post, Facebook / LinkedIn style
/// (contract §8a): a counts line (top reactions, "You and 11 others", and
/// "4 comments · 2 reposts"), a divider, then equal-width labelled actions:
/// Like, then Comment, Repost and Send where the card has them.
///
/// - Like is a [ReactionButton]: tap = 👍 or take it back, long-press = the
///   picker.
/// - Pass [onComments] to show Comment (members, for a team post); with it
///   null the comment count shows but isn't a button. [onRepost] and
///   [onSend] likewise add Repost and Send.
/// - The row drops to icons when the card is under 320 dp wide or the text
///   is scaled 150% or more.
class PostFooter extends StatelessWidget {
  const PostFooter({
    super.key,
    required this.controller,
    required this.target,
    required this.live,
    this.commentCount = 0,
    this.repostCount = 0,
    this.onComments,
    this.repost,
    this.onSend,
  });

  final ReactionsController controller;
  final ReactionTarget target;

  /// The item's own reaction counts, which the user's pending change adds to.
  final ReactionSummary live;
  final int commentCount;
  final int repostCount;
  final VoidCallback? onComments;
  final PostFooterRepost? repost;
  final VoidCallback? onSend;

  static String commentsText(int n) => n == 1 ? '1 comment' : '$n comments';
  static String repostsText(int n) => n == 1 ? '1 repost' : '$n reposts';

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        final scale = MediaQuery.textScalerOf(context).scale(1);
        final narrow =
            box.maxWidth < postFooterNarrowWidth ||
            scale >= postFooterNarrowScale;
        return ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            final summary = controller.summary(target, live);
            final mine = controller.myReaction(target) != null;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _CountsLine(
                  summary: summary,
                  mine: mine,
                  commentCount: commentCount,
                  repostCount: repostCount,
                  onComments: onComments,
                  onReactions: () => showReactorsSheet(
                    context,
                    backend: controller.backend,
                    target: target,
                    summary: summary,
                    onOpenProfile: (uid) =>
                        openPage(context, Routes.player(uid)),
                  ),
                ),
                Divider(
                  key: const Key('post-footer-divider'),
                  height: 1,
                  thickness: 1,
                  color: c.border,
                ),
                Row(
                  key: const Key('post-footer-actions'),
                  children: [
                    Expanded(
                      child: ReactionButton(
                        controller: controller,
                        target: target,
                        live: live,
                        compact: narrow,
                      ),
                    ),
                    if (onComments != null)
                      Expanded(
                        child: PostFooterAction(
                          icon: Icons.chat_bubble_outline,
                          label: 'Comment',
                          color: c.muted,
                          compact: narrow,
                          onTap: onComments,
                        ),
                      ),
                    if (repost case final r?)
                      Expanded(
                        child: PostFooterAction(
                          icon: r.reposted ? Icons.repeat_on : Icons.repeat,
                          label: r.reposted ? 'Reposted' : 'Repost',
                          semanticLabel: r.reposted ? 'Undo repost' : 'Repost',
                          color: r.reposted ? c.accentInk : c.muted,
                          compact: narrow,
                          onTap: r.onTap,
                        ),
                      ),
                    if (onSend != null)
                      Expanded(
                        child: PostFooterAction(
                          icon: Icons.send_outlined,
                          label: 'Send',
                          color: c.muted,
                          compact: narrow,
                          onTap: onSend,
                        ),
                      ),
                  ],
                ),
              ],
            );
          },
        );
      },
    );
  }
}

/// "👍🔥 You and 11 others" on the left, "4 comments · 2 reposts" on the
/// right. Nothing when every count is zero.
class _CountsLine extends StatelessWidget {
  const _CountsLine({
    required this.summary,
    required this.mine,
    required this.commentCount,
    required this.repostCount,
    required this.onComments,
    required this.onReactions,
  });

  final ReactionSummary summary;
  final bool mine;
  final int commentCount;
  final int repostCount;
  final VoidCallback? onComments;
  final VoidCallback onReactions;

  @override
  Widget build(BuildContext context) {
    final hasReactions = summary.total > 0;
    if (!hasReactions && commentCount <= 0 && repostCount <= 0) {
      return const SizedBox.shrink();
    }
    final c = AppColors.of(context);
    final style = AppText.caption.copyWith(color: c.muted);
    Widget comments() {
      final text = Text(
        PostFooter.commentsText(commentCount),
        key: const Key('post-footer-comments'),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: style,
      );
      if (onComments == null) return text;
      return Semantics(
        button: true,
        label: '${PostFooter.commentsText(commentCount)}. Double tap to open.',
        excludeSemantics: true,
        onTap: onComments,
        child: InkWell(
          key: const Key('post-footer-comments-tap'),
          borderRadius: BorderRadius.circular(AppRadius.control),
          onTap: onComments,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Center(
              widthFactor: 1,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
                child: text,
              ),
            ),
          ),
        ),
      );
    }

    return Row(
      children: [
        Expanded(
          child: hasReactions
              ? Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: ReactionSummaryRow(
                    summary: summary,
                    mine: mine,
                    onTap: onReactions,
                  ),
                )
              : const SizedBox.shrink(),
        ),
        if (commentCount > 0 || repostCount > 0)
          Flexible(
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: onComments == null || commentCount <= 0
                    ? AppSpace.sm
                    : 0,
                vertical: AppSpace.sm,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (commentCount > 0) Flexible(child: comments()),
                  if (commentCount > 0 && repostCount > 0)
                    Text(' · ', style: style),
                  if (repostCount > 0)
                    Flexible(
                      child: Text(
                        PostFooter.repostsText(repostCount),
                        key: const Key('post-footer-reposts'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: style,
                      ),
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// One labelled action of a [PostFooter] (Comment, Repost, Send): an icon
/// and a word, the word dropped when [compact]. A 48 dp target that fills
/// its equal share of the row; [semanticLabel] (default [label]) is read
/// either way. [onTap] null shows it disabled.
class PostFooterAction extends StatelessWidget {
  const PostFooterAction({
    super.key,
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
    this.semanticLabel,
    this.compact = false,
  });

  final IconData icon;
  final String label;
  final String? semanticLabel;
  final Color color;
  final bool compact;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      label: semanticLabel ?? label,
      excludeSemantics: true,
      onTap: onTap,
      child: TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          foregroundColor: color,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.xs),
          textStyle: AppText.label,
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 20),
              if (!compact) ...[
                const SizedBox(width: AppSpace.xs),
                Text(label),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
