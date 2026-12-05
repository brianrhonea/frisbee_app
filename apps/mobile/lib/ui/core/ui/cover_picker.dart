import 'package:flutter/material.dart';

import '../../../domain/models/cover_presets.dart';
import '../themes/theme.dart';
import 'cover_art.dart';

/// Opens the cover design picker in a bottom sheet and returns the id of the
/// design the user taps, or null when they dismiss it. [current] is the
/// design now chosen (null when none is: the default design is not a choice,
/// so nothing is marked).
///
/// Website counterpart: the cover design picker (apps/web).
Future<String?> showCoverPicker(BuildContext context, {String? current}) =>
    showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      sheetAnimationStyle: AppMotion.sheetStyle(context),
      builder: (sheet) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.9,
        maxChildSize: 0.95,
        minChildSize: 0.5,
        builder: (_, scroll) => CoverPicker(
          current: current,
          controller: scroll,
          onPick: (id) => Navigator.pop(sheet, id),
        ),
      ),
    );

/// The designs as a grid in the shared order, under Scenes, Sport and Colors,
/// each a 600x200 thumbnail with its name. The chosen one is marked with a
/// check and the accent border. Every tile is a button named after its
/// design, and "selected" when it is the current one.
class CoverPicker extends StatelessWidget {
  const CoverPicker({
    super.key,
    required this.onPick,
    this.current,
    this.controller,
  });

  final ValueChanged<String> onPick;
  final String? current;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        final columns = box.maxWidth >= 720
            ? 4
            : box.maxWidth >= 480
            ? 3
            : 2;
        return CustomScrollView(
          controller: controller,
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(
                AppSpace.lg,
                0,
                AppSpace.lg,
                AppSpace.sm,
              ),
              sliver: SliverToBoxAdapter(
                child: Semantics(
                  header: true,
                  child: Text(
                    'Choose a design',
                    style: AppText.heading3.copyWith(color: c.ink),
                  ),
                ),
              ),
            ),
            for (final group in CoverGroup.values) ...[
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpace.lg,
                  AppSpace.md,
                  AppSpace.lg,
                  AppSpace.sm,
                ),
                sliver: SliverToBoxAdapter(
                  child: Semantics(
                    header: true,
                    child: Text(
                      group.label,
                      style: AppText.label.copyWith(color: c.muted),
                    ),
                  ),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
                sliver: SliverGrid(
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: columns,
                    mainAxisSpacing: AppSpace.md,
                    crossAxisSpacing: AppSpace.md,
                    // The thumbnail is 3:1; the name sits below it.
                    mainAxisExtent:
                        (box.maxWidth - AppSpace.lg * 2) / columns / 3 +
                        20 +
                        MediaQuery.textScalerOf(context).scale(18),
                  ),
                  delegate: SliverChildListDelegate([
                    for (final p in coverPresets)
                      if (p.group == group)
                        _Tile(
                          preset: p,
                          selected: p.id == current,
                          onTap: () => onPick(p.id),
                        ),
                  ]),
                ),
              ),
            ],
            const SliverToBoxAdapter(child: SizedBox(height: AppSpace.xl)),
          ],
        );
      },
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.preset,
    required this.selected,
    required this.onTap,
  });

  final CoverPreset preset;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      selected: selected,
      label: preset.name,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.control),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 3,
              child: DecoratedBox(
                position: DecorationPosition.foreground,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  border: Border.all(
                    color: selected ? c.accent : c.border,
                    width: selected ? 3 : 1,
                  ),
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      CoverArt(design: CoverDesign(preset.id), thumb: true),
                      if (selected)
                        Positioned(
                          right: AppSpace.xs,
                          top: AppSpace.xs,
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: c.accent,
                              shape: BoxShape.circle,
                            ),
                            child: Padding(
                              padding: const EdgeInsets.all(2),
                              child: Icon(
                                Icons.check,
                                size: 16,
                                color: c.onAccent,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpace.xs),
            Text(
              preset.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.secondary.copyWith(
                color: selected ? c.ink : c.muted,
                fontWeight: selected ? FontWeight.w700 : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
