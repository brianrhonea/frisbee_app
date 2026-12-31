import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/score_post.dart';
import '../../../routing/routes.dart';
import '../../../domain/models/reactions.dart';
import '../../core/ui/post_footer.dart';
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
import '../../core/ui/photo_viewer.dart';
import '../../core/ui/post_photo_grid.dart';
import '../../core/ui/skeleton.dart';
import '../../../domain/models/moderation.dart';
import '../../moderation/widgets/report_sheet.dart';

enum _PostAction { pin, unpin, edit, delete, report }

/// Loads a post photo's bytes.
typedef ImageLoader = PostPhotoLoader;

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
    final images = post.images;
    if (post.scoreRow case final s?) {
      return _ScorePostCard(
        score: s,
        tournamentKey: post.tournamentKey,
        now: now ?? DateTime.now(),
      );
    }
    final tokens = PostCardTokens.of(context);
    final shape = RoundedSuperellipseBorder(
      borderRadius: BorderRadius.circular(AppRadius.postCard),
    );
    // Header: the team's name (or the author's, on the team's own page),
    // then who wrote it and when.
    final name = teamName ?? author;
    final meta = [
      if (teamName != null) author,
      if (when != null) timeAgo(when, now ?? DateTime.now()),
      if (post.edited) 'edited',
    ].join(' · ');
    final title = post.title;
    final hero = images.isNotEmpty;
    final body = LinkifiedText(
      post.body,
      style: AppText.body.copyWith(color: c.ink),
    );
    final headline = title.isEmpty
        ? null
        : _Headline(title, color: hero ? c.onMedia : c.ink);
    final menu =
        onEdit != null ||
        onDelete != null ||
        onPin != null ||
        onUnpin != null ||
        reportable;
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
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpace.postCard,
            AppSpace.postCard,
            6,
            AppSpace.sm,
          ),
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
                        style: AppText.caption.copyWith(
                          fontWeight: FontWeight.w700,
                          color: c.accentInk,
                        ),
                      ),
                    ],
                  ),
                ),
              Row(
                children: [
                  _TeamBadge(name: name),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _nameBlock(context, name, meta, c),
                        // Owner, 2026-12-10: only members-only posts carry a
                        // chip (website parity), on its own line under the
                        // author so it never squeezes the name or time.
                        if (showVisibility && !post.isPublic) ...[
                          const SizedBox(height: 4),
                          const _AudienceChip(),
                        ],
                      ],
                    ),
                  ),
                  if (menu)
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
                padding: const EdgeInsets.only(right: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (!hero && headline != null) ...[
                      const SizedBox(height: 12),
                      headline,
                    ],
                    if (hero) ...[
                      const SizedBox(height: 12),
                      PostPhotoGrid(
                        images: images,
                        author: author,
                        loadImage: loadImage,
                        heroOverlay: _HeroOverlay(headline: headline),
                        // Hero, then the text, then the other photos (as on
                        // the website).
                        heroFooter: post.body.isEmpty
                            ? null
                            : Padding(
                                padding: const EdgeInsets.only(
                                  top: 10,
                                  bottom: 6,
                                ),
                                child: body,
                              ),
                      ),
                    ],
                    if (post.body.isNotEmpty && !hero) ...[
                      SizedBox(height: title.isEmpty ? 12 : 10),
                      body,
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
                      PostFooter(
                        controller: reactions!,
                        target: ReactionTarget.teamPost(team, post.id),
                        live: post.reactions,
                        // Non-members don't see the team's comments, nor how
                        // many.
                        commentCount: onComments == null
                            ? 0
                            : post.commentCount,
                        onComments: onComments,
                      )
                    else if (onComments != null) ...[
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton.icon(
                          style: TextButton.styleFrom(
                            foregroundColor: c.muted,
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: onComments,
                          icon: const Icon(
                            Icons.mode_comment_outlined,
                            size: 16,
                          ),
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
      ),
    );
  }

  /// The team's name over who wrote it and when; opens the team's page
  /// (as a 48 dp target) when [onOpenTeam] is set.
  Widget _nameBlock(
    BuildContext context,
    String name,
    String meta,
    AppColors c,
  ) {
    // At large text the name and "author · time" wrap instead of losing words.
    final lines = MediaQuery.textScalerOf(context).scale(1) >= 1.5 ? 2 : 1;
    final block = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          name,
          maxLines: lines,
          overflow: TextOverflow.ellipsis,
          style: AppText.label.copyWith(color: c.ink),
        ),
        if (meta.isNotEmpty)
          Text(
            meta,
            maxLines: lines,
            overflow: TextOverflow.ellipsis,
            style: AppText.caption.copyWith(color: c.muted),
          ),
      ],
    );
    if (onOpenTeam == null) return block;
    return InkWell(
      onTap: onOpenTeam,
      borderRadius: BorderRadius.circular(AppRadius.control),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Align(alignment: Alignment.centerLeft, child: block),
      ),
    );
  }

  static String _short(String link) => shortLink(link);
}

