import 'package:flutter/material.dart';

import '../../../domain/models/reactions.dart';
import '../../../domain/models/team_post.dart';
import '../../core/ui/comment_reactions.dart';
import '../../posts/view_models/reactions_controller.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/user_avatar.dart';
import '../../core/ui/comments_sheet.dart';
import '../../posts/widgets/post_comments_panel.dart' show CommentComposer;
import '../../posts/view_models/comment_drafts.dart';
import '../view_models/team_post_comments_viewmodel.dart';
import '../../../domain/models/moderation.dart';
import '../../moderation/widgets/report_sheet.dart';

/// A team post's comments in a sheet (redesign F24): the thread, oldest
/// first, and a box to add one. [create] makes its view model, which the
/// sheet disposes.
class TeamPostCommentsSheet extends StatefulWidget {
  const TeamPostCommentsSheet({
    super.key,
    required this.create,
    required this.title,
    this.scroll,
    this.drafts,
    this.isOffline,
    this.connectivity,
  });

  final TeamPostCommentsViewModel Function() create;
  final String title;

  /// With the controller of a [showCommentsSheet] sheet, the comments show
  /// in its frame (Home): a handle, "Comments" on top, the box pinned
  /// below, "No comments yet" and Retry. Without it, the sheet is the
  /// compact one of the team's page.
  final ScrollController? scroll;

  /// Keeps an unsent comment for the next opening (Home's sheet), by post.
  final CommentDrafts? drafts;
  final bool Function()? isOffline;
  final Listenable? connectivity;

  @override
  State<TeamPostCommentsSheet> createState() => _TeamPostCommentsSheetState();
}

class _TeamPostCommentsSheetState extends State<TeamPostCommentsSheet> {
  late final TeamPostCommentsViewModel vm = widget.create();
  String get _draftKey => 'team:${vm.teamId}/${vm.postId}';
  late final _text = TextEditingController(
    text: widget.drafts?.of(_draftKey) ?? '',
  );

  /// The last add or delete that failed, shown in the sheet (a snack bar
  /// would sit under it).
  String? _problem;
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    vm.add.addListener(_onAdd);
    vm.delete.addListener(_onDelete);
    _text.addListener(() {
      widget.drafts?.set(_draftKey, _text.text);
      // The send button follows the box being empty or not.
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    vm.add.removeListener(_onAdd);
    vm.delete.removeListener(_onDelete);
    vm.dispose();
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onAdd() {
    final result = vm.add.result;
    if (result == null || vm.add.running) return;
    vm.add.clearResult();
    setState(() {
      if (result case Error(:final error)) {
        _problem = errorMessage(error);
      } else {
        _problem = null;
        _text.clear();
        final scroll = widget.scroll;
        if (scroll != null) scrollCommentsToEnd(context, scroll);
      }
    });
  }

  void _onDelete() {
    final result = vm.delete.result;
    if (result == null || vm.delete.running) return;
    vm.delete.clearResult();
    setState(
      () => _problem = switch (result) {
        Error(:final error) => errorMessage(error),
        _ => null,
      },
    );
  }

  Future<void> _delete(TeamPostComment c) async {
    if (await confirmDialog(
      context,
      title: 'Delete comment?',
      message: "It can't be undone.",
      confirmLabel: 'Delete',
      destructive: true,
    )) {
      vm.delete.execute(c.id);
    }
  }

  void _send() {
    if (vm.add.running || _text.text.trim().isEmpty) return;
    vm.add.execute(_text.text);
  }

  List<Widget> _rows(BuildContext context) => [
    // Nothing from someone blocked either way (as in a user post's thread).
    for (final comment in vm.comments)
      if (!watchBlocks(context).hides(comment.authorId))
        _CommentRow(
          key: ValueKey(comment.id),
          comment: comment,
          reactions: vm.reactions,
          target: ReactionTarget.teamComment(vm.teamId, vm.postId, comment.id),
          onDelete: vm.canDelete(comment) ? () => _delete(comment) : null,
          onReport: canReport(context, comment.authorId)
              ? () => showReportSheet(
                  context,
                  target: TeamPostCommentReport(
                    vm.teamId,
                    vm.postId,
                    comment.id,
                  ),
                  authorName: comment.authorName,
                  authorId: comment.authorId,
                )
              : null,
        ),
  ];

  Widget _box() => CommentComposer(
    controller: _text,
    focusNode: _focus,
    sending: vm.add.running,
    onSend: _send,
    maxLength: TeamPostComment.maxLength,
  );

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final scroll = widget.scroll;
    if (scroll != null) return _framed(context, c, scroll);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.8,
        ),
        child: ListenableBuilder(
          listenable: vm,
          builder: (context, _) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpace.lg,
                  0,
                  AppSpace.lg,
                  AppSpace.sm,
                ),
                child: Text(
                  widget.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.bodyStrong.copyWith(color: c.ink),
                ),
              ),
              Flexible(
                child: !vm.loaded
                    ? const Padding(
                        padding: EdgeInsets.all(AppSpace.xl),
                        child: Center(child: CircularProgressIndicator()),
                      )
                    : vm.error != null
                    ? Padding(
                        padding: const EdgeInsets.all(AppSpace.lg),
                        child: Text(errorMessage(vm.error)),
                      )
                    : vm.comments.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.all(AppSpace.lg),
                        child: Text(
                          'No comments yet.',
                          style: AppText.secondary.copyWith(color: c.muted),
                        ),
                      )
                    : ListView(
                        shrinkWrap: true,
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpace.md,
                        ),
                        children: _rows(context),
                      ),
              ),
              if (_problem != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpace.lg,
                    AppSpace.xs,
                    AppSpace.lg,
                    AppSpace.sm,
                  ),
                  child: Text(
                    _problem!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              const Divider(height: 1),
              if (vm.canWrite)
                _box()
              else
                const Padding(
                  padding: EdgeInsets.all(AppSpace.lg),
                  child: Text('Update the app to comment.'),
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// Home's sheet: the frame of [showCommentsSheet].
  Widget _framed(
    BuildContext context,
    AppColors c,
    ScrollController scroll,
  ) => ListenableBuilder(
    listenable: Listenable.merge([vm, ?widget.connectivity]),
    builder: (context, _) {
      final Widget body = !vm.loaded
          ? const Padding(
              padding: EdgeInsets.all(AppSpace.xl),
              child: Center(child: CircularProgressIndicator()),
            )
          : vm.error != null
          ? Padding(
              padding: const EdgeInsets.all(AppSpace.lg),
              child: Semantics(
                liveRegion: true,
                container: true,
                child: Column(
                  children: [
                    Text(errorMessage(vm.error), textAlign: TextAlign.center),
                    TextButton.icon(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: vm.retry,
                      icon: const Icon(Icons.refresh),
                      label: const Text('Retry'),
                    ),
                  ],
                ),
              ),
            )
          : vm.comments.isEmpty
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpace.lg),
              child: Text(
                'No comments yet. Start the conversation.',
                textAlign: TextAlign.center,
                style: AppText.secondary.copyWith(color: c.muted),
              ),
            )
          : Column(children: _rows(context));
      final footer = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_problem != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpace.lg,
                AppSpace.xs,
                AppSpace.lg,
                AppSpace.sm,
              ),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  _problem!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            ),
          const Divider(height: 1),
          if (vm.canWrite)
            TextFieldTapRegion(child: _box())
          else
            const Padding(
              padding: EdgeInsets.all(AppSpace.lg),
              child: Text('Update the app to comment.'),
            ),
        ],
      );
      return CommentsSheetFrame(
        scroll: scroll,
        title: 'Comments',
        offline: widget.isOffline?.call() ?? false,
        footer: footer,
        children: [body],
      );
    },
  );
}

