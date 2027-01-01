import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';

import '../../../data/repositories/profile/profile_repository.dart';
import '../../../domain/models/player_profile.dart';
import '../../../domain/models/team.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../../utils/command.dart';
import '../../../utils/invite_links.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/scoreboard.dart';
import '../../core/ui/tone.dart';
import '../../core/ui/status_views.dart';
import '../../follow/widgets/follow_button.dart';
import '../../follow/widgets/followed_by_line.dart';
import '../../follow/widgets/private_profile_notice.dart';
import '../../../domain/models/chat.dart';
import '../../posts/widgets/post_widgets.dart';
import '../../teams/widgets/team_post_widgets.dart' show ImageLoader;
import '../../workouts/widgets/record_button.dart';
import '../view_models/player_profile_viewmodel.dart';
import 'team_history_section.dart';
import '../../posts/widgets/post_composer.dart';
import '../../core/ui/skeleton.dart';
import '../../../domain/models/moderation.dart';
import '../../moderation/widgets/report_sheet.dart';
import '../../core/ui/app_segmented_button.dart';
import '../../core/ui/avatar.dart';
import '../../core/ui/cover_header.dart';
import '../../core/ui/cover_picker.dart';
import '../../core/ui/cover_menu_button.dart';
import '../../core/ui/segmented_tabs.dart';
import '../../core/ui/compact_stats.dart';
import '../../core/ui/cover_crop_screen.dart';
import '../../core/ui/photo_viewer.dart';
import '../view_models/profile_edit_form.dart';

enum _Tab { overview, posts, media, stats, teams }

enum _SafetyAction { report, block, unblock }

/// Hands a profile's link to the share sheet.
typedef ShareProfile =
    Future<void> Function(BuildContext context, String text, Uri link);

/// The platform share sheet with [text] (which ends with [link]).
Future<void> shareProfile(BuildContext context, String text, Uri link) async {
  final box = context.findRenderObject() as RenderBox?;
  await SharePlus.instance.share(
    ShareParams(
      text: text,
      subject: text.split('\n').first,
      // iPad anchors the sheet here.
      sharePositionOrigin: box == null
          ? null
          : box.localToGlobal(Offset.zero) & box.size,
    ),
  );
}

/// A player's profile: who they are, their numbers, recent games and
/// teams. On the user's own profile they can edit it, link their roster
/// spots, and open Settings from the gear at the top right.
class PlayerProfileScreen extends StatefulWidget {
  const PlayerProfileScreen({
    super.key,
    required this.viewModel,
    this.share = shareProfile,
    this.cropCover = showCoverCrop,
  });

  /// Opens the cover crop for a picked header photo and returns the cropped
  /// JPEG, or null if cancelled. Tests pass their own.
  final Future<Uint8List?> Function(BuildContext context, Uint8List photo)
  cropCover;

  final PlayerProfileViewModel viewModel;

  /// Hands the profile's link to the share sheet. Tests pass their own.
  final ShareProfile share;

  @override
  State<PlayerProfileScreen> createState() => _PlayerProfileScreenState();
}

class _PlayerProfileScreenState extends State<PlayerProfileScreen> {
  PlayerProfileViewModel get vm => widget.viewModel;
  var _tab = _Tab.overview;
  final _photoMenu = GlobalKey<PopupMenuButtonState<_ImageAction>>();

  late final List<Command<void>> _commands = [
    vm.saveDetails,
    vm.unlink,
    vm.deletePost,
    vm.changeImage,
    vm.removeImage,
    vm.chooseCover,
    vm.removeCover,
  ];

  @override
  void initState() {
    super.initState();
    for (final c in _commands) {
      c.addListener(_onCommand);
    }
    vm.message.addListener(_onMessage);
    vm.saveEdit.addListener(_onSaveEdit);
    vm.headerEditor = _cropHeader;
  }

  @override
  void dispose() {
    for (final c in _commands) {
      c.removeListener(_onCommand);
    }
    vm.message.removeListener(_onMessage);
    vm.saveEdit.removeListener(_onSaveEdit);
    vm.headerEditor = null;
    super.dispose();
  }

  /// A picked header photo goes through the cover crop before it uploads.
  Future<NewAttachment?> _cropHeader(NewAttachment picked) async {
    if (!mounted) return null;
    final out = await widget.cropCover(context, picked.bytes);
    return out == null ? null : NewAttachment(name: 'cover.jpg', bytes: out);
  }

  void _onSaveEdit() {
    // Errors show inline in the form, not as a snackbar.
    if (vm.saveEdit.error) vm.saveEdit.clearResult();
    if (vm.saveEdit.completed) {
      vm.saveEdit.clearResult();
      showSnackBar(context, 'Profile saved');
    }
  }

  /// Asks before dropping edits; true when it's fine to leave edit mode.
  Future<bool> _confirmDiscard() async {
    if (!vm.editDirty) return true;
    return confirmDialog(
      context,
      title: 'Discard changes?',
      message: 'Your edits to your profile will be lost.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
    );
  }

  Future<void> _cancelEdit() async {
    if (await _confirmDiscard()) vm.discardEditing();
  }

