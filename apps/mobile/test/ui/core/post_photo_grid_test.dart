// PostPhotoGrid and the multi-photo gallery (post card redesign, slices 1-2:
// docs/specifications/contracts/post-card-redesign.md). The website
// counterpart is PostPhotoGrid.tsx / PhotoViewer.tsx.
import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/photo_viewer.dart';
import 'package:frisbee_app/ui/core/ui/post_photo_grid.dart';
import 'package:frisbee_app/utils/result.dart';

import '../../ui_harness/harness.dart';

ChatAttachment _photo(int i) => ChatAttachment(
  path: 'posts/p/$i.jpg',
  name: 'photo$i.jpg',
  contentType: 'image/jpeg',
  size: 1000,
);

List<ChatAttachment> _photos(int n) => [for (var i = 0; i < n; i++) _photo(i)];

/// A solid-colour PNG, so goldens show something other than a placeholder.
Future<Uint8List> _png(Color colour) async {
  final recorder = ui.PictureRecorder();
  Canvas(
    recorder,
  ).drawRect(const Rect.fromLTWH(0, 0, 40, 50), Paint()..color = colour);
  final image = await recorder.endRecording().toImage(40, 50);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

const _widths = [320.0, 375.0, 430.0];

Widget _grid(
  int count, {
  required PostPhotoLoader loader,
  ValueChanged<int>? onOpen,
}) => Align(
  alignment: Alignment.topLeft,
  child: PostPhotoGrid(
    images: _photos(count),
    author: 'Ana Rivera',
    loadImage: loader,
    onOpen: onOpen,
  ),
);

Future<Result<Uint8List>> _ok(ChatAttachment _) async =>
    Result.ok(Uint8List.fromList(const [1, 2, 3]));

void main() {
  group('layouts', () {
    // Total size for width w: 1 -> w x w*5/4; 2 -> pair of 4:5;
    // 3 -> 1:1; 4 -> 2x2 squares.
    double expectedHeight(int n, double w) {
      final half = (w - 4) / 2;
      return switch (n) {
        1 => w * 5 / 4,
        2 => half * 5 / 4,
        _ => w,
      };
    }

    for (final n in [1, 2, 3, 4]) {
      for (final w in _widths) {
        testWidgets('$n photo(s) at $w wide', (tester) async {
          await pumpInApp(tester, _grid(n, loader: _ok), width: w, height: 900);
          final size = tester.getSize(find.byType(PostPhotoGrid));
          expect(size.width, closeTo(w, 0.01));
          expect(size.height, closeTo(expectedHeight(n, w), 0.01));
        });
      }
    }

    testWidgets('3 photos: large left spans two rows, two stacked right', (
      tester,
    ) async {
      await pumpInApp(tester, _grid(3, loader: _ok), width: 375, height: 900);
      final tiles = [
        for (final i in [0, 1, 2])
          tester.getRect(find.byKey(ValueKey(_photo(i).path))),
      ];
      final half = (375 - 4) / 2;
      expect(tiles[0].width, closeTo(half, 0.01));
      expect(tiles[0].height, closeTo(375, 0.01));
      expect(tiles[1].size, Size(half, half));
      expect(tiles[2].size, Size(half, half));
      expect(tiles[1].left, closeTo(tiles[0].right + 4, 0.01));
      expect(tiles[2].top, closeTo(tiles[1].bottom + 4, 0.01));
    });

    testWidgets('4 photos: 2x2 squares with 4 dp gaps', (tester) async {
      await pumpInApp(tester, _grid(4, loader: _ok), width: 375, height: 900);
      final r = [
        for (final i in [0, 1, 2, 3])
          tester.getRect(find.byKey(ValueKey(_photo(i).path))),
      ];
      for (final t in r) {
        expect(t.width, closeTo(t.height, 0.01));
      }
      expect(r[1].left - r[0].right, closeTo(4, 0.01));
      expect(r[2].top - r[0].bottom, closeTo(4, 0.01));
    });

    testWidgets('more than 4 photos shows 4', (tester) async {
      await pumpInApp(tester, _grid(6, loader: _ok), width: 375, height: 900);
      expect(find.byType(InkWell), findsNWidgets(4));
    });

    testWidgets('photos are clipped at the photo radius', (tester) async {
      await pumpInApp(tester, _grid(1, loader: _ok));
      final clip = tester.widget<ClipRRect>(find.byType(ClipRRect).first);
      expect(clip.borderRadius, BorderRadius.circular(AppRadius.postPhoto));
    });
  });

  group('loading and errors', () {
    testWidgets('loading shows a block at the final size; nothing jumps', (
      tester,
    ) async {
      final completers = <String, Completer<Result<Uint8List>>>{};
      Future<Result<Uint8List>> load(ChatAttachment a) =>
          (completers[a.path] = Completer()).future;
      for (final n in [1, 2, 3, 4]) {
        completers.clear();
        await tester.pumpWidget(const SizedBox());
        tester.view.physicalSize = const Size(375, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(body: _grid(n, loader: load)),
          ),
        );
        final before = tester.getSize(find.byType(PostPhotoGrid));
        final placeholder = PostCardTokens.light.photoPlaceholder;
        expect(
          find.byWidgetPredicate(
            (w) => w is ColoredBox && w.color == placeholder,
          ),
          findsNWidgets(n),
        );
        for (final c in completers.values) {
          c.complete(Result.ok(Uint8List.fromList(const [1, 2, 3])));
        }
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        expect(
          tester.getSize(find.byType(PostPhotoGrid)),
          before,
          reason: '$n photos changed size when loaded',
        );
      }
    });

    testWidgets('an error shows Tap to retry, and tapping reloads that photo', (
      tester,
    ) async {
      final calls = <String, int>{};
      Future<Result<Uint8List>> load(ChatAttachment a) async {
        final n = calls[a.path] = (calls[a.path] ?? 0) + 1;
        return n == 1
            ? Result.error(Exception('offline'))
            : Result.ok(Uint8List.fromList(const [1, 2, 3]));
      }

      await pumpInApp(tester, _grid(2, loader: load), width: 375, height: 900);
      expect(find.text('Tap to retry'), findsNWidgets(2));
      final size = tester.getSize(find.byKey(ValueKey(_photo(0).path)));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));

      await tester.tap(find.text('Tap to retry').first);
      await tester.pumpAndSettle();
      expect(calls[_photo(0).path], 2);
      expect(calls[_photo(1).path], 1, reason: 'the other photo is untouched');
      expect(find.text('Tap to retry'), findsOneWidget);
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('Tap to retry reads at 4.5:1 on the placeholder '
          '(${theme.name})', (tester) async {
        Future<Result<Uint8List>> load(ChatAttachment a) async =>
            Result.error(Exception('offline'));
        await pumpInApp(
          tester,
          _grid(1, loader: load),
          width: 375,
          height: 900,
          theme: theme,
        );
        final ctx = tester.element(find.text('Tap to retry'));
        final bg = PostCardTokens.of(ctx).photoPlaceholder;
        final c = AppColors.of(ctx);
        double ratio(Color a, Color b) {
          final l1 = a.computeLuminance(), l2 = b.computeLuminance();
          return (l1 > l2 ? l1 + 0.05 : l2 + 0.05) /
              (l1 > l2 ? l2 + 0.05 : l1 + 0.05);
        }

        final label = tester.widget<Text>(find.text('Tap to retry'));
        expect(label.style!.color, c.ink2);
        expect(ratio(label.style!.color!, bg), greaterThanOrEqualTo(4.5));
        final icon = tester.widget<Icon>(
          find.byIcon(Icons.broken_image_outlined),
        );
        expect(icon.color, c.ink2);
        expect(ratio(icon.color!, bg), greaterThanOrEqualTo(4.5));
      });
    }

    testWidgets('bytes load once per photo; a rebuild does not reload', (
      tester,
    ) async {
      var calls = 0;
      Future<Result<Uint8List>> load(ChatAttachment a) async {
        calls++;
        return Result.ok(Uint8List.fromList(const [1, 2, 3]));
      }

      await pumpInApp(tester, _grid(3, loader: load), width: 375, height: 900);
      expect(calls, 3);
      await pumpInApp(tester, _grid(3, loader: load), width: 375, height: 900);
      await tester.pump();
      expect(calls, 3);
    });

    testWidgets('decodes at tile size (cacheWidth = width x pixel ratio)', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(750, 1800);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(body: _grid(4, loader: _ok)),
        ),
      );
      await tester.pump();
      await tester.pump();
      final image = tester.widget<Image>(find.byType(Image).first);
      final provider = image.image as ResizeImage;
      expect(provider.width, ((375 - 4) / 2 * 2).round());
    });
  });

  group('semantics', () {
    testWidgets('each tile is a button "Photo n of N from {author}\'s post"', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, _grid(3, loader: _ok), width: 375, height: 900);
      for (var n = 1; n <= 3; n++) {
        final node = tester.getSemantics(
          find.bySemanticsLabel("Photo $n of 3 from Ana Rivera's post"),
        );
        expect(node.flagsCollection.isButton, isTrue);
      }
      handle.dispose();
    });

    testWidgets('a failed tile says it can be retried', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(
        tester,
        _grid(1, loader: (_) async => Result.error(Exception('x'))),
      );
      expect(
        find.bySemanticsLabel(
          "Photo 1 of 1 from Ana Rivera's post. Couldn't load. Tap to retry",
        ),
        findsOneWidget,
      );
      handle.dispose();
    });
  });

  group('large text', () {
    for (final n in [1, 2, 3, 4]) {
      testWidgets('$n failed photo(s) at 200% text at 320 wide: no overflow', (
        tester,
      ) async {
        await expectNoOverflowWithLargeText(
          tester,
          _grid(n, loader: (_) async => Result.error(Exception('x'))),
          width: 320,
          height: 900,
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('opening the gallery', () {
    for (final tap in [0, 1, 2]) {
      testWidgets('tapping photo ${tap + 1} opens the gallery at it', (
        tester,
      ) async {
        await pumpInApp(tester, _grid(3, loader: _ok), width: 375, height: 900);
        await tester.tap(find.byKey(ValueKey(_photo(tap).path)));
        await tester.pumpAndSettle();
        expect(find.byType(PhotoGallery), findsOneWidget);
        expect(find.text('${tap + 1} / 3'), findsOneWidget);
      });
    }

    testWidgets('onOpen replaces the gallery', (tester) async {
      int? opened;
      await pumpInApp(
        tester,
        _grid(2, loader: _ok, onOpen: (i) => opened = i),
        width: 375,
        height: 900,
      );
      await tester.tap(find.byKey(ValueKey(_photo(1).path)));
      await tester.pumpAndSettle();
      expect(opened, 1);
      expect(find.byType(PhotoGallery), findsNothing);
    });

    testWidgets('closing the gallery returns to the grid', (tester) async {
      await pumpInApp(tester, _grid(2, loader: _ok), width: 375, height: 900);
      await tester.tap(find.byKey(ValueKey(_photo(0).path)));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsNothing);
      expect(find.byType(PostPhotoGrid), findsOneWidget);
    });
  });

  group('goldens', () {
    for (final n in [1, 2, 3, 4]) {
      testWidgets('$n photo(s), light and dark', (tester) async {
        final colours = [
          const Color(0xFF4F46E5),
          const Color(0xFF16A34A),
          const Color(0xFFD97706),
          const Color(0xFFDB2777),
        ];
        final bytes = <String, Uint8List>{};
        await tester.runAsync(() async {
          for (var i = 0; i < 4; i++) {
            bytes[_photo(i).path] = await _png(colours[i]);
          }
        });
        Future<Result<Uint8List>> load(ChatAttachment a) async =>
            Result.ok(bytes[a.path]!);
        for (final theme in GoldenTheme.values) {
          final key = UniqueKey();
          await pumpInApp(
            tester,
            Padding(
              padding: const EdgeInsets.all(12),
              child: _grid(n, loader: load),
            ),
            theme: theme,
            width: 375,
            height: 560,
            boundaryKey: key,
          );
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 200)),
          );
          await tester.pumpAndSettle();
          await expectLater(
            find.byKey(key),
            matchesGoldenFile('goldens/post_photo_grid_$n.${theme.name}.png'),
          );
        }
      }, skip: goldenSkip != null);
    }
  });

  group('PhotoGallery', () {
    Future<void> open(WidgetTester tester, {int at = 0, int count = 3}) async {
      await pumpInApp(
        tester,
        Builder(
          builder: (context) => Center(
            child: TextButton(
              onPressed: () => showPhotoGallery(
                context,
                initialIndex: at,
                photos: [
                  for (var i = 0; i < count; i++)
                    GalleryPhoto.provider(
                      label: 'Photo ${i + 1} of $count from Ana\'s post',
                      provider: MemoryImage(Uint8List.fromList(const [1])),
                    ),
                ],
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
    }

    testWidgets('opens at the tapped photo with an n / N counter', (
      tester,
    ) async {
      await open(tester, at: 1);
      expect(find.text('2 / 3'), findsOneWidget);
    });

    testWidgets('swiping left and right moves between photos', (tester) async {
      await open(tester);
      await tester.fling(find.byType(PageView), const Offset(-300, 0), 1500);
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);
      await tester.fling(find.byType(PageView), const Offset(300, 0), 1500);
      await tester.pumpAndSettle();
      expect(find.text('1 / 3'), findsOneWidget);
    });

    testWidgets('next and previous buttons are labelled and 48 dp', (
      tester,
    ) async {
      await open(tester);
      for (final t in ['Previous photo', 'Next photo', 'Close']) {
        final s = tester.getSize(find.byTooltip(t));
        expect(s.width, greaterThanOrEqualTo(48), reason: t);
        expect(s.height, greaterThanOrEqualTo(48), reason: t);
      }
      await tester.tap(find.byTooltip('Next photo'));
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);
      await tester.tap(find.byTooltip('Next photo'));
      await tester.pumpAndSettle();
      expect(find.text('3 / 3'), findsOneWidget);
      // At the end, Next is disabled.
      await tester.tap(find.byTooltip('Next photo'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(find.text('3 / 3'), findsOneWidget);
      await tester.tap(find.byTooltip('Previous photo'));
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);
    });

    testWidgets('Previous is disabled on the first photo', (tester) async {
      await open(tester);
      final b = tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.chevron_left),
      );
      expect(b.onPressed, isNull);
    });

    testWidgets('arrow keys and Escape work', (tester) async {
      await open(tester);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
      await tester.pumpAndSettle();
      expect(find.text('1 / 3'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsNothing);
    });

    testWidgets('close and the system back button dismiss it', (tester) async {
      await open(tester);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsNothing);
      expect(find.text('open'), findsOneWidget);
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsNothing);
    });

    testWidgets('swiping down dismisses it', (tester) async {
      await open(tester);
      await tester.drag(
        find.byType(InteractiveViewer),
        const Offset(0, 320),
        warnIfMissed: false,
      );
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsNothing);
    });

    testWidgets('a short swipe down snaps back', (tester) async {
      await open(tester);
      final g = await tester.startGesture(
        tester.getCenter(find.byType(PageView)),
      );
      await g.moveBy(const Offset(0, 40));
      await tester.pump();
      await g.up();
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGallery), findsOneWidget);
    });

    testWidgets('double-tap zooms, and then paging is locked', (tester) async {
      await open(tester);
      final centre = tester.getCenter(find.byType(PageView));
      await tester.tapAt(centre);
      await tester.pump(kDoubleTapMinTime);
      await tester.tapAt(centre);
      await tester.pumpAndSettle();
      final scale = tester
          .widget<InteractiveViewer>(find.byType(InteractiveViewer))
          .transformationController!
          .value
          .getMaxScaleOnAxis();
      expect(scale, closeTo(PhotoViewer.doubleTapScale, 0.01));
      expect(
        tester.widget<PageView>(find.byType(PageView)).physics,
        isA<NeverScrollableScrollPhysics>(),
      );
    });

    testWidgets('each photo and the counter are read aloud', (tester) async {
      final handle = tester.ensureSemantics();
      await open(tester, at: 1);
      expect(
        find.bySemanticsLabel(RegExp("Photo 2 of 3 from Ana's post")),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Photo 2 of 3'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('a single photo has no counter or arrows', (tester) async {
      await open(tester, count: 1);
      expect(find.text('1 / 1'), findsNothing);
      expect(find.byTooltip('Next photo'), findsNothing);
      expect(find.byTooltip('Close'), findsOneWidget);
    });

    testWidgets('at 200% text there is no overflow', (tester) async {
      await open(tester);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the profile photo viewer still opens one URL photo', (
      tester,
    ) async {
      await pumpInApp(
        tester,
        Builder(
          builder: (context) => TextButton(
            onPressed: () => showPhotoViewer(
              context,
              url: 'https://img.test/me.jpg',
              label: 'Profile photo of Alex Smith',
            ),
            child: const Text('open'),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoViewer), findsOneWidget);
      expect(find.byType(PhotoGallery), findsNothing);
      expect(find.byType(PageView), findsNothing);
    });
  });
}
