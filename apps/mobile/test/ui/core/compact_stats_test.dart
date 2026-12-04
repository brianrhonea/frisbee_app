import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/ui/avatar.dart';
import 'package:frisbee_app/ui/core/ui/compact_stats.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';

import '../../ui_harness/harness.dart';

Widget _header({
  String title = 'Jamie Carter',
  void Function(String)? onTap,
  int cells = 3,
}) => SingleChildScrollView(
  child: CoverHeader(
    title: title,
    subtitle: '@jamiecarter',
    avatarSize: 120,
    avatarGap: 6,
    avatar: const Avatar(name: 'Jamie Carter', size: 120, decorative: true),
    trailingWidth: CompactStats.estimatedWidth(cells),
    trailing: CompactStats(
      stats: [
        if (cells > 2) const CompactStat(value: '12', label: 'Posts'),
        CompactStat(
          value: '340',
          label: 'Followers',
          onTap: onTap == null ? null : () => onTap('followers'),
        ),
        CompactStat(
          value: '85',
          label: 'Following',
          onTap: onTap == null ? null : () => onTap('following'),
        ),
      ],
    ),
  ),
);

void main() {
  testWidgets('three cells with hairline dividers on a bordered card', (
    t,
  ) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header());
    expect(find.text('12'), findsOneWidget);
    expect(find.text('Posts'), findsOneWidget);
    expect(find.text('340'), findsOneWidget);
    expect(find.text('Followers'), findsOneWidget);
    expect(find.text('85'), findsOneWidget);
    expect(find.text('Following'), findsOneWidget);
    expect(find.byType(VerticalDivider), findsNWidgets(2));
    final card = t.widget<DecoratedBox>(
      find
          .descendant(
            of: find.byType(CompactStats),
            matching: find.byType(DecoratedBox),
          )
          .first,
    );
    final decoration = card.decoration as BoxDecoration;
    expect(decoration.border, isNotNull);
    expect(decoration.borderRadius, BorderRadius.circular(14));
  });

  testWidgets('on a phone the card sits on the same row as the name', (
    t,
  ) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header());
    expect(t.takeException(), isNull);
    final name = t.getRect(find.text('Jamie Carter'));
    final card = t.getRect(find.byType(CompactStats));
    // Beside it (not below), right-aligned.
    expect(card.top, lessThan(name.bottom));
    expect(card.left, greaterThan(name.right));
    expect(card.right, closeTo(360 - 16, 1));
  });

  testWidgets('the cells are at least 44 px tall and wide', (t) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header(onTap: (_) {}));
    for (final label in ['Followers', 'Following']) {
      final size = t.getSize(
        find.ancestor(of: find.text(label), matching: find.byType(InkWell)),
      );
      expect(size.width, greaterThanOrEqualTo(44), reason: label);
      expect(size.height, greaterThanOrEqualTo(44), reason: label);
    }
  });

  testWidgets('Followers and Following are tappable when given a handler', (
    t,
  ) async {
    await loadAppFonts(t);
    final taps = <String>[];
    await pumpInApp(t, _header(onTap: taps.add));
    await t.tap(find.text('Followers'));
    await t.tap(find.text('Following'));
    expect(taps, ['followers', 'following']);
  });

  testWidgets('without handlers nothing is a button', (t) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header());
    expect(find.byType(InkWell), findsNothing);
  });

  testWidgets('each cell reads as "value, label"', (t) async {
    final handle = t.ensureSemantics();
    await loadAppFonts(t);
    await pumpInApp(t, _header(onTap: (_) {}));
    expect(find.bySemanticsLabel('340, Followers'), findsOneWidget);
    expect(find.bySemanticsLabel('85, Following'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('at 200% text the card drops below the name, no overflow', (
    t,
  ) async {
    await loadAppFonts(t);
    await expectNoOverflowWithLargeText(t, _header(), width: 360);
    final name = t.getRect(find.text('Jamie Carter'));
    final card = t.getRect(find.byType(CompactStats));
    expect(card.top, greaterThanOrEqualTo(name.bottom));
    expect(card.right, lessThanOrEqualTo(360));
  });

  testWidgets('at 200% a long name wraps and the card still fits', (t) async {
    await loadAppFonts(t);
    await expectNoOverflowWithLargeText(
      t,
      _header(title: 'Alexandria Montgomery-Featherstonehaugh'),
      width: 360,
      theme: GoldenTheme.dark,
    );
  });

  testWidgets('a very narrow screen drops the card below the name', (t) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header(), width: 280);
    expect(t.takeException(), isNull);
    final name = t.getRect(find.text('Jamie Carter'));
    final card = t.getRect(find.byType(CompactStats));
    expect(card.top, greaterThanOrEqualTo(name.bottom));
  });

  testWidgets('a long name wraps beside the card instead of overflowing', (
    t,
  ) async {
    await loadAppFonts(t);
    await pumpInApp(
      t,
      _header(title: 'Alexandria Montgomery-Featherstonehaugh'),
      width: 390,
    );
    expect(t.takeException(), isNull);
  });

  testWidgets('six-digit counts do not overflow or squeeze the name', (
    t,
  ) async {
    await loadAppFonts(t);
    for (final w in [320.0, 360.0, 390.0]) {
      await pumpInApp(
        t,
        SingleChildScrollView(
          child: CoverHeader(
            title: 'Alexandria Montgomery',
            subtitle: '@alexandriamontgomery',
            avatarSize: 120,
            avatar: const Avatar(name: 'A M', size: 120),
            trailingWidth: CompactStats.estimatedWidth(3),
            trailing: const CompactStats(
              stats: [
                CompactStat(value: '123456', label: 'Posts'),
                CompactStat(value: '654321', label: 'Followers'),
                CompactStat(value: '999999', label: 'Following'),
              ],
            ),
          ),
        ),
        width: w,
      );
      expect(t.takeException(), isNull, reason: 'width $w');
    }
  });

  testWidgets('two cells when there are no posts to count', (t) async {
    await loadAppFonts(t);
    await pumpInApp(t, _header(cells: 2));
    expect(find.byType(VerticalDivider), findsOneWidget);
    expect(find.text('Posts'), findsNothing);
    expect(t.takeException(), isNull);
  });

  for (final theme in GoldenTheme.values) {
    testWidgets('meets accessibility guidelines, ${theme.name}', (t) async {
      await pumpInApp(t, _header(onTap: (_) {}), theme: theme);
      await expectAccessible(t);
    });
  }
}