  PreferredSizeWidget _editBar() => AppBar(
    automaticallyImplyLeading: false,
    title: const Text('Edit profile'),
    actions: [
      TextButton(
        style: TextButton.styleFrom(minimumSize: const Size(64, 44)),
        onPressed: vm.saveEdit.running ? null : _cancelEdit,
        child: const Text('Cancel'),
      ),
      const SizedBox(width: AppSpace.xs),
      FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size(72, 44)),
        onPressed: vm.saveEdit.running ? null : vm.saveEdit.execute,
        child: vm.saveEdit.running
            ? const SizedBox.square(
                dimension: 18,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : const Text('Save'),
      ),
      const SizedBox(width: AppSpace.md),
    ],
  );

  void _onCommand() {
    for (final c in _commands) {
      if (c.error) {
        showErrorSnackBar(context, c.result);
        c.clearResult();
      }
    }
    if (vm.saveDetails.completed) {
      vm.saveDetails.clearResult();
      showSnackBar(context, 'Profile saved');
    }
  }

  void _onMessage() {
    switch (vm.message.result) {
      case Ok<String>(:final value):
        vm.message.clearResult();
        context.push(Routes.conversation(value));
      case Error<String>():
        showErrorSnackBar(context, vm.message.result);
        vm.message.clearResult();
      case null:
        break;
    }
  }

  Future<void> _deletePost(String id) async {
    if (await confirmDialog(
      context,
      title: 'Delete post?',
      message: 'It and its photos are removed for everyone.',
      confirmLabel: 'Delete',
      destructive: true,
    )) {
      vm.deletePost.execute(id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mobile = ScreenSize.of(context).isMobile;
    final blocks = watchBlocks(context);
    final safety = !vm.isMe && canReport(context, vm.uid);
    // Report and Block live in the menu over the cover. A blocked profile
    // has no cover, so its top bar keeps Report and Unblock.
    final blockedView = !vm.isMe && vm.loaded && blocks.hides(vm.uid);
    return ListenableBuilder(
      listenable: Listenable.merge([vm, vm.saveEdit]),
      builder: (context, _) => PopScope(
        // Back while editing asks before dropping unsaved edits.
        canPop: !(vm.editing && vm.editDirty),
        onPopInvokedWithResult: (didPop, _) async {
          if (didPop) return;
          if (await _confirmDiscard() && mounted) {
            vm.discardEditing();
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) Navigator.of(context).maybePop();
            });
          }
        },
        child: _scaffold(context, mobile, blocks, safety, blockedView),
      ),
    );
  }

  Widget _scaffold(
    BuildContext context,
    bool mobile,
    BlockList blocks,
    bool safety,
    bool blockedView,
  ) {
    return Scaffold(
      appBar: vm.editing
          ? _editBar()
          // Your own on a wide screen has no bar in its tab, but one over
          // another page needs the way back.
          : mobile ||
                !vm.isMe ||
                (ModalRoute.of(context)?.impliesAppBarDismissal ?? false)
          ? AppBar(
              title: Text(vm.isMe ? 'My profile' : 'Player profile'),
              actions: [
                if (vm.isMe) const SettingsButton(),
                if (safety && blockedView)
                  PopupMenuButton<_SafetyAction>(
                    tooltip: 'More',
                    onSelected: (a) => switch (a) {
                      _SafetyAction.report => showReportSheet(
                        context,
                        target: PersonReport(vm.uid),
                        authorName: vm.name,
                        authorId: vm.uid,
                      ),
                      _SafetyAction.block => confirmBlock(
                        context,
                        uid: vm.uid,
                        name: vm.name,
                      ),
                      _SafetyAction.unblock => confirmUnblock(
                        context,
                        uid: vm.uid,
                        name: vm.name,
                      ),
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(
                        value: _SafetyAction.report,
                        child: Text('Report ${vm.name}'),
                      ),
                      if (blocks.blockedByMe(vm.uid))
                        PopupMenuItem(
                          value: _SafetyAction.unblock,
                          child: Text('Unblock ${vm.name}'),
                        )
                      else if (!blocks.hides(vm.uid))
                        PopupMenuItem(
                          value: _SafetyAction.block,
                          child: Text('Block ${vm.name}'),
                        ),
                    ],
                  ),
                const SizedBox(width: 4),
              ],
            )
          : null,
      body: ListenableBuilder(
        listenable: Listenable.merge([vm, vm.saveDetails, vm.message]),
        builder: (context, _) {
          if (!vm.loaded) return const LoadingState();
          // Blocked either way: only their name, and Unblock for the blocker.
          if (!vm.isMe && blocks.hides(vm.uid)) {
            final mine = blocks.blockedByMe(vm.uid);
            return EmptyState(
              icon: Icons.block,
              title: mine ? 'You blocked ${vm.name}' : vm.name,
              message: mine
                  ? "You won't see each other's posts or messages."
                  : "This profile isn't available.",
              action: mine
                  ? OutlinedButton(
                      onPressed: () =>
                          confirmUnblock(context, uid: vm.uid, name: vm.name),
                      child: const Text('Unblock'),
                    )
                  : null,
            );
          }
          if (!vm.isMe && vm.profile == null) {
            return vm.error != null
                ? ErrorState(error: vm.error)
                : const EmptyState(
                    icon: Icons.person_off_outlined,
                    title: 'Player not found',
                  );
          }
          return PageScroll(
            children: [
              _Hero(
                viewModel: vm,
                onEdit: vm.startEditing,
                tab: _tab,
                onTab: (t) => setState(() => _tab = t),
                photoMenu: _photoMenu,
                menu: vm.editing ? null : _coverMenu(blocks),
              ),
              const SizedBox(height: 16),
              if (vm.editing)
                const SizedBox.shrink()
              else if (vm.locked)
                _privateNotice()
              else
                ..._body(),
            ],
          );
        },
      ),
    );
  }

  /// Says Request sent once the Follow button has asked.
  Widget _privateNotice() {
    final follow = vm.follow;
    return ListenableBuilder(
      listenable: follow ?? vm,
      builder: (_, _) => PrivateProfileNotice(
        name: vm.name,
        requested: follow?.requested ?? false,
      ),
    );
  }

  /// Report, Block and Share over the cover; your own profile: Share only.
  Widget _coverMenu(BlockList blocks) {
    final report = !vm.isMe && canReport(context, vm.uid);
    return CoverMenuButton(
      items: [
        if (report)
          CoverMenuItem(
            label: 'Report',
            icon: Icons.flag_outlined,
            onSelected: () => showReportSheet(
              context,
              target: PersonReport(vm.uid),
              authorName: vm.name,
              authorId: vm.uid,
            ),
          ),
        if (report && !blocks.hides(vm.uid))
          CoverMenuItem(
            label: 'Block',
            icon: Icons.block,
            destructive: true,
            onSelected: () => confirmBlock(context, uid: vm.uid, name: vm.name),
          ),
        CoverMenuItem(
          label: 'Share',
          icon: Icons.ios_share,
          onSelected: () {
            final link = InviteLinks.player(vm.uid);
            widget.share(context, '${vm.name}\n$link', link);
          },
        ),
      ],
    );
  }

  List<Widget> _body() {
    final side = [
      if (vm.isMe && vm.linkedSpots.isNotEmpty) _RosterSpotsCard(viewModel: vm),
      _OffTheSheet(details: vm.details, primary: vm.primaryTeam, year: vm.year),
      if (vm.showsTeams) _TeamsCard(viewModel: vm),
    ];
    return switch (_tab) {
      _Tab.overview => [
        SideColumnLayout(
          main: [
            _NumbersCard(viewModel: vm),
            if (vm.showsGames) ..._games(),
          ],
          side: side,
        ),
      ],
      _Tab.posts => _posts(),
      _Tab.media => _media(),
      _Tab.stats => [
        _NumbersCard(viewModel: vm),
        const SizedBox(height: 14),
        _SeasonsCard(viewModel: vm),
      ],
      _Tab.teams => [
        SideColumnLayout(
          main: [
            _TeamsCard(viewModel: vm, wide: true),
            TeamHistorySection(uid: vm.uid, isMe: vm.isMe),
          ],
          side: [
            if (vm.isMe && vm.linkedSpots.isNotEmpty)
              _RosterSpotsCard(viewModel: vm),
          ],
        ),
      ],
    };
  }

  List<Widget> _posts() {
    final c = AppColors.of(context);
    return [
      if (vm.isMe)
        // Small chips, not big buttons, with room before the posts.
        Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ActionChip(
                  avatar: const Icon(Icons.edit_outlined, size: 16),
                  label: const Text('New post'),
                  visualDensity: VisualDensity.compact,
                  onPressed: () => showPostComposer(context),
                ),
                ActionChip(
                  avatar: const Icon(Icons.directions_run, size: 16),
                  label: const Text('Log a workout'),
                  visualDensity: VisualDensity.compact,
                  onPressed: () => showPostComposer(context, workout: true),
                ),
                const RecordWorkoutButton(chip: true),
              ],
            ),
          ),
        ),
      if (!vm.postsLoaded)
        const Skeleton(child: SkeletonPost())
      else if (vm.postsError != null)
        ErrorState(error: vm.postsError)
      else if (vm.posts.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 24),
          child: Text(
            vm.isMe
                ? 'Share an update or a workout with the people who follow '
                      'you.'
                : 'No posts yet.',
            textAlign: TextAlign.center,
            style: AppText.secondary.copyWith(color: c.muted),
          ),
        )
      else
        for (final p in vm.posts)
          Padding(
            key: ValueKey(p.id),
            padding: const EdgeInsets.only(bottom: 12),
            child: UserPostCard(
              post: p,
              loadImage: vm.imageData,
              onOpen: () => context.push(Routes.post(p.id)),
              onEdit: vm.isMe
                  ? () => showPostComposer(context, postId: p.id)
                  : null,
              onDelete: vm.isMe ? () => _deletePost(p.id) : null,
              actions: vm.actions,
              onRepost: switch (vm.actions) {
                final a? => () => repostOrUndo(context, a, p),
                null => null,
              },
            ),
          ),
    ];
  }

  /// The photos in the posts this profile already lists (same query, same
  /// privacy filter), newest first; each opens its post.
  List<Widget> _media() {
    final c = AppColors.of(context);
    if (!vm.postsLoaded) return const [Skeleton(child: SkeletonPost())];
    if (vm.postsError != null) return [ErrorState(error: vm.postsError)];
    final photos = [
      for (final p in vm.posts)
        for (final i in p.images)
          if (i.isImage) (post: p, image: i),
    ];
    if (photos.isEmpty) {
      return [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 24),
          child: Text(
            'No photos or videos yet.',
            textAlign: TextAlign.center,
            style: AppText.secondary.copyWith(color: c.muted),
          ),
        ),
      ];
    }
    final whose = vm.isMe ? 'your' : "${vm.name}'s";
    return [
      LayoutBuilder(
        builder: (context, box) {
          const gap = 6.0;
          final cols = box.maxWidth >= 600 ? 4 : 3;
          final size = (box.maxWidth - gap * (cols - 1)) / cols;
          return Wrap(
            spacing: gap,
            runSpacing: gap,
            children: [
              for (final m in photos)
                _MediaTile(
                  key: ValueKey('${m.post.id}/${m.image.path}'),
                  image: m.image,
                  loadImage: vm.imageData,
                  size: size,
                  label: 'Photo from $whose post',
                  onOpen: () => context.push(Routes.post(m.post.id)),
                ),
            ],
          );
        },
      ),
    ];
  }

  List<Widget> _games() {
    final c = AppColors.of(context);
    final games = vm.summary.games;
    return [
      Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Row(
          children: [
            Expanded(
              child: Text(
                vm.isMe ? 'From my sideline' : 'Recent games',
                style: AppText.bodyStrong.copyWith(color: c.ink),
              ),
            ),
            if (vm.isMe && !vm.visibility.games) const _HiddenTag(),
          ],
        ),
      ),
      if (games.isEmpty)
        Text(
          'Games show up here once a stat keeper tracks one you play in.',
          style: AppText.secondary.copyWith(color: c.muted),
        ),
      for (final g in games) _GameCard(game: g),
    ];
  }
}

