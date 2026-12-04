import 'package:flutter/material.dart';

import '../themes/theme.dart';

/// Opens [PhotoViewer] over the current page with a fade (and a Hero from
/// the photo tagged [heroTag], if any).
Future<void> showPhotoViewer(
  BuildContext context, {
  required String url,
  required String label,
  Object? heroTag,
}) => Navigator.of(context, rootNavigator: true).push<void>(
  PageRouteBuilder<void>(
    opaque: false,
    barrierDismissible: false,
    transitionDuration: AppMotion.of(context, AppMotion.base),
    reverseTransitionDuration: AppMotion.of(context, AppMotion.base),
    pageBuilder: (_, _, _) =>
        PhotoViewer(url: url, label: label, heroTag: heroTag),
    transitionsBuilder: (_, animation, _, child) =>
        FadeTransition(opacity: animation, child: child),
  ),
);

/// A full-screen photo, like Instagram's: a dark backdrop, the photo large,
/// pinch to zoom (up to 4x) and drag to pan, double-tap to zoom in and out,
/// and swipe down or the close button to leave.
///
/// Read aloud as [label] (e.g. "Profile photo of Ana Rivera").
///
/// Website counterpart: the profile photo viewer (apps/web).
class PhotoViewer extends StatefulWidget {
  const PhotoViewer({
    super.key,
    required this.url,
    required this.label,
    this.heroTag,
  });

  final String url;
  final String label;
  final Object? heroTag;

  /// The most the photo zooms in.
  static const maxScale = 4.0;

  /// Scale a double-tap zooms to.
  static const doubleTapScale = 2.5;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer>
    with SingleTickerProviderStateMixin {
  final _controller = TransformationController();
  late final AnimationController _anim = AnimationController(
    vsync: this,
    duration: AppMotion.base,
  );
  Animation<Matrix4>? _zoomAnim;
  Offset _doubleTapAt = Offset.zero;
  double _drag = 0;
  bool _zoomed = false;

  static const _dismissDistance = 110.0;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onTransform);
    _anim.addListener(() {
      if (_zoomAnim case final a?) _controller.value = a.value;
    });
  }

  @override
  void dispose() {
    _controller.removeListener(_onTransform);
    _controller.dispose();
    _anim.dispose();
    super.dispose();
  }

  void _onTransform() {
    final zoomed = _controller.value.getMaxScaleOnAxis() > 1.01;
    if (zoomed != _zoomed) setState(() => _zoomed = zoomed);
  }

  void _toggleZoom() {
    final end = _zoomed
        ? Matrix4.identity()
        : (Matrix4.identity()
            ..translateByDouble(
              -_doubleTapAt.dx * (PhotoViewer.doubleTapScale - 1),
              -_doubleTapAt.dy * (PhotoViewer.doubleTapScale - 1),
              0,
              1,
            )
            ..scaleByDouble(
              PhotoViewer.doubleTapScale,
              PhotoViewer.doubleTapScale,
              1,
              1,
            ));
    _zoomAnim = Matrix4Tween(
      begin: _controller.value,
      end: end,
    ).animate(CurvedAnimation(parent: _anim, curve: AppMotion.easing));
    _anim.forward(from: 0);
  }

  void _onInteractionUpdate(ScaleUpdateDetails d) {
    if (_zoomed || d.pointerCount != 1) return;
    setState(() => _drag = (_drag + d.focalPointDelta.dy).clamp(0.0, 600.0));
  }

  void _onInteractionEnd(ScaleEndDetails d) {
    if (_zoomed) return;
    if (_drag > _dismissDistance || d.velocity.pixelsPerSecond.dy > 900) {
      Navigator.of(context).maybePop();
    } else {
      setState(() => _drag = 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final fade = (1 - _drag / 400).clamp(0.3, 1.0);
    Widget photo = Image.network(
      widget.url,
      fit: BoxFit.contain,
      loadingBuilder: (_, child, progress) => progress == null
          ? child
          : Center(child: CircularProgressIndicator(color: c.onMedia)),
      errorBuilder: (_, _, _) => Center(
        child: Text(
          "This photo couldn't load.",
          style: AppText.body.copyWith(color: c.onMedia),
        ),
      ),
    );
    if (widget.heroTag case final tag?) photo = Hero(tag: tag, child: photo);
    return Scaffold(
      backgroundColor: c.media.withValues(alpha: 0.96 * fade),
      body: Stack(
        fit: StackFit.expand,
        children: [
          Semantics(
            label: widget.label,
            image: true,
            child: GestureDetector(
              onDoubleTapDown: (d) => _doubleTapAt = d.localPosition,
              onDoubleTap: _toggleZoom,
              child: Transform.translate(
                offset: Offset(0, _drag),
                child: InteractiveViewer(
                  transformationController: _controller,
                  maxScale: PhotoViewer.maxScale,
                  minScale: 1,
                  panEnabled: _zoomed,
                  onInteractionUpdate: _onInteractionUpdate,
                  onInteractionEnd: _onInteractionEnd,
                  child: SizedBox.expand(child: photo),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Align(
              alignment: Alignment.topLeft,
              child: Padding(
                padding: const EdgeInsets.all(AppSpace.sm),
                child: IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  style: IconButton.styleFrom(
                    backgroundColor: c.media2,
                    foregroundColor: c.onMedia,
                  ),
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(context).maybePop(),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
