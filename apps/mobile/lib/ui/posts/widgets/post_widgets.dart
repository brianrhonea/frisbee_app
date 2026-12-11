import '../../core/ui/confirm_dialog.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../domain/models/feed_item.dart';
import '../../../domain/models/user_post.dart';
import '../../../domain/models/workout.dart';
import '../../../domain/models/workout_route.dart';
import '../../../routing/open_link.dart';
import '../../../domain/models/follow.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/linkified_text.dart';
import '../../core/ui/post_footer.dart';
import '../../core/ui/post_photo_grid.dart';
import '../../core/ui/scoreboard.dart';
import '../../core/ui/tap_outside_unfocus.dart';
import '../../core/ui/user_avatar.dart';
import '../../schedule/widgets/event_style.dart';
import '../../teams/widgets/team_post_widgets.dart';
import '../../workouts/widgets/route_widgets.dart';
import '../view_models/post_actions.dart';
import 'post_composer.dart';
import 'send_post_sheet.dart';
import '../../../domain/models/moderation.dart';
import '../../moderation/widgets/report_sheet.dart';

export '../../core/ui/layout.dart' show PersonAvatar;
export '../../core/ui/user_avatar.dart';

enum _PostAction { edit, delete, report, block }

String _when(DateTime? d) =>
    d == null ? 'Just now' : DateFormat.MMMd().add_jm().format(d);

/// A post someone wrote: who and when, text, a workout, an event, photos
/// and links. A repost shows the reposter's note over the original. Tapping
/// the author opens their profile. [onEdit] and [onDelete] are for the
/// author.
///
/// With [actions], a footer to like, repost, comment on and send it (a
/// repost's original), and a repost's original is loaded from there.
/// [onRepost] asks how to repost or takes the repost back (see
/// [repostOrUndo]). Comment opens the post's page at the comment box,
/// unless [onComment] says otherwise. Send messages it to people.
class UserPostCard extends StatelessWidget {
  const UserPostCard({
    super.key,
    required this.post,
    required this.loadImage,
    this.onEdit,
    this.onDelete,
    this.onOpen,
    this.actions,
    this.onRepost,
    this.onComment,
  });

  final UserPost post;
  final ImageLoader loadImage;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  /// Opens the post on its own page; null when already there.
  final VoidCallback? onOpen;

  final PostActions? actions;
  final VoidCallback? onRepost;

