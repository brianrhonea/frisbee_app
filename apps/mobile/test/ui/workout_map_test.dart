// The full-screen recording map and the route maps in posts.
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/workout_recorder/workout_recorder.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/workout_route.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/groups/widgets/group_map.dart';
import 'package:frisbee_app/ui/workouts/view_models/record_workout_viewmodel.dart';
import 'package:frisbee_app/ui/workouts/widgets/record_workout_screen.dart';
import 'package:frisbee_app/ui/workouts/widgets/route_map_layers.dart';
import 'package:frisbee_app/ui/workouts/widgets/route_widgets.dart';
import 'package:latlong2/latlong.dart';

import '../data/workout_recorder_test.dart' show FakeLocationService;
import '../testing/map_fakes.dart';
import '../ui_harness/harness.dart';

const _metre = 1 / 111195;

/// [n] points round a loop about [metres] long.
List<(double, double)> loop(int n, {double metres = 3600}) {
  final r = metres / (2 * math.pi);
  return [
    for (var i = 0; i < n; i++)
      (
        39.70 + r * _metre * math.sin(i / n * 2 * math.pi * 0.85),
        -104.97 + r * _metre * 1.3 * math.cos(i / n * 2 * math.pi * 0.85),
      ),
  ];
}

class _Run {
  _Run(this.location, this.recorder, this.viewModel);

  final FakeLocationService location;
  final WorkoutRecorder recorder;
  final RecordWorkoutViewModel viewModel;
  DateTime now = DateTime(2027, 1, 1, 7);

  void fix((double, double) at, {double accuracy = 5}) => location.fixes!.add(
    LocationFix(lat: at.$1, lng: at.$2, accuracy: accuracy, time: now),
  );
}

