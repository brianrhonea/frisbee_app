import 'dart:math' as math;
import 'dart:ui' show Rect;

import 'package:flutter/foundation.dart';

import '../../../utils/cover_crop.dart';

typedef PrepareCover = Future<PreparedCover?> Function(Uint8List bytes);
typedef RenderCover = Future<Uint8List> Function(CoverCropRequest request);

Future<PreparedCover?> _defaultPrepare(Uint8List bytes) =>
    compute(prepareCoverSource, bytes);

Future<Uint8List> _defaultRender(CoverCropRequest r) => compute(renderCover, r);

enum CoverCropStatus { preparing, ready, failed }

/// The state of the cover crop screen: the picked photo made ready, where
/// the fixed 3:1 frame sits on it and how far it is zoomed, and the final
/// render. Decoding and cropping run off the UI isolate (`compute`); tests
/// pass their own [prepare] and [render].
class CoverCropViewModel extends ChangeNotifier {
  CoverCropViewModel({
    required Uint8List picked,
    PrepareCover prepare = _defaultPrepare,
    RenderCover render = _defaultRender,
  }) : _picked = picked,
       _prepare = prepare,
       _render = render {
    _load();
  }

  /// The most the photo can be zoomed in.
  static const maxZoom = 4.0;

  final Uint8List _picked;
  final PrepareCover _prepare;
  final RenderCover _render;
  bool _disposed = false;

  CoverCropStatus _status = CoverCropStatus.preparing;
  CoverCropStatus get status => _status;

  PreparedCover? _photo;

  /// The photo being cropped, once [status] is ready.
  PreparedCover? get photo => _photo;

  double _zoom = 1;

  /// 1 fills the frame; up to [maxZoom].
  double get zoom => _zoom;

  // The point of the photo (in its pixels) under the frame's centre.
  double _cx = 0;
  double _cy = 0;

  bool _applying = false;
  bool get applying => _applying;

  Object? _error;

  /// Why the last Apply failed, if it did.
  Object? get error => _error;

  Future<void> _load() async {
    PreparedCover? p;
    try {
      p = await _prepare(_picked);
    } on Object {
      p = null;
    }
    if (_disposed) return;
    if (p == null) {
      _status = CoverCropStatus.failed;
    } else {
      _photo = p;
      _cx = p.width / 2;
      _cy = p.height / 2;
      _status = CoverCropStatus.ready;
    }
    notifyListeners();
  }

  /// Width of the 3:1 region that fills the photo (at zoom 1).
  double get _baseWidth {
    final p = _photo!;
    return math.min(p.width.toDouble(), p.height * 3.0);
  }

  /// The part of the photo inside the frame, in its pixels.
  Rect get cropRect {
    final p = _photo!;
    final w = _baseWidth / _zoom;
    final h = w / 3;
    final left = (_cx - w / 2).clamp(0.0, p.width - w);
    final top = (_cy - h / 2).clamp(0.0, p.height - h);
    return Rect.fromLTWH(left, top, w, h);
  }

  /// Whether the cover would be stretched past the photo's own pixels.
  bool get isSmall => _photo != null && coverIsSmall(cropRect.width);

  void _clampCentre() {
    final r = cropRect;
    _cx = r.center.dx;
    _cy = r.center.dy;
  }

  /// Zooms about the frame's centre; [value] is clamped to 1..[maxZoom].
  void setZoom(double value) {
    if (_photo == null) return;
    _zoom = value.clamp(1.0, maxZoom);
    _clampCentre();
    notifyListeners();
  }

  /// Drags the photo by ([dx], [dy]) screen pixels in a frame [frameWidth]
  /// wide: the photo follows the finger.
  void pan(double dx, double dy, double frameWidth) {
    if (_photo == null || frameWidth <= 0) return;
    final k = cropRect.width / frameWidth;
    _cx -= dx * k;
    _cy -= dy * k;
    _clampCentre();
    notifyListeners();
  }

  /// Crops and encodes the cover; null (with [error] set) if it fails.
  Future<Uint8List?> apply() async {
    if (_photo == null || _applying) return null;
    _applying = true;
    _error = null;
    notifyListeners();
    final r = cropRect;
    try {
      final out = await _render(
        CoverCropRequest(
          bytes: _photo!.bytes,
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        ),
      );
      return out;
    } on Object catch (e) {
      _error = e;
      return null;
    } finally {
      _applying = false;
      if (!_disposed) notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
