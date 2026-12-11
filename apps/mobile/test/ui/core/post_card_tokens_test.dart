// Post card tokens (owner decision D3, 2026-12-10): mirrors the website's
// --radius-card, --radius-photo, --card-raised, --shadow-card and
// --photo-placeholder. See docs/specifications/design-tokens.md.
import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

double _lum(Color c) {
  double ch(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

double _ratio(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  test('radii', () {
    expect(AppRadius.postCard, 20);
    expect(AppRadius.postPhoto, 14);
    expect(AppRadius.card, 16, reason: 'existing token unchanged');
    expect(AppRadius.control, 12, reason: 'existing token unchanged');
  });

  test('light values', () {
    const c = PostCardTokens.light;
    expect(c.surface, const Color(0xFFFFFFFF));
    expect(c.surface, AppColors.light.card);
    expect(c.photoPlaceholder, const Color(0xFFE4E4E7));
    expect(c.photoPlaceholder, AppColors.light.field);
    expect(c.shadow, hasLength(2));
    expect(c.shadow[0].offset, const Offset(0, 1));
    expect(c.shadow[0].blurRadius, 2);
    expect(c.shadow[0].color, const Color(0x0F18181B));
    expect(c.shadow[1].offset, const Offset(0, 4));
    expect(c.shadow[1].blurRadius, 16);
    expect(c.shadow[1].color, const Color(0x0D18181B));
  });

  test('dark values: lighter surface, no shadow', () {
    const c = PostCardTokens.dark;
    expect(c.surface, const Color(0xFF27272A));
    expect(c.surface, AppColors.dark.field);
    expect(c.surface, isNot(AppColors.dark.card));
    expect(c.photoPlaceholder, const Color(0xFF3F3F46));
    expect(c.photoPlaceholder, AppColors.dark.border);
    expect(c.shadow, isEmpty);
  });

  test('existing card values are unchanged', () {
    expect(AppColors.light.card, const Color(0xFFFFFFFF));
    expect(AppColors.dark.card, const Color(0xFF18181B));
  });

  test('ink and muted on the raised surface are at least 4.5:1', () {
    final pairs = {
      PostCardTokens.light: AppColors.light,
      PostCardTokens.dark: AppColors.dark,
    };
    for (final e in pairs.entries) {
      final s = e.key.surface, c = e.value;
      expect(_ratio(c.ink, s), greaterThanOrEqualTo(4.5));
      expect(_ratio(c.ink2, s), greaterThanOrEqualTo(4.5));
      expect(_ratio(c.muted, s), greaterThanOrEqualTo(4.5));
    }
  });

  testWidgets('of(context) follows the theme brightness', (tester) async {
    late PostCardTokens seen;
    for (final b in [Brightness.light, Brightness.dark]) {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: b),
          home: Builder(
            key: UniqueKey(),
            builder: (c) {
              seen = PostCardTokens.of(c);
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        seen,
        b == Brightness.dark ? PostCardTokens.dark : PostCardTokens.light,
      );
    }
  });
}
