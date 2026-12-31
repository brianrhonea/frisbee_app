import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../domain/models/reactions.dart';
import '../themes/theme.dart';

/// The reactions to choose from, in a pill: tap one. [selected] is the
/// user's current one (marked). Each is a 48 dp target a screen reader
/// reads as its name.
///
/// While a finger holds and slides over the bar ([ReactionHold]), [hovered]
/// is the emoji under it: highlighted and enlarged. [cellKeys] locate each
/// emoji on screen for that hit test.
class ReactionPicker extends StatelessWidget {
  const ReactionPicker({
    super.key,
    required this.onPick,
    this.selected,
    this.hovered,
    this.cellKeys,
  });

  /// How much the emoji under the finger grows.
  static const hoverScale = 1.4;

  final ValueChanged<ReactionType> onPick;
  final ReactionType? selected;
  final ValueListenable<ReactionType?>? hovered;
  final Map<ReactionType, GlobalKey>? cellKeys;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    void pick(ReactionType type) {
      HapticFeedback.selectionClick();
      onPick(type);
    }

    // The emoji keep their 48 dp boxes at large text sizes.
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.2,
      child: Semantics(
        container: true,
        label: 'Choose a reaction',
        child: Material(
          key: const Key('reaction-picker'),
          color: c.card,
          elevation: 6,
          shape: StadiumBorder(side: BorderSide(color: c.borderStrong)),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.xs),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final type in ReactionType.values)
                  Semantics(
                    button: true,
                    selected: type == selected,
                    label: type == selected
                        ? '${type.label}, your reaction. Double tap to remove.'
                        : type.label,
                    excludeSemantics: true,
                    onTap: () => pick(type),
                    child: Tooltip(
                      message: type.label,
                      child: InkResponse(
                        key: Key('reaction-${type.wire}'),
                        radius: 26,
                        onTap: () => pick(type),
                        child: SizedBox.square(
                          key: cellKeys?[type],
                          dimension: 48,
                          child: ValueListenableBuilder<ReactionType?>(
                            valueListenable: hovered ?? const _NoHover(),
                            builder: (context, over, _) {
                              final lifted = over == type;
                              return AnimatedScale(
                                scale: lifted ? hoverScale : 1,
                                alignment: Alignment.bottomCenter,
                                duration: AppMotion.of(context, AppMotion.fast),
                                curve: AppMotion.easing,
                                child: Container(
                                  width: 48,
                                  height: 48,
                                  alignment: Alignment.center,
                                  decoration: type == selected || lifted
                                      ? BoxDecoration(
                                          color: c.accentSoft,
                                          shape: BoxShape.circle,
                                          // The ring shows the hovered one
                                          // even with no scale (reduced
                                          // motion).
                                          border: lifted
                                              ? Border.all(
                                                  color: c.accent,
                                                  width: 2,
                                                )
                                              : null,
                                        )
                                      : null,
                                  child: Text(
                                    type.emoji,
                                    style: const TextStyle(
                                      fontSize: AppEmoji.picker,
                                      height: 1,
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Opens the [ReactionPicker] over [anchor] (the button's rectangle on the
/// screen), above it where there's room. Completes with the reaction
/// chosen, or null when dismissed.
Future<ReactionType?> showReactionPicker(
  BuildContext context, {
  required Rect anchor,
  ReactionType? selected,
}) => showGeneralDialog<ReactionType>(
  context: context,
  barrierDismissible: true,
  barrierLabel: 'Close reactions',
  barrierColor: Colors.transparent,
  transitionDuration: AppMotion.of(context, AppMotion.fast),
  transitionBuilder: (context, animation, _, child) =>
      FadeTransition(opacity: animation, child: child),
  // No SafeArea: the anchor is in the screen's coordinates, so the layout
  // spans the screen and keeps clear of the insets itself.
  pageBuilder: (context, _, _) => CustomSingleChildLayout(
    delegate: _AbovePlace(anchor, MediaQuery.paddingOf(context)),
    child: ReactionPicker(
      selected: selected,
      onPick: (t) => Navigator.of(context).pop(t),
    ),
  ),
);

/// Places the picker above [anchor], or below it when there's no room above
/// (under the status bar or notch, [padding]), and keeps it on screen and
/// out of the system insets.
class _AbovePlace extends SingleChildLayoutDelegate {
  const _AbovePlace(this.anchor, this.padding);

  final Rect anchor;
  final EdgeInsets padding;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      constraints.loosen();

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    final minX = padding.left + AppSpace.sm;
    final maxX = size.width - padding.right - AppSpace.sm - childSize.width;
    final x = anchor.left.clamp(minX, maxX < minX ? minX : maxX).toDouble();
    final minY = padding.top + AppSpace.xs;
    final maxY = size.height - padding.bottom - AppSpace.xs - childSize.height;
    final above = anchor.top - childSize.height - AppSpace.xs;
    final y = above >= minY ? above : anchor.bottom + AppSpace.xs;
    return Offset(x, y.clamp(minY, maxY < minY ? minY : maxY).toDouble());
  }

  @override
  bool shouldRelayout(_AbovePlace old) =>
      old.anchor != anchor || old.padding != padding;
}

/// "Nothing hovered": the picker's [ReactionPicker.hovered] when no finger
/// slides over it.
class _NoHover implements ValueListenable<ReactionType?> {
  const _NoHover();

  @override
  ReactionType? get value => null;

  @override
  void addListener(VoidCallback listener) {}

  @override
  void removeListener(VoidCallback listener) {}
}

/// The picker held open by a finger (LinkedIn style): press and hold Like,
/// slide along the bar, lift on an emoji to react with it. After sliding
/// over the bar, lifting anywhere else closes it and changes nothing; if the
/// finger never reached the bar the caller keeps a bar open to tap.
///
/// It is an overlay, not a route, so the finger that opened it keeps
/// sending its moves to the button that started the press. The bar ignores
/// touches (the finger is the only input); [move] and [finish] take the
/// finger's position on screen.
class ReactionHold {
  ReactionHold._(this._entry, this._cells, this.hovered);

  /// Opens the bar over [anchor] (the button's rectangle on the screen).
  /// Null when there is no overlay to put it in.
  static ReactionHold? open(
    BuildContext context, {
    required Rect anchor,
    ReactionType? selected,
  }) {
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return null;
    final cells = {for (final t in ReactionType.values) t: GlobalKey()};
    final hovered = ValueNotifier<ReactionType?>(null);
    final padding = MediaQuery.paddingOf(context);
    // The overlay sits above the app's own MediaQuery and theme, so carry
    // them in.
    final inherited = InheritedTheme.capture(
      from: context,
      to: overlay.context,
    );
    final media = MediaQuery.of(context);
    final theme = Theme.of(context);
    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (context) => MediaQuery(
        data: media,
        child: Theme(
          data: theme,
          child: inherited.wrap(
            IgnorePointer(
              child: _FadeIn(
                child: CustomSingleChildLayout(
                  delegate: _AbovePlace(anchor, padding),
                  child: ReactionPicker(
                    selected: selected,
                    hovered: hovered,
                    cellKeys: cells,
                    onPick: (_) {},
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    overlay.insert(entry);
    return ReactionHold._(entry, cells, hovered);
  }

  final OverlayEntry _entry;
  final Map<ReactionType, GlobalKey> _cells;

  /// The reaction under the finger, null between emoji or off the bar.
  final ValueNotifier<ReactionType?> hovered;
  bool _closed = false;

  /// Whether the finger has been over the bar at any point.
  bool touchedBar = false;

  /// How far above and below the bar the finger may stray and still count
  /// (a thumb isn't exact).
  static const _slack = 8.0;

  /// The reaction whose cell holds [global], if any.
  ReactionType? at(Offset global) {
    for (final entry in _cells.entries) {
      final box = entry.value.currentContext?.findRenderObject();
      if (box is! RenderBox || !box.attached || !box.hasSize) continue;
      final rect = box.localToGlobal(Offset.zero) & box.size;
      final zone = Rect.fromLTRB(
        rect.left,
        rect.top - _slack,
        rect.right,
        rect.bottom + _slack,
      );
      if (zone.contains(global)) return entry.key;
    }
    return null;
  }

  /// The finger moved: highlights what is under it, with a tick each time
  /// that changes to another emoji.
  void move(Offset global) {
    if (_closed) return;
    final over = at(global);
    if (over == hovered.value) return;
    hovered.value = over;
    if (over != null) {
      touchedBar = true;
      HapticFeedback.selectionClick();
    }
  }

  /// The finger lifted at [global]: closes the bar and returns the emoji
  /// it was on, or null.
  ReactionType? finish(Offset global) {
    if (_closed) return null;
    final over = at(global);
    close();
    return over;
  }

  /// Closes the bar, choosing nothing.
  void close() {
    if (_closed) return;
    _closed = true;
    _entry.remove();
    _entry.dispose();
    hovered.dispose();
  }
}

class _FadeIn extends StatelessWidget {
  const _FadeIn({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(begin: 0, end: 1),
    duration: AppMotion.of(context, AppMotion.fast),
    curve: AppMotion.easing,
    builder: (context, t, child) => Opacity(opacity: t, child: child),
    child: child,
  );
}
