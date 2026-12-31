import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../themes/theme.dart';
import 'cover_crop_viewmodel.dart';

/// The width:height of a desktop cover strip (about 1000-1300 x 220).
const desktopStripRatio = 5.5;

/// Opens the full-screen cover crop for [photo] and returns the cropped
/// 1500x500 JPEG, or null if the user cancelled.
Future<Uint8List?> showCoverCrop(
  BuildContext context,
  Uint8List photo, {
  CoverCropViewModel? viewModel,
}) => Navigator.of(context, rootNavigator: true).push<Uint8List>(
  MaterialPageRoute(
    fullscreenDialog: true,
    builder: (_) => CoverCropScreen(photo: photo, viewModel: viewModel),
  ),
);

/// Crops a picked photo to a cover (any cover: profile, team, group or
/// community). A fixed 3:1 frame; drag the photo to move it, pinch or use
/// the slider to zoom (the least zoom fills the frame). A shaded band and
/// two guide lines mark what the desktop site trims, since it shows a
/// wider, shorter strip of the cover.
///
/// Pops the cropped JPEG bytes on Apply, or null on Cancel.
///
/// Website counterpart: the cover cropper (apps/web).
class CoverCropScreen extends StatefulWidget {
  const CoverCropScreen({super.key, required this.photo, this.viewModel});

  final Uint8List photo;

  /// Tests pass one with their own (synchronous) decoder.
  final CoverCropViewModel? viewModel;

  @override
  State<CoverCropScreen> createState() => _CoverCropScreenState();
}

class _CoverCropScreenState extends State<CoverCropScreen> {
  late final CoverCropViewModel _vm =
      widget.viewModel ?? CoverCropViewModel(picked: widget.photo);
  double _startZoom = 1;
  Offset _lastFocal = Offset.zero;
  double _frameWidth = 1;