  /// On the post's own page: go to the comment box.
  final VoidCallback? onComment;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = AppColors.of(context);
    final repostOf = post.repostOf;
    // Someone blocked either way: not shown, nor reposts of them.
    final blocks = watchBlocks(context);
    if (blocks.hides(post.authorId) || blocks.hides(repostOf?.authorId)) {
      return const SizedBox.shrink();
    }
    final reportable =
        onEdit == null && onDelete == null && canReport(context, post.authorId);
    final authorName = post.authorName.isEmpty
        ? 'this player'
        : post.authorName;
    final subtitle = [
      switch (post.kind) {
        UserPostKind.workout => 'Shared a workout',
        UserPostKind.event => 'Shared an event',
        UserPostKind.repost =>
          'Reposted '
              '${repostOf!.authorName.isEmpty ? 'a post' : "${repostOf.authorName}'s post"}',
        UserPostKind.text => null,
      },
      _when(post.createdAt),
      if (post.edited) 'edited',
    ].nonNulls.join(' · ');
    final tokens = PostCardTokens.of(context);
    final shape = RoundedSuperellipseBorder(
      borderRadius: BorderRadius.circular(AppRadius.postCard),
    );
    // The floating card (contract: post-card-redesign.md): surface and soft
    // shadow tokens (a lighter surface and no shadow in dark), 20 px
    // corners. The shadow sits on the outer box, the ink on the inner one.
    return DecoratedBox(
      decoration: ShapeDecoration(
        color: tokens.surface,
        shape: shape,
        shadows: tokens.shadow,
      ),
      child: Card(
        color: tokens.surface,
        semanticContainer: false,
        clipBehavior: Clip.antiAlias,
        shape: shape,
        child: InkWell(
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 6, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    // The picture and the name open the author's profile as one
                    // 48 px target.
                    Expanded(
                      child: InkWell(
                        borderRadius: BorderRadius.circular(AppRadius.control),
                        onTap: () =>
                            openPage(context, Routes.player(post.authorId)),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 48),
                          child: Row(
                            children: [
                              Padding(
                                padding: const EdgeInsets.all(2),
                                child: UserAvatar(
                                  uid: post.authorId,
                                  name: post.authorName,
                                  photoUrl: post.authorPhotoUrl,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      post.authorName.isEmpty
                                          ? 'Someone'
                                          : post.authorName,
                                      style: AppText.label.copyWith(
                                        color: c.ink,
                                      ),
                                    ),
                                    Text(
                                      subtitle,
                                      style: AppText.caption.copyWith(
                                        color: c.muted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    if (onEdit != null || onDelete != null)
                      PopupMenuButton<_PostAction>(
                        tooltip: 'Post options',
                        icon: Icon(Icons.more_horiz, color: c.muted),
                        onSelected: (a) => switch (a) {
                          _PostAction.edit => onEdit?.call(),
                          _PostAction.delete => onDelete?.call(),
                          _ => null,
                        },
                        itemBuilder: (_) => [
                          if (onEdit != null)
                            const PopupMenuItem(
                              value: _PostAction.edit,
                              child: Text('Edit'),
                            ),
                          if (onDelete != null)
                            const PopupMenuItem(
                              value: _PostAction.delete,
                              child: Text('Delete'),
                            ),
                        ],
                      )
                    else if (reportable)
                      PopupMenuButton<_PostAction>(
                        tooltip: 'Post options',
                        icon: Icon(Icons.more_horiz, color: c.muted),
                        onSelected: (a) => switch (a) {
                          _PostAction.report => showReportSheet(
                            context,
                            target: PostReport(post.id),
                            authorName: authorName,
                            authorId: post.authorId,
                          ),
                          _PostAction.block => confirmBlock(
                            context,
                            uid: post.authorId,
                            name: authorName,
                          ),
                          _ => null,
                        },
                        itemBuilder: (_) => [
                          const PopupMenuItem(
                            value: _PostAction.report,
                            child: Text('Report post'),
                          ),
                          PopupMenuItem(
                            value: _PostAction.block,
                            child: Text('Block $authorName'),
                          ),
                        ],
                      )
                    else
                      const SizedBox(width: 12),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: repostOf == null
                      ? _PostContent(
                          post: post,
                          loadImage: loadImage,
                          onOpen: onOpen,
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (post.body.isNotEmpty) ...[
                              const SizedBox(height: 8),
                              _ClampedText(
                                post.body,
                                style: theme.textTheme.bodyMedium,
                                onMore: onOpen,
                              ),
                            ],
                            const SizedBox(height: 10),
                            _EmbeddedPost(
                              loaded: actions?.originalLoaded(post) ?? false,
                              original: actions?.originalOf(post),
                              loadImage: loadImage,
                            ),
                          ],
                        ),
                ),
                if (actions case final a?)
                  _PostFooter(
                    post: post,
                    actions: a,
                    onRepost: onRepost,
                    onComment: onComment,
                  )
                else
                  const SizedBox(height: 8),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "At a tournament": taps open the tournament's page (the hosted page,
/// which falls back to the group's tournament), not the post.
class _TournamentTag extends StatelessWidget {
  const _TournamentTag({required this.name, required this.tournamentKey});

  final String name;
  final String? tournamentKey;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final t = FollowTarget.parseTournamentKey(tournamentKey);
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.emoji_events_outlined, size: 16, color: scheme.primary),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            'At $name',
            style: theme.textTheme.labelMedium?.copyWith(
              color: scheme.primary,
              decoration: t == null ? null : TextDecoration.underline,
              decorationColor: scheme.primary,
            ),
          ),
        ),
      ],
    );
    if (t == null) return row;
    return Semantics(
      link: true,
      label: 'Open $name',
      excludeSemantics: true,
      child: InkWell(
        key: const Key('post-tournament-tag'),
        borderRadius: BorderRadius.circular(6),
        onTap: () =>
            context.push(Routes.tournament(t.tournamentId, host: t.hostId)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: row,
        ),
      ),
    );
  }
}

/// A post's text, workout, event, photos and links.
class _PostContent extends StatelessWidget {
  const _PostContent({
    required this.post,
    required this.loadImage,
    this.onOpen,
    this.compact = false,
  });

  final UserPost post;
  final ImageLoader loadImage;

  /// Where "…more" goes; null shows the whole text (the post's own page).
  final VoidCallback? onOpen;

  /// The quoted post inside a repost: normal body size.
  final bool compact;

  /// A post of words alone, which gets larger body text.
  bool get _textOnly =>
      post.kind == UserPostKind.text &&
      post.workout == null &&
      post.event == null &&
      post.images.isEmpty &&
      post.links.isEmpty &&
      (post.tournamentName ?? '').isEmpty;

  /// Where tapping a shared event goes: the event itself for its author,
  /// otherwise the team's page (which shows it if the event is public, and
  /// to members); nowhere for someone else's personal event.
  String? _eventLink(BuildContext context, SharedEvent e) {
    final me = context.read<AuthRepository?>()?.currentUser?.uid;
    final teamId = e.teamId;
    if (me != null && me == post.authorId) {
      return teamId == null
          ? Routes.myEvent(e.eventId)
          : Routes.event(teamId, e.eventId);
    }
    return teamId == null ? null : Routes.team(teamId);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final workout = post.workout;
    final event = post.event;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (post.tournamentName case final t? when t.isNotEmpty) ...[
          const SizedBox(height: 8),
          _TournamentTag(name: t, tournamentKey: post.tournamentKey),
        ],
        if (post.body.isNotEmpty) ...[
          const SizedBox(height: 8),
          _ClampedText(
            post.body,
            style: _textOnly && !compact
                ? theme.textTheme.bodyLarge?.copyWith(
                    fontSize: textOnlySize,
                    height: 26 / textOnlySize,
                  )
                : theme.textTheme.bodyMedium,
            onMore: onOpen,
          ),
        ],
        if (workout != null) ...[
          const SizedBox(height: 10),
          WorkoutSummary(workout: workout),
        ],
        if (event != null) ...[
          const SizedBox(height: 10),
          SharedEventCard(
            event: event,
            onTap: switch (_eventLink(context, event)) {
              final link? => () => openPage(context, link),
              null => null,
            },
          ),
        ],
        if (post.images.isNotEmpty) ...[
          const SizedBox(height: 12),
          PostPhotoGrid(
            images: post.images,
            author: post.authorName.isEmpty ? 'a member' : post.authorName,
            loadImage: loadImage,
          ),
        ],
        for (final l in post.links)
          PostLinkRow(
            icon: Icons.link,
            text: shortLink(l),
            tooltip: l,
            onTap: () => openPostLink(context, Uri.parse(l)),
          ),
      ],
    );
  }
}

