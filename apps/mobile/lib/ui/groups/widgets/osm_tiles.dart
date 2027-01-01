import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:http/http.dart' as http;

import '../../../data/services/map_tile_cache.dart';
import '../../core/themes/theme.dart';

/// OpenStreetMap tiles. Their tile policy asks apps to identify themselves,
/// which flutter_map does with [_packageName] in the User-Agent.
const _tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const _packageName = 'app.hylite';

/// The deepest zoom the tile server draws; sharp tiles stay within it.
const osmMaxZoom = 19;

/// Widget tests have no network; they turn tiles off so maps render
/// without trying to download them.
@visibleForTesting
bool debugDisableMapTiles = false;

/// Draws the tiles from here instead of the network, for tests.
@visibleForTesting
TileProvider? debugTileProvider;

/// Fetches tiles, keeping them in [MapTileCache]. A tile that fails is left
/// blank and never thrown: the error would carry its address, which shows
/// where someone is, into a crash report.
NetworkTileProvider osmTileProvider({
  http.Client? httpClient,
  MapCachingProvider? cache,
}) => NetworkTileProvider(
  httpClient: httpClient,
  silenceExceptions: true,
  cachingProvider: cache ?? MapTileCache.instance,
);

/// The map's tiles, or nothing when [debugDisableMapTiles].
List<Widget> osmTileLayers() => [if (!debugDisableMapTiles) const OsmTiles()];

/// A 4x5 colour matrix, as [ColorFilter.matrix] takes it (offsets 0-255).
typedef ColorMatrix = List<double>;

ColorMatrix _linear(List<double> rgb, [double offset = 0]) => [
  rgb[0], rgb[1], rgb[2], 0, offset, //
  rgb[3], rgb[4], rgb[5], 0, offset, //
  rgb[6], rgb[7], rgb[8], 0, offset, //
  0, 0, 0, 1, 0,
];

/// The CSS `filter` functions, as matrices.
ColorMatrix _invert() => _linear([-1, 0, 0, 0, -1, 0, 0, 0, -1], 255);

ColorMatrix _brightness(double b) => _linear([b, 0, 0, 0, b, 0, 0, 0, b]);

ColorMatrix _contrast(double k) =>
    _linear([k, 0, 0, 0, k, 0, 0, 0, k], (0.5 - 0.5 * k) * 255);

ColorMatrix _saturate(double s) => _linear([
  0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, //
  0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, //
  0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
]);

ColorMatrix _hueRotate(double degrees) {
  final c = math.cos(degrees * math.pi / 180);
  final s = math.sin(degrees * math.pi / 180);
  return _linear([
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.140,
    0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
  ]);
}

/// [first], then [then], as one matrix.
ColorMatrix _then(ColorMatrix first, ColorMatrix then) => [
  for (var row = 0; row < 4; row++)
    for (var col = 0; col < 5; col++)
      (col == 4 ? then[row * 5 + 4] : 0) +
          [
            for (var k = 0; k < 4; k++) then[row * 5 + k] * first[k * 5 + col],
          ].reduce((a, b) => a + b),
];

/// A calmer map: CSS `saturate(.45) brightness(1.04) contrast(.92)`.
final lightMapMatrix = [
  _saturate(0.45),
  _brightness(1.04),
  _contrast(0.92),
].reduce(_then);

/// A dark map: CSS `invert(1) hue-rotate(180deg) saturate(.45)
/// brightness(.82) contrast(.88)`.
final darkMapMatrix = [
  _invert(),
  _hueRotate(180),
  _saturate(0.45),
  _brightness(0.82),
  _contrast(0.88),
].reduce(_then);

/// The tile layer, calmed in light mode and darkened in dark mode, with
/// sharp tiles on dense screens. Only what is in view is asked for.
class OsmTiles extends StatefulWidget {
  const OsmTiles({super.key});

  @override
  State<OsmTiles> createState() => _OsmTilesState();
}

class _OsmTilesState extends State<OsmTiles> {
  /// One for the layer's life; the layer closes it.
  late final TileProvider _tiles = debugTileProvider ?? osmTileProvider();

  @override
  Widget build(BuildContext context) => ColorFiltered(
    colorFilter: ColorFilter.matrix(
      Theme.of(context).brightness == Brightness.dark
          ? darkMapMatrix
          : lightMapMatrix,
    ),
    child: TileLayer(
      urlTemplate: _tileUrl,
      userAgentPackageName: _packageName,
      maxNativeZoom: osmMaxZoom,
      // Dense screens take the next zoom's tiles at half size, from the
      // same server; flutter_map stops one zoom short of [osmMaxZoom].
      retinaMode: RetinaMode.isHighDensity(context),
      // Nothing beyond the view is asked for (OSM's tile rules).
      panBuffer: 0,
      tileProvider: _tiles,
    ),
  );
}

/// The OpenStreetMap credit their licence asks for, in the bottom right
/// corner of a map.
Widget osmAttribution() => const Align(
  alignment: Alignment.bottomRight,
  child: Padding(padding: EdgeInsets.all(AppSpace.xs), child: OsmCredit()),
);

/// "© OpenStreetMap contributors" on its own backing, readable over any
/// tile. Wraps rather than being cut off.
class OsmCredit extends StatelessWidget {
  const OsmCredit({super.key});

  static const text = '© OpenStreetMap contributors';

  static const _padding = EdgeInsets.symmetric(horizontal: 6, vertical: 2);

  static TextStyle _style(Color color) =>
      // Tighter lines: two of them must still clear a route's marks.
      AppText.caption.copyWith(height: 1.2, color: color);

  /// The room the credit takes when it may be [maxWidth] wide.
  static Size sizeIn(BuildContext context, double maxWidth) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: DefaultTextStyle.of(
          context,
        ).style.merge(_style(AppColors.of(context).ink2)),
      ),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout(maxWidth: math.max(0, maxWidth - _padding.horizontal));
    final size = _padding.inflateSize(painter.size);
    painter.dispose();
    return size;
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.card.withValues(alpha: 0.88),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Padding(
        padding: _padding,
        child: Text(text, style: _style(c.ink2)),
      ),
    );
  }
}
