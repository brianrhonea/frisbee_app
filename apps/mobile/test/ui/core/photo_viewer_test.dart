import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/ui/photo_viewer.dart';

import '../../ui_harness/harness.dart';

void main() {
  Future<void> open(WidgetTester tester, {GoldenTheme? theme}) async {
    await pumpInApp(
      tester,
      Builder(
        builder: (context) => Center(
          child: TextButton(
            onPressed: () => showPhotoViewer(
              context,
              url: 'https://img.test/me.jpg',
              label: 'Profile photo of Alex Smith',
            ),
            child: const Text('open'),
          ),
        ),
      ),
      theme: theme ?? GoldenTheme.light,
      width: 390,
      height: 800,
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  double scale(WidgetTester tester) => tester
      .widget<InteractiveViewer>(find.byType(InteractiveViewer))
      .transformationController!
      .value
      .getMaxScaleOnAxis();

  testWidgets('opens full screen with a close button and zoom up to 4x', (
    tester,
  ) async {
    await open(tester);
    expect(find.byType(PhotoViewer), findsOneWidget);
    final viewer = tester.widget<InteractiveViewer>(
      find.byType(InteractiveViewer),
    );
    expect(viewer.maxScale, 4);
    expect(viewer.minScale, 1);
    expect(find.byTooltip('Close'), findsOneWidget);
    expect(scale(tester), 1);
  });

  testWidgets('the close button is at least 44 px', (tester) async {
    await open(tester);
    final size = tester.getSize(find.byTooltip('Close'));
    expect(size.width, greaterThanOrEqualTo(44));
    expect(size.height, greaterThanOrEqualTo(44));
  });

  testWidgets('close dismisses it', (tester) async {
    await open(tester);
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing);
    expect(find.text('open'), findsOneWidget);
  });

  testWidgets('the system back button dismisses it', (tester) async {
    await open(tester);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing);
  });

  testWidgets('double-tap zooms in, and again zooms back out', (tester) async {
    await open(tester);
    final centre = tester.getCenter(find.byType(InteractiveViewer));
    Future<void> doubleTap() async {
      await tester.tapAt(centre);
      await tester.pump(kDoubleTapMinTime);
      await tester.tapAt(centre);
      await tester.pumpAndSettle();
    }

    await doubleTap();
    expect(scale(tester), closeTo(PhotoViewer.doubleTapScale, 0.01));
    await doubleTap();
    expect(scale(tester), closeTo(1, 0.01));
  });

  testWidgets('swiping down dismisses it', (tester) async {
    await open(tester);
    await tester.drag(
      find.byType(InteractiveViewer),
      const Offset(0, 320),
      warnIfMissed: false,
    );
    await tester.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing);
  });

  testWidgets('a short swipe snaps back and stays open', (tester) async {
    await open(tester);
    final gesture = await tester.startGesture(
      tester.getCenter(find.byType(InteractiveViewer)),
    );
    await gesture.moveBy(const Offset(0, 40));
    await tester.pump();
    await gesture.up();
    await tester.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsOneWidget);
  });

  testWidgets('swiping down while zoomed pans instead of dismissing', (
    tester,
  ) async {
    await open(tester);
    final centre = tester.getCenter(find.byType(InteractiveViewer));
    await tester.tapAt(centre);
    await tester.pump(kDoubleTapMinTime);
    await tester.tapAt(centre);
    await tester.pumpAndSettle();
    await tester.drag(
      find.byType(InteractiveViewer),
      const Offset(0, 320),
      warnIfMissed: false,
    );
    await tester.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsOneWidget);
  });

  testWidgets('is read aloud as the label, and says when the photo is broken', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await open(tester);
    expect(
      find.bySemanticsLabel(RegExp('Profile photo of Alex Smith')),
      findsOneWidget,
    );
    // The test environment can't load it.
    expect(find.text("This photo couldn't load."), findsOneWidget);
    handle.dispose();
  });

  for (final theme in GoldenTheme.values) {
    testWidgets('meets accessibility guidelines, ${theme.name}', (
      tester,
    ) async {
      await open(tester, theme: theme);
      await expectAccessible(tester);
    });
  }
}