/// The original inside a repost: its author and content, opening on its
/// own page. Says so when it has been deleted.
class _EmbeddedPost extends StatelessWidget {
  const _EmbeddedPost({
    required this.loaded,
    required this.original,
    required this.loadImage,
  });

  final bool loaded;
  final UserPost? original;
  final ImageLoader loadImage;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final post = original;
    Widget box(Widget child, {VoidCallback? onTap}) => Material(
      color: Colors.transparent,
      clipBehavior: Clip.antiAlias,
      shape: RoundedSuperellipseBorder(
        borderRadius: BorderRadius.circular(AppRadius.control),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.md),
          child: child,
        ),
      ),
    );
    if (!loaded) {
      return box(
        const Center(
          child: SizedBox(
            width: 20,
            height: 20,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
        ),
      );
    }
    if (post == null) {
      return box(
        Row(
          children: [
            Icon(Icons.info_outline, size: 18, color: scheme.onSurfaceVariant),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'This post is no longer available.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ),
      );
    }
    return box(
      onTap: () => context.push(Routes.post(post.id)),
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              UserAvatar(
                uid: post.authorId,
                name: post.authorName,
                photoUrl: post.authorPhotoUrl,
                radius: 12,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  post.authorName.isEmpty ? 'Someone' : post.authorName,
                  style: theme.textTheme.labelLarge,
                ),
              ),
              Text(
                _when(post.createdAt),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          _PostContent(
            post: post,
            loadImage: loadImage,
            compact: true,
            onOpen: () => context.push(Routes.post(post.id)),
          ),
        ],
      ),
    );
  }
}

