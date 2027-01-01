import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_map/flutter_map.dart';
import 'package:logging/logging.dart';

final _log = Logger('MapTileCache');

/// The map tiles kept on the device: flutter_map's own disk cache (OSM's
/// tile rules ask apps to cache), held to [maxBytes] and cleared when the
/// account changes, since the tiles show where someone has been.
///
/// Every use goes through here, so the cache is never created with
/// flutter_map's 1 GB default, and nothing is read or written while it is
/// being cleared. A cache problem is never thrown: its message would carry
/// a tile's address, and so a place.
class MapTileCache implements MapCachingProvider {
  MapTileCache({this.directory});

  /// The one the app's maps use.
  static final instance = MapTileCache();

  /// Held to this each time the cache is opened.
  static const maxBytes = 100 * 1000 * 1000;

  /// Where to keep the tiles; the platform's cache folder when null.
  final String? directory;

  Future<void>? _clearing;

  BuiltInMapCachingProvider _cache() =>
      BuiltInMapCachingProvider.getOrCreateInstance(
        cacheDirectory: directory,
        maxCacheSize: maxBytes,
      );

  @override
  // Without opening the cache: this is asked at any moment, during a clear
  // too. The app has no web build, the one place there is no disk cache.
  bool get isSupported => true;

  @override
  Future<CachedMapTile?> getTile(String url) async {
    await _clearing;
    try {
      return await _cache().getTile(url);
    } on Object {
      return null;
    }
  }

  @override
  Future<void> putTile({
    required String url,
    required CachedMapTileMetadata metadata,
    Uint8List? bytes,
  }) async {
    await _clearing;
    try {
      await _cache().putTile(url: url, metadata: metadata, bytes: bytes);
    } on Object {
      // Not kept; it is asked for again next time.
    }
  }

  /// Deletes every kept tile. Maps opened afterwards start a new cache.
  Future<void> clear() =>
      _clearing = (_clearing ?? Future<void>.value()).then((_) async {
        try {
          await _cache()
              .destroy(deleteCache: true)
              .timeout(const Duration(seconds: 10));
        } on Object catch (e) {
          _log.warning('Clearing the map tiles failed: ${e.runtimeType}');
        }
      });
}
