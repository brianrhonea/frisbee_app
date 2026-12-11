import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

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

/// One photo of a [PhotoGallery]: read aloud as [label], and shown from an
/// [ImageProvider] or from bytes that [load] fetches (null when it fails).
class GalleryPhoto {
  const GalleryPhoto.provider({required this.label, required this.provider})
    : load = null;

  const GalleryPhoto.loader({required this.label, required this.load})
    : provider = null;

  final String label;
  final ImageProvider? provider;
  final Future<Uint8List?> Function()? load;
}

/// Opens [PhotoGallery] over the current page, at [initialIndex].
/// Closing returns to the page (and the tile that opened it).
Future<void> showPhotoGallery(
  BuildContext context, {
  required List<GalleryPhoto> photos,
  int initialIndex = 0,
}) => Navigator.of(context, rootNavigator: true).push<void>(
  PageRouteBuilder<void>(
    opaque: false,
    barrierDismissible: false,
    transitionDuration: AppMotion.of(context, AppMotion.base),
    reverseTransitionDuration: AppMotion.of(context, AppMotion.base),
    pageBuilder: (_, _, _) =>
        PhotoGallery(photos: photos, initialIndex: initialIndex),
    transitionsBuilder: (_, animation, _, child) =>
        FadeTransition(opacity: animation, child: child),
  ),
);

/// Several photos full screen (a post's photos): swipe between them, pinch
/// to zoom, "n / N" on top, labelled previous / next and close buttons
/// (48 dp), swipe down or close to leave. Left / right arrow keys and Escape
/// work too.
///
/// Website counterpart: `PhotoViewer.tsx` in multi-photo mode.
class PhotoGallery extends StatefulWidget {
  const PhotoGallery({super.key, required this.photos, this.initialIndex = 0});

  final List<GalleryPhoto> photos;
  final int initialIndex;

  @override
  State<PhotoGallery> createState() => _PhotoGalleryState();
}

class _PhotoGalleryState extends State<PhotoGallery> {
  late final PageController _pages;
  late int _index = widget.initialIndex.clamp(0, widget.photos.length - 1);
  bool _zoomed = false;
  double _drag = 0;

  @override
  void initState() {
    super.initState();
    _pages = PageController(initialPage: _index);
  }

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  int get _count => widget.photos.length;

  void _go(int to) {
    if (to < 0 || to >= _count) return;
    _pages.animateToPage(
      to,
      duration: AppMotion.of(context, AppMotion.base),
      curve: AppMotion.easing,
    );
  }