// Header -----------------------------------------------------------------

class _Hero extends StatelessWidget {
  const _Hero({
    required this.viewModel,
    required this.onEdit,
    required this.tab,
    required this.onTab,
    required this.photoMenu,
    this.menu,
  });

  /// Opens the profile photo's Change photo menu (tapping the photo).
  final GlobalKey<PopupMenuButtonState<_ImageAction>> photoMenu;

  final PlayerProfileViewModel viewModel;
  final VoidCallback onEdit;
  final _Tab tab;
  final ValueChanged<_Tab> onTab;
  final Widget? menu;

  /// The profile photo's diameter.
  static const photoSize = 120.0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final vm = viewModel;
    final mobile = ScreenSize.of(context).isMobile;
    final d = vm.details;
    final primary = vm.primaryTeam;
    final editing = vm.editing;
    // The buttons: beside the name on wide screens, under it on phones
    // (where Settings is in the top bar).
    final buttons = <Widget>[
      if (vm.isMe) ...[
        FilledButton.icon(
          onPressed: vm.saveDetails.running ? null : onEdit,
          icon: const Icon(Icons.edit_outlined, size: 18),
          label: const Text('Edit profile'),
        ),
        if (!mobile) const SettingsButton(outlined: true),
      ] else ...[
        if (vm.follow case final follow?) FollowControl(viewModel: follow),
        FilledButton.icon(
          onPressed: vm.message.running ? null : vm.message.execute,
          icon: const Icon(Icons.chat_bubble_outline, size: 18),
          label: const Text('Message'),
        ),
      ],
    ];
    final tabs = [
      _Tab.overview,
      if (vm.social) ...[_Tab.posts, _Tab.media],
      _Tab.stats,
      _Tab.teams,
    ];
    final meta = [
      if (d.hometown.isNotEmpty) d.hometown,
      if (d.school.isNotEmpty) d.school,
      if (d.playingSince case final y?) 'Playing since $y',
    ];
    final handle = [
      if (vm.username case final u?) '@$u',
      if (d.pronouns.isNotEmpty) d.pronouns,
    ].join(' · ');
    final lists = vm.canOpenLists;
    final stats = <CompactStat>[
      if (vm.postCountLabel case final n?)
        CompactStat(value: n, label: vm.postCountCaption),
      CompactStat(
        value: '${vm.followers}',
        label: vm.followers == 1 ? 'Follower' : 'Followers',
        onTap: lists
            ? () => openPage(context, Routes.followersOf(vm.uid))
            : null,
      ),
      CompactStat(
        value: '${vm.following}',
        label: 'Following',
        onTap: lists
            ? () => openPage(context, Routes.followingOf(vm.uid))
            : null,
      ),
    ];
    final hasPhoto = (vm.photoUrl ?? '').isNotEmpty;
    final avatar = Avatar(
      name: vm.name,
      imageUrl: vm.photoUrl,
      size: photoSize,
      decorative: true,
    );
    final canEditImages = editing && vm.canEditImages;
    Widget face = avatar;
    if (canEditImages) {
      // Editing: the photo offers Change photo, like its camera badge.
      face = GestureDetector(
        onTap: () => photoMenu.currentState?.showButtonMenu(),
        child: avatar,
      );
    } else if (hasPhoto) {
      final label = 'Profile photo of ${vm.name}';
      final tag = 'profile-photo-${vm.uid}';
      void open() => showPhotoViewer(
        context,
        url: vm.photoUrl!,
        label: label,
        heroTag: tag,
      );
      face = Semantics(
        button: true,
        label: label,
        hint: 'Opens the photo full screen',
        excludeSemantics: true,
        onTap: open,
        child: GestureDetector(
          onTap: open,
          child: Hero(tag: tag, child: avatar),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CoverHeader(
          title: vm.name,
          subtitle: handle.isEmpty ? null : handle,
          coverUrl: vm.headerUrl,
          cover: vm.cover,
          watermark: initialsOfName(vm.name),
          avatar: face,
          avatarSize: photoSize,
          avatarGap: 6,
          actions: editing || mobile ? const [] : buttons,
          menu: menu,
          trailing: editing || !vm.social || stats.isEmpty
              ? null
              : CompactStats(stats: stats),
          trailingWidth: CompactStats.estimatedWidth(stats.length),
          body: editing ? _EditNameFields(viewModel: vm) : null,
          coverAction: canEditImages
              ? _ImageMenu(
                  viewModel: vm,
                  kind: ProfileImage.header,
                  icon: Icons.photo_camera_outlined,
                  label: 'Change cover',
                )
              : null,
          avatarBadge: canEditImages
              ? _ImageMenu(
                  menuKey: photoMenu,
                  viewModel: vm,
                  kind: ProfileImage.photo,
                  icon: Icons.photo_camera_outlined,
                )
              : null,
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if ((primary != null && primary.number != null) ||
                  primary?.role != null ||
                  vm.isStaff ||
                  vm.isPrivate) ...[
                const SizedBox(height: AppSpace.md),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (primary != null && primary.number != null)
                      Tag(
                        [
                          '#${primary.number}',
                          ?primary.position,
                        ].join(' · ').toUpperCase(),
                      ),
                    if (primary?.role case final role?) Tag(role.toUpperCase()),
                    if (vm.isStaff) const StaffBadge(),
                    if (vm.isPrivate) const Tag('PRIVATE'),
                  ],
                ),
              ],
              if (editing) ...[
                const SizedBox(height: AppSpace.md),
                _EditDetailFields(viewModel: vm),
              ] else ...[
                if (d.bio.isNotEmpty) ...[
                  const SizedBox(height: AppSpace.md),
                  Text(d.bio, style: AppText.body.copyWith(color: c.ink)),
                ],
                if (meta.isNotEmpty) ...[
                  const SizedBox(height: AppSpace.sm),
                  Text(
                    meta.join(' · '),
                    style: AppText.secondary.copyWith(color: c.muted),
                  ),
                ],
                if (!vm.isMe && !vm.followedBy.isEmpty) ...[
                  const SizedBox(height: AppSpace.sm),
                  FollowedByLine(
                    followedBy: vm.followedBy,
                    onTap: lists
                        ? () => openPage(context, Routes.followersOf(vm.uid))
                        : null,
                  ),
                ],
                if (mobile) ...[
                  const SizedBox(height: AppSpace.md),
                  Wrap(
                    spacing: AppSpace.sm,
                    runSpacing: AppSpace.sm,
                    children: buttons,
                  ),
                ],
                if (!vm.locked) ...[
                  const SizedBox(height: AppSpace.md),
                  SegmentedTabs(
                    labels: [for (final t in tabs) t.label],
                    selected: tabs.contains(tab) ? tabs.indexOf(tab) : 0,
                    onSelect: (i) => onTab(tabs[i]),
                  ),
                ],
              ],
            ],
          ),
        ),
      ],
    );
  }
}

