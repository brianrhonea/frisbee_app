import 'package:flutter/material.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/comments_sheet.dart';
import '../../core/ui/error_message.dart';
import '../../../utils/result.dart';
import '../view_models/comment_drafts.dart';
import '../view_models/post_detail_viewmodel.dart';
import 'post_comments_panel.dart';

/// Opens the comments of a user's post in a sheet over the feed (Home's
/// Comment button and "N comments"). [create] makes the view model, which
/// the sheet disposes. [drafts] keeps an unsent comment for the next time
/// this post's sheet opens. [isOffline] and [connectivity] (what tells it
/// to look again) show the offline strip.
Future<void> showPostCommentsSheet(
  BuildContext context, {
  required PostDetailViewModel Function() create,
  required CommentDrafts drafts,
  required String postId,
  bool Function()? isOffline,
  Listenable? connectivity,
}) => showCommentsSheet(
  context,
  builder: (context, scroll) => PostCommentsSheet(
    create: create,
    scroll: scroll,
    drafts: drafts,
    postId: postId,
    isOffline: isOffline,
    connectivity: connectivity,
  ),
);

/// A post's comments in a sheet: the same comments, reactions, replies,
/// edits and deletes as the post's page ([PostCommentsHandler],
/// [PostCommentsList], [CommentComposer]), under a handle and a title, with
/// the box pinned above the keyboard.
class PostCommentsSheet extends StatefulWidget {
  const PostCommentsSheet({
    super.key,
    required this.create,
    required this.scroll,
    required this.drafts,
    required this.postId,
    this.isOffline,
    this.connectivity,
  });

  final PostDetailViewModel Function() create;
  final ScrollController scroll;
  final CommentDrafts drafts;

  /// The post the draft belongs to (the one the feed shows).
  final String postId;
  final bool Function()? isOffline;
  final Listenable? connectivity;

  @override
  State<PostCommentsSheet> createState() => _PostCommentsSheetState();
}

class _PostCommentsSheetState extends State<PostCommentsSheet> {
  late PostDetailViewModel vm;
  late PostCommentsHandler handler;
  late final TextEditingController _text = TextEditingController(
    text: widget.drafts.of(widget.postId),
  );
  final _focus = FocusNode();

  /// A failed action or "Comment deleted", shown above the box (the page's
  /// snack bars would sit under the sheet).
  String? _notice;
  VoidCallback? _undo;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    vm = widget.create();
    handler = PostCommentsHandler(
      vm: vm,
      text: _text,
      focus: _focus,
      showError: (r) => _say(r is Error<void> ? errorMessage(r.error) : null),
      showUndo: (message, undo) => _say(message, undo: undo),
      onTextChanged: (t) => widget.drafts.set(widget.postId, t),
      onSent: () => scrollCommentsToEnd(context, widget.scroll),
    )..attach();
  }

  void _stop() {
    handler.detach();
    vm.dispose();
  }

  void _say(String? message, {VoidCallback? undo}) {
    if (!mounted) return;
    setState(() {
      _notice = message;
      _undo = undo;
    });
  }

  @override
  void dispose() {
    _stop();
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  /// Tries again after the post or its comments failed to load.
  void _retry() => setState(() {
    _stop();
    _start();
  });

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([
      vm,
      vm.addComment,
      vm.editComment,
      _text,
      ?widget.connectivity,
    ]),
    builder: (context, _) {
      final c = AppColors.of(context);
      final offline = widget.isOffline?.call() ?? false;
      final Widget body = !vm.loaded
          ? const Padding(
              padding: EdgeInsets.all(AppSpace.xl),
              child: Center(child: CircularProgressIndicator()),
            )
          : vm.error != null
          ? _Problem(text: errorMessage(vm.error), onRetry: _retry)
          : vm.post == null
          ? Padding(
              padding: const EdgeInsets.all(AppSpace.xl),
              child: Text(
                'This post may have been deleted.',
                textAlign: TextAlign.center,
                style: AppText.secondary.copyWith(color: c.muted),
              ),
            )
          : PostCommentsList(
              vm: vm,
              handler: handler,
              onRetry: vm.retryComments,
            );
      final canWrite =
          vm.loaded &&
          vm.error == null &&
          vm.post != null &&
          vm.canComment &&
          vm.commentPostId != null;
      final footer = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_notice != null)
            _Notice(
              text: _notice!,
              onUndo: _undo == null
                  ? null
                  : () {
                      _undo!();
                      _say(null);
                    },
              onClose: () => _say(null),
            ),
          if (canWrite)
            CommentComposer(
              controller: _text,
              focusNode: _focus,
              sending: vm.addComment.running || vm.editComment.running,
              onSend: handler.send,
              editing: vm.editing != null,
              replyingTo: vm.replyingTo?.authorName,
              onCancel: handler.cancelReplyOrEdit,
            ),
        ],
      );
      return CommentsSheetFrame(
        scroll: widget.scroll,
        title: 'Comments',
        offline: offline,
        footer: footer,
        children: [body],
      );
    },
  );
}

class _Problem extends StatelessWidget {
  const _Problem({required this.text, required this.onRetry});

  final String text;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(AppSpace.lg),
    child: Semantics(
      liveRegion: true,
      container: true,
      child: Column(
        children: [
          Text(text, textAlign: TextAlign.center),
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

/// A line above the box: what went wrong, or "Comment deleted · Undo".
class _Notice extends StatelessWidget {
  const _Notice({required this.text, this.onUndo, required this.onClose});

  final String text;
  final VoidCallback? onUndo;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        key: const Key('comments-notice'),
        color: c.field,
        padding: const EdgeInsets.only(left: AppSpace.lg),
        child: Row(
          children: [
            Expanded(
              child: Text(
                text,
                style: AppText.secondary.copyWith(color: c.ink),
              ),
            ),
            if (onUndo != null)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: onUndo,
                child: const Text('Undo'),
              ),
            IconButton(
              tooltip: 'Dismiss',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              onPressed: onClose,
              icon: const Icon(Icons.close, size: 18),
            ),
          ],
        ),
      ),
    );
  }
}