  void _close() => Navigator.of(context).maybePop();

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final fade = (1 - _drag / 400).clamp(0.3, 1.0);
    final multi = _count > 1;
    ButtonStyle style() => IconButton.styleFrom(
      backgroundColor: c.media2,
      foregroundColor: c.onMedia,
      disabledBackgroundColor: c.media2.withValues(alpha: 0.5),
      disabledForegroundColor: c.onMediaMuted,
      fixedSize: const Size(48, 48),
    );
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.arrowLeft): () =>
            _go(_index - 1),
        const SingleActivator(LogicalKeyboardKey.arrowRight): () =>
            _go(_index + 1),
        const SingleActivator(LogicalKeyboardKey.escape): _close,
      },
      child: Focus(
        autofocus: true,
        child: Semantics(
          scopesRoute: true,
          namesRoute: true,
          label: 'Photo viewer',
          explicitChildNodes: true,
          child: Scaffold(
            backgroundColor: c.media.withValues(alpha: 0.96 * fade),
            body: Stack(
              fit: StackFit.expand,
              children: [
                Transform.translate(
                  offset: Offset(0, _drag),
                  child: PageView.builder(
                    controller: _pages,
                    itemCount: _count,
                    physics: _zoomed
                        ? const NeverScrollableScrollPhysics()
                        : const PageScrollPhysics(),
                    onPageChanged: (i) => setState(() {
                      _index = i;
                      _zoomed = false;
                      _drag = 0;
                    }),
                    itemBuilder: (context, i) => _GalleryPage(
                      photo: widget.photos[i],
                      onZoomed: (z) {
                        if (i == _index && z != _zoomed) {
                          setState(() => _zoomed = z);
                        }
                      },
                      onDrag: (d) {
                        if (i == _index) setState(() => _drag = d);
                      },
                      onDismiss: _close,
                    ),
                  ),
                ),
                SafeArea(
                  child: Align(
                    alignment: Alignment.topCenter,
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpace.sm),
                      child: SizedBox(
                        height: 48,
                        child: Row(
                          children: [
                            IconButton(
                              tooltip: 'Close',
                              style: style(),
                              icon: const Icon(Icons.close),
                              onPressed: _close,
                            ),
                            if (multi) ...[
                              Expanded(
                                child: Center(
                                  child: Semantics(
                                    liveRegion: true,
                                    label: 'Photo ${_index + 1} of $_count',
                                    excludeSemantics: true,
                                    child: Text(
                                      '${_index + 1} / $_count',
                                      style: AppText.label.copyWith(
                                        color: c.onMedia,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 48),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                if (multi)
                  SafeArea(
                    child: Align(
                      alignment: Alignment.bottomCenter,
                      child: Padding(
                        padding: const EdgeInsets.all(AppSpace.lg),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            IconButton(
                              tooltip: 'Previous photo',
                              style: style(),
                              icon: const Icon(Icons.chevron_left),
                              onPressed: _index > 0
                                  ? () => _go(_index - 1)
                                  : null,
                            ),
                            IconButton(
                              tooltip: 'Next photo',
                              style: style(),
                              icon: const Icon(Icons.chevron_right),
                              onPressed: _index < _count - 1
                                  ? () => _go(_index + 1)
                                  : null,
                            ),
                          ],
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

/// One zoomable page of the gallery; reports zoom and the swipe-down drag.
class _GalleryPage extends StatefulWidget {
  const _GalleryPage({
    required this.photo,
    required this.onZoomed,
    required this.onDrag,
    required this.onDismiss,
  });

  final GalleryPhoto photo;
  final ValueChanged<bool> onZoomed;
  final ValueChanged<double> onDrag;
  final VoidCallback onDismiss;

  @override
  State<_GalleryPage> createState() => _GalleryPageState();
}

class _GalleryPageState extends State<_GalleryPage>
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
  Future<Uint8List?>? _bytes;

  static const _dismissDistance = 110.0;

  @override
  void initState() {
    super.initState();
    _bytes = widget.photo.load?.call();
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
    if (zoomed != _zoomed) {
      _zoomed = zoomed;
      widget.onZoomed(zoomed);
    }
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

  void _onUpdate(ScaleUpdateDetails d) {
    if (_zoomed || d.pointerCount != 1) return;
    _drag = (_drag + d.focalPointDelta.dy).clamp(0.0, 600.0);
    widget.onDrag(_drag);
  }

  void _onEnd(ScaleEndDetails d) {
    if (_zoomed) return;
    if (_drag > _dismissDistance || d.velocity.pixelsPerSecond.dy > 900) {
      widget.onDismiss();
    } else {
      _drag = 0;
      widget.onDrag(0);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final photo = widget.photo;
    Widget failed() => Center(
      child: Text(
        "This photo couldn't load.",
        style: AppText.body.copyWith(color: c.onMedia),
      ),
    );
    Widget image(ImageProvider p) => Image(
      image: p,
      fit: BoxFit.contain,
      gaplessPlayback: true,
      excludeFromSemantics: true,
      errorBuilder: (_, _, _) => failed(),
    );
    final Widget content = photo.provider != null
        ? image(photo.provider!)
        : FutureBuilder<Uint8List?>(
            future: _bytes,
            builder: (context, snap) =>
                snap.connectionState != ConnectionState.done
                ? Center(child: CircularProgressIndicator(color: c.onMedia))
                : switch (snap.data) {
                    final bytes? => image(MemoryImage(bytes)),
                    null => failed(),
                  },
          );
    return Semantics(
      label: photo.label,
      image: true,
      child: GestureDetector(
        onDoubleTapDown: (d) => _doubleTapAt = d.localPosition,
        onDoubleTap: _toggleZoom,
        child: InteractiveViewer(
          transformationController: _controller,
          maxScale: PhotoViewer.maxScale,
          minScale: 1,
          panEnabled: _zoomed,
          onInteractionUpdate: _onUpdate,
          onInteractionEnd: _onEnd,
          child: SizedBox.expand(child: content),
        ),
      ),
    );
  }
}
