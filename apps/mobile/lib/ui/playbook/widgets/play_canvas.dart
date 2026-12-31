import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

import '../../../domain/models/play.dart';
import '../view_models/play_editor_viewmodel.dart';
import 'field_geometry.dart';
import 'field_painter.dart';
import '../../core/themes/theme.dart';

/// Field sized to fit its constraints at the correct aspect ratio, rotated to
/// landscape when there is more horizontal room.
class FieldFrame extends StatelessWidget {
  const FieldFrame({super.key, required this.builder});

  final Widget Function(Size size, bool horizontal) builder;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, c) {
      final horizontal = c.maxWidth > c.maxHeight;
      // Long side / short side of the field.
      const ratio = 1 / FieldGeometry.aspect;
      final Size size;
      if (horizontal) {
        final w = c.maxWidth.clamp(0.0, c.maxHeight * ratio);
        size = Size(w, w / ratio);
      } else {
        final h = c.maxHeight.clamp(0.0, c.maxWidth * ratio);
        size = Size(h / ratio, h);
      }
      return Center(
        child: SizedBox.fromSize(size: size, child: builder(size, horizontal)),
      );
    },
  );
}

/// Read-only diagram, used for thumbnails, playback and player view.
class PlayDiagram extends StatelessWidget {
  const PlayDiagram({
    super.key,
    required this.play,
    this.trails = const [],
    this.ghosts = const [],
  });

  final Play play;
  final List<Trail> trails;
  final List<PlayElement> ghosts;

  @override
  Widget build(BuildContext context) => FieldFrame(
    builder: (size, horizontal) => ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: CustomPaint(
        size: size,
        painter: FieldPainter(
          play: play,
          horizontal: horizontal,
          trails: trails,
          ghosts: ghosts,
        ),
      ),
    ),
  );
}

/// Interactive diagram bound to a [PlayEditorViewModel].
class PlayCanvas extends StatefulWidget {
  const PlayCanvas({super.key, required this.viewModel});

  final PlayEditorViewModel viewModel;

  @override
  State<PlayCanvas> createState() => _PlayCanvasState();
}

class _PlayCanvasState extends State<PlayCanvas> {
  // Ephemeral gesture state; committed to the ViewModel on gesture end.
  String? _dragging;
  List<FieldPoint> _draft = const [];

  /// Whether the current eraser drag removed a pen stroke.
  bool _erased = false;

  /// Where the current pan went down, and how far it has gone since.
  Offset? _panFrom;
  double _panDistance = 0;

  /// Drags start after this much movement, for touch as for a mouse.
  /// Flutter's default for touch is 36 px, measured from where the finger
  /// went down, so a finger on a small dot had left it before the drag
  /// began.
  static const _dragSlop = 4.0;

  PlayEditorViewModel get vm => widget.viewModel;

  bool get _pen => vm.tool == EditorTool.pen;

  /// Drawing an arrow or a pen stroke (a drag that builds a path).
  bool get _drawing =>
      _pen || vm.tool == EditorTool.cut || vm.tool == EditorTool.throw_;

  void _onTap(FieldGeometry g, Offset local) {
    final hit = g.hitTest(vm.displayed, local);
    switch (vm.tool) {
      case EditorTool.select:
        vm.select(hit);
      case EditorTool.erase:
        if (hit != null) vm.deleteItem(hit);
      case EditorTool.cut || EditorTool.throw_ || EditorTool.pen:
        break;
      case _:
        vm.placeAt(g.toField(local));
    }
  }

  void _onPanStart(FieldGeometry g, Offset local) {
    _dismissKeyboard();
    _panFrom = local;
    _panDistance = 0;
    if (_drawing) {
      setState(() => _draft = [g.toField(local)]);
      return;
    }
    if (vm.tool == EditorTool.erase) {
      _erased = false;
      _sweepErase(g, local);
      return;
    }
    final shown = vm.displayed;
    final hit = g.hitTest(shown, local);
    if (hit != null && shown.elements.any((e) => e.id == hit)) {
      _dragging = hit;
      vm.beginMove(hit);
      if (vm.tool == EditorTool.select) vm.select(hit);
    }
  }

