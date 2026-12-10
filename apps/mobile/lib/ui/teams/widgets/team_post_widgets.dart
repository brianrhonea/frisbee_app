import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/score_post.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../../domain/models/reactions.dart';
import '../../core/ui/reaction_button.dart';
import '../../core/ui/reaction_summary_row.dart';
import '../../core/ui/reactors_sheet.dart';
import '../../posts/view_models/reactions_controller.dart';
import '../../tournaments/widgets/dashboard/live_game_card.dart';
import '../../posts/widgets/add_photos_button.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../domain/models/chat.dart';
import '../../../domain/models/team_post.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/linkified_text.dart';
import '../../core/ui/skeleton.dart';
import '../../core/ui/user_avatar.dart';
import '../../../domain/models/moderation.dart';
import '../../moderation/widgets/report_sheet.dart';

enum _PostAction { pin, unpin, edit, delete, report }

/// Loads a post photo's bytes.
typedef ImageLoader = Future<Result<Uint8List>> Function(ChatAttachment image);

/// A post: author and team, title, text, photos, place and links.
/// [teamName] names the team it's from (on the community feed); [onEdit],
/// [onDelete], [onPin] and [onUnpin] are for team admins; [showVisibility]
/// marks each post public or members-only. A [pinned] post says so on top
/// (redesign F24); with [onComments] (members) the card ends with its
/// comment count, which opens the thread.
class TeamPostCard extends StatelessWidget {
  const TeamPostCard({
    super.key,
    required this.post,
    required this.loadImage,
    this.teamName,
    this.onOpenTeam,
    this.showVisibility = false,
    this.onEdit,
    this.onDelete,
    this.pinned = false,
    this.onPin,
    this.onUnpin,
    this.onComments,
    this.now,
    this.teamId,
    this.reactions,
  });

  final TeamPost post;

  /// Reacts to the post and shows who did; with a [teamId]. Null: no
  /// reactions (a screen without the API).
  final ReactionsController? reactions;

  /// The post's team; with it, others can report the post.
  final String? teamId;
  final ImageLoader loadImage;
  final String? teamName;

  /// Opens the team's page from its name.
  final VoidCallback? onOpenTeam;
  final bool showVisibility;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;
  final bool pinned;
  final VoidCallback? onPin;
  final VoidCallback? onUnpin;
  final VoidCallback? onComments;

  /// For "2 hours ago"; defaults to the current time.
  final DateTime? now;

  Future<void> _open(BuildContext context, Uri uri) =>
      openPostLink(context, uri);

