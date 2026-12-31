// C5: CoverHeader.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/ui/avatar.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';

import '../../ui_harness/harness.dart';

Widget _header({
  String? coverUrl,
  String? subtitle = 'Seattle · Mixed club',
  List<Widget> actions = const [],
  String title = 'Northside Flyers',
}) => SingleChildScrollView(
  child: CoverHeader(
    title: title,
    subtitle: subtitle,
    coverUrl: coverUrl,
    actions: actions,
    avatar: const Avatar(name: 'Northside Flyers', size: 72),
  ),
);

Widget _gallery() => Padding(
  padding: const EdgeInsets.all(16),
  child: SingleChildScrollView(
    child: Column(
      children: [
        CoverHeader(
          title: 'Ana Rivera',
          subtitle: '@ana · Seattle',
          avatar: const Avatar(name: 'Ana Rivera', size: 72),
          actions: [
            OutlinedButton(onPressed: () {}, child: const Text('Follow')),
          ],
        ),
        const SizedBox(height: 24),
        CoverHeader(
          title: 'A very long team name that has to wrap onto two lines',
          avatar: const Avatar(name: 'Long Name', size: 72),
          // A photo that fails to load falls back to the band.
          coverUrl: 'https://invalid.test/cover.png',
        ),
      ],
    ),
  ),
);

void main() {
  testWidgets('gallery goldens, light and dark', skip: goldenSkip != null, (
    t,
  ) async {
    await expectGoldens(t, _gallery(), 'cover_header_gallery', height: 640);
  });

  testWidgets('shows the title, subtitle, avatar and actions', (t) async {
    await pumpInApp(
      t,
      _header(
        actions: [TextButton(onPressed: () {}, child: const Text('Join'))],
      ),
    );
    expect(find.text('Northside Flyers'), findsOneWidget);
    expect(find.text('Seattle · Mixed club'), findsOneWidget);
    expect(find.byType(Avatar), findsOneWidget);
    expect(find.text('Join'), findsOneWidget);
  });

  testWidgets('without a photo, or with a broken one, there is a band', (
    t,
  ) async {
    await pumpInApp(t, _header());
    expect(find.byType(Image), findsNothing);
    await pumpInApp(t, _header(coverUrl: 'https://invalid.test/c.png'));
    expect(t.takeException(), isNull);
    expect(find.text('Northside Flyers'), findsOneWidget);
  });

  testWidgets('the title is a header; the cover is not read', (t) async {
    final handle = t.ensureSemantics();
    await pumpInApp(t, _header());
    expect(
      t.getSemantics(find.text('Northside Flyers')),
      matchesSemantics(
        isHeader: true,
        label: 'Northside Flyers\nSeattle · Mixed club',
      ),
    );
    handle.dispose();
  });

  testWidgets('at 200% text the actions drop under the title and wrap', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(360, 800));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await pumpInApp(
      t,
      MediaQuery(
        data: const MediaQueryData(
          size: Size(360, 800),
          textScaler: TextScaler.linear(2),
        ),
        child: _header(
          actions: [
            OutlinedButton(onPressed: () {}, child: const Text('Follow')),
            OutlinedButton(onPressed: () {}, child: const Text('Message')),
            OutlinedButton(onPressed: () {}, child: const Text('Share')),
          ],
        ),
      ),
    );
    expect(t.takeException(), isNull);
    final title = t.getTopLeft(find.text('Northside Flyers')).dy;
    expect(t.getTopLeft(find.text('Follow')).dy, greaterThan(title));
  });

  for (final theme in GoldenTheme.values) {
    testWidgets('meets accessibility guidelines, ${theme.name}', (t) async {
      await pumpInApp(
        t,
        _header(
          actions: [TextButton(onPressed: () {}, child: const Text('Join'))],
        ),
        theme: theme,
      );
      await expectAccessible(t);
    });
  }

  testWidgets('fits at text scale 2.0', (t) async {
    await expectNoOverflowWithLargeText(
      t,
      _header(
        title: 'A very long team name that has to wrap onto two lines',
        actions: [TextButton(onPressed: () {}, child: const Text('Join'))],
      ),
    );
    await expectNoOverflowWithLargeText(t, _header(), theme: GoldenTheme.dark);
  });

  group('cover shape', () {
    Future<double> coverHeightAt(WidgetTester t, double width) async {
      await pumpInApp(t, _header(), width: width, height: 900);
      return t.getSize(find.byType(ClipRRect).first).height;
    }

    testWidgets('is 3:1 of its width', (t) async {
      expect(await coverHeightAt(t, 390), closeTo(130, 0.01));
      expect(await coverHeightAt(t, 360), closeTo(120, 0.01));
      expect(await coverHeightAt(t, 600), closeTo(200, 0.01));
    });

    testWidgets('stops at 220 and keeps 220 on wide screens', (t) async {
      expect(await coverHeightAt(t, 660), closeTo(220, 0.01));
      expect(await coverHeightAt(t, 1000), 220);
      expect(await coverHeightAt(t, 1280), 220);
    });

    testWidgets('the photo fills the cover, centred, trimmed top and bottom', (
      t,
    ) async {
      await pumpInApp(
        t,
        _header(coverUrl: 'https://invalid.test/c.png'),
        width: 1200,
        height: 900,
      );
      final image = t.widget<Image>(find.byType(Image));
      expect(image.fit, BoxFit.cover);
      expect(image.alignment, Alignment.center);
    });

    testWidgets('an explicit coverHeight still wins', (t) async {
      await pumpInApp(
        t,
        const CoverHeader(
          title: 'T',
          coverHeight: 90,
          avatar: Avatar(name: 'T', size: 72),
        ),
        width: 800,
      );
      expect(t.getSize(find.byType(ClipRRect).first).height, 90);
    });
  });

  testWidgets('a 120 px avatar overlaps the cover by half, then 6 px gap', (
    t,
  ) async {
    await pumpInApp(
      t,
      const SingleChildScrollView(
        child: CoverHeader(
          title: 'Jamie',
          avatarSize: 120,
          avatarGap: 6,
          avatar: Avatar(name: 'Jamie', size: 120),
        ),
      ),
      width: 390,
      height: 900,
    );
    final cover = t.getRect(find.byType(ClipRRect).first);
    final avatar = t.getRect(find.byType(Avatar));
    expect(avatar.height, 120);
    expect(cover.bottom - avatar.top, closeTo(60, 0.01));
    expect(
      t.getTopLeft(find.text('Jamie')).dy - avatar.bottom,
      closeTo(6, 0.01),
    );
  });
}