class _CommentRow extends StatelessWidget {
  const _CommentRow({
    super.key,
    required this.comment,
    required this.target,
    this.reactions,
    this.onDelete,
    this.onReport,
  });

  final TeamPostComment comment;
  final ReactionTarget target;
  final ReactionsController? reactions;
  final VoidCallback? onDelete;
  final VoidCallback? onReport;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final name = comment.authorName.isEmpty ? 'Member' : comment.authorName;
    final when = comment.createdAt;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpace.xs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UserAvatar(uid: comment.authorId, name: name, radius: 14),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CommentBubble(
                  controller: reactions,
                  target: target,
                  live: comment.reactions,
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.fromLTRB(
                      AppSpace.md,
                      AppSpace.sm,
                      AppSpace.md,
                      AppSpace.md,
                    ),
                    decoration: BoxDecoration(
                      color: c.field,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name, style: AppText.label.copyWith(color: c.ink)),
                        const SizedBox(height: 2),
                        Text(
                          comment.body,
                          style: AppText.secondary.copyWith(color: c.ink),
                        ),
                      ],
                    ),
                  ),
                ),
                // "2h · Like"
                CommentMetaLine(
                  items: [
                    if (when != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpace.sm,
                          vertical: AppSpace.md,
                        ),
                        child: Text(
                          commentAge(when, DateTime.now()),
                          style: AppText.caption.copyWith(color: c.muted),
                        ),
                      ),
                    if (reactions case final r?)
                      CommentLikeButton(
                        controller: r,
                        target: target,
                        live: comment.reactions,
                      ),
                  ],
                ),
              ],
            ),
          ),
          if (onReport != null)
            IconButton(
              tooltip: 'Report comment',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              onPressed: onReport,
              icon: Icon(Icons.flag_outlined, size: 18, color: c.muted),
            ),
          if (onDelete != null)
            IconButton(
              tooltip: 'Delete comment',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              onPressed: onDelete,
              icon: Icon(Icons.delete_outline, size: 18, color: c.muted),
            ),
        ],
      ),
    );
  }
}
