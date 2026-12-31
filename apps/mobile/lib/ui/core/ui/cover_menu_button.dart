import 'package:flutter/material.dart';

import '../themes/theme.dart';

/// One row of a [CoverMenuButton].
class CoverMenuItem {
  const CoverMenuItem({
    required this.label,
    required this.icon,
    required this.onSelected,
    this.destructive = false,
  });

  final String label;
  final IconData icon;
  final VoidCallback onSelected;

  /// Drawn in the error colour (Block).
  final bool destructive;
}

/// The round "..." button over a cover photo that opens a short menu
/// (profiles: Report, Block, Share). A solid card-coloured disc keeps it
/// readable over any photo in light and dark, and it is a full 48 px
/// target labelled "More options" for screen readers.
///
/// Website counterpart: `CoverMenu` (apps/web).
class CoverMenuButton extends StatelessWidget {
  const CoverMenuButton({super.key, required this.items});

  final List<CoverMenuItem> items;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.all(AppSpace.xs),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.card.withValues(alpha: 0.92),
          shape: BoxShape.circle,
          border: Border.all(color: c.border),
        ),
        child: PopupMenuButton<int>(
          tooltip: 'More options',
          icon: Icon(Icons.more_horiz, color: c.ink),
          onSelected: (i) => items[i].onSelected(),
          itemBuilder: (_) => [
            for (var i = 0; i < items.length; i++)
              PopupMenuItem<int>(
                value: i,
                child: Row(
                  children: [
                    Icon(
                      items[i].icon,
                      size: 20,
                      color: items[i].destructive ? c.error : c.muted,
                    ),
                    const SizedBox(width: AppSpace.md),
                    Flexible(
                      child: Text(
                        items[i].label,
                        style: AppText.body.copyWith(
                          color: items[i].destructive ? c.error : c.ink,
                        ),
                      ),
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

/// The "Change cover" button over a cover's bottom right corner (editing),
/// opening a short menu of [items] (Choose a design, Remove cover). While
/// [busy] it shows a spinner instead and can't be opened. A full 44 px
/// target; the tooltip names it for screen readers.
///
/// Website counterpart: the cover edit menu (apps/web).
class CoverEditButton extends StatelessWidget {
  const CoverEditButton({super.key, required this.items, this.busy = false});

  final List<CoverMenuItem> items;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final face = ConstrainedBox(
      constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14),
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
                  Icon(Icons.photo_camera_outlined, size: 20, color: c.ink),
                  const SizedBox(width: 8),
                  Text(
                    'Change cover',
                    style: AppText.label.copyWith(color: c.ink),
                  ),
                ],
              ),
      ),
    );
    return Material(
      color: c.card,
      elevation: 2,
      clipBehavior: Clip.antiAlias,
      shape: StadiumBorder(side: BorderSide(color: c.border)),
      child: busy
          ? Semantics(label: 'Saving cover', child: face)
          : PopupMenuButton<int>(
              tooltip: 'Change cover',
              padding: EdgeInsets.zero,
              onSelected: (i) => items[i].onSelected(),
              itemBuilder: (_) => [
                for (var i = 0; i < items.length; i++)
                  PopupMenuItem<int>(
                    value: i,
                    child: ListTile(
                      leading: Icon(items[i].icon),
                      title: Text(items[i].label),
                    ),
                  ),
              ],
              child: face,
            ),
    );
  }
}