  Uri _mapFor(String place) => Uri.https('www.google.com', '/maps/search/', {
    'api': '1',
    'query': place,
  });

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final when = post.createdAt;
    final author = post.authorName.isEmpty ? 'Team admin' : post.authorName;
    final team = teamId;
    final reportable =
        team != null && onEdit == null && canReport(context, post.authorId);
    final byline = [
      ?teamName,
      if (when != null) timeAgo(when, now ?? DateTime.now()),
      if (post.edited) 'edited',
    ].join(' · ');
    final images = post.images;
    if (post.scoreRow case final s?) {
      return _ScorePostCard(
        score: s,
        tournamentKey: post.tournamentKey,
        now: now ?? DateTime.now(),
      );
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 16, 8, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (pinned)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Row(
                  children: [
                    Icon(Icons.push_pin, size: 14, color: c.accent),
                    const SizedBox(width: 4),
                    Text(
                      'Pinned',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: c.accentInk,
                      ),
                    ),
                  ],
                ),
              ),
            Row(
              children: [
                UserAvatar(uid: post.authorId, name: author, radius: 18),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        author,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                          color: c.ink,
                        ),
                      ),
                      if (byline.isNotEmpty)
                        InkWell(
                          onTap: onOpenTeam,
                          child: Text(
                            byline,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12, color: c.muted),
                          ),
                        ),
                    ],
                  ),
                ),
                if (showVisibility)
                  Tooltip(
                    message: post.isPublic
                        ? 'Anyone who finds the team can see this'
                        : 'Only team members can see this',
                    child: Icon(
                      post.isPublic ? Icons.public : Icons.lock_outline,
                      size: 15,
                      color: c.muted,
                    ),
                  ),
                if (onEdit != null ||
                    onDelete != null ||
                    onPin != null ||
                    onUnpin != null ||
                    reportable)
                  PopupMenuButton<_PostAction>(
                    tooltip: 'Post options',
                    icon: Icon(Icons.more_horiz, color: c.muted),
                    onSelected: (a) => switch (a) {
                      _PostAction.pin => onPin?.call(),
                      _PostAction.unpin => onUnpin?.call(),
                      _PostAction.edit => onEdit?.call(),
                      _PostAction.delete => onDelete?.call(),
                      _PostAction.report => showReportSheet(
                        context,
                        target: TeamPostReport(team!, post.id),
                        authorName: author,
                        authorId: post.authorId,
                      ),
                    },
                    itemBuilder: (_) => [
                      if (onPin != null)
                        const PopupMenuItem(
                          value: _PostAction.pin,
                          child: Text('Pin to the top'),
                        ),
                      if (onUnpin != null)
                        const PopupMenuItem(
                          value: _PostAction.unpin,
                          child: Text('Unpin'),
                        ),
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
                      if (reportable)
                        const PopupMenuItem(
                          value: _PostAction.report,
                          child: Text('Report post'),
                        ),
                    ],
                  )
                else
                  const SizedBox(width: 10),
              ],
            ),
            Padding(
              padding: const EdgeInsets.only(right: 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (post.title.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Text(
                      post.title,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                        letterSpacing: -0.3,
                        color: c.ink,
                      ),
                    ),
                  ],
                  if (post.body.isNotEmpty) ...[
                    SizedBox(height: post.title.isEmpty ? 12 : 6),
                    LinkifiedText(
                      post.body,
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.45,
                        color: c.ink,
                      ),
                    ),
                  ],
                  if (images.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    if (images.length == 1)
                      PostImage(
                        image: images.single,
                        loadImage: loadImage,
                        aspectRatio: 16 / 10,
                      )
                    else
                      GridView.count(
                        crossAxisCount: 2,
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        mainAxisSpacing: 6,
                        crossAxisSpacing: 6,
                        children: [
                          for (final i in images)
                            PostImage(
                              image: i,
                              loadImage: loadImage,
                              aspectRatio: 1,
                            ),
                        ],
                      ),
                  ],
                  if (post.location.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    PostLinkRow(
                      icon: Icons.place_outlined,
                      text: post.location,
                      tooltip: 'Open in Maps',
                      onTap: () => _open(context, _mapFor(post.location)),
                    ),
                  ],
                  for (final l in post.links)
                    PostLinkRow(
                      icon: Icons.link,
                      text: Uri.parse(l).host.isEmpty ? l : _short(l),
                      tooltip: l,
                      onTap: () => _open(context, Uri.parse(l)),
                    ),
                  if (reactions != null && team != null)
                    _ReactionsFooter(
                      controller: reactions!,
                      target: ReactionTarget.teamPost(team, post.id),
                      live: post.reactions,
                      onComments: onComments,
                      commentLabel: teamPostCommentLabel(post.commentCount),
                    )
                  else if (onComments != null) ...[
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        style: TextButton.styleFrom(
                          foregroundColor: c.muted,
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          visualDensity: VisualDensity.compact,
                        ),
                        onPressed: onComments,
                        icon: const Icon(Icons.mode_comment_outlined, size: 16),
                        label: Text(teamPostCommentLabel(post.commentCount)),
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

  static String _short(String link) => shortLink(link);
}

/// Who reacted, then React and (for members) Comments.
class _ReactionsFooter extends StatelessWidget {
  const _ReactionsFooter({
    required this.controller,
    required this.target,
    required this.live,
    required this.onComments,
    required this.commentLabel,
  });