void main() {
  late FakeTiles tiles;

  /// A running pulse never settles: a few frames instead.
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<_Run> start(
    WidgetTester tester, {
    LocationAccess access = LocationAccess.granted,
    DistanceUnit unit = DistanceUnit.mi,
  }) async {
    final location = FakeLocationService()..access = access;
    late final _Run run;
    final recorder = WorkoutRecorder(location: location, clock: () => run.now);
    final vm = RecordWorkoutViewModel(
      recorder: recorder,
      location: location,
      unit: unit,
    );
    run = _Run(location, recorder, vm);
    addTearDown(recorder.dispose);
    return run;
  }

  Future<void> show(
    WidgetTester tester,
    _Run run, {
    Size size = const Size(390, 844),
    GoldenTheme theme = GoldenTheme.light,
    double textScale = 1,
    bool reducedMotion = false,
    double ratio = 1,
    Key? key,
  }) async {
    tester.view.physicalSize = size * ratio;
    tester.view.devicePixelRatio = ratio;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        key: ValueKey('$theme$size$textScale'),
        debugShowCheckedModeBanner: false,
        theme: theme == GoldenTheme.dark ? AppTheme.dark : AppTheme.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(textScale),
            disableAnimations: reducedMotion,
          ),
          child: child!,
        ),
        home: RepaintBoundary(
          key: key,
          child: RecordWorkoutScreen(viewModel: run.viewModel),
        ),
      ),
    );
    await settle(tester);
  }

  Future<void> done(WidgetTester tester, _Run run) async {
    await tester.pumpWidget(const SizedBox());
    run.viewModel.dispose();
  }

  /// Records [points], one fix each half minute.
  Future<void> record(
    WidgetTester tester,
    _Run run,
    List<(double, double)> points,
  ) async {
    run.fix(points.first);
    await tester.pump();
    run.recorder.start();
    for (final p in points.skip(1)) {
      run.now = run.now.add(const Duration(seconds: 30));
      run.fix(p);
    }
    await settle(tester);
  }

  Future<void> tiled(WidgetTester tester) async {
    tiles = FakeTiles(await drawTile(tester));
    debugTileProvider = tiles;
  }

  tearDown(() {
    debugTileProvider = null;
    debugDisableMapTiles = false;
  });

  Finder labelled(Pattern label) => find.bySemanticsLabel(label);

  /// Markers the map holds, on screen or not.
  List<String> marked(WidgetTester tester) => [
    for (final m
        in tester.widget<MarkerLayer>(find.byType(MarkerLayer)).markers)
      if (m.child case Semantics(:final properties)) ?properties.label,
  ];

  /// Everything drawn where it can be used.
  void expectClear(WidgetTester tester, Size size) {
    final screen = Offset.zero & size;
    final credit = tester.getRect(find.byType(OsmCredit));
    final card = tester.getRect(
      find.ancestor(
        of: find.text('Distance'),
        matching: find.byWidgetPredicate(
          (w) => w is Material && w.elevation == 4,
        ),
      ),
    );
    expect(screen.contains(credit.topLeft), isTrue, reason: 'credit on screen');
    expect(credit.overlaps(card), isFalse, reason: 'credit not covered');
    for (final button in find.byType(FilledButton).evaluate()) {
      final r = tester.getRect(find.byWidget(button.widget));
      expect(screen.contains(r.bottomRight - const Offset(1, 1)), isTrue);
    }
    final recenter = find.byTooltip('Center on me').evaluate().isEmpty
        ? null
        : tester.getRect(find.byTooltip('Center on me'));
    if (recenter != null) {
      expect(credit.overlaps(recenter), isFalse, reason: 'credit and button');
      expect(recenter.overlaps(card), isFalse, reason: 'button not covered');
    }
    for (final tooltip in ['Back', 'Discard']) {
      if (find.byTooltip(tooltip).evaluate().isEmpty) continue;
      expect(
        tester.getRect(find.byTooltip(tooltip)).overlaps(credit),
        isFalse,
        reason: '$tooltip clear of the credit',
      );
      expect(
        tester.getRect(find.byTooltip(tooltip)).overlaps(card),
        isFalse,
        reason: '$tooltip not covered',
      );
    }
  }

  group('the states', () {
    testWidgets('finding you, ready, recording, paused, finished', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run);
      expect(find.text('Finding you…'), findsOneWidget);
      expect(find.byType(FlutterMap), findsNothing);
      expect(find.byType(AppBar), findsNothing);
      expect(find.byTooltip('Back'), findsOneWidget);
      expect(find.byTooltip('Discard'), findsNothing);

      final points = loop(40);
      run.fix(points.first);
      await settle(tester);
      expect(find.text('Ready'), findsOneWidget);
      expect(find.byType(FlutterMap), findsOneWidget);
      expect(find.byType(OsmCredit), findsOneWidget);

      await record(tester, run, points);
      expect(find.text('Recording'), findsOneWidget);
      expect(marked(tester), ['Start', 'Mile 1', 'You']);
      expect(labelled('You'), findsOneWidget);
      expect(find.byTooltip('Discard'), findsOneWidget);
      expect(tester.hasRunningAnimations, isTrue, reason: 'the pulse');
      expectClear(tester, const Size(390, 844));

      await tester.tap(find.text('Pause'));
      await tester.pumpAndSettle();
      expect(find.text('Paused'), findsOneWidget);
      expect(find.text('Resume'), findsOneWidget);

      run.recorder.finish();
      await tester.pumpAndSettle();
      expect(find.text('Finished'), findsOneWidget);
      expect(find.text('Share'), findsOneWidget);
      expect(labelled('Finish'), findsOneWidget);
      expect(labelled('You'), findsNothing);
      // The whole route is in view, clear of the top bar and the card.
      final card = tester.getTopLeft(find.text('Time')).dy;
      for (final end in ['Start', 'Finish']) {
        final at = tester.getCenter(labelled(end));
        expect(at.dy, inExclusiveRange(56, card), reason: end);
        expect(at.dx, inExclusiveRange(0, 390), reason: end);
      }

      // Panned away, one button brings the whole route back.
      MapCamera camera() => tester
          .widget<FlutterMap>(find.byType(FlutterMap))
          .mapController!
          .camera;
      final whole = camera().center;
      await tester.drag(find.byType(FlutterMap), const Offset(120, 0));
      await tester.pumpAndSettle();
      expect(camera().center.longitude, isNot(closeTo(whole.longitude, 1e-6)));
      await tester.tap(find.byTooltip('Show the whole route'));
      await tester.pumpAndSettle();
      expect(camera().center.longitude, closeTo(whole.longitude, 1e-6));
      expect(camera().center.latitude, closeTo(whole.latitude, 1e-6));
      expect(find.byTooltip('Show the whole route'), findsNothing);
      expect(tester.takeException(), isNull);
      await done(tester, run);
    });

    testWidgets('panned while recording, finishing shows the route as fitted', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run);
      await record(tester, run, loop(40));
      await tester.drag(find.byType(FlutterMap), const Offset(120, 0));
      await settle(tester);
      expect(find.byTooltip('Center on me'), findsOneWidget);

      run.recorder.finish();
      await tester.pumpAndSettle();
      expect(find.text('Finished'), findsOneWidget);
      expect(find.byTooltip('Show the whole route'), findsNothing);
      // Panned away again, it is offered.
      await tester.drag(find.byType(FlutterMap), const Offset(120, 0));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Show the whole route'), findsOneWidget);
      await done(tester, run);
    });

    testWidgets('kilometres for those who use them', (tester) async {
      await tiled(tester);
      final run = await start(tester, unit: DistanceUnit.km);
      await show(tester, run, reducedMotion: true);
      await record(tester, run, loop(60));
      expect(marked(tester), contains('Kilometre 3'));
      expect(marked(tester), isNot(contains('Mile 1')));
      await done(tester, run);
    });

    testWidgets('no signal and a GPS error are said over the map', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run, reducedMotion: true);
      run.fix(loop(2).first, accuracy: 200);
      await settle(tester);
      expect(find.text('Waiting for a GPS signal…'), findsOneWidget);
      run.location.fixes!.addError(Exception('gps'));
      await settle(tester);
      const words =
          "Can't find your location. Check that location is on, and try "
          'outside.';
      expect(find.text(words), findsOneWidget);
      expect(find.text('GPS error'), findsNothing);
      expect(
        find.ancestor(
          of: find.text(words),
          matching: find.byWidgetPredicate(
            (w) => w is Semantics && (w.properties.liveRegion ?? false),
          ),
        ),
        findsOneWidget,
      );
      expect(tester.takeAnnouncements(), isEmpty, reason: 'the live region');
      await done(tester, run);
    });

    testWidgets('iPhone has no live regions: a GPS error is announced once', (
      tester,
    ) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run, reducedMotion: true);
      run.fix(loop(2).first);
      run.location.fixes!.addError(Exception('gps'));
      await settle(tester);
      run.location.fixes!.addError(Exception('gps'));
      await settle(tester);
      expect(
        [for (final a in tester.takeAnnouncements()) a.message],
        [
          "Can't find your location. Check that location is on, and try outside.",
        ],
      );
      await done(tester, run);
      debugDefaultTargetPlatformOverride = null;
    });

    testWidgets('each number is read with its name', (tester) async {
      await tiled(tester);
      final run = await start(tester);
      final handle = tester.ensureSemantics();
      await show(tester, run, reducedMotion: true);
      await record(tester, run, loop(40));
      for (final name in ['Time', 'Distance', 'Avg pace', 'Pace']) {
        final item = labelled(RegExp('^$name, .*[0-9–-]'));
        expect(item, findsOneWidget, reason: name);
        expect(labelled(name), findsNothing, reason: 'not on its own');
      }
      handle.dispose();
      await done(tester, run);
    });

    testWidgets('no permission keeps a way back', (tester) async {
      final run = await start(tester, access: LocationAccess.denied);
      await show(tester, run);
      expect(find.text('Location permission needed'), findsOneWidget);
      expect(find.byType(AppBar), findsOneWidget);
      expect(find.byType(FlutterMap), findsNothing);
      await done(tester, run);
    });

    testWidgets('a recording carried back to shows the user above the card', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      final points = loop(30);
      run.fix(points.first);
      await tester.pump();
      run.recorder.start();
      for (final p in points.skip(1)) {
        run.now = run.now.add(const Duration(seconds: 30));
        run.fix(p);
      }
      await tester.pump();
      await show(tester, run, reducedMotion: true);
      expect(find.text('Recording'), findsOneWidget);
      expect(marked(tester), containsAll(['Start', 'You']));
      expect(find.byType(PolylineLayer), findsOneWidget);
      final you = tester.getCenter(labelled('You'));
      final card = tester.getTopLeft(find.text('Time')).dy;
      expect(you.dy, inExclusiveRange(56, card - 30));
      expect(you.dx, closeTo(195, 2));

      // Panning lets go; the button takes hold again.
      await tester.drag(find.byType(FlutterMap), const Offset(80, 0));
      await settle(tester);
      expect(find.byTooltip('Center on me'), findsOneWidget);
      await tester.tap(find.byTooltip('Center on me'));
      await settle(tester);
      expect(tester.getCenter(labelled('You')).dx, closeTo(195, 2));
      await done(tester, run);
    });
  });

  group('layout and accessibility', () {
    // First, while the test font is loaded: with real glyphs short
    // words read as low contrast (see the harness).
    for (final theme in GoldenTheme.values) {
      testWidgets('meets the guidelines, ${theme.name}', (tester) async {
        await tiled(tester);
        final run = await start(tester);
        await show(tester, run, theme: theme, reducedMotion: true);
        await record(tester, run, loop(40));
        await expectAccessible(tester);
        await done(tester, run);
      });
    }

    const sizes = {
      'small phone': Size(360, 640),
      'large phone': Size(430, 932),
      'landscape': Size(780, 360),
    };
    for (final entry in sizes.entries) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('${entry.key}, text ${scale}x', (tester) async {
          await loadAppFonts(tester);
          await tiled(tester);
          final run = await start(tester);
          await show(
            tester,
            run,
            size: entry.value,
            textScale: scale,
            reducedMotion: true,
          );
          expect(tester.takeException(), isNull);
          run.fix(loop(2).first);
          await settle(tester);
          expect(tester.takeException(), isNull, reason: 'ready');
          expectClear(tester, entry.value);
          await record(tester, run, loop(40));
          run.recorder.pause();
          await settle(tester);
          expect(tester.takeException(), isNull, reason: 'paused');
          expectClear(tester, entry.value);
          await tester.dragFrom(const Offset(40, 130), const Offset(0, 30));
          await settle(tester);
          expect(find.byTooltip('Center on me'), findsOneWidget);
          expectClear(tester, entry.value);
          run.location.fixes!.addError(Exception('gps'));
          await settle(tester);
          expect(tester.takeException(), isNull, reason: 'GPS error');
          final message = find.textContaining("Can't find your location");
          final words = tester.renderObject<RenderParagraph>(message);
          expect(words.didExceedMaxLines, isFalse);
          expect(words.maxLines, isNull);
          // It starts in view and covers nothing: the card holds it.
          expect(
            (Offset.zero & entry.value).contains(tester.getTopLeft(message)),
            isTrue,
          );
          expectClear(tester, entry.value);
          run.recorder.finish();
          await settle(tester);
          expect(tester.takeException(), isNull, reason: 'finished');
          expectClear(tester, entry.value);
          await done(tester, run);
        });
      }
    }

    testWidgets('reduced motion holds the position still', (tester) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run, reducedMotion: true);
      await record(tester, run, loop(20));
      expect(tester.hasRunningAnimations, isFalse);
      await done(tester, run);
    });
  });

  group('tiles', () {
    testWidgets('filtered, sharp on dense screens, from the same server', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run, ratio: 3, reducedMotion: true);
      run.fix(loop(2).first);
      await settle(tester);
      final layer = tester.widget<TileLayer>(find.byType(TileLayer));
      expect(layer.resolvedRetinaMode, RetinaMode.simulation);
      expect(layer.maxNativeZoom, osmMaxZoom - 1);
      expect(layer.panBuffer, 0);
      expect(layer.urlTemplate, contains('tile.openstreetmap.org'));
      expect(layer.tileProvider.headers['User-Agent'], contains('app.hylite'));
      // Zoom 17 on screen is drawn from zoom 18.
      expect(layer.zoomOffset, 1);
      expect(tiles.asked.toSet(), {17});
      expect(
        layer.tileProvider.getTileUrl(const TileCoordinates(1, 2, 17), layer),
        'https://tile.openstreetmap.org/18/1/2.png',
      );
      expect(
        tester
            .widget<ColorFiltered>(
              find.ancestor(
                of: find.byType(TileLayer),
                matching: find.byType(ColorFiltered),
              ),
            )
            .colorFilter,
        ColorFilter.matrix(lightMapMatrix),
      );
      await done(tester, run);
    });

    testWidgets('offline: plain ground, and the line still drawn', (
      tester,
    ) async {
      tiles = FakeTiles(null);
      debugTileProvider = tiles;
      final run = await start(tester);
      await show(tester, run, reducedMotion: true);
      await record(tester, run, loop(20));
      tester.takeException();
      expect(find.byType(PolylineLayer), findsOneWidget);
      expect(
        tester
            .widget<FlutterMap>(find.byType(FlutterMap))
            .options
            .backgroundColor,
        AppTheme.light.extension<AppColors>()!.field,
      );
      await done(tester, run);
    });

    testWidgets('a long route: the clock ticks without redrawing the map', (
      tester,
    ) async {
      await tiled(tester);
      final run = await start(tester);
      await show(tester, run, reducedMotion: true);
      await record(tester, run, loop(4000, metres: 24000));
      expect(run.recorder.track.length, greaterThan(3000));
      FlutterMap map() => tester.widget(find.byType(FlutterMap));
      final before = map();
      final asked = tiles.asked.length;
      for (var i = 0; i < 5; i++) {
        run.now = run.now.add(const Duration(seconds: 1));
        await tester.pump(const Duration(seconds: 1));
      }
      expect(identical(map(), before), isTrue);
      expect(tiles.asked, hasLength(asked));
      await done(tester, run);
    });
  });

  group('a route in a post', () {
    final path = [for (final p in loop(40)) RoutePoint(p.$1, p.$2)];

    for (final theme in GoldenTheme.values) {
      testWidgets('start, flag and credit, no mile numbers, ${theme.name}', (
        tester,
      ) async {
        await tiled(tester);
        await pumpInApp(
          tester,
          SizedBox(height: 160, child: RouteMap(path: path)),
          theme: theme,
        );
        expect(labelled('Start'), findsOneWidget);
        expect(labelled('Finish'), findsOneWidget);
        expect(labelled('Mile 1'), findsNothing);
        expect(find.text(OsmCredit.text), findsOneWidget);
        expect(
          tester.widget<Text>(find.text(OsmCredit.text)).style!.fontSize,
          12,
        );
        expect(labelled(RegExp('^Map of the route')), findsOneWidget);
        expect(find.byType(PositionDot), findsNothing);
      });
    }

    // A 390 by 160 map: these points of a route sit in its corners.
    const topLeft = RoutePoint(40.002, -105.0084);
    const topRight = RoutePoint(40.002, -105.0);
    const bottomRight = RoutePoint(40.0, -105.0);

    const middle = RoutePoint(40.001, -105.0042);

    for (final (name, route, corner) in [
      (
        'nothing in the way',
        [middle, topLeft, bottomRight, middle],
        Alignment.bottomRight,
      ),
      ('ends bottom right', [topLeft, bottomRight], Alignment.topRight),
      (
        'starts top right, ends bottom right',
        [topRight, topLeft, bottomRight],
        Alignment.bottomLeft,
      ),
    ]) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('the credit keeps off the ends: $name, text ${scale}x', (
          tester,
        ) async {
          await tiled(tester);
          await loadAppFonts(tester);
          await pumpInApp(
            tester,
            MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(scale)),
              child: Center(
                child: SizedBox(
                  width: 390,
                  height: 160,
                  child: RouteMap(path: route),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          final map = tester.getRect(find.byType(FlutterMap));
          final credit = tester.getRect(find.byType(OsmCredit));
          expect(map.contains(credit.topLeft), isTrue);
          expect(map.contains(credit.bottomRight - const Offset(1, 1)), isTrue);
          for (final mark in ['Start', 'Finish']) {
            expect(
              credit.overlaps(tester.getRect(labelled(mark))),
              isFalse,
              reason: mark,
            );
          }
          expect(
            corner.y > 0 ? map.bottom - credit.bottom : credit.top - map.top,
            AppSpace.xs,
          );
          expect(
            corner.x > 0 ? map.right - credit.right : credit.left - map.left,
            AppSpace.xs,
          );
        });
      }
    }

    testWidgets('the meeting place has the same tiles and credit', (
      tester,
    ) async {
      await tiled(tester);
      await pumpInApp(
        tester,
        const SizedBox(
          height: 180,
          child: GroupMap(center: LatLng(39.7, -104.97)),
        ),
        theme: GoldenTheme.dark,
      );
      expect(find.byType(OsmTiles), findsOneWidget);
      expect(find.byType(OsmCredit), findsOneWidget);
    });
  });

  group('the filters, as CSS computes them', () {
    List<int> apply(ColorMatrix m, List<int> rgb) => [
      for (var row = 0; row < 3; row++)
        (m[row * 5] * rgb[0] +
                m[row * 5 + 1] * rgb[1] +
                m[row * 5 + 2] * rgb[2] +
                m[row * 5 + 4])
            .clamp(0, 255)
            .round(),
    ];

    test('light: saturate .45, brightness 1.04, contrast .92', () {
      expect(apply(lightMapMatrix, [0, 0, 0]), [10, 10, 10]);
      expect(apply(lightMapMatrix, [255, 255, 255]), [254, 254, 254]);
      // (204, 102, 51): saturate gives 157.8, 111.9, 89.0; then x1.04,
      // then (v - 127.5) x .92 + 127.5.
      expect(apply(lightMapMatrix, [204, 102, 51]), [161, 117, 95]);
    });

    test('dark: invert, hue 180, saturate .45, brightness .82, contrast '
        '.88', () {
      expect(apply(darkMapMatrix, [255, 255, 255]), [15, 15, 15]);
      expect(apply(darkMapMatrix, [0, 0, 0]), [199, 199, 199]);
      // Mid grey stays grey.
      final grey = apply(darkMapMatrix, [128, 128, 128]);
      expect(grey.toSet(), hasLength(1));
      expect(grey.first, closeTo(107, 1));
    });
  });

  group('mile marks', () {
    TrackPoint at(double metres, {double? distance}) => TrackPoint(
      point: RoutePoint(metres * _metre, 0),
      elapsed: Duration.zero,
      distanceMeters: distance ?? metres,
    );

    test('between the fixes either side', () {
      final marks = unitMarks([at(0), at(800), at(2400)], 1000);
      expect(marks.map((m) => m.number), [1, 2]);
      expect(marks.first.at.lat, closeTo(1000 * _metre, 1e-9));
    });

    test('ground covered while paused does not count', () {
      final marks = unitMarks([
        at(0),
        at(900),
        at(5000, distance: 900),
        at(5200, distance: 1100),
      ], 1000);
      expect(marks.single.at.lat, closeTo(5100 * _metre, 1e-9));
    });

    test('every 5 or 10 on long routes', () {
      expect(unitMarks([at(0), at(30500)], 1000).map((m) => m.number), [
        5,
        10,
        15,
        20,
        25,
        30,
      ]);
      expect(unitMarks([at(0), at(100500)], 1000), hasLength(10));
    });

    test('none for a short or empty track', () {
      expect(unitMarks([], 1000), isEmpty);
      expect(unitMarks([at(0), at(999)], 1000), isEmpty);
    });
  });

  testWidgets('goldens', skip: goldenSkip != null, (tester) async {
    await loadAppFonts(tester);
    await tiled(tester);
    // Real shadows, not the test's black outlines.
    debugDisableShadows = false;
    for (final theme in GoldenTheme.values) {
      final run = await start(tester);
      final key = UniqueKey();
      await show(tester, run, theme: theme, reducedMotion: true, key: key);
      await record(tester, run, loop(60));
      await expectLater(
        find.byKey(key),
        matchesGoldenFile('goldens/workout_recording.${theme.name}.390.png'),
      );
      run.recorder.pause();
      run.recorder.finish();
      await tester.pumpAndSettle(const Duration(milliseconds: 100));
      await expectLater(
        find.byKey(key),
        matchesGoldenFile('goldens/workout_finished.${theme.name}.390.png'),
      );
      await done(tester, run);
      await tester.pumpWidget(const SizedBox());
    }
    debugDisableShadows = true;
  });
}
