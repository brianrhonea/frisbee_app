// COV-1: CoverStrip and CoverCard. Website counterpart: CoverStrip and
// CoverCard in apps/web (COV-2).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/cover_art.dart';
import 'package:frisbee_app/ui/core/ui/cover_card.dart';
import 'package:frisbee_app/ui/core/ui/cover_strip.dart';

import '../ui_harness/harness.dart';

Widget card({
  String id = 'team-1',
  String? headerUrl,
  String? coverPreset,
  bool showCover = true,
  Widget? trailing,
  VoidCallback? onTap,
}) => Padding(
  padding: const EdgeInsets.all(16),
  child: Align(
    alignment: Alignment.topCenter,
    child: CoverCard(
      docId: id,
      headerUrl: headerUrl,
      coverPreset: coverPreset,
      showCover: showCover,
      title: 'Seattle Mixtape',
      subtitle: 'Mixed · Club · Seattle',
      trailing: trailing,
      onTap: onTap ?? () {},
    ),
  ),
);

Color fillOf(WidgetTester tester) => tester
    .widget<ColoredBox>(
      find
          .descendant(
            of: find.byType(CoverArt),
            matching: find.byType(ColoredBox),
          )
          .first,
    )
    .color;

void main() {
  group('CoverStrip source order', () {
    testWidgets('an uploaded photo wins over a design', (tester) async {
      await pumpInApp(
        tester,
        card(headerUrl: 'https://example.com/h.jpg', coverPreset: 'park'),
      );
      expect(find.byType(CoverArt), findsNothing);
      final image = tester.widget<Image>(
        find.descendant(
          of: find.byType(CoverStrip),
          matching: find.byType(Image),
        ),
      );
      // Decoded no wider than the tile: 360 - 2 * 16 at a pixel ratio of 1.
      expect(image.image, isA<ResizeImage>());
      expect((image.image as ResizeImage).width, 328);
    });

    testWidgets('a design draws its thumb on its fallback colour', (
      tester,
    ) async {
      await pumpInApp(tester, card(coverPreset: 'park'));
      final art = tester.widget<CoverArt>(find.byType(CoverArt));
      expect(art.design, const CoverDesign('park'));
      expect(art.thumb, isTrue);
      // No bucket in tests: the fallback colour is all that paints.
      expect(fillOf(tester), coverPresetById('park')!.fallback);
    });

    testWidgets('no choice draws the default design for the doc id', (
      tester,
    ) async {
      await pumpInApp(tester, card(id: 'abc'));
      final art = tester.widget<CoverArt>(find.byType(CoverArt));
      expect(art.design.id, defaultCoverPreset('abc'));
    });

    testWidgets('an unknown well-formed id draws on the neutral colour', (
      tester,
    ) async {
      await pumpInApp(tester, card(coverPreset: 'brand-new-design'));
      final art = tester.widget<CoverArt>(find.byType(CoverArt));
      expect(art.design, const CoverDesign('brand-new-design', known: false));
      expect(fillOf(tester), AppColors.light.field);
    });

    testWidgets('no cover data means no strip', (tester) async {
      await pumpInApp(tester, card(showCover: false));
      expect(find.byType(CoverStrip), findsNothing);
      expect(find.byType(CoverArt), findsNothing);
      expect(find.text('Seattle Mixtape'), findsOneWidget);
    });
  });

  group('CoverStrip geometry', () {
    Future<double> heightAt(WidgetTester tester, double width) async {
      await pumpInApp(
        tester,
        Align(
          alignment: Alignment.topLeft,
          child: SizedBox(
            width: width,
            child: const CoverStrip(docId: 'x', coverPreset: 'park'),
          ),
        ),
        width: 1400,
      );
      return tester.getSize(find.byType(CoverStrip)).height;
    }

    testWidgets('is about width / 5.5, clamped to 56 to 72', (tester) async {
      expect(await heightAt(tester, 200), 56);
      expect(await heightAt(tester, 330), closeTo(60, 0.01));
      expect(await heightAt(tester, 1000), 72);
    });
  });

  group('CoverCard', () {
    testWidgets('the strip is excluded from semantics', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpInApp(tester, card(coverPreset: 'park'));
      expect(
        find.descendant(
          of: find.byType(CoverStrip),
          matching: find.byType(ExcludeSemantics),
        ),
        findsWidgets,
      );
      handle.dispose();
    });

    testWidgets('is one tap target of at least 48 and fires onTap', (
      tester,
    ) async {
      var taps = 0;
      await pumpInApp(tester, card(onTap: () => taps++));
      final size = tester.getSize(find.byType(InkWell));
      expect(size.height, greaterThanOrEqualTo(48));
      await tester.tap(find.text('Seattle Mixtape'));
      expect(taps, 1);
    });

    testWidgets('a trailing action keeps its own target', (tester) async {
      var taps = 0, joins = 0;
      await pumpInApp(
        tester,
        card(
          onTap: () => taps++,
          trailing: FilledButton(
            onPressed: () => joins++,
            child: const Text('Join'),
          ),
        ),
      );
      await tester.tap(find.text('Join'));
      expect(joins, 1);
      expect(taps, 0);
      expect(
        tester.getSize(find.widgetWithText(FilledButton, 'Join')).height,
        greaterThanOrEqualTo(48),
      );
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('fits at text scale 2.0, ${theme.name}', (tester) async {
        await expectNoOverflowWithLargeText(
          tester,
          card(
            coverPreset: 'park',
            // Capped as the results page caps it, so big text wraps the label.
            trailing: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 140),
              child: FilledButton(
                onPressed: () {},
                child: const Text('Ask to join', textAlign: TextAlign.center),
              ),
            ),
          ),
          theme: theme,
        );
      });
    }
  });
}