/// Body size of a post that is only words.
const textOnlySize = 18.0;

/// Lines of text shown before "…more".
const postTextLines = 3;

/// A post's text, cut off after [postTextLines] lines with "…more" when it
/// is longer and [onMore] says where the rest is (the post's own page).
/// With no [onMore] the whole text shows and can be selected.
class _ClampedText extends StatelessWidget {
  const _ClampedText(this.text, {this.style, this.onMore});

  final String text;
  final TextStyle? style;
  final VoidCallback? onMore;

  @override
  Widget build(BuildContext context) {
    final more = onMore;
    if (more == null) return LinkifiedText(text, style: style);
    return LayoutBuilder(
      builder: (context, box) {
        final painter = TextPainter(
          text: TextSpan(
            text: text,
            style: DefaultTextStyle.of(context).style.merge(style),
          ),
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
          maxLines: postTextLines,
        )..layout(maxWidth: box.maxWidth);
        final overflows = painter.didExceedMaxLines;
        painter.dispose();
        if (!overflows) return LinkifiedText(text, style: style);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LinkifiedText(text, style: style, maxLines: postTextLines),
            InkWell(
              onTap: more,
              borderRadius: BorderRadius.circular(AppRadius.control),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48, minWidth: 48),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Semantics(
                    button: true,
                    label: 'More, open the post',
                    excludeSemantics: true,
                    child: Text(
                      '…more',
                      style: AppText.label.copyWith(
                        color: AppColors.of(context).muted,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// The post's footer: its counts, then Like, Comment, Repost and Send (the
/// shared [PostFooter]). For a repost they count toward its original.
class _PostFooter extends StatelessWidget {
  const _PostFooter({
    required this.post,
    required this.actions,
    this.onRepost,
    this.onComment,
  });

  final UserPost post;
  final PostActions actions;
  final VoidCallback? onRepost;
  final VoidCallback? onComment;

  @override
  Widget build(BuildContext context) {
    final target = actions.target(post);
    if (target == null) return const SizedBox(height: 8);
    final canRepost = actions.canRepost(post) && onRepost != null;
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: PostFooter(
        controller: actions.reactions,
        target: actions.reactionTarget(post),
        live: actions.reactionsOf(post),
        commentCount: target.commentCount,
        repostCount: target.repostCount,
        onComments:
            onComment ??
            () => openPage(context, Routes.post(target.id, comment: true)),
        repost: PostFooterRepost(
          reposted: actions.isReposted(post),
          onTap: canRepost ? onRepost : null,
        ),
        onSend: () => showSendPost(context, target),
      ),
    );
  }
}

/// Reposts [post] (a repost's original) after asking for an optional note,
/// or, when already reposted, asks to take it back.
Future<void> repostOrUndo(
  BuildContext context,
  PostActions actions,
  UserPost post,
) async {
  dropKeyboard();
  final messenger = ScaffoldMessenger.of(context);
  void say(String text) => messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
  String problem(Result<void>? r) => r is Error<void>
      ? r.error.toString().replaceFirst('Exception: ', '')
      : '';

  if (actions.isReposted(post)) {
    final ok = await confirmDialog(
      context,
      title: 'Undo your repost?',
      message: "Your followers won't see it from you any more.",
      confirmLabel: 'Undo repost',
      destructive: true,
    );
    if (ok != true) return;
    await actions.undoRepost.execute(post);
    final r = actions.undoRepost.result;
    say(r is Error ? "Couldn't undo it. ${problem(r)}" : 'Repost removed');
    return;
  }
  final original = actions.target(post);
  if (original == null || !context.mounted) return;
  final note = await showDialog<String>(
    context: context,
    animationStyle: AppMotion.dialogStyle(context),
    builder: (context) => _RepostDialog(original: original),
  );
  if (note == null) return;
  await actions.repost.execute((post: post, note: note));
  final r = actions.repost.result;
  say(
    r is Error
        ? "Couldn't repost it. ${problem(r)}"
        : 'Reposted to your followers',
  );
}

/// Shows what's being reposted and asks for an optional note. Pops with the
/// note (maybe empty), or null when cancelled.
class _RepostDialog extends StatefulWidget {
  const _RepostDialog({required this.original});

  final UserPost original;

  @override
  State<_RepostDialog> createState() => _RepostDialogState();
}

class _RepostDialogState extends State<_RepostDialog> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.original;
    final theme = Theme.of(context);
    final preview = [
      if (o.event case final e?) e.title,
      if (o.workout case final w?) w.activity.label,
      if (o.body.isNotEmpty) o.body,
      if (o.images.isNotEmpty)
        o.images.length == 1 ? 'A photo' : '${o.images.length} photos',
    ].join(' · ');
    return AlertDialog(
      title: const Text('Repost to your followers?'),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (o.event case final e?)
              SharedEventCard(event: e)
            else
              DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  border: Border.all(color: theme.colorScheme.outlineVariant),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(AppSpace.md),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        o.authorName.isEmpty ? 'Someone' : o.authorName,
                        style: theme.textTheme.labelLarge,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        preview.isEmpty ? 'A post' : preview,
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium,
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 16),
            TextField(
              controller: _note,
              minLines: 1,
              maxLines: 4,
              maxLength: 1000,
              decoration: const InputDecoration(
                labelText: 'Add a note (optional)',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton.icon(
          onPressed: () => Navigator.pop(context, _note.text.trim()),
          icon: const Icon(Icons.repeat),
          label: const Text('Repost'),
        ),
      ],
    );
  }
}

/// An event shared in a post: its date, type, title, time, place and team.
class SharedEventCard extends StatelessWidget {
  const SharedEventCard({super.key, required this.event, this.onTap});

  final SharedEvent event;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final color = event.type.color(scheme);
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );
    Widget detail(IconData icon, String text) => Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Row(
        children: [
          Icon(icon, size: 14, color: scheme.onSurfaceVariant),
          const SizedBox(width: 4),
          Expanded(
            child: Text(
              text,
              style: muted,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
    return Material(
      color: scheme.surfaceContainerLow,
      clipBehavior: Clip.antiAlias,
      shape: RoundedSuperellipseBorder(
        borderRadius: BorderRadius.circular(AppRadius.control),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.md),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // A calendar page: month over day.
              Container(
                width: 52,
                padding: const EdgeInsets.symmetric(vertical: 6),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Column(
                  children: [
                    Text(
                      DateFormat.MMM().format(event.startsAt).toUpperCase(),
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: color,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      DateFormat.d().format(event.startsAt),
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(event.type.icon, size: 16, color: color),
                        const SizedBox(width: 4),
                        Text(
                          event.type.label,
                          style: theme.textTheme.labelMedium?.copyWith(
                            color: color,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(event.title, style: theme.textTheme.titleSmall),
                    detail(
                      Icons.schedule,
                      '${DateFormat.EEEE().format(event.startsAt)} · '
                      '${eventTimeRange(event.asEvent)}',
                    ),
                    if (event.location.isNotEmpty)
                      detail(Icons.place_outlined, event.location),
                    if (event.teamName case final t? when t.isNotEmpty)
                      detail(Icons.groups_outlined, t),
                  ],
                ),
              ),
              if (onTap != null)
                Icon(Icons.chevron_right, color: scheme.onSurfaceVariant),
            ],
          ),
        ),
      ),
    );
  }
}

IconData workoutIcon(WorkoutActivity a) => switch (a) {
  WorkoutActivity.run => Icons.directions_run,
  WorkoutActivity.ride => Icons.directions_bike,
  WorkoutActivity.walk => Icons.directions_walk,
  WorkoutActivity.hike => Icons.hiking,
  WorkoutActivity.sprints => Icons.bolt,
  WorkoutActivity.throwing => Icons.sports_handball,
  WorkoutActivity.gym => Icons.fitness_center,
  WorkoutActivity.agility => Icons.swap_calls,
  WorkoutActivity.mobility => Icons.self_improvement,
  WorkoutActivity.other => Icons.sports,
};

/// A workout, kept light: the route map when there is one, a line naming
/// the activity, its numbers side by side (value over a small label), then
/// any exercises as a compact list.
class WorkoutSummary extends StatelessWidget {
  const WorkoutSummary({super.key, required this.workout});

  final Workout workout;

  static const _paced = {
    WorkoutActivity.run,
    WorkoutActivity.walk,
    WorkoutActivity.hike,
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final unit = distanceUnitOf(context);
    final route = workout.route;
    final gain = route?.elevationGainMeters;
    final stats = <(String, String)>[
      if (workout.distanceLabel(unit) case final d?) ('Distance', d),
      ('Time', workout.durationLabel),
      if (workout.activity.showsSpeed)
        if (workout.speedLabel(unit) case final v?) ('Speed', v),
      if (_paced.contains(workout.activity))
        if (workout.paceLabel(unit) case final p?) ('Pace', p),
      if (gain != null && gain >= 1)
        (
          'Elev gain',
          unit == DistanceUnit.mi
              ? '${(gain * 3.28084).round()} ft'
              : '${gain.round()} m',
        ),
      if (workout.effort case final e?) ('Effort', '$e/10'),
    ];
    final c = AppColors.of(context);
    final muted = AppText.caption.copyWith(color: c.muted);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: c.border),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.control),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (route != null && route.path.length >= 2)
              SizedBox(height: 160, child: RouteMap(path: route.path)),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // The activity in a small chip, then its numbers in the
                  // score face.
                  Container(
                    padding: const EdgeInsets.fromLTRB(8, 3, 10, 3),
                    decoration: BoxDecoration(
                      color: c.field,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          workoutIcon(workout.activity),
                          size: 14,
                          color: c.ink2,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          workout.activity.label,
                          style: AppText.caption.copyWith(
                            fontWeight: FontWeight.w700,
                            color: c.ink2,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 20,
                    runSpacing: 8,
                    children: [
                      for (final (label, value) in stats)
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            ScoreText(value, size: 22),
                            Text(label, style: muted),
                          ],
                        ),
                    ],
                  ),
                  if (workout.exercises.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    for (final e in workout.exercises)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                e.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.bodySmall,
                              ),
                            ),
                            Text(
                              e.detail,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: scheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One feed entry. Team posts get a header naming the team, which opens
/// it.
class FeedItemCard extends StatelessWidget {
  const FeedItemCard({
    super.key,
    required this.item,
    required this.loadImage,
    required this.uid,
    this.onDeleteUserPost,
  });

  final FeedItem item;
  final ImageLoader loadImage;

  /// The signed-in user, who may edit and delete their own posts.
  final String uid;
  final void Function(UserPost post)? onDeleteUserPost;

  @override
  Widget build(BuildContext context) => switch (item) {
    UserPostItem(:final post) => UserPostCard(
      post: post,
      loadImage: loadImage,
      onOpen: () => context.push(Routes.post(post.id)),
      onEdit: post.authorId == uid
          ? () => showPostComposer(context, postId: post.id)
          : null,
      onDelete: post.authorId == uid && onDeleteUserPost != null
          ? () => onDeleteUserPost!(post)
          : null,
    ),
    TeamPostItem(:final teamId, :final teamName, :final post) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: () => context.go(Routes.team(teamId)),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 4, 4, 2),
            child: Row(
              children: [
                Icon(
                  Icons.groups_outlined,
                  size: 16,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    teamName,
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        TeamPostCard(post: post, loadImage: loadImage),
      ],
    ),
  };
}
