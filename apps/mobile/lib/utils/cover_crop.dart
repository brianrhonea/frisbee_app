import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// Every cover photo is saved as exactly this size (3:1).
const coverOutputWidth = 1500;
const coverOutputHeight = 500;

/// The longest side a picked photo is shrunk to before it's cropped, so a
/// huge photo can't run the phone out of memory while it's cropped.
const coverSourceMaxSide = 3000;

/// A picked photo made ready to crop: upright (EXIF orientation applied)
/// and no larger than [coverSourceMaxSide], re-encoded as JPEG. Crop
/// rectangles are in the pixels of [bytes].
class PreparedCover {
  const PreparedCover({
    required this.bytes,
    required this.width,
    required this.height,
  });

  final Uint8List bytes;
  final int width;
  final int height;
}

/// Turns a picked photo upright and shrinks it to at most
/// [coverSourceMaxSide]. Null when [bytes] isn't a photo we can read.
///
/// Pure and synchronous: run it with `compute` to keep it off the UI
/// isolate.
PreparedCover? prepareCoverSource(Uint8List bytes) {
  final decoded = img.decodeImage(bytes);
  if (decoded == null || decoded.width == 0 || decoded.height == 0) {
    return null;
  }
  // Re-encoding drops the EXIF orientation, so apply it now.
  var image = img.bakeOrientation(decoded);
  final longest = math.max(image.width, image.height);
  if (longest > coverSourceMaxSide) {
    image = image.width >= image.height
        ? img.copyResize(
            image,
            width: coverSourceMaxSide,
            interpolation: img.Interpolation.average,
          )
        : img.copyResize(
            image,
            height: coverSourceMaxSide,
            interpolation: img.Interpolation.average,
          );
  }
  return PreparedCover(
    bytes: Uint8List.fromList(img.encodeJpg(image, quality: 92)),
    width: image.width,
    height: image.height,
  );
}

/// What to cut out of a [PreparedCover]: a rectangle in its pixels.
class CoverCropRequest {
  const CoverCropRequest({
    required this.bytes,
    required this.left,
    required this.top,
    required this.width,
    required this.height,
  });

  final Uint8List bytes;
  final double left;
  final double top;
  final double width;
  final double height;
}

/// Crops the rectangle and scales it to exactly
/// [coverOutputWidth] x [coverOutputHeight], as a JPEG (quality 85).
/// Photos smaller than that are scaled up. Throws [FormatException] if the
/// bytes can't be read.
///
/// Pure and synchronous: run it with `compute`.
Uint8List renderCover(CoverCropRequest r) {
  final decoded = img.decodeImage(r.bytes);
  if (decoded == null) throw const FormatException('Unreadable photo');
  final x = r.left.round().clamp(0, decoded.width - 1);
  final y = r.top.round().clamp(0, decoded.height - 1);
  final w = r.width.round().clamp(1, decoded.width - x);
  final h = r.height.round().clamp(1, decoded.height - y);
  final cropped = img.copyCrop(decoded, x: x, y: y, width: w, height: h);
  final out = img.copyResize(
    cropped,
    width: coverOutputWidth,
    height: coverOutputHeight,
    interpolation: w > coverOutputWidth
        ? img.Interpolation.average
        : img.Interpolation.cubic,
  );
  return Uint8List.fromList(img.encodeJpg(out, quality: 85));
}

/// Whether a crop [cropWidthPx] source pixels wide would be stretched to
/// fill the cover (and so look soft).
bool coverIsSmall(double cropWidthPx) => cropWidthPx < coverOutputWidth;
