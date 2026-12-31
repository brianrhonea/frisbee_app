import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/ui/cover_crop_screen.dart';
import 'package:frisbee_app/ui/core/ui/cover_crop_viewmodel.dart';
import 'package:frisbee_app/utils/cover_crop.dart';
import 'package:image/image.dart' as img;

import '../../ui_harness/harness.dart';

Uint8List _jpeg(int w, int h) {
  final image = img.Image(width: w, height: h);
  for (final p in image) {
    p
      ..r = (p.x * 255 ~/ w)
      ..g = (p.y * 255 ~/ h)
      ..b = 120;
  }
  return Uint8List.fromList(img.encodeJpg(image, quality: 80));
}

/// A crop view model whose "decoding" is synchronous: a photo [w] x [h].
CoverCropViewModel _vm({
  Uint8List? bytes,
  int w = 3000,
  int h = 2000,
  bool unreadable = false,
  Future<Uint8List> Function(CoverCropRequest)? render,
  List<CoverCropRequest>? requests,
}) => CoverCropViewModel(
  picked: Uint8List(1),
  prepare: (_) async => unreadable
      ? null
      : PreparedCover(
          bytes: bytes ?? _jpeg(w ~/ 10, h ~/ 10),
          width: w,
          height: h,
        ),
  render:
      render ??
      (r) async {
        requests?.add(r);
        return Uint8List.fromList([1, 2, 3]);
      },
);

