import 'package:flutter/material.dart';

import '../../../domain/models/moderation.dart';
import '../../../domain/models/post_comment.dart';
import '../../../domain/models/reactions.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/comment_reactions.dart';
import '../../core/ui/linkified_text.dart';
import '../../moderation/widgets/report_sheet.dart';
import '../view_models/reactions_controller.dart';
import 'post_widgets.dart';

/// One comment: who, when, and what they said, with Like and Reply
/// below it. Tapping the person opens their profile.
class CommentTile extends StatelessWidget {
  const CommentTile({
    super.key,
    required this.comment,
    this.liked = false,
    this.onLike,
    this.onReply,
    this.onEdit,
    this.onDelete,
    this.reactions,
  });

  final PostComment comment;

  /// Reactions on the comment, in place of the plain Like.
  final ReactionsController? reactions;

  /// Whether the signed-in user likes it.
  final bool liked;
  final VoidCallback? onLike;
  final VoidCallback? onReply;

  /// For the comment's author.
  final VoidCallback? onEdit;

  /// For the comment's author and the post's author.
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = AppColors.of(context);
    final muted = tokens.muted;
    final c = comment;
    // Nothing from someone blocked either way.
    if (watchBlocks(context).hides(c.authorId)) return const SizedBox.shrink();
    final reportable = canReport(context, c.authorId);
    final name = c.authorName.isEmpty ? 'Someone' : c.authorName;
    final age = c.createdAt == null
        ? 'now'
        : commentAge(c.createdAt!, DateTime.now());
    void openAuthor() => openPage(context, Routes.player(c.authorId));
    final small = AppText.caption.copyWith(color: muted);
    // 48 px targets for Like, Reply, Edit and Report.
    final action = TextButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
      foregroundColor: muted,
      textStyle: AppText.caption.copyWith(fontWeight: FontWeight.w600),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // A 48 px target around the (smaller) picture.
          InkWell(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            onTap: openAuthor,
            child: SizedBox.square(
              dimension: 48,
              child: Center(
                child: UserAvatar(
                  uid: c.authorId,
                  name: c.authorName,
                  photoUrl: c.authorPhotoUrl,
                  radius: c.isReply ? 13 : 16,
                ),
              ),
            ),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CommentBubble(
                  controller: reactions,
                  target: ReactionTarget.comment(c.postId, c.id),
                  live: c.reactions,
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                    decoration: BoxDecoration(
                      color: tokens.field,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // The picture beside it opens the profile.
                        Text(
                          name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.label.copyWith(color: tokens.ink),
                        ),
                        const SizedBox(height: 2),
                        if (c.replyToName case final to?)
                          Text(
                            '@$to',
                            style: AppText.label.copyWith(color: tokens.accent),
                          ),
                        LinkifiedText(
                          c.body,
                          style: AppText.secondary.copyWith(color: tokens.ink),
                        ),
                      ],
                    ),
                  ),
                ),
                // "2h · Like · Reply"
                CommentMetaLine(
                  items: [
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpace.sm,
                      ),
                      child: Text(
                        c.edited ? '$age · edited' : age,
                        style: small,
                      ),
                    ),
                    if (reactions case final r?)
                      CommentLikeButton(
                        controller: r,
                        target: ReactionTarget.comment(c.postId, c.id),
                        live: c.reactions,
                      )
                    else
                      TextButton.icon(
                        style: liked
                            ? action.copyWith(
                                foregroundColor: WidgetStatePropertyAll(
                                  theme.colorScheme.error,
                                ),
                              )
                            : action,
                        onPressed: onLike,
                        icon: Icon(
                          liked ? Icons.favorite : Icons.favorite_border,
                          size: 16,
                        ),
                        label: Text(
                          c.likeCount == 0 ? 'Like' : '${c.likeCount}',
                          semanticsLabel:
                              '${liked ? 'Unlike' : 'Like'}, ${c.likeCount} likes',
                        ),
                      ),
                    if (onReply != null)
                      TextButton(
                        style: action,
                        onPressed: onReply,
                        child: const Text('Reply'),
                      ),
                    if (onEdit != null)
                      TextButton(
                        style: action,
                        onPressed: onEdit,
                        child: const Text('Edit'),
                      ),
                    if (reportable)
                      TextButton(
                        style: action,
                        onPressed: () => showReportSheet(
                          context,
                          target: CommentReport(c.postId, c.id),
                          authorName: name,
                          authorId: c.authorId,
                        ),
                        child: const Text('Report'),
                      ),
                  ],
                ),
              ],
            ),
          ),
          if (onDelete != null)
            IconButton(
              tooltip: 'Delete comment',
              onPressed: onDelete,
              icon: const Icon(Icons.delete_outline, size: 20),
            ),
        ],
      ),
    );
  }
}
