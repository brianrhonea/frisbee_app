import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/scroll_to_top.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/status_views.dart';
import '../../core/ui/undo_snack_bar.dart';
import '../view_models/post_detail_viewmodel.dart';
import 'post_widgets.dart';
import 'post_route.dart';
import 'post_composer.dart';
import 'post_comments_panel.dart';

export 'comment_tile.dart' show CommentTile;
import '../../workouts/widgets/route_widgets.dart';

/// A post on its own page, with its comments and a box to add one.
/// [focusComment] puts the cursor in the box (Comment on a feed post).
class PostDetailScreen extends StatefulWidget {
  const PostDetailScreen({
    super.key,
    required this.viewModel,
    this.focusComment = false,
  });

  final PostDetailViewModel viewModel;
  final bool focusComment;

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  final _scroll = ScrollController();
  final _comment = TextEditingController();
  final _commentFocus = FocusNode();
  late final PostCommentsHandler _comments = PostCommentsHandler(
    vm: vm,
    text: _comment,
    focus: _commentFocus,
    showError: (r) => showErrorSnackBar(context, r),
    showUndo: (message, undo) =>
        showUndoSnackBar(context, message: message, onUndo: undo),
  );

  PostDetailViewModel get vm => widget.viewModel;

  @override
  void initState() {
    super.initState();
    vm.delete.addListener(_onDelete);
    _comments.attach();
    _comment.addListener(() => setState(() {}));
    if (widget.focusComment) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _commentFocus.requestFocus();
      });
    }
  }

  @override
  void dispose() {
    vm.delete.removeListener(_onDelete);
    _comments.detach();
    _comment.dispose();
    _commentFocus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onDelete() {
    final cmd = vm.delete;
    switch (cmd.result) {
      case Ok():
        cmd.clearResult();
        if (context.canPop()) {
          context.pop();
        } else {
          context.go(Routes.home);
        }
      case Error():
        showErrorSnackBar(context, cmd.result);
        cmd.clearResult();
      case null:
        break;
    }
  }

  Future<void> _confirmDelete() async {
    final ok = await confirmDialog(
      context,
      title: 'Delete post?',
      message: 'It, its photos and its comments are removed for everyone.',
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (ok) vm.delete.execute();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([vm, vm.addComment, vm.editComment]),
    builder: (context, _) {
      final post = vm.post;
      final comments = vm.comments;
      return Scaffold(
        appBar: AppBar(title: const Text('Post')),
        body: !vm.loaded
            ? const LoadingState()
            : vm.error != null
            ? ErrorState(error: vm.error)
            : post == null
            ? const EmptyState(
                icon: Icons.article_outlined,
                title: 'Post not found',
                message: 'It may have been deleted.',
              )
            : Column(
                children: [
                  Expanded(
                    child: ConstrainedContent(
                      maxWidth: 640,
                      child: ScrollToTop(
                        controller: _scroll,
                        child: ListView(
                          controller: _scroll,
                          padding: const EdgeInsets.all(AppSpace.lg),
                          children: [
                            UserPostCard(
                              post: post,
                              loadImage: vm.imageData,
                              onEdit: vm.isMine
                                  ? () => showPostComposer(
                                      context,
                                      postId: post.id,
                                    )
                                  : null,
                              onDelete: vm.isMine ? _confirmDelete : null,
                              actions: vm.actions,
                              onRepost: () =>
                                  repostOrUndo(context, vm.actions, post),
                              onComment: vm.canComment
                                  ? _commentFocus.requestFocus
                                  : null,
                            ),
                            if (post.workout != null)
                              PostRoute(
                                post: post,
                                builder: (_, w, _) => w.route == null
                                    ? const SizedBox.shrink()
                                    : Card(
                                        child: Padding(
                                          padding: const EdgeInsets.all(
                                            AppSpace.lg,
                                          ),
                                          child: WorkoutSplits(workout: w),
                                        ),
                                      ),
                              ),
                            if (vm.canComment) ...[
                              const SizedBox(height: 12),
                              CommentsHeading(count: comments?.length),
                              PostCommentsList(vm: vm, handler: _comments),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (vm.canComment && vm.commentPostId != null)
                    CommentComposer(
                      controller: _comment,
                      focusNode: _commentFocus,
                      sending: vm.addComment.running || vm.editComment.running,
                      onSend: _comments.send,
                      editing: vm.editing != null,
                      replyingTo: vm.replyingTo?.authorName,
                      onCancel: _comments.cancelReplyOrEdit,
                    ),
                ],
              ),
      );
    },
  );
}
