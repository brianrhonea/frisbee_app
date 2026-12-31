// Ready-made cover designs: the picker, CoverArt and the header drawing them.
// The artwork itself comes from Firebase Storage and can't load in tests, so
// goldens show each design's fallback colour (what a phone shows while it
// loads or offline).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';
import 'package:frisbee_app/ui/core/ui/avatar.dart';
import 'package:frisbee_app/ui/core/ui/cover_art.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';
import 'package:frisbee_app/ui/core/ui/cover_picker.dart';
import 'package:provider/provider.dart';

import '../../ui_harness/harness.dart';

Widget _picker({String? current, ValueChanged<String>? onPick}) =>
    CoverPicker(current: current, onPick: onPick ?? (_) {});

Widget _header({EffectiveCover? cover}) => SingleChildScrollView(
  child: CoverHeader(
    title: 'Northside Flyers',
    subtitle: 'Seattle · Mixed club',
    cover: cover,
    avatar: const Avatar(name: 'Northside Flyers', size: 72),
  ),
);

Widget _withBucket(Widget child) => Provider<CoverBucket?>.value(
  value: const CoverBucket('test-bucket.firebasestorage.app'),
  child: child,
);

void main() {
  group('CoverPicker', () {
    testWidgets('lists every design, grouped, in the shared order', (t) async {
      await pumpInApp(t, _picker(), height: 4000);
      for (final p in coverPresets) {
        expect(find.bySemanticsLabel(p.name), findsOneWidget, reason: p.id);
      }
      // Scenes, then Sport, then Colors.
      final headings = [
        for (final g in CoverGroup.values) t.getTopLeft(find.text(g.label)).dy,
      ];
      expect(headings, [...headings]..sort());
      // Within a group the order follows the list: the later scenes come
      // after the earlier ones, and before Sport.
      double top(String name) => t
          .getTopLeft(
            find.descendant(
              of: find.byType(CoverPicker),
              matching: find.text(name),
            ),
          )
          .dy;
      expect(top('Golden hour'), lessThan(top('Aerial Field')));
      expect(top('Aerial Field'), lessThan(top('Sunset huck')));
      expect(top('Summer Flight'), lessThan(top('Indigo')));
    });

    testWidgets('marks the chosen design and only that one', (t) async {
      final handle = t.ensureSemantics();
      await pumpInApp(t, _picker(current: 'beach'), height: 4000);
      expect(
        t.getSemantics(find.bySemanticsLabel('Beach')),
        isSemantics(
          label: 'Beach',
          isButton: true,
          isSelected: true,
          hasSelectedState: true,
          hasTapAction: true,
        ),
      );
      expect(find.byIcon(Icons.check), findsOneWidget);
      handle.dispose();
    });

    testWidgets('marks nothing when no design is chosen', (t) async {
      await pumpInApp(t, _picker(), height: 4000);
      expect(find.byIcon(Icons.check), findsNothing);
    });

    testWidgets('tapping a design reports its id', (t) async {
      final picked = <String>[];
      await pumpInApp(t, _picker(onPick: picked.add), height: 4000);
      await t.tap(find.bySemanticsLabel('Disc pattern'));
      await t.tap(find.bySemanticsLabel('Light gray'));
      expect(picked, ['disc-pattern', 'solid-zinc']);
    });

    testWidgets('tiles are labelled buttons (accessibility)', (t) async {
      await pumpInApp(t, _picker(current: 'park'), height: 4000);
      await expectAccessible(t);
    });

    testWidgets('large text does not overflow', (t) async {
      await expectNoOverflowWithLargeText(t, _picker(), height: 1200);
    });

    testWidgets('goldens, light and dark', skip: goldenSkip != null, (t) async {
      await expectGoldens(
        t,
        _picker(current: 'field-lines'),
        'cover_picker',
        height: 1540,
      );
    });
  });

  group('CoverArt', () {
    testWidgets('without a bucket it is the fallback colour', (t) async {
      await pumpInApp(
        t,
        const SizedBox(
          height: 100,
          child: CoverArt(design: CoverDesign('beach')),
        ),
      );
      expect(find.byType(Image), findsNothing);
      final box = t.widget<ColoredBox>(
        find.descendant(
          of: find.byType(CoverArt),
          matching: find.byType(ColoredBox),
        ),
      );
      expect(box.color, const Color(0xFFA2D3C7));
    });

    testWidgets('with a bucket it asks Storage for the full or thumb image', (
      t,
    ) async {
      await pumpInApp(
        t,
        _withBucket(
          const Column(
            children: [
              SizedBox(
                height: 80,
                child: CoverArt(design: CoverDesign('beach')),
              ),
              SizedBox(
                height: 80,
                child: CoverArt(design: CoverDesign('beach'), thumb: true),
              ),
            ],
          ),
        ),
      );
      final urls = [
        for (final i in t.widgetList<Image>(find.byType(Image)))
          (i.image as NetworkImage).url,
      ];
      expect(urls, [
        'https://firebasestorage.googleapis.com/v0/b/test-bucket.firebasestorage.app/o/covers%2Fv1%2Fbeach.webp?alt=media',
        'https://firebasestorage.googleapis.com/v0/b/test-bucket.firebasestorage.app/o/covers%2Fv1%2Fbeach.thumb.webp?alt=media',
      ]);
    });

    testWidgets('a picture that fails to load leaves the fallback colour', (
      t,
    ) async {
      await pumpInApp(
        t,
        _withBucket(
          const SizedBox(
            height: 100,
            child: CoverArt(design: CoverDesign('beach')),
          ),
        ),
      );
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      expect(t.takeException(), isNull);
      expect(
        find.descendant(
          of: find.byType(CoverArt),
          matching: find.byType(ColoredBox),
        ),
        findsWidgets,
      );
    });

    testWidgets('a design this app does not list gets a neutral colour', (
      t,
    ) async {
      await pumpInApp(
        t,
        const SizedBox(
          height: 100,
          child: CoverArt(design: CoverDesign('future-design', known: false)),
        ),
      );
      expect(t.takeException(), isNull);
      expect(find.byType(CoverArt), findsOneWidget);
    });

    testWidgets('it is not read aloud', (t) async {
      final handle = t.ensureSemantics();
      await pumpInApp(
        t,
        const SizedBox(
          height: 100,
          child: CoverArt(design: CoverDesign('beach')),
        ),
      );
      expect(find.bySemanticsLabel(RegExp('Beach')), findsNothing);
      handle.dispose();
    });
  });

  group('CoverHeader with a cover', () {
    testWidgets('a design draws CoverArt, a photo an image, none the band', (
      t,
    ) async {
      await pumpInApp(t, _header(cover: const CoverDesign('grad-ocean')));
      expect(find.byType(CoverArt), findsOneWidget);

      await pumpInApp(
        t,
        _header(cover: const CoverPhoto('https://invalid.test/c.png')),
      );
      expect(find.byType(CoverArt), findsNothing);
      expect(find.byType(Image), findsOneWidget);

      await pumpInApp(t, _header());
      expect(find.byType(CoverArt), findsNothing);
      expect(find.byType(Image), findsNothing);
    });

    testWidgets('the cover is not read; the title is', (t) async {
      final handle = t.ensureSemantics();
      await pumpInApp(t, _header(cover: const CoverDesign('grad-ocean')));
      expect(find.bySemanticsLabel('Northside Flyers'), findsOneWidget);
      handle.dispose();
    });

    testWidgets(
      'goldens with a design, light and dark',
      skip: goldenSkip != null,
      (t) async {
        await expectGoldens(
          t,
          _header(cover: const CoverDesign('grad-indigo')),
          'cover_header_design',
          height: 300,
        );
      },
    );
  });
}