  final ReactionsController controller;
  final ReactionTarget target;
  final ReactionSummary live;
  final VoidCallback? onComments;
  final String commentLabel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        final scale = MediaQuery.textScalerOf(context).scale(1);
        final narrow = box.maxWidth < 480 * (scale < 1 ? 1 : scale);
        return ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            final summary = controller.summary(target, live);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ReactionSummaryRow(
                  summary: summary,
                  onTap: () => showReactorsSheet(
                    context,
                    backend: controller.backend,
                    target: target,
                    summary: summary,
                    onOpenProfile: (uid) =>
                        openPage(context, Routes.player(uid)),
                  ),
                ),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    ReactionButton(
                      controller: controller,
                      target: target,
                      live: live,
                      compact: narrow,
                    ),
                    if (onComments != null)
                      TextButton.icon(
                        style: TextButton.styleFrom(
                          foregroundColor: c.muted,
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: onComments,
                        icon: const Icon(Icons.mode_comment_outlined, size: 18),
                        label: Text(commentLabel),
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

/// The "Post to the team" box at the top of a team's feed, for those who
/// post (redesign F24): a tap opens the post editor.
class PostToTeamBox extends StatelessWidget {
  const PostToTeamBox({super.key, required this.label, required this.onTap});

  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.card),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
          child: Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 11,
                  ),
                  decoration: BoxDecoration(
                    color: c.field,
                    borderRadius: BorderRadius.circular(AppRadius.control),
                  ),
                  child: Text(
                    '$label…',
                    style: TextStyle(fontSize: 14, color: c.muted),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Icon(Icons.post_add, color: c.accent),
            ],
          ),
        ),
      ),
    );
  }
}

/// The feed has [TeamPost.pinsMax] pinned posts: pick one to unpin so the
/// new one takes its place. Pops with its id, or null.
class UnpinPostDialog extends StatelessWidget {
  const UnpinPostDialog({super.key, required this.pinned});

  final List<TeamPost> pinned;

  static String _label(TeamPost p) {
    final text = p.title.isNotEmpty ? p.title : p.body;
    return text.isEmpty ? 'Photo post' : text;
  }

  @override
  Widget build(BuildContext context) => SimpleDialog(
    title: const Text('Unpin one to pin this'),
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
        child: Text('A team keeps up to ${TeamPost.pinsMax} pinned posts.'),
      ),
      for (final p in pinned)
        SimpleDialogOption(
          onPressed: () => Navigator.pop(context, p.id),
          child: Text(_label(p), maxLines: 2, overflow: TextOverflow.ellipsis),
        ),
      Align(
        alignment: Alignment.centerRight,
        child: Padding(
          padding: const EdgeInsets.only(right: 8),
          child: TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
        ),
      ),
    ],
  );
}

/// Opens a post link in the browser, or says it couldn't.
Future<void> openPostLink(BuildContext context, Uri uri) async {
  if (!await launchUrl(uri, mode: LaunchMode.externalApplication) &&
      context.mounted) {
    showErrorSnackBar(
      context,
      Result<void>.error(Exception("Couldn't open $uri")),
    );
  }
}

/// "example.com/page" without the scheme or a trailing slash.
String shortLink(String link) => link
    .replaceFirst(RegExp(r'^https?://(www\.)?'), '')
    .replaceFirst(RegExp(r'/$'), '');

