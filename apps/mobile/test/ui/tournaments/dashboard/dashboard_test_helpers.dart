import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import '../../../ui_harness/harness.dart';

/// A page-like gallery: the widgets stacked with the page-edge padding.
Widget gallery(List<Widget> children) => SingleChildScrollView(
  padding: const EdgeInsets.all(AppSpace.pageEdge),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (var i = 0; i < children.length; i++) ...[
        if (i > 0) const SizedBox(height: AppSpace.lg),
        children[i],
      ],
    ],
  ),
);

/// Pumps [child] in the light theme at 360 dp with real fonts.
Future<void> pumpDash(
  WidgetTester tester,
  Widget child, {
  GoldenTheme theme = GoldenTheme.light,
  double textScale = 1,
  double height = 1000,
}) async {
  await loadAppFonts(tester);
  await pumpInApp(
    tester,
    gallery([child]),
    theme: theme,
    textScale: textScale,
    height: height,
  );
}

/// Asserts no overflow at 130% text, at 360 dp, in both themes.
Future<void> expectScaleSafe(WidgetTester tester, Widget child) async {
  await loadAppFonts(tester);
  for (final t in GoldenTheme.values) {
    await expectNoOverflowWithLargeText(
      tester,
      gallery([child]),
      scale: 1.3,
      height: 1400,
      theme: t,
    );
  }
}
