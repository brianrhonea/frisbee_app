import 'package:flutter/material.dart';

import '../../../domain/models/post_comment.dart';
import '../../../domain/models/reactions.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/status_views.dart' show ConstrainedContent;
import '../view_models/post_detail_viewmodel.dart';
import 'comment_tile.dart';

/// What the comments of a post need beyond [PostDetailViewModel], shared by
/// the post's page and the Home comments sheet: the box's text and focus,
/// reply / edit / delete / send, and showing a failed command.
///
/// [showError] and [showUndo] say how a problem and "Comment deleted ·
/// Undo" reach the user: the page uses snack bars; the sheet, which covers
/// the page's snack bars, shows them inside itself.
///
/// Call [attach] in `initState` and [detach] in `dispose`; the owner
/// disposes [text] and [focus].
class PostCommentsHandler {
  PostCommentsHandler({
    required this.vm,
    required this.text,
    required this.focus,
    required this.showError,
    required this.showUndo,
    this.onTextChanged,
    this.onSent,
  });

  /// A new comment was saved (to scroll it into view).
  final VoidCallback? onSent;

  final PostDetailViewModel vm;
  final TextEditingController text;
  final FocusNode focus;
  final void Function(Result<void>? failed) showError;
  final void Function(String message, VoidCallback undo) showUndo;

  /// Hears the box's text while writing a new comment (not while editing
  /// one), to keep a draft; with it, an edit puts the draft back when it
  /// ends.
  final ValueChanged<String>? onTextChanged;

  void attach() {
    vm.addComment.addListener(_onAdd);
    vm.deleteComment.addListener(_onDelete);
    vm.editComment.addListener(_onEdit);
    vm.toggleCommentLike.addListener(_onLike);
    text.addListener(_onText);
  }

  void detach() {
    vm.addComment.removeListener(_onAdd);
    vm.deleteComment.removeListener(_onDelete);
    vm.editComment.removeListener(_onEdit);
    vm.toggleCommentLike.removeListener(_onLike);
    text.removeListener(_onText);
  }

  void _onText() {
    if (vm.editing == null) onTextChanged?.call(text.text);
  }

  void _onAdd() => _saved(vm.addComment, sent: true);

  void _onEdit() => _saved(vm.editComment);

  void _saved(Command<void> cmd, {bool sent = false}) {
    switch (cmd.result) {
      case Ok():
        cmd.clearResult();
        _clearBox();
        if (sent) onSent?.call();
      case Error():
        showError(cmd.result);
        cmd.clearResult();
      case null:
        break;
    }
  }

  void _onLike() {
    final cmd = vm.toggleCommentLike;
    if (cmd.result is Error) {
      showError(cmd.result);
      cmd.clearResult();
    }
  }

  void _onDelete() {
    final cmd = vm.deleteComment;
    if (cmd.result is Error) {
      showError(cmd.result);
      cmd.clearResult();
    }
  }

  /// What was in the box before an edit began (kept only with a draft).
  String? _stash;

  /// Empties the box, or puts back what was written before an edit.
  void _clearBox() {
    text.text = _stash ?? '';
    _stash = null;
  }

  void reply(PostComment c) {
    if (vm.editing != null) _clearBox();
    vm.replyTo(c);
    focus.requestFocus();
  }

  void edit(PostComment c) {
    if (vm.editing == null && onTextChanged != null) _stash = text.text;
    vm.startEditing(c);
    text.text = c.body;
    text.selection = TextSelection.collapsed(offset: c.body.length);
    focus.requestFocus();
  }

  void cancelReplyOrEdit() {
    if (vm.editing != null) _clearBox();
    vm.replyTo(null);
  }

  void delete(PostComment c) {
    if (!vm.canDeleteComment(c)) return;
    vm.removals.remove(c);
    showUndo('Comment deleted', () => vm.removals.undo(c));
  }

  void send() {
    if (vm.addComment.running || vm.editComment.running) return;
    final body = text.text.trim();
    if (body.isEmpty) return;
    if (vm.editing != null) {
      vm.editComment.execute(body);
    } else {
      vm.addComment.execute(body);
    }
  }

  CommentTile tile(PostComment c) => CommentTile(
    comment: c,
    reactions: vm.actions.reactions,
    liked:
        vm.actions.reactions.myReaction(
          ReactionTarget.comment(c.postId, c.id),
        ) !=
        null,
    onLike: vm.uid.isEmpty ? null : () => vm.toggleCommentLike.execute(c),
    onReply: () => reply(c),
    onEdit: vm.canEditComment(c) ? () => edit(c) : null,
    onDelete: vm.canDeleteComment(c) ? () => delete(c) : null,
  );
}