/// One photo in the Media grid: a square thumbnail that opens its post.
class _MediaTile extends StatefulWidget {
  const _MediaTile({
    super.key,
    required this.image,
    required this.loadImage,
    required this.size,
    required this.label,
    required this.onOpen,
  });

  final ChatAttachment image;
  final ImageLoader loadImage;
  final double size;
  final String label;
  final VoidCallback onOpen;

  @override
  State<_MediaTile> createState() => _MediaTileState();
}

class _MediaTileState extends State<_MediaTile> {
  late final _data = widget.loadImage(widget.image);

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      label: widget.label,
      excludeSemantics: true,
      onTap: widget.onOpen,
      child: SizedBox.square(
        dimension: widget.size,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.control),
          child: Material(
            color: c.field,
            child: InkWell(
              onTap: widget.onOpen,
              child: FutureBuilder(
                future: _data,
                builder: (context, snap) => switch (snap.data) {
                  Ok(:final value) when value.isNotEmpty => Image.memory(
                    value,
                    fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => const _MediaFallback(),
                  ),
                  null => const SizedBox.shrink(),
                  _ => const _MediaFallback(),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MediaFallback extends StatelessWidget {
  const _MediaFallback();

  @override
  Widget build(BuildContext context) => Center(
    child: Icon(Icons.image_outlined, color: AppColors.of(context).muted),
  );
}

enum _ImageAction { choose, camera, design, remove }

/// Changes the profile picture or cover on the user's own profile: choose
/// one, take one, or remove it. The picture is a round camera badge; the
/// cover (with a [label]) is a "Change cover" pill. Pass a [key] to open the
/// menu from elsewhere (tapping the photo itself).
class _ImageMenu extends StatelessWidget {
  const _ImageMenu({
    required this.viewModel,
    required this.kind,
    required this.icon,
    this.menuKey,
    this.label,
  });

  final PlayerProfileViewModel viewModel;
  final ProfileImage kind;
  final IconData icon;
  final GlobalKey<PopupMenuButtonState<_ImageAction>>? menuKey;
  final String? label;

  Future<void> _pickDesign(BuildContext context) async {
    final id = await showCoverPicker(context, current: viewModel.coverPreset);
    if (id != null) await viewModel.chooseCover.execute(id);
  }

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final isCover = kind == ProfileImage.header;
    final hasImage = switch (kind) {
      ProfileImage.photo => vm.photoUrl != null,
      // A photo or a chosen design: removing goes back to the default design.
      ProfileImage.header => vm.hasCover,
    };
    return ListenableBuilder(
      listenable: Listenable.merge([
        vm.changeImage,
        vm.removeImage,
        vm.chooseCover,
        vm.removeCover,
      ]),
      builder: (context, _) {
        final busy =
            vm.changeImage.running ||
            vm.removeImage.running ||
            vm.chooseCover.running ||
            vm.removeCover.running;
        final face = ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: label == null ? 0 : 14),
            child: busy
                ? const Center(
                    child: SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : Row(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(icon, size: 20, color: c.ink),
                      if (label case final l?) ...[
                        const SizedBox(width: 8),
                        Text(l, style: AppText.label.copyWith(color: c.ink)),
                      ],
                    ],
                  ),
          ),
        );
        return Material(
          color: c.card,
          elevation: 2,
          clipBehavior: Clip.antiAlias,
          shape: label == null
              ? CircleBorder(side: BorderSide(color: c.border))
              : StadiumBorder(side: BorderSide(color: c.border)),
          child: busy
              ? face
              : PopupMenuButton<_ImageAction>(
                  key: menuKey,
                  tooltip: isCover ? 'Change cover' : 'Change ${kind.label}',
                  padding: EdgeInsets.zero,
                  onSelected: (a) => switch (a) {
                    _ImageAction.choose => vm.changeImage.execute((
                      kind,
                      camera: false,
                    )),
                    _ImageAction.camera => vm.changeImage.execute((
                      kind,
                      camera: true,
                    )),
                    _ImageAction.design => _pickDesign(context),
                    _ImageAction.remove =>
                      isCover
                          ? vm.removeCover.execute()
                          : vm.removeImage.execute(kind),
                  },
                  itemBuilder: (_) => [
                    const PopupMenuItem(
                      value: _ImageAction.choose,
                      child: ListTile(
                        leading: Icon(Icons.photo_library_outlined),
                        title: Text('Choose photo'),
                      ),
                    ),
                    if (vm.canUseCamera)
                      const PopupMenuItem(
                        value: _ImageAction.camera,
                        child: ListTile(
                          leading: Icon(Icons.photo_camera_outlined),
                          title: Text('Take photo'),
                        ),
                      ),
                    if (isCover)
                      const PopupMenuItem(
                        value: _ImageAction.design,
                        child: ListTile(
                          leading: Icon(Icons.palette_outlined),
                          title: Text('Choose a design'),
                        ),
                      ),
                    if (hasImage)
                      PopupMenuItem(
                        value: _ImageAction.remove,
                        child: ListTile(
                          leading: const Icon(Icons.delete_outline),
                          title: Text(
                            isCover ? 'Remove cover' : 'Remove ${kind.label}',
                          ),
                        ),
                      ),
                  ],
                  child: face,
                ),
        );
      },
    );
  }
}

extension on _Tab {
  String get label => switch (this) {
    _Tab.overview => 'Overview',
    _Tab.posts => 'Posts',
    _Tab.media => 'Media',
    _Tab.stats => 'Stats',
    _Tab.teams => 'Teams',
  };
}

class _HiddenTag extends StatelessWidget {
  const _HiddenTag();