/// A tappable place or web link under a post.
class PostLinkRow extends StatelessWidget {
  const PostLinkRow({
    super.key,
    required this.icon,
    required this.text,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final String text;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(6),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            children: [
              Icon(icon, size: 18, color: scheme.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: scheme.primary),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A post photo thumbnail; tap to see it full size.
class PostImage extends StatefulWidget {
  const PostImage({
    super.key,
    required this.image,
    required this.loadImage,
    this.size = 156,
    this.aspectRatio,
  });

  final ChatAttachment image;
  final ImageLoader loadImage;

  /// Width and height of a square photo, when [aspectRatio] is null.
  final double size;

  /// Fills the available width at this shape instead of [size].
  final double? aspectRatio;

  @override
  State<PostImage> createState() => _PostImageState();
}

class _PostImageState extends State<PostImage> {
  late var _data = widget.loadImage(widget.image);

  @override
  void didUpdateWidget(PostImage old) {
    super.didUpdateWidget(old);
    if (old.image.path != widget.image.path) {
      _data = widget.loadImage(widget.image);
    }
  }

  void _retry() => setState(() => _data = widget.loadImage(widget.image));

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final ratio = widget.aspectRatio;
    Widget box(Widget child) => ratio == null
        ? SizedBox.square(dimension: widget.size, child: child)
        : AspectRatio(aspectRatio: ratio, child: child);
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: ColoredBox(
        color: scheme.surfaceContainerHighest,
        child: FutureBuilder(
          future: _data,
          builder: (context, snap) => switch (snap.data) {
            null => box(const SkeletonImage()),
            Error() => box(
              IconButton(
                tooltip: "Couldn't load photo. Retry",
                onPressed: _retry,
                icon: const Icon(Icons.broken_image_outlined),
              ),
            ),
            Ok(:final value) => box(
              InkWell(
                onTap: () => showDialog<void>(
                  context: context,
                  animationStyle: AppMotion.dialogStyle(context),
                  builder: (context) => Dialog(
                    clipBehavior: Clip.antiAlias,
                    child: Stack(
                      children: [
                        InteractiveViewer(child: Image.memory(value)),
                        Positioned(
                          top: 4,
                          right: 4,
                          child: IconButton.filledTonal(
                            tooltip: 'Close',
                            onPressed: () => Navigator.pop(context),
                            icon: const Icon(Icons.close),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                child: Image.memory(
                  value,
                  fit: BoxFit.cover,
                  semanticLabel: widget.image.name,
                  frameBuilder: fadeInImageFrame,
                ),
              ),
            ),
          },
        ),
      ),
    );
  }
}

/// Writes or edits a post; pops with the draft or null. [pickImages] opens
/// the photo picker.
class PostEditorDialog extends StatefulWidget {
  const PostEditorDialog({
    super.key,
    required this.pickImages,
    required this.loadImage,
    this.canUseCamera = false,
    this.initial,
    this.suggested = false,
    this.allowPublic = true,
  });

  /// Offer the Public switch. A private group's posts are members-only.
  final bool allowPublic;

  /// The post being edited; null for a new one.
  final TeamPost? initial;

  /// [initial] is a suggested new post, not one being edited.
  final bool suggested;
  final Future<Result<List<NewAttachment>>> Function({bool camera}) pickImages;
  final ImageLoader loadImage;

  /// Offer Take photo beside Add photos.
  final bool canUseCamera;

  @override
  State<PostEditorDialog> createState() => _PostEditorDialogState();
}

class _PostEditorDialogState extends State<PostEditorDialog> {
  late final bool _isNew = widget.initial == null || widget.suggested;
  final _formKey = GlobalKey<FormState>();
  late final _title = TextEditingController(text: widget.initial?.title);
  late final _body = TextEditingController(text: widget.initial?.body);
  late final _location = TextEditingController(text: widget.initial?.location);
  late bool _public = widget.initial?.isPublic ?? false;
  // Links from before the link field went: kept, and can be removed. New
  // ones go in the text, which shows web addresses as links.
  late final List<String> _links = [...?widget.initial?.links];
  late final List<ChatAttachment> _kept = [...?widget.initial?.images];
  final List<NewAttachment> _added = [];
  bool _picking = false;

  int get _imageCount => _kept.length + _added.length;

  @override
  void dispose() {
    for (final c in [_title, _body, _location]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _addPhotos({bool camera = false}) async {
    setState(() => _picking = true);
    final result = await widget.pickImages(camera: camera);
    if (!mounted) return;
    setState(() => _picking = false);
    switch (result) {
      case Ok(:final value):
        final room = TeamPost.maxImages - _imageCount;
        setState(() => _added.addAll(value.take(room)));
        if (value.length > room) {
          showErrorSnackBar(
            context,
            Result<void>.error(
              Exception('Posts can have up to ${TeamPost.maxImages} photos.'),
            ),
          );
        }
      case Error():
        showErrorSnackBar(context, result);
    }
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    final post = (widget.initial ?? const TeamPost(id: '')).copyWith(
      title: _title.text.trim(),
      body: _body.text.trim(),
      location: _location.text.trim(),
      links: List.of(_links),
      images: List.of(_kept),
      isPublic: _public && widget.allowPublic,
    );
    Navigator.pop(context, PostDraft(post: post, newImages: List.of(_added)));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AlertDialog(
      title: Text(_isNew ? 'New post' : 'Edit post'),
      content: SizedBox(
        width: 520,
        child: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextFormField(
                  controller: _title,
                  maxLength: 100,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(
                    labelText: 'Title (optional)',
                  ),
                ),
                TextFormField(
                  controller: _body,
                  autofocus: _isNew,
                  minLines: 4,
                  maxLines: 10,
                  maxLength: 5000,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(
                    labelText: 'Post',
                    hintText: 'Tryouts, fees, field changes, results…',
                    alignLabelWithHint: true,
                  ),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) && _imageCount == 0
                      ? 'Write something or add a photo'
                      : null,
                ),
                TextFormField(
                  controller: _location,
                  maxLength: 200,
                  decoration: const InputDecoration(
                    labelText: 'Location (optional)',
                    prefixIcon: Icon(Icons.place_outlined),
                  ),
                ),
                if (_links.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final l in _links)
                        InputChip(
                          label: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 360),
                            child: Text(l, overflow: TextOverflow.ellipsis),
                          ),
                          onDeleted: () => setState(() => _links.remove(l)),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: 16),
                Row(
                  children: [
                    Text('Photos', style: theme.textTheme.titleSmall),
                    const SizedBox(width: 8),
                    // Shrinks on narrow phones instead of overflowing.
                    Expanded(
                      child: Align(
                        alignment: Alignment.centerRight,
                        child: AddPhotosButton(
                          enabled:
                              !_picking && _imageCount < TeamPost.maxImages,
                          canUseCamera: widget.canUseCamera,
                          label: 'Photos ($_imageCount/${TeamPost.maxImages})',
                          onUpload: _addPhotos,
                          onTakePhoto: () => _addPhotos(camera: true),
                        ),
                      ),
                    ),
                  ],
                ),
                if (_imageCount > 0)
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final i in _kept)
                        _RemovablePhoto(
                          onRemove: () => setState(() => _kept.remove(i)),
                          child: PostImage(
                            image: i,
                            loadImage: widget.loadImage,
                            size: 96,
                          ),
                        ),
                      for (final a in _added)
                        _RemovablePhoto(
                          onRemove: () => setState(() => _added.remove(a)),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(10),
                            child: Image.memory(
                              a.bytes,
                              width: 96,
                              height: 96,
                              fit: BoxFit.cover,
                              semanticLabel: a.name,
                            ),
                          ),
                        ),
                    ],
                  ),
                if (widget.allowPublic)
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    secondary: const Icon(Icons.public),
                    title: const Text('Public'),
                    subtitle: Text(
                      _public
                          ? 'Anyone who finds the team can see it'
                          : 'Only team members can see it',
                    ),
                    value: _public,
                    onChanged: (v) => setState(() => _public = v),
                  ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(onPressed: _submit, child: Text(_isNew ? 'Post' : 'Save')),
      ],
    );
  }
}

class _RemovablePhoto extends StatelessWidget {
  const _RemovablePhoto({required this.child, required this.onRemove});

  final Widget child;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      child,
      Positioned(
        top: 2,
        right: 2,
        child: IconButton.filledTonal(
          visualDensity: VisualDensity.compact,
          tooltip: 'Remove photo',
          iconSize: 16,
          onPressed: onRemove,
          icon: const Icon(Icons.close),
        ),
      ),
    ],
  );
}

/// An automatic final-score post (`kind: "score"`): the game's final in a
/// [ScorePostTile]. Tapping opens the tournament on that game.
class _ScorePostCard extends StatelessWidget {
  const _ScorePostCard({
    required this.score,
    required this.tournamentKey,
    required this.now,
  });