/// "Comments (3)".
class CommentsHeading extends StatelessWidget {
  const CommentsHeading({super.key, required this.count});

  final int? count;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
    child: Text(
      count == null || count == 0 ? 'Comments' : 'Comments ($count)',
      style: AppText.bodyStrong.copyWith(color: AppColors.of(context).ink),
    ),
  );
}

/// The comments of a post: loading, the reason it failed (with Retry when
/// [onRetry] is given), "No comments yet", or the threads, each with its
/// replies under it. Not scrollable itself: it goes in a list.
class PostCommentsList extends StatelessWidget {
  const PostCommentsList({
    super.key,
    required this.vm,
    required this.handler,
    this.onRetry,
  });

  final PostDetailViewModel vm;
  final PostCommentsHandler handler;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final comments = vm.comments;
    if (comments == null) {
      return const Padding(
        padding: EdgeInsets.all(AppSpace.xl),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (vm.commentsError != null && comments.isEmpty) {
      return Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Semantics(
          liveRegion: true,
          container: true,
          child: Column(
            children: [
              Text(errorMessage(vm.commentsError), textAlign: TextAlign.center),
              if (onRetry != null)
                TextButton.icon(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: onRetry,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Retry'),
                ),
            ],
          ),
        ),
      );
    }
    if (comments.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Text(
          'No comments yet. Start the conversation.',
          textAlign: TextAlign.center,
          style: AppText.secondary.copyWith(color: AppColors.of(context).muted),
        ),
      );
    }
    return Column(
      children: [
        for (final t in vm.threads ?? const <CommentThread>[]) ...[
          KeyedSubtree(
            key: ValueKey(t.comment.id),
            child: handler.tile(t.comment),
          ),
          for (final r in t.replies)
            Padding(
              key: ValueKey(r.id),
              padding: const EdgeInsets.only(left: 42),
              child: handler.tile(r),
            ),
        ],
      ],
    );
  }
}

/// The box under a post's comments: a text field and send button, with a
/// "Replying to X" / "Editing your comment" bar and its cancel. Flat, on
/// top of the page or sheet it ends.
class CommentComposer extends StatelessWidget {
  const CommentComposer({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.sending,
    required this.onSend,
    this.editing = false,
    this.replyingTo,
    this.onCancel,
    this.maxLength = PostComment.maxBody,
  });

  /// The longest comment.
  final int maxLength;

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool sending;
  final VoidCallback onSend;

  /// Rewriting one of the user's comments rather than adding one.
  final bool editing;

  /// Whose comment the new one answers.
  final String? replyingTo;

  /// Stops replying or editing.
  final VoidCallback? onCancel;

  // Its send button keeps the keyboard open.
  @override
  Widget build(BuildContext context) =>
      TextFieldTapRegion(child: _box(context));

  Widget _box(BuildContext context) {
    final empty = controller.text.trim().isEmpty;
    final c = AppColors.of(context);
    // Flat, with a hairline on top, like the app's other bottom bars.
    return Material(
      color: c.card,
      shape: Border(top: BorderSide(color: c.border)),
      child: SafeArea(
        top: false,
        child: ConstrainedContent(
          maxWidth: 640,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (editing || replyingTo != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 4, 0),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          editing
                              ? 'Editing your comment'
                              : 'Replying to $replyingTo',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.caption.copyWith(
                            color: AppColors.of(context).muted,
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: editing ? 'Cancel editing' : 'Cancel reply',
                        constraints: const BoxConstraints(
                          minWidth: 48,
                          minHeight: 48,
                        ),
                        onPressed: onCancel,
                        icon: const Icon(Icons.close, size: 18),
                      ),
                    ],
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: TextField(
                        controller: controller,
                        focusNode: focusNode,
                        minLines: 1,
                        maxLines: 5,
                        maxLength: maxLength,
                        textCapitalization: TextCapitalization.sentences,
                        decoration: InputDecoration(
                          hintText: replyingTo != null
                              ? 'Add a reply…'
                              : 'Add a comment…',
                          isDense: true,
                          counterText: '',
                        ),
                        onSubmitted: (_) => onSend(),
                      ),
                    ),
                    const SizedBox(width: 4),
                    // A round turf send button.
                    IconButton.filled(
                      tooltip: editing ? 'Save comment' : 'Post comment',
                      onPressed: empty || sending ? null : onSend,
                      icon: sending
                          ? const SizedBox.square(
                              dimension: 20,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Icon(editing ? Icons.check : Icons.send),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