  @override
  Widget build(BuildContext context) => Tooltip(
    message: 'Only you can see this. Change it in Settings → Privacy.',
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(
          Icons.visibility_off_outlined,
          size: 14,
          color: AppColors.of(context).muted,
        ),
        const SizedBox(width: 4),
        Text(
          'Hidden',
          style: AppText.caption.copyWith(color: AppColors.of(context).muted),
        ),
      ],
    ),
  );
}

// Stats ------------------------------------------------------------------

String _pct(double? v) => v == null ? '–' : '${(v * 100).round()}%';

String _avg(double? v) => v == null ? '' : '${v.toStringAsFixed(1)} per game';

class _NumbersCard extends StatelessWidget {
  const _NumbersCard({required this.viewModel});

  final PlayerProfileViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final t = vm.totals;
    final seasons = vm.seasons;
    final updated = vm.isMe ? null : vm.summary.updatedAt;
    final choice = vm.statsChoice;
    final teams = switch (choice.team) {
      final picked? => {picked.name},
      null =>
        vm.summary.teams
            .where((x) => x.number != null || x.kind.name == 'team')
            .map((x) => x.name)
            .toSet(),
    };
    // The app font named: a dropdown's style replaces the theme's whole.
    final menuStyle = AppText.caption.copyWith(
      fontWeight: FontWeight.w600,
      color: c.accent,
    );
    return SectionCard(
      title: 'By the numbers',
      action: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (vm.isMe && !vm.visibility.stats) ...[
            const _HiddenTag(),
            const SizedBox(width: 8),
          ],
          if (choice.options.isNotEmpty) ...[
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 140),
              child: DropdownButton<String?>(
                value: choice.teamId,
                isDense: true,
                isExpanded: true,
                underline: const SizedBox.shrink(),
                style: menuStyle,
                hint: const Text('All teams'),
                items: [
                  const DropdownMenuItem(
                    value: null,
                    child: Text('All teams', overflow: TextOverflow.ellipsis),
                  ),
                  for (final t in choice.options)
                    DropdownMenuItem(
                      value: t.id,
                      child: Text(t.name, overflow: TextOverflow.ellipsis),
                    ),
                ],
                onChanged: vm.selectStatsTeam,
              ),
            ),
            const SizedBox(width: 10),
          ],
          if (seasons.isNotEmpty)
            DropdownButton<String?>(
              value: vm.season,
              isDense: true,
              underline: const SizedBox.shrink(),
              style: menuStyle,
              items: [
                const DropdownMenuItem(value: null, child: Text('All time')),
                for (final s in seasons)
                  DropdownMenuItem(value: s, child: Text('$s season')),
              ],
              onChanged: vm.selectSeason,
            ),
        ],
      ),
      child: !vm.showsStats
          ? Text(
              'Stats are private.',
              style: AppText.secondary.copyWith(color: c.muted),
            )
          : t.isEmpty
          ? Text(
              vm.isMe
                  ? 'No tracked games yet. Once a team admin links you to '
                        'your roster spot, your numbers fill in as your team '
                        'tracks games.'
                  : 'No tracked games yet.',
              style: AppText.secondary.copyWith(color: c.muted),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                LayoutBuilder(
                  builder: (context, constraints) {
                    // Tiles of three (two on the narrowest cards), the
                    // number in the score face over its label.
                    const gap = 8.0;
                    final columns = constraints.maxWidth >= 240 ? 3 : 2;
                    final width =
                        (constraints.maxWidth - gap * (columns - 1)) / columns;
                    final blocks = [
                      ('${t.assists}', 'Assists', _avg(t.perGame(t.assists))),
                      ('${t.goals}', 'Goals', _avg(t.perGame(t.goals))),
                      ('${t.blocks}', 'Blocks', _avg(t.perGame(t.blocks))),
                      (
                        _pct(t.completionPct),
                        'Completion',
                        '${t.throws} throws',
                      ),
                      ('${t.games}', 'Games played', ''),
                      (
                        '${t.points}',
                        'Points played',
                        _avg(t.perGame(t.points)),
                      ),
                    ];
                    return Wrap(
                      spacing: gap,
                      runSpacing: gap,
                      children: [
                        for (final (value, label, note) in blocks)
                          Container(
                            width: width,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 10,
                            ),
                            decoration: BoxDecoration(
                              color: c.card,
                              borderRadius: BorderRadius.circular(
                                AppRadius.control,
                              ),
                              border: Border.all(color: c.border),
                            ),
                            child: Column(
                              children: [
                                ScoreText(value, size: 28),
                                const SizedBox(height: 2),
                                Text(
                                  label,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppText.caption.copyWith(
                                    color: c.ink2,
                                  ),
                                ),
                                if (note.isNotEmpty)
                                  Text(
                                    note,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppText.caption.copyWith(
                                      color: c.muted,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 14),
                Text(
                  [
                    if (teams.isNotEmpty) teams.join(', '),
                    if (updated != null)
                      'Updated ${DateFormat.MMMd().format(updated)}',
                  ].join(' · '),
                  style: AppText.caption.copyWith(color: c.muted),
                ),
              ],
            ),
    );
  }
}

class _SeasonsCard extends StatelessWidget {
  const _SeasonsCard({required this.viewModel});

  final PlayerProfileViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    if (!vm.showsStats || vm.seasons.isEmpty) return const SizedBox.shrink();
    const columns = [
      'Season',
      'Games',
      'Points',
      'Goals',
      'Assists',
      'Blocks',
      'Comp %',
      'Catches',
      'Drops',
      'Turns',
    ];
    List<String> row(String label, StatTotals t) => [
      label,
      '${t.games}',
      '${t.points}',
      '${t.goals}',
      '${t.assists}',
      '${t.blocks}',
      _pct(t.completionPct),
      '${t.catches}',
      '${t.drops}',
      '${t.throwaways}',
    ];
    final rows = [
      for (final s in vm.seasons) row(s, vm.seasonTotals[s]!),
      row('Career', vm.career),
    ];
    return SectionCard(
      title: switch (vm.statsChoice.team) {
        final team? => 'Season by season · ${team.name}',
        null => 'Season by season',
      },
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: DataTable(
          headingRowHeight: 36,
          dataRowMinHeight: 36,
          dataRowMaxHeight: 40,
          horizontalMargin: 0,
          columnSpacing: 22,
          headingTextStyle: AppText.caption.copyWith(
            fontWeight: FontWeight.w700,
            color: c.muted,
          ),
          columns: [for (final h in columns) DataColumn(label: Text(h))],
          rows: [
            for (final r in rows)
              DataRow(
                cells: [
                  for (final v in r)
                    DataCell(
                      Text(
                        v,
                        style: AppText.secondary.copyWith(
                          color: c.ink,
                          fontWeight: r.first == 'Career'
                              ? FontWeight.w700
                              : FontWeight.w400,
                        ),
                      ),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class _GameCard extends StatelessWidget {
  const _GameCard({required this.game});

  final ProfileGame game;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final g = game;
    final l = g.line;
    final result = g.tied ? 'T' : (g.won ? 'W' : 'L');
    return SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.trending_up, size: 15, color: c.muted),
              const SizedBox(width: 6),
              Expanded(
                child: Eyebrow(
                  'Match day · ${DateFormat.MMMd().format(g.date)}',
                ),
              ),
              // The result in the score face; a win in turf.
              ScoreText(
                '$result ${g.ourScore}–${g.theirScore}',
                size: 20,
                color: g.won ? c.positive : c.ink2,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '${g.teamName} vs. ${g.opponent}',
            style: AppText.label.copyWith(color: c.ink),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              for (final s in [
                '${l.assists} ${l.assists == 1 ? 'assist' : 'assists'}',
                '${l.goals} ${l.goals == 1 ? 'goal' : 'goals'}',
                '${l.blocks} ${l.blocks == 1 ? 'block' : 'blocks'}',
                _pct(l.completionPct),
              ])
                Expanded(
                  child: Text(s, style: AppText.caption.copyWith(color: c.ink)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

// Side cards -------------------------------------------------------------

class _OffTheSheet extends StatelessWidget {
  const _OffTheSheet({
    required this.details,
    required this.primary,
    required this.year,
  });

  final ProfileDetails details;
  final ProfileTeam? primary;

  /// This year.
  final int year;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final d = details;
    final now = year;
    final rows = [
      if (d.hometown.isNotEmpty) (Icons.place_outlined, 'Based in', d.hometown),
      if (d.school.isNotEmpty) (Icons.school_outlined, 'School', d.school),
      if (d.throwingHand case final h?)
        (Icons.back_hand_outlined, 'Throwing hand', h.label),
      if (primary?.position case final p?)
        (Icons.sports_handball_outlined, 'Position', p),
      if (d.playingSince case final y?)
        (
          Icons.history,
          'Experience',
          '${now - y + 1} ${now - y + 1 == 1 ? 'season' : 'seasons'}',
        ),
    ];
    return SectionCard(
      title: 'Off the stat sheet',
      child: rows.isEmpty
          ? Text(
              'Nothing here yet.',
              style: AppText.secondary.copyWith(color: c.muted),
            )
          : Column(
              children: [
                for (final (icon, label, value) in rows)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Row(
                      children: [
                        Icon(icon, size: 15, color: c.muted),
                        const SizedBox(width: 8),
                        Text(
                          label,
                          style: AppText.caption.copyWith(color: c.muted),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            value,
                            textAlign: TextAlign.end,
                            style: AppText.label.copyWith(color: c.ink),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
    );
  }
}

class _TeamsCard extends StatelessWidget {
  const _TeamsCard({required this.viewModel, this.wide = false});

  final PlayerProfileViewModel viewModel;
  final bool wide;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final teams = vm.shownTeams;
    final kinds = vm.teamKindCounts;
    return SectionCard(
      title: vm.isMe ? 'My teams' : 'Teams',
      action: vm.isMe && !vm.visibility.teams ? const _HiddenTag() : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!vm.showsTeams)
            Text(
              'Teams are private.',
              style: AppText.secondary.copyWith(color: c.muted),
            )
          else if (teams.isEmpty)
            Text(
              'Not on a team yet.',
              style: AppText.secondary.copyWith(color: c.muted),
            ),
          if (vm.showsTeams && vm.filtersTeams)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: ToneFilterBar<TeamKind>(
                filters: [
                  (
                    value: null,
                    label: 'All',
                    tone: null,
                    count: vm.summary.teams.length,
                  ),
                  for (final MapEntry(key: k, value: n) in kinds.entries)
                    (value: k, label: k.pluralLabel, tone: k.tone, count: n),
                ],
                selected: vm.teamKindFilter,
                onSelected: vm.setTeamKindFilter,
              ),
            ),
          if (vm.showsTeams)
            for (final t in teams)
              InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () => context.go(Routes.team(t.id)),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      TeamBadge(size: 38, community: t.kind != TeamKind.team),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t.name,
                              style: AppText.label.copyWith(color: c.ink),
                            ),
                            Text(
                              [
                                if (t.subtitle.isNotEmpty) t.subtitle,
                                ?t.role,
                                if (t.number != null) '#${t.number}',
                              ].join(' · '),
                              maxLines: wide ? 2 : 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppText.caption.copyWith(color: c.muted),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      ToneTag(label: t.kind.shortLabel, tone: t.kind.tone),
                      Icon(Icons.chevron_right, size: 18, color: c.muted),
                    ],
                  ),
                ),
              ),
        ],
      ),
    );
  }
}

/// Each kind of team's tone and names on a profile's Teams card.
extension on TeamKind {
  /// Neutral for every kind: the label says which, not a hue.
  Tone get tone => Tone.grey;

  String get shortLabel => switch (this) {
    TeamKind.team => 'Team',
    TeamKind.community => 'Pickup',
    TeamKind.organization => 'School/club',
  };

  String get pluralLabel => switch (this) {
    TeamKind.team => 'Teams',
    TeamKind.community => 'Pickup communities',
    TeamKind.organization => 'Schools & clubs',
  };
}

/// The roster spots a team admin has linked to the user, whose stats count
/// on their profile. Linking is the admin's; the user can only unlink
/// themselves (their privacy).
class _RosterSpotsCard extends StatelessWidget {
  const _RosterSpotsCard({required this.viewModel});

  final PlayerProfileViewModel viewModel;

  Future<void> _unlink(BuildContext context, LinkedSpot spot) async {
    final ok = await confirmDialog(
      context,
      title: 'Unlink from ${spot.team.name}?',
      message:
          'Your stats from ${spot.team.name} stop counting on your profile. '
          'A team admin can link you again.',
      confirmLabel: 'Unlink',
      destructive: true,
    );
    if (ok) viewModel.unlink.execute((spot.team.id, spot.player.id));
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return SectionCard(
      title: 'Roster spots',
      child: ListenableBuilder(
        listenable: viewModel.unlink,
        builder: (context, _) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'A team admin links you to your spot on the roster.',
              style: AppText.caption.copyWith(color: c.muted),
            ),
            for (final spot in viewModel.linkedSpots)
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            spot.team.name,
                            style: AppText.bodyStrong.copyWith(color: c.ink),
                          ),
                          Text(
                            [
                              spot.player.name,
                              if (spot.player.number != null)
                                '#${spot.player.number}',
                            ].join(' · '),
                            style: AppText.caption.copyWith(color: c.muted),
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: viewModel.unlink.running
                          ? null
                          : () => _unlink(context, spot),
                      child: const Text('Unlink'),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

// Editing ----------------------------------------------------------------

/// A labelled text field of the in-place editor: the label stays above the
/// field, the error (if any) under it.
class _EditField extends StatelessWidget {
  const _EditField({
    required this.controller,
    required this.label,
    required this.onChanged,
    this.error,
    this.maxLength = 60,
    this.maxLines = 1,
    this.keyboard,
    this.formatters,
    this.capitalization = TextCapitalization.sentences,
    this.enabled = true,
    this.helper,
    this.prefix,
  });

  final TextEditingController controller;
  final String label;
  final ValueChanged<String> onChanged;
  final String? error;
  final int maxLength;
  final int maxLines;
  final TextInputType? keyboard;
  final List<TextInputFormatter>? formatters;
  final TextCapitalization capitalization;
  final bool enabled;
  final String? helper;
  final String? prefix;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpace.md),
    child: TextField(
      controller: controller,
      enabled: enabled,
      maxLength: maxLength,
      maxLines: maxLines,
      minLines: 1,
      keyboardType: keyboard,
      inputFormatters: formatters,
      textCapitalization: capitalization,
      onChanged: onChanged,
      decoration: InputDecoration(
        labelText: label,
        floatingLabelBehavior: FloatingLabelBehavior.always,
        counterText: '',
        errorText: error,
        helperText: helper,
        helperMaxLines: 2,
        prefixText: prefix,
      ),
    ),
  );
}

/// Name and username, in place of the title block while editing. The name
/// saves to the account (as Settings → Display name did); the username
/// can't change once claimed.
class _EditNameFields extends StatefulWidget {
  const _EditNameFields({required this.viewModel});

  final PlayerProfileViewModel viewModel;

  @override
  State<_EditNameFields> createState() => _EditNameFieldsState();
}

class _EditNameFieldsState extends State<_EditNameFields> {
  late final _name = TextEditingController(
    text: widget.viewModel.form?.name ?? '',
  );
  late final _username = TextEditingController(
    text: widget.viewModel.username ?? '',
  );

  @override
  void dispose() {
    _name.dispose();
    _username.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.viewModel;
    return ListenableBuilder(
      listenable: vm,
      builder: (context, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: AppSpace.md),
          _EditField(
            controller: _name,
            label: 'Name',
            maxLength: ProfileEditForm.maxName,
            capitalization: TextCapitalization.words,
            error: vm.fieldErrors[ProfileField.name],
            onChanged: (v) => vm.edit((f) => f.name = v, ProfileField.name),
          ),
          if (vm.username != null)
            _EditField(
              controller: _username,
              label: 'Username',
              prefix: '@',
              enabled: false,
              helper: "Usernames can't be changed.",
              onChanged: (_) {},
            ),
        ],
      ),
    );
  }
}

/// Bio and location where they show on the profile, then a "More details"
/// section with the rest of what the old Edit profile dialog had: pronouns,
/// school, playing since and throwing hand.
class _EditDetailFields extends StatefulWidget {
  const _EditDetailFields({required this.viewModel});

  final PlayerProfileViewModel viewModel;

  @override
  State<_EditDetailFields> createState() => _EditDetailFieldsState();
}

class _EditDetailFieldsState extends State<_EditDetailFields> {
  late final _bio = TextEditingController(
    text: widget.viewModel.form?.bio ?? '',
  );
  late final _location = TextEditingController(
    text: widget.viewModel.form?.location ?? '',
  );
  late final _pronouns = TextEditingController(
    text: widget.viewModel.form?.pronouns ?? '',
  );
  late final _school = TextEditingController(
    text: widget.viewModel.form?.school ?? '',
  );
  late final _since = TextEditingController(
    text: widget.viewModel.form?.since ?? '',
  );

  @override
  void dispose() {
    for (final c in [_bio, _location, _pronouns, _school, _since]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.viewModel;
    final c = AppColors.of(context);
    return ListenableBuilder(
      listenable: vm,
      builder: (context, _) {
        final err = vm.fieldErrors;
        final form = vm.form;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (vm.saveError case final e?)
              Semantics(
                liveRegion: true,
                child: Container(
                  margin: const EdgeInsets.only(bottom: AppSpace.md),
                  padding: const EdgeInsets.all(AppSpace.md),
                  decoration: BoxDecoration(
                    color: c.errorSoft,
                    borderRadius: BorderRadius.circular(AppRadius.control),
                  ),
                  child: Text(
                    e,
                    style: AppText.secondary.copyWith(color: c.error),
                  ),
                ),
              ),
            _EditField(
              controller: _bio,
              label: 'Bio',
              maxLength: ProfileDetails.maxBio,
              maxLines: 4,
              error: err[ProfileField.bio],
              onChanged: (v) => vm.edit((f) => f.bio = v, ProfileField.bio),
            ),
            _EditField(
              controller: _location,
              label: 'Location',
              error: err[ProfileField.location],
              onChanged: (v) =>
                  vm.edit((f) => f.location = v, ProfileField.location),
            ),
            const SizedBox(height: AppSpace.sm),
            Semantics(
              header: true,
              child: Text(
                'More details',
                style: AppText.bodyStrong.copyWith(color: c.ink),
              ),
            ),
            const SizedBox(height: AppSpace.md),
            _EditField(
              controller: _pronouns,
              label: 'Pronouns',
              maxLength: ProfileEditForm.maxPronouns,
              error: err[ProfileField.pronouns],
              onChanged: (v) =>
                  vm.edit((f) => f.pronouns = v, ProfileField.pronouns),
            ),
            _EditField(
              controller: _school,
              label: 'School',
              error: err[ProfileField.school],
              onChanged: (v) =>
                  vm.edit((f) => f.school = v, ProfileField.school),
            ),
            _EditField(
              controller: _since,
              label: 'Playing since (year)',
              maxLength: 4,
              keyboard: TextInputType.number,
              formatters: [FilteringTextInputFormatter.digitsOnly],
              error: err[ProfileField.since],
              onChanged: (v) => vm.edit((f) => f.since = v, ProfileField.since),
            ),
            Text(
              'Throwing hand',
              style: AppText.caption.copyWith(color: c.muted),
            ),
            const SizedBox(height: 6),
            AppSegmentedButton<ThrowingHand?>(
              showSelectedIcon: false,
              segments: [
                const ButtonSegment(value: null, label: Text('–')),
                for (final h in ThrowingHand.values)
                  ButtonSegment(value: h, label: Text(h.label)),
              ],
              selected: {form?.hand},
              onSelectionChanged: (s) => vm.edit((f) => f.hand = s.first),
            ),
            const SizedBox(height: AppSpace.lg),
            Text(
              'Photo changes save right away. Choose who sees your stats, '
              'games and teams in Settings → Privacy.',
              style: AppText.caption.copyWith(color: c.muted),
            ),
            const SizedBox(height: AppSpace.lg),
          ],
        );
      },
    );
  }
}

// Settings ---------------------------------------------------------------

/// The gear that opens Settings, at the top right of the user's profile.
class SettingsButton extends StatelessWidget {
  const SettingsButton({super.key, this.outlined = false});

  final bool outlined;

  @override
  Widget build(BuildContext context) {
    void open() => context.push(Routes.settings);
    const icon = Icon(Icons.settings_outlined);
    return outlined
        ? IconButton.outlined(tooltip: 'Settings', onPressed: open, icon: icon)
        : IconButton(tooltip: 'Settings', onPressed: open, icon: icon);
  }
}

/// "Stall 10 staff" by a staff member's name (the website's staff-badge).
class StaffBadge extends StatelessWidget {
  const StaffBadge({super.key});

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      label: 'Hylite staff',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.fromLTRB(6, 3, 8, 3),
        decoration: BoxDecoration(
          color: c.accent,
          borderRadius: BorderRadius.circular(6),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.verified, size: 12, color: c.onAccent),
            const SizedBox(width: 4),
            Text(
              'HYLITE STAFF',
              style: AppText.caption.copyWith(
                fontWeight: FontWeight.w700,
                color: c.onAccent,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