void main() {
  group('CoverCropViewModel', () {
    test(
      'starts preparing, then ready with the frame filling the photo',
      () async {
        final vm = _vm();
        addTearDown(vm.dispose);
        expect(vm.status, CoverCropStatus.preparing);
        await pumpEventQueue();
        expect(vm.status, CoverCropStatus.ready);
        // A 3000x2000 photo: the widest 3:1 region is 3000x1000, centred.
        expect(vm.cropRect.width, 3000);
        expect(vm.cropRect.height, 1000);
        expect(vm.cropRect.center.dy, 1000);
        expect(vm.isSmall, isFalse);
      },
    );

    test('a portrait photo fills the frame across its width', () async {
      final vm = _vm(w: 900, h: 1600);
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.cropRect.width, 900);
      expect(vm.cropRect.height, 300);
      // Less than 1500 source pixels wide: it would be stretched.
      expect(vm.isSmall, isTrue);
    });

    test('zoom is limited to 1..4 and shrinks the region', () async {
      final vm = _vm();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setZoom(0.2);
      expect(vm.zoom, 1);
      vm.setZoom(2);
      expect(vm.cropRect.width, 1500);
      vm.setZoom(99);
      expect(vm.zoom, CoverCropViewModel.maxZoom);
      expect(vm.cropRect.width, 750);
      // Zooming in on a 3000 wide photo past 1500 px makes it small.
      expect(vm.isSmall, isTrue);
    });

    test('dragging moves the photo and stops at its edges', () async {
      final vm = _vm();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setZoom(2);
      final before = vm.cropRect;
      // Dragging right shows more of the left side.
      vm.pan(50, 0, 300);
      expect(vm.cropRect.left, lessThan(before.left));
      vm.pan(100000, 100000, 300);
      expect(vm.cropRect.left, 0);
      expect(vm.cropRect.top, 0);
      vm.pan(-100000, -100000, 300);
      expect(vm.cropRect.right, closeTo(3000, 0.001));
      expect(vm.cropRect.bottom, closeTo(2000, 0.001));
    });

    test('zooming out keeps the frame inside the photo', () async {
      final vm = _vm();
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setZoom(4);
      vm.pan(-100000, -100000, 300);
      vm.setZoom(1);
      expect(vm.cropRect.left, 0);
      expect(vm.cropRect.right, 3000);
    });

    test('apply renders the frame and returns the bytes', () async {
      final requests = <CoverCropRequest>[];
      final vm = _vm(requests: requests);
      addTearDown(vm.dispose);
      await pumpEventQueue();
      vm.setZoom(2);
      final out = await vm.apply();
      expect(out, [1, 2, 3]);
      expect(requests.single.width, 1500);
      expect(requests.single.height, 500);
      expect(vm.applying, isFalse);
    });

    test('a failed render reports the error and can be retried', () async {
      var fail = true;
      final vm = _vm(
        render: (_) async {
          if (fail) throw const FormatException('bad');
          return Uint8List.fromList([9]);
        },
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(await vm.apply(), isNull);
      expect(vm.error, isNotNull);
      fail = false;
      expect(await vm.apply(), [9]);
      expect(vm.error, isNull);
    });

    test('an unreadable photo fails', () async {
      final vm = _vm(unreadable: true);
      addTearDown(vm.dispose);
      await pumpEventQueue();
      expect(vm.status, CoverCropStatus.failed);
      expect(await vm.apply(), isNull);
    });
  });

  group('CoverCropScreen', () {
    Future<Uint8List?> open(
      WidgetTester tester,
      CoverCropViewModel vm,
      void Function(Uint8List?) done,
    ) async {
      await pumpInApp(
        tester,
        Builder(
          builder: (context) => Center(
            child: TextButton(
              onPressed: () async => done(
                await showCoverCrop(context, Uint8List(1), viewModel: vm),
              ),
              child: const Text('open'),
            ),
          ),
        ),
        width: 390,
        height: 800,
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      return null;
    }

    testWidgets('shows the frame, the desktop strip guide and the controls', (
      tester,
    ) async {
      await open(tester, _vm(), (_) {});
      expect(find.text('Adjust cover'), findsOneWidget);
      expect(find.text('Desktop shows this strip'), findsOneWidget);
      expect(find.text('Cancel'), findsOneWidget);
      expect(find.text('Apply'), findsOneWidget);
      expect(find.byType(Slider), findsOneWidget);
      expect(
        find.text('This photo is small and may look blurry.'),
        findsNothing,
      );
    });

    testWidgets('Apply closes with the cropped bytes', (tester) async {
      Uint8List? result;
      var closed = false;
      await open(tester, _vm(), (r) {
        result = r;
        closed = true;
      });
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();
      expect(closed, isTrue);
      expect(result, [1, 2, 3]);
    });

    testWidgets('Cancel closes with nothing', (tester) async {
      Uint8List? result = Uint8List(0);
      var closed = false;
      await open(tester, _vm(), (r) {
        result = r;
        closed = true;
      });
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(closed, isTrue);
      expect(result, isNull);
    });

    testWidgets('a small photo shows the blurry warning', (tester) async {
      await open(tester, _vm(w: 900, h: 600), (_) {});
      expect(
        find.text('This photo is small and may look blurry.'),
        findsOneWidget,
      );
    });

    testWidgets('the zoom slider zooms, and dragging moves the photo', (
      tester,
    ) async {
      final vm = _vm();
      await open(tester, vm, (_) {});
      await tester.drag(find.byType(Slider), const Offset(80, 0));
      await tester.pump();
      expect(vm.zoom, greaterThan(1));
      final before = vm.cropRect;
      await tester.dragFrom(const Offset(195, 300), const Offset(60, 0));
      await tester.pump();
      expect(vm.cropRect.left, lessThan(before.left));
    });

    testWidgets('a photo that cannot be read says so and can be cancelled', (
      tester,
    ) async {
      await open(tester, _vm(unreadable: true), (_) {});
      expect(find.textContaining("can't open this photo"), findsOneWidget);
      final apply = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(apply.onPressed, isNull);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Adjust cover'), findsNothing);
    });

    testWidgets(
      'golden: crop screen, light and dark',
      skip: goldenSkip != null,
      (tester) async {
        await loadAppFonts(tester);
        final photo = _jpeg(300, 200);
        for (final theme in GoldenTheme.values) {
          final key = UniqueKey();
          await pumpInApp(
            tester,
            RepaintBoundary(
              key: key,
              child: CoverCropScreen(
                photo: Uint8List(1),
                viewModel: _vm(bytes: photo),
              ),
            ),
            theme: theme,
            width: 390,
            height: 760,
          );
          // Tests can't decode images on the fake clock; do it for real.
          await tester.runAsync(
            () => precacheImage(
              MemoryImage(photo),
              tester.element(find.byType(CoverCropScreen)),
            ),
          );
          await tester.pumpAndSettle();
          await expectLater(
            find.byKey(key),
            matchesGoldenFile('goldens/cover_crop.${theme.name}.390.png'),
          );
        }
      },
    );
  });
}
