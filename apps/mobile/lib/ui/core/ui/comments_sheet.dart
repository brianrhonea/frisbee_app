import 'package:flutter/material.dart';

import '../themes/theme.dart';

/// Opens a post's comments in a modal bottom sheet (Instagram / LinkedIn
/// style): it opens at 75% of the screen, drags up to full height, and
/// closes with back, a swipe down, or the close button. [builder] gets the
/// sheet's [ScrollController]; return a [CommentsSheetFrame] that uses it.
///
/// The sheet rises with the keyboard (the frame's composer stays above it)
/// and keeps clear of the safe area.
Future<void> showCommentsSheet(
  BuildContext context, {
  required Widget Function(BuildContext context, ScrollController scroll)
  builder,
}) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  // The sheet's own drag handles dragging (and closing it).
  enableDrag: false,
  backgroundColor: Colors.transparent,
  sheetAnimationStyle: AppMotion.sheetStyle(context),
  builder: (sheet) {
    final keyboard = MediaQuery.viewInsetsOf(sheet).bottom;
    return AnimatedPadding(
      duration: AppMotion.of(sheet, AppMotion.fast),
      curve: AppMotion.easing,
      padding: EdgeInsets.only(bottom: keyboard),
      // The keyboard covers the bottom inset, so the composer needs none.
      child: MediaQuery.removePadding(
        context: sheet,
        removeBottom: keyboard > 0,
        child: DraggableScrollableSheet(
          expand: false,
          initialChildSize: CommentsSheetFrame.openAt,
          minChildSize: 0.25,
          maxChildSize: 1,
          snap: true,
          snapSizes: const [CommentsSheetFrame.openAt],
          builder: builder,
        ),
      ),
    );
  },
);

/// The sheet's look: a handle, [title] with a close button (both stay at
/// the top), the [children] scrolling under them in [scroll], then [footer]
/// (a notice, the composer) pinned at the bottom.
///
/// With [offline], a strip says the comments shown may be old and new ones
/// wait to send.
class CommentsSheetFrame extends StatelessWidget {
  const CommentsSheetFrame({
    super.key,
    required this.scroll,
    required this.title,
    required this.children,
    this.footer,
    this.offline = false,
  });

  /// Where the sheet opens, of the screen's height.
  static const openAt = 0.75;

  final ScrollController scroll;
  final String title;
  final List<Widget> children;
  final Widget? footer;
  final bool offline;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      scopesRoute: true,
      namesRoute: true,
      explicitChildNodes: true,
      label: 'Comments',
      child: Material(
        color: c.card,
        clipBehavior: Clip.antiAlias,
        // The app's sheet shape (the bottom sheet theme's) with a hairline
        // edge, which dark mode needs to show where the sheet starts.
        shape: _edge(Theme.of(context).bottomSheetTheme.shape, c.border),
        child: Column(
          children: [
            Expanded(
              child: CustomScrollView(
                controller: scroll,
                // Short content still drags the sheet.
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  SliverPersistentHeader(
                    pinned: true,
                    delegate: _Header(title: title, color: c.card),
                  ),
                  if (offline) const SliverToBoxAdapter(child: _OfflineStrip()),
                  SliverPadding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpace.md,
                    ),
                    sliver: SliverList(
                      delegate: SliverChildListDelegate(children),
                    ),
                  ),
                ],
              ),
            ),
            ?footer,
          ],
        ),
      ),
    );
  }
}

class _OfflineStrip extends StatelessWidget {
  const _OfflineStrip();

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        key: const Key('comments-offline'),
        margin: const EdgeInsets.symmetric(horizontal: AppSpace.md),
        padding: const EdgeInsets.all(AppSpace.md),
        decoration: BoxDecoration(
          color: c.field,
          borderRadius: BorderRadius.circular(AppRadius.card),
        ),
        child: Row(
          children: [
            Icon(Icons.cloud_off_outlined, size: 18, color: c.muted),
            const SizedBox(width: AppSpace.sm),
            Expanded(
              child: Text(
                "You're offline. Comments may be out of date, and new ones "
                "send when you're back online.",
                style: AppText.caption.copyWith(color: c.muted),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The handle and the title row, pinned.
class _Header extends SliverPersistentHeaderDelegate {
  const _Header({required this.title, required this.color});

  final String title;
  final Color color;

  static const _height = 24.0 + 56.0;

  @override
  double get minExtent => _height;

  @override
  double get maxExtent => _height;

  @override
  Widget build(BuildContext context, double shrink, bool overlaps) {
    final c = AppColors.of(context);
    return ColoredBox(
      color: color,
      child: Column(
        children: [
          SizedBox(
            height: 24,
            child: Center(
              child: Container(
                key: const Key('comments-handle'),
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: c.border,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
              ),
            ),
          ),
          SizedBox(
            height: 56,
            child: Row(
              children: [
                const SizedBox(width: AppSpace.lg),
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.bodyStrong.copyWith(color: c.ink),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Close comments',
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  onPressed: () => Navigator.maybePop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  bool shouldRebuild(_Header old) => old.title != title || old.color != color;
}

/// Scrolls a comments sheet to its end once the next frame has laid out a
/// comment just sent, so the new one is in view.
void scrollCommentsToEnd(BuildContext context, ScrollController scroll) {
  WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!context.mounted || !scroll.hasClients) return;
    scroll.animateTo(
      scroll.position.maxScrollExtent,
      duration: AppMotion.of(context, AppMotion.base),
      curve: AppMotion.easing,
    );
  });
}

/// [base] (the theme's sheet shape) with a 1 px [color] side.
ShapeBorder _edge(ShapeBorder? base, Color color) => switch (base) {
  final OutlinedBorder b => b.copyWith(side: BorderSide(color: color)),
  _ => RoundedSuperellipseBorder(
    side: BorderSide(color: color),
    borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
  ),
};
