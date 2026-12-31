import 'dart:math' as math;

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

/// The Repost button of a [PostFooter]. A post that can't be reposted passes
/// no [PostFooterRepost] at all; [onTap] null (a request in flight) shows it
/// disabled.
class PostFooterRepost {
  const PostFooterRepost({required this.reposted, required this.onTap});

  final bool reposted;
  final VoidCallback? onTap;
}

/// The footer of a player post or a team post, Facebook / LinkedIn style
/// (contract §8a): a counts line (top reactions, "You and 11 others", and
/// "4 comments · 2 reposts"), a divider, then content-sized labelled actions spread evenly:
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

  /// Whether the content-sized buttons, each with its word, fit the row at
  /// the normal size. If not, the whole row goes icon-only together: labels
  /// are never scaled down one by one.
  bool _labelsFit(BuildContext context, double width, TextScaler scaler) {
    final direction = Directionality.of(context);
    double textWidth(String t) {
      final p = TextPainter(
        text: TextSpan(text: t, style: AppText.label),
        textDirection: direction,
        textScaler: scaler,
        maxLines: 1,
      )..layout();
      final w = p.width;
      p.dispose();
      return w;
    }

    // Icon, gap and the button's horizontal padding around each word.
    const chrome = 20 + AppSpace.xs + AppSpace.xs * 2;
    // Like is measured at its widest reaction name (so the row doesn't
    // flip when a reaction changes); the emoji can be a little wider than
    // the outline icon.
    var total =
        ReactionType.values.map((t) => textWidth(t.label)).reduce(math.max) +
        chrome +
        4;
    if (onComments != null) total += textWidth('Comment') + chrome;
    if (repost case final r?) {
      total += textWidth(r.reposted ? 'Reposted' : 'Repost') + chrome;
    }
    if (onSend != null) total += textWidth('Send') + chrome;
    return total <= width;
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        final scaler = MediaQuery.textScalerOf(context);
        final narrow =
            box.maxWidth < postFooterNarrowWidth ||
            scaler.scale(1) >= postFooterNarrowScale ||
            !_labelsFit(context, box.maxWidth, scaler);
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
                  onReactions: controller.canListReactors(target)
                      ? () => showReactorsSheet(
                          context,
                          backend: controller.backend,
                          target: target,
                          summary: summary,
                          onOpenProfile: (uid) =>
                              openPage(context, Routes.player(uid)),
                        )
                      : null,
                ),
                Divider(
                  key: const Key('post-footer-divider'),
                  height: 1,
                  thickness: 1,
                  color: c.border,
                ),
                Row(
                  key: const Key('post-footer-actions'),
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    ReactionButton(
                      controller: controller,
                      target: target,
                      live: live,
                      compact: narrow,
                    ),
                    if (onComments != null)
                      PostFooterAction(
                        icon: Icons.chat_bubble_outline,
                        label: 'Comment',
                        color: c.muted,
                        compact: narrow,
                        onTap: onComments,
                      ),
                    if (repost case final r?)
                      PostFooterAction(
                        icon: r.reposted ? Icons.repeat_on : Icons.repeat,
                        label: r.reposted ? 'Reposted' : 'Repost',
                        semanticLabel: r.reposted
                            ? 'Reposted, undo repost'
                            : 'Repost',
                        color: r.reposted ? c.accentInk : c.muted,
                        compact: narrow,
                        onTap: r.onTap,
                      ),
                    if (onSend != null)
                      PostFooterAction(
                        icon: Icons.send_outlined,
                        label: 'Send',
                        color: c.muted,
                        compact: narrow,
                        onTap: onSend,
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
  final VoidCallback? onReactions;

  @override
  Widget build(BuildContext context) {
    final hasReactions = summary.total > 0;
    if (!hasReactions && commentCount <= 0 && repostCount <= 0) {
      return const SizedBox.shrink();
    }
    final c = AppColors.of(context);
    final style = AppText.caption.copyWith(color: c.muted);
    // At large text the counts wrap to a second line instead of losing words.
    final lines =
        MediaQuery.textScalerOf(context).scale(1) >= postFooterNarrowScale
        ? 2
        : 1;
    Widget comments() {
      final text = Text(
        PostFooter.commentsText(commentCount),
        key: const Key('post-footer-comments'),
        maxLines: lines,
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

    final right = commentCount > 0 || repostCount > 0
        ? Padding(
            padding: EdgeInsetsDirectional.only(
              // The Comment count carries its own side padding as a 48 dp
              // target; any other end of the line is inset like the left.
              start: onComments == null || commentCount <= 0 ? AppSpace.sm : 0,
              end: onComments == null || repostCount > 0 || commentCount <= 0
                  ? AppSpace.sm
                  : 0,
              top: AppSpace.sm,
              bottom: AppSpace.sm,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (commentCount > 0) Flexible(child: comments()),
                if (commentCount > 0 && repostCount > 0)
                  Text(' \u00b7 ', style: style),
                if (repostCount > 0)
                  Flexible(
                    child: Text(
                      PostFooter.repostsText(repostCount),
                      key: const Key('post-footer-reposts'),
                      maxLines: lines,
                      overflow: TextOverflow.ellipsis,
                      style: style,
                    ),
                  ),
              ],
            ),
          )
        : null;
    final left = hasReactions
        ? ReactionSummaryRow(summary: summary, mine: mine, onTap: onReactions)
        : null;
    // The left takes the room it needs and the right sits against the end
    // edge: the right is laid out first at its natural width (never wider
    // than the line), and the left gets what remains, so it truncates only
    // when both truly don't fit, never while there is free space.
    return LayoutBuilder(
      builder: (context, box) {
        // The right never squeezes the left below its emojis (and a few
        // characters), which scale with the text.
        final leftMin = left == null
            ? 0.0
            : 72 * MediaQuery.textScalerOf(context).scale(1);
        final rightMax = (box.maxWidth - leftMin).clamp(0.0, box.maxWidth);
        if (lines > 1) {
          // Large text: reactions above, comments and reposts below, each
          // with the whole width, so no word is cut.
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (left != null)
                Align(alignment: AlignmentDirectional.centerStart, child: left),
              if (right != null)
                Align(alignment: AlignmentDirectional.centerEnd, child: right),
            ],
          );
        }
        return Row(
          children: [
            Expanded(
              child: left == null
                  ? const SizedBox.shrink()
                  : Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: left,
                    ),
            ),
            if (right != null)
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: rightMax),
                child: right,
              ),
          ],
        );
      },
    );
  }
}

/// One labelled action of a [PostFooter] (Comment, Repost, Send): an icon
/// and a word, the word dropped when [compact]. A 48 dp target as wide as
/// its content (at least 48 dp); [semanticLabel] (default [label]) is read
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
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 20),
            if (!compact) ...[
              const SizedBox(width: AppSpace.xs),
              Text(label, maxLines: 1, softWrap: false),
            ],
          ],
        ),
      ),
    );
  }
}
