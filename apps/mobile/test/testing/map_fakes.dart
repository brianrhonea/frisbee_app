// A tile "server" for widget tests: one drawn street tile for every
// coordinate, no network.
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';

/// Streets, a park and a lake, in OpenStreetMap's usual colours.
Future<ui.Image> drawTile(WidgetTester tester) async {
  return (await tester.runAsync(() async {
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    void box(double l, double t, double w, double h, int color) => canvas
        .drawRect(Rect.fromLTWH(l, t, w, h), Paint()..color = Color(color));
    box(0, 0, 256, 256, 0xFFF2EFE9);
    box(20, 20, 100, 90, 0xFFCDEBB0);
    box(150, 150, 80, 70, 0xFFAAD3DF);
    for (var i = 0.0; i < 256; i += 64) {
      box(0, i, 256, 6, 0xFFFFFFFF);
      box(i, 0, 6, 256, 0xFFFFFFFF);
    }
    box(0, 128, 256, 10, 0xFFF7FABF);
    return recorder.endRecording().toImage(256, 256);
  }))!;
}

class FakeTiles extends TileProvider {
  FakeTiles(this.image);

  /// Null is a server that can't be reached.
  final ui.Image? image;

  /// The zoom of every tile asked for.
  final asked = <int>[];

  @override
  ImageProvider getImage(TileCoordinates coordinates, TileLayer options) {
    asked.add(coordinates.z);
    return _TileImage(image);
  }
}

class _TileImage extends ImageProvider<_TileImage> {
  _TileImage(this.image);

  final ui.Image? image;

  @override
  Future<_TileImage> obtainKey(ImageConfiguration configuration) =>
      SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(_TileImage key, ImageDecoderCallback decode) =>
      OneFrameImageStreamCompleter(
        image == null
            ? Future.error(Exception('offline'))
            : Future.value(ImageInfo(image: image!.clone())),
      );
}