  @override
  void dispose() {
    _vm.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    final out = await _vm.apply();
    if (out != null && mounted) Navigator.pop(context, out);
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Scaffold(
      backgroundColor: c.media,
      body: SafeArea(
        child: ListenableBuilder(
          listenable: _vm,
          builder: (context, _) {
            final ready = _vm.status == CoverCropStatus.ready;
            return Column(
              children: [
                _TopBar(
                  canApply: ready && !_vm.applying,
                  applying: _vm.applying,
                  onApply: _apply,
                ),
                Expanded(
                  child: switch (_vm.status) {
                    CoverCropStatus.preparing => Center(
                      child: Semantics(
                        label: 'Preparing photo',
                        child: CircularProgressIndicator(color: c.onMedia),
                      ),
                    ),
                    CoverCropStatus.failed => Center(
                      child: Padding(
                        padding: const EdgeInsets.all(AppSpace.xl),
                        child: Text(
                          "We can't open this photo. Choose a JPEG or PNG "
                          'instead.',
                          textAlign: TextAlign.center,
                          style: AppText.body.copyWith(color: c.onMedia),
                        ),
                      ),
                    ),
                    CoverCropStatus.ready => _editor(context),
                  },
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _editor(BuildContext context) {
    final c = AppColors.of(context);
    final photo = _vm.photo!;
    return Column(
      children: [
        Expanded(
          child: LayoutBuilder(
            builder: (context, box) {
              final frameW = (box.maxWidth - 2 * AppSpace.lg).clamp(
                1.0,
                double.infinity,
              );
              _frameWidth = frameW;
              final frameH = frameW / 3;
              final frame = Rect.fromLTWH(
                AppSpace.lg,
                (box.maxHeight - frameH) / 2,
                frameW,
                frameH,
              );
              final rect = _vm.cropRect;
              final s = frameW / rect.width;
              return Semantics(
                label:
                    'Cover crop area. Drag to move the photo, pinch or use '
                    'the zoom slider to zoom.',
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onScaleStart: (d) {
                    _startZoom = _vm.zoom;
                    _lastFocal = d.focalPoint;
                  },
                  onScaleUpdate: (d) {
                    final delta = d.focalPoint - _lastFocal;
                    _lastFocal = d.focalPoint;
                    if (d.pointerCount > 1) _vm.setZoom(_startZoom * d.scale);
                    _vm.pan(delta.dx, delta.dy, _frameWidth);
                  },
                  child: ClipRect(
                    child: Stack(
                      children: [
                        Positioned(
                          left: frame.left - rect.left * s,
                          top: frame.top - rect.top * s,
                          width: photo.width * s,
                          height: photo.height * s,
                          child: ExcludeSemantics(
                            child: Image.memory(
                              photo.bytes,
                              fit: BoxFit.fill,
                              filterQuality: FilterQuality.medium,
                              gaplessPlayback: true,
                            ),
                          ),
                        ),
                        Positioned.fill(
                          child: ExcludeSemantics(
                            child: CustomPaint(
                              painter: _FramePainter(
                                frame: frame,
                                scrim: c.media.withValues(alpha: 0.65),
                                trim: c.media.withValues(alpha: 0.5),
                                line: c.onMedia,
                              ),
                            ),
                          ),
                        ),
                        Positioned(
                          left: frame.left,
                          width: frame.width,
                          top:
                              frame.center.dy -
                              frame.width / desktopStripRatio / 2 -
                              2,
                          child: ExcludeSemantics(
                            child: Align(
                              alignment: Alignment.bottomCenter,
                              // Sits just inside the strip's top guide.
                              child: Transform.translate(
                                offset: const Offset(0, 2),
                                child: _StripLabel(color: c),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
          child: Row(
            children: [
              Icon(Icons.photo_size_select_small, color: c.onMediaMuted),
              Expanded(
                child: Slider(
                  value: _vm.zoom,
                  min: 1,
                  max: CoverCropViewModel.maxZoom,
                  label: 'Zoom',
                  semanticFormatterCallback: (v) =>
                      'Zoom ${(v * 100).round()} percent',
                  onChanged: _vm.setZoom,
                ),
              ),
              Icon(Icons.photo_size_select_large, color: c.onMediaMuted),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpace.lg,
            0,
            AppSpace.lg,
            AppSpace.lg,
          ),
          child: Column(
            children: [
              if (_vm.error != null)
                Text(
                  "Couldn't crop this photo. Try again.",
                  style: AppText.secondary.copyWith(color: c.onMedia),
                  textAlign: TextAlign.center,
                ),
              if (_vm.isSmall)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpace.md,
                    vertical: AppSpace.sm,
                  ),
                  decoration: BoxDecoration(
                    color: c.highlightSoft,
                    borderRadius: BorderRadius.circular(AppRadius.control),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.warning_amber_rounded,
                        size: 18,
                        color: c.highlightInk,
                      ),
                      const SizedBox(width: AppSpace.sm),
                      Flexible(
                        child: Text(
                          'This photo is small and may look blurry.',
                          style: AppText.secondary.copyWith(
                            color: c.highlightInk,
                          ),
                        ),
                      ),
                    ],
                  ),
                )
              else
                Text(
                  'Shaded areas are trimmed on wide screens.',
                  style: AppText.caption.copyWith(color: c.onMediaMuted),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.canApply,
    required this.applying,
    required this.onApply,
  });

  final bool canApply;
  final bool applying;
  final VoidCallback onApply;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpace.sm,
        vertical: AppSpace.xs,
      ),
      child: Row(
        children: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(64, 44),
              foregroundColor: c.onMedia,
            ),
            onPressed: applying ? null : () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          Expanded(
            child: Semantics(
              header: true,
              child: Text(
                'Adjust cover',
                textAlign: TextAlign.center,
                style: AppText.bodyStrong.copyWith(color: c.onMedia),
              ),
            ),
          ),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(72, 44)),
            onPressed: canApply ? onApply : null,
            child: applying
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Apply'),
          ),
        ],
      ),
    );
  }
}

class _StripLabel extends StatelessWidget {
  const _StripLabel({required this.color});

  final AppColors color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(
      color: color.media.withValues(alpha: 0.7),
      borderRadius: BorderRadius.circular(AppRadius.pill),
    ),
    child: Text(
      'Desktop shows this strip',
      style: AppText.caption.copyWith(color: color.onMedia),
    ),
  );
}

/// Dims everything outside the frame, draws the frame, shades the parts of
/// the frame a desktop trims and marks the centred 5.5:1 strip it shows.
class _FramePainter extends CustomPainter {
  const _FramePainter({
    required this.frame,
    required this.scrim,
    required this.trim,
    required this.line,
  });

  final Rect frame;
  final Color scrim;
  final Color trim;
  final Color line;

  @override
  void paint(Canvas canvas, Size size) {
    final outside = Path()
      ..addRect(Offset.zero & size)
      ..addRect(frame)
      ..fillType = PathFillType.evenOdd;
    canvas.drawPath(outside, Paint()..color = scrim);

    final stripH = frame.width / desktopStripRatio;
    final top = frame.center.dy - stripH / 2;
    final bottom = frame.center.dy + stripH / 2;
    final shade = Paint()..color = trim;
    canvas.drawRect(
      Rect.fromLTRB(frame.left, frame.top, frame.right, top),
      shade,
    );
    canvas.drawRect(
      Rect.fromLTRB(frame.left, bottom, frame.right, frame.bottom),
      shade,
    );
    final guide = Paint()
      ..color = line
      ..strokeWidth = 1.5;
    // Dashed guide lines at the strip's edges.
    for (final y in [top, bottom]) {
      for (var x = frame.left; x < frame.right; x += 12) {
        canvas.drawLine(
          Offset(x, y),
          Offset((x + 7).clamp(frame.left, frame.right), y),
          guide,
        );
      }
    }
    canvas.drawRect(
      frame,
      Paint()
        ..color = line
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );
  }

  @override
  bool shouldRepaint(_FramePainter old) =>
      old.frame != frame ||
      old.scrim != scrim ||
      old.trim != trim ||
      old.line != line;
}
