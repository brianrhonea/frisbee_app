// The tiles kept on the device, and that a failed tile is nobody's crash.
import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/crash_reporting.dart';
import 'package:frisbee_app/data/services/map_tile_cache.dart';
import 'package:frisbee_app/ui/groups/widgets/osm_tiles.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class Reports implements CrashReporter {
  final all = <Object>[];

  @override
  Future<void> setCollectionEnabled(bool enabled) async {}

  @override
  Future<void> recordFlutterFatalError(FlutterErrorDetails details) async =>
      all.add(details.exception);

  @override
  Future<void> recordError(
    Object error,
    StackTrace stack, {
    bool fatal = true,
  }) async => all.add(error);

  @override
  void crash() {}
}

Future<void> until(bool Function() done) async {
  for (var i = 0; i < 200 && !done(); i++) {
    await Future<void>.delayed(const Duration(milliseconds: 25));
  }
  expect(done(), isTrue);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('kept tiles', () {
    late Directory dir;
    late MapTileCache cache;
    const url = 'https://tile.example/15/6800/12400.png';
    final bytes = Uint8List.fromList(List.generate(64, (i) => i));

    setUp(() {
      dir = Directory.systemTemp.createTempSync('map_tile_cache_test');
      cache = MapTileCache(directory: dir.path);
    });
    tearDown(() async {
      await cache.clear();
      try {
        dir.deleteSync(recursive: true);
      } on FileSystemException {
        // Windows: the cache's writer may still be letting go.
      }
    });

    Future<void> keep() => cache.putTile(
      url: url,
      metadata: CachedMapTileMetadata(
        staleAt: DateTime.timestamp().add(const Duration(days: 1)),
        lastModified: null,
        etag: null,
      ),
      bytes: bytes,
    );

    Directory tiles() => Directory('${dir.path}/fm_cache');
    int kept() => tiles().existsSync()
        ? tiles()
              .listSync()
              .where((f) => !f.path.endsWith('sizeMonitor.bin'))
              .length
        : 0;

    test('are cleared, and caching carries on afterwards', () async {
      await keep();
      await until(() => kept() == 1);
      await until(() => (tiles().listSync().first as File).lengthSync() > 0);
      expect((await cache.getTile(url))?.bytes, bytes);

      await cache.clear();
      expect(kept(), 0);
      expect(await cache.getTile(url), isNull);

      await keep();
      await until(() => kept() == 1);
    });

    test('a read or write asked for during a clear waits for it', () async {
      await keep();
      await until(() => kept() == 1);
      final clearing = cache.clear();
      final read = cache.getTile(url);
      await clearing;
      expect(await read, isNull);
    });

    test('asking whether tiles can be kept opens nothing', () async {
      // flutter_map asks this at any moment, a clear included: opening the
      // cache then would put it in the folder being deleted.
      expect(cache.isSupported, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 300));
      expect(tiles().existsSync(), isFalse);
    });

    test('are held to 100 MB', () async {
      await cache.getTile(url);
      final Object open = BuiltInMapCachingProvider.getOrCreateInstance();
      expect((open as dynamic).maxCacheSize, 100 * 1000 * 1000);
    });
  });

  group('a tile that fails', () {
    final clients = <String, http.Client>{
      'no connection': MockClient(
        (r) => throw http.ClientException('Failed host lookup', r.url),
      ),
      'a socket error': MockClient(
        (r) => throw SocketException('unreachable ${r.url}'),
      ),
      'a server error': MockClient((r) async => http.Response('busy', 503)),
      'a broken image': MockClient((r) async => http.Response('nonsense', 200)),
    };

    for (final MapEntry(key: name, value: client) in clients.entries) {
      test('reaches no crash reporter: $name', () async {
        final reports = Reports();
        final before = FlutterError.onError;
        final platform = PlatformDispatcher.instance;
        final beforePlatform = platform.onError;
        addTearDown(() {
          FlutterError.onError = before;
          platform.onError = beforePlatform;
          CrashReporting.reset();
        });
        await CrashReporting.init(
          () => reports,
          debug: false,
          previousFlutterHandler: (_) {},
          dispatcher: platform,
        );

        final tiles = osmTileProvider(
          httpClient: client,
          cache: const DisabledMapCachingProvider(),
        );
        final layer = TileLayer(
          urlTemplate: 'https://tile.example/{z}/{x}/{y}.png',
          tileProvider: tiles,
        );
        final stream = tiles
            .getImageWithCancelLoadingSupport(
              const TileCoordinates(6800, 12400, 15),
              layer,
              Completer<void>().future,
            )
            .resolve(ImageConfiguration.empty);
        var shown = false;
        // No error listener, as for a tile already scrolled away.
        stream.addListener(ImageStreamListener((_, _) => shown = true));
        await Future<void>.delayed(const Duration(milliseconds: 500));

        expect(reports.all, isEmpty);
        expect(shown, isTrue, reason: 'a blank tile');
      });
    }
  });
}
