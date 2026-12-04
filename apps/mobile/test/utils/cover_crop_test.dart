import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/utils/cover_crop.dart';
import 'package:image/image.dart' as img;

/// A [w] x [h] JPEG: left half red, right half blue.
Uint8List _jpeg(int w, int h, {int? orientation}) {
  final image = img.Image(width: w, height: h);
  for (final p in image) {
    p
      ..r = p.x < w / 2 ? 255 : 0
      ..g = 0
      ..b = p.x < w / 2 ? 0 : 255;
  }
  if (orientation != null) image.exif.imageIfd.orientation = orientation;
  return Uint8List.fromList(img.encodeJpg(image, quality: 95));
}

void main() {
  group('prepareCoverSource', () {
    test('keeps a normal photo as it is', () {
      final p = prepareCoverSource(_jpeg(800, 400))!;
      expect((p.width, p.height), (800, 400));
      final decoded = img.decodeJpg(p.bytes)!;
      expect((decoded.width, decoded.height), (800, 400));
    });

    test('shrinks a huge photo so it cannot run out of memory', () {
      final p = prepareCoverSource(_jpeg(4000, 1000))!;
      expect(p.width, coverSourceMaxSide);
      expect(p.height, 750);
      final tall = prepareCoverSource(_jpeg(1000, 4000))!;
      expect(tall.height, coverSourceMaxSide);
      expect(tall.width, 750);
    });

    test('applies EXIF orientation, so a sideways photo is upright', () {
      // Orientation 6: rotate 90 degrees clockwise to display.
      final p = prepareCoverSource(_jpeg(400, 200, orientation: 6))!;
      expect((p.width, p.height), (200, 400));
    });

    test('returns null for bytes that are not a photo', () {
      expect(prepareCoverSource(Uint8List(32)), isNull);
      expect(prepareCoverSource(Uint8List(0)), isNull);
    });
  });

  group('renderCover', () {
    test('is exactly 1500x500 and a JPEG', () {
      final p = prepareCoverSource(_jpeg(3000, 1500))!;
      final out = renderCover(
        CoverCropRequest(
          bytes: p.bytes,
          left: 0,
          top: 250,
          width: 3000,
          height: 1000,
        ),
      );
      // JPEG signature.
      expect(out.sublist(0, 2), [0xFF, 0xD8]);
      final decoded = img.decodeJpg(out)!;
      expect(decoded.width, coverOutputWidth);
      expect(decoded.height, coverOutputHeight);
    });

    test('upscales a small photo to 1500x500', () {
      final p = prepareCoverSource(_jpeg(300, 100))!;
      final out = renderCover(
        CoverCropRequest(
          bytes: p.bytes,
          left: 0,
          top: 0,
          width: 300,
          height: 100,
        ),
      );
      final decoded = img.decodeJpg(out)!;
      expect((decoded.width, decoded.height), (1500, 500));
    });

    test('crops the rectangle asked for', () {
      final p = prepareCoverSource(_jpeg(1200, 600))!;
      // The left (red) quarter only.
      final left = img.decodeJpg(
        renderCover(
          CoverCropRequest(
            bytes: p.bytes,
            left: 0,
            top: 0,
            width: 450,
            height: 150,
          ),
        ),
      )!;
      final px = left.getPixel(750, 250);
      expect(px.r, greaterThan(200));
      expect(px.b, lessThan(60));
      // The right (blue) part only.
      final right = img.decodeJpg(
        renderCover(
          CoverCropRequest(
            bytes: p.bytes,
            left: 750,
            top: 0,
            width: 450,
            height: 150,
          ),
        ),
      )!;
      final q = right.getPixel(750, 250);
      expect(q.b, greaterThan(200));
      expect(q.r, lessThan(60));
    });

    test('a rectangle past the edge is clamped, not an error', () {
      final p = prepareCoverSource(_jpeg(900, 300))!;
      final out = renderCover(
        CoverCropRequest(
          bytes: p.bytes,
          left: 800,
          top: 250,
          width: 900,
          height: 300,
        ),
      );
      final decoded = img.decodeJpg(out)!;
      expect((decoded.width, decoded.height), (1500, 500));
    });

    test('throws a FormatException for unreadable bytes', () {
      expect(
        () => renderCover(
          CoverCropRequest(
            bytes: Uint8List(10),
            left: 0,
            top: 0,
            width: 3,
            height: 1,
          ),
        ),
        throwsFormatException,
      );
    });
  });

  test('a crop narrower than 1500 source pixels is small', () {
    expect(coverIsSmall(1499), isTrue);
    expect(coverIsSmall(1500), isFalse);
    expect(coverIsSmall(3000), isFalse);
  });
}