  void _onPanUpdate(FieldGeometry g, Offset local) {
    if (_panFrom case final from?) {
      _panDistance = (local - from).distance;
    }
    final p = g.toField(local);
    if (_drawing && _draft.isNotEmpty) {
      final last = _draft.last;
      final dx = p.x - last.x, dy = p.y - last.y;
      final min = _pen ? 0.0001 : 0.0002;
      if (dx * dx + dy * dy > min) setState(() => _draft = [..._draft, p]);
    } else if (vm.tool == EditorTool.erase) {
      _sweepErase(g, local);
    } else if (_dragging != null) {
      vm.moveElement(_dragging!, p);
    }
  }

  /// A drag with the eraser wipes the pen strokes it crosses.
  void _sweepErase(FieldGeometry g, Offset local) {
    if (g.hitDrawing(vm.displayed, local) case final id?) {
      vm.eraseStroke(id);
      _erased = true;
    }
  }

  void _onPanEnd(FieldGeometry g) {
    if (_pen) {
      if (_draft.length > 1) vm.addStroke(_draft);
    } else if (_drawing && _draft.isNotEmpty) {
      vm.addArrow(_draft);
    }
    // With the lower drag threshold, a slightly shaky tap can become a pan.
    // Treat one that didn't grab anything and barely moved as the tap.
    final from = _panFrom;
    if (!_drawing &&
        _dragging == null &&
        from != null &&
        !_erased &&
        _panDistance < kTouchSlop) {
      _onTap(g, from);
    }
    setState(() {
      _draft = const [];
      _dragging = null;
      _erased = false;
      _panFrom = null;
    });
  }

  /// Touching the field puts away the step-note keyboard, which otherwise
  /// covers the bottom of the field.
  void _dismissKeyboard() {
    final focused = FocusManager.instance.primaryFocus?.context?.widget;
    if (focused is EditableText) FocusManager.instance.primaryFocus?.unfocus();
  }

  @override
  Widget build(BuildContext context) {
    return FieldFrame(
      builder: (size, horizontal) {
        final g = FieldGeometry(size, horizontal: horizontal);
        return ListenableBuilder(
          listenable: vm,
          builder: (context, _) => MouseRegion(
            cursor: vm.tool == EditorTool.select
                ? SystemMouseCursors.basic
                : SystemMouseCursors.precise,
            // A small touch slop here only; the tap keeps its own tolerance.
            child: MediaQuery(
              data: MediaQuery.of(context).copyWith(
                gestureSettings: const DeviceGestureSettings(
                  touchSlop: _dragSlop / 2,
                ),
              ),
              child: GestureDetector(
                dragStartBehavior: DragStartBehavior.down,
                onTapDown: (_) => _dismissKeyboard(),
                onTapUp: (d) => _onTap(g, d.localPosition),
                onPanStart: (d) => _onPanStart(g, d.localPosition),
                onPanUpdate: (d) => _onPanUpdate(g, d.localPosition),
                onPanEnd: (_) => _onPanEnd(g),
                onPanCancel: () => _onPanEnd(g),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  child: CustomPaint(
                    size: size,
                    painter: FieldPainter(
                      play: vm.displayed,
                      horizontal: horizontal,
                      selectedId: vm.selectedId,
                      trails: vm.trails,
                      ghosts: vm.ghosts,
                      draft: _pen ? const [] : _draft,
                      draftStroke: _pen ? _draft : const [],
                      draftColor: vm.color,
                      draftKind: switch (vm.tool) {
                        EditorTool.cut => ArrowKind.cut,
                        EditorTool.throw_ => ArrowKind.throw_,
                        _ => null,
                      },
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