/// Scrim over a hero photo: [AppColors.media] at this opacity. White text on
/// it reads at 4.5:1 or better even over a white photo.
const heroScrimOpacity = 0.8;

/// Height of the fade from the photo into the scrim.
const heroFadeHeight = 56.0;

/// A team post's headline: Barlow Condensed in capitals. Capitals are for
/// display only; screen readers get the text as written.
class _Headline extends StatelessWidget {
  const _Headline(this.title, {required this.color});

  final String title;
  final Color color;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    label: title,
    excludeSemantics: true,
    child: Text(
      title.toUpperCase(),
      maxLines: 4,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        fontFamily: scoreFont,
        fontSize: AppText.heading2.fontSize,
        height: 1.05,
        fontWeight: FontWeight.w800,
        letterSpacing: 0.2,
        color: color,
      ),
    ),
  );
}

/// What sits over a team post's hero photo: a fade to a dark scrim, the
/// "Team update" label and the headline.
class _HeroOverlay extends StatelessWidget {
  const _HeroOverlay({required this.headline});

  final Widget? headline;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final scrim = c.media.withValues(alpha: heroScrimOpacity);
    return Align(
      alignment: Alignment.bottomCenter,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            key: const Key('team-post-hero-fade'),
            height: heroFadeHeight,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [scrim.withValues(alpha: 0), scrim],
              ),
            ),
          ),
          Flexible(
            child: Container(
              key: const Key('team-post-hero-scrim'),
              color: scrim,
              padding: const EdgeInsets.fromLTRB(
                AppSpace.postCard,
                0,
                AppSpace.postCard,
                AppSpace.postCard,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    // Small capitals label, as on the website; screen
                    // readers get normal case.
                    'TEAM UPDATE',
                    semanticsLabel: 'Team update',
                    style: AppText.caption.copyWith(
                      color: c.onMedia,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.6,
                    ),
                  ),
                  if (headline != null) ...[
                    const SizedBox(height: 4),
                    Flexible(child: headline!),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The team's square badge: its initials in white on the badge colour.
class _TeamBadge extends StatelessWidget {
  const _TeamBadge({required this.name});

  final String name;

  /// Up to two capitals: the first letters of the first two words.
  static String initials(String name) {
    final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
    final letters = [
      for (final w in words.take(2)) String.fromCharCode(w.runes.first),
    ].join();
    return letters.isEmpty ? '?' : letters.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return ExcludeSemantics(
      child: Container(
        key: const Key('team-post-badge'),
        width: 40,
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: c.badge,
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
        child: Text(
          initials(name),
          style: TextStyle(
            fontFamily: scoreFont,
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: c.onMedia,
          ),
        ),
      ),
    );
  }
}

/// "Members only" (lock), shown on members-only posts where the post's
/// audience shows today: the team page and the home feed, for members.
class _AudienceChip extends StatelessWidget {
  const _AudienceChip();

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Tooltip(
      message: 'Only team members can see this',
      child: Container(
        key: const Key('team-post-audience'),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          border: Border.all(color: c.border),
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.lock_outline, size: 13, color: c.muted),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                'Members only',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption.copyWith(
                  color: c.ink2,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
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
                    style: AppText.secondary.copyWith(color: c.muted),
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
                onTap: () => showPhotoGallery(
                  context,
                  photos: [
                    GalleryPhoto.provider(
                      label: widget.image.name,
                      provider: MemoryImage(value),
                    ),
                  ],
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