  final ScorePostScore score;

  /// The post's tournament tag: when it names this score's tournament, the
  /// link carries its host (`?host=`), which opens a group's event too.
  final String? tournamentKey;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final meta = [
      if (score.divisionLabel.isNotEmpty) score.divisionLabel,
      if (score.roundLabel.isNotEmpty) score.roundLabel,
      if (score.finalAt case final at?) timeAgo(at, now),
    ].join(' · ');
    return Card(
      key: const Key('score-post'),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpace.card),
        child: ScorePostTile(
          teamA: score.teamAName.isEmpty ? 'Team A' : score.teamAName,
          scoreA: score.scoreA,
          teamB: score.teamBName.isEmpty ? 'Team B' : score.teamBName,
          scoreB: score.scoreB,
          meta: meta.isEmpty ? null : meta,
          showDivider: false,
          onTap: () => context.push(
            Routes.tournament(
              score.tournamentId,
              host: scoreLinkHost(tournamentKey, score.tournamentId),
              game: score.gameId,
              division: score.divisionId,
            ),
          ),
        ),
      ),
    );
  }
}

/// The host (or group) to put on a score link as `?host=`: the one in the
/// post's tournament key, when the key is for [tournamentId]; else null.
String? scoreLinkHost(String? tournamentKey, String tournamentId) {
  final k = FollowTarget.parseTournamentKey(tournamentKey);
  return k != null && k.tournamentId == tournamentId ? k.hostId : null;
}
