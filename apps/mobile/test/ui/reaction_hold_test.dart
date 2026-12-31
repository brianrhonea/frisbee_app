import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/reaction_button.dart';
import 'package:frisbee_app/ui/core/ui/reaction_picker.dart';
import 'package:frisbee_app/ui/posts/view_models/reactions_controller.dart';

import '../testing/reaction_fakes.dart';

/// Hold Like and slide along the bar (LinkedIn style): lift on an emoji to
/// react; lift anywhere else to close with no change.
void main() {
  late FakeReactionBackend backend;
  late ReactionsController controller;
  late List<String> haptics;
  const target = ReactionTarget.post('p1');

  setUp(() {
    backend = FakeReactionBackend();
    controller = ReactionsController(backend: backend);
    haptics = [];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
          if (call.method == 'HapticFeedback.vibrate') {
            haptics.add('${call.arguments}');
          }
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
    controller.dispose();
  });

  Future<void> pump(
    WidgetTester tester, {
    Alignment at = Alignment.center,
    bool reduceMotion = false,
    bool scrollable = false,
    ThemeData? theme,
    double width = 400,
    double textScale = 1,
  }) async {
    tester.view.physicalSize = Size(width, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final button = ReactionButton(
      controller: controller,
      target: target,
      live: ReactionSummary.empty,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: theme ?? AppTheme.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            size: Size(width, 800),
            textScaler: TextScaler.linear(textScale),
            disableAnimations: reduceMotion,
          ),
          child: child!,
        ),
        home: Scaffold(
          body: scrollable
              ? ListView(children: [const SizedBox(height: 300), button])
              : Align(alignment: at, child: button),
        ),
      ),
    );
    await tester.pump();
  }

  Finder cell(ReactionType t) => find.byKey(Key('reaction-${t.wire}'));
  Finder picker() => find.byKey(const Key('reaction-picker'));

  /// Press and hold Like until the bar opens; returns the gesture.
  Future<TestGesture> hold(WidgetTester tester) async {
    final g = await tester.startGesture(
      tester.getCenter(find.byType(TextButton)),
    );
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
    await tester.pump(AppMotion.fast);
    return g;
  }

  double scaleOf(WidgetTester tester, ReactionType t) {
    final scale = tester.widget<AnimatedScale>(
      find.descendant(of: cell(t), matching: find.byType(AnimatedScale)),
    );
    return scale.scale;
  }

  group('hold and slide', () {
    testWidgets('holding opens the bar with a medium haptic, still held', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      expect(picker(), findsOneWidget);
      expect(haptics, ['HapticFeedbackType.mediumImpact']);
      expect(backend.setCalls, isEmpty);
      await g.up();
      await tester.pumpAndSettle();
    });

    testWidgets('slide across several emoji, lift on one: reacts with it', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      for (final t in [
        ReactionType.like,
        ReactionType.love,
        ReactionType.fire,
      ]) {
        await g.moveTo(tester.getCenter(cell(t)));
        await tester.pump();
      }
      await g.up();
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);
      expect(backend.setCalls, [(target.key, ReactionType.fire)]);
      expect(controller.myReaction(target), ReactionType.fire);
    });

    testWidgets('the highlight follows the finger, with a tick per change', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      for (final t in ReactionType.values) {
        expect(scaleOf(tester, t), 1);
      }
      await g.moveTo(tester.getCenter(cell(ReactionType.love)));
      await tester.pump();
      await tester.pump(AppMotion.fast);
      expect(scaleOf(tester, ReactionType.love), ReactionPicker.hoverScale);
      expect(scaleOf(tester, ReactionType.fire), 1);
      // Moving inside the same emoji doesn't tick again.
      await g.moveBy(const Offset(2, 0));
      await tester.pump();
      await g.moveTo(tester.getCenter(cell(ReactionType.fire)));
      await tester.pump();
      await tester.pump(AppMotion.fast);
      expect(scaleOf(tester, ReactionType.love), 1);
      expect(scaleOf(tester, ReactionType.fire), ReactionPicker.hoverScale);
      expect(haptics, [
        'HapticFeedbackType.mediumImpact',
        'HapticFeedbackType.selectionClick',
        'HapticFeedbackType.selectionClick',
      ]);
      // Off the bar: nothing is raised.
      await g.moveTo(const Offset(5, 700));
      await tester.pump();
      await tester.pump(AppMotion.fast);
      for (final t in ReactionType.values) {
        expect(scaleOf(tester, t), 1);
      }
      await g.up();
      await tester.pumpAndSettle();
    });

    testWidgets('lifting on your current reaction takes it back', (
      tester,
    ) async {
      backend.mine[target.key] = ReactionType.love;
      backend.counts[target.key] = {ReactionType.love: 1};
      await pump(tester);
      await tester.pump();
      final g = await hold(tester);
      await g.moveTo(tester.getCenter(cell(ReactionType.love)));
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(target.key, null)]);
      expect(controller.myReaction(target), isNull);
    });

    testWidgets('lifting outside the bar closes it, no change', (tester) async {
      await pump(tester);
      final g = await hold(tester);
      await g.moveTo(tester.getCenter(cell(ReactionType.fire)));
      await tester.pump();
      await g.moveTo(const Offset(20, 700));
      await g.up();
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);
      expect(backend.setCalls, isEmpty);
    });

    testWidgets('lifting without sliding leaves the bar open to tap', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      expect(picker(), findsOneWidget);
      await g.up();
      await tester.pumpAndSettle();
      expect(picker(), findsOneWidget, reason: 'a way to pick without drag');
      expect(backend.setCalls, isEmpty);
      await tester.tap(cell(ReactionType.haha));
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);
      expect(backend.setCalls, [(target.key, ReactionType.haha)]);
    });

    testWidgets('the open bar closes on a tap outside, and on Back', (
      tester,
    ) async {
      await pump(tester);
      var g = await hold(tester);
      await g.up();
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(20, 700));
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);

      g = await hold(tester);
      await g.up();
      await tester.pumpAndSettle();
      expect(picker(), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);
      expect(backend.setCalls, isEmpty);
    });

    testWidgets('slid onto the bar then off it: lifting closes, no change', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      await g.moveTo(tester.getCenter(cell(ReactionType.wow)));
      await g.moveTo(const Offset(20, 700));
      await g.up();
      await tester.pumpAndSettle();
      expect(picker(), findsNothing, reason: 'not left open after a slide');
      expect(backend.setCalls, isEmpty);
    });

    testWidgets('a cancelled gesture closes the bar', (tester) async {
      await pump(tester);
      final g = await hold(tester);
      await g.cancel();
      await tester.pumpAndSettle();
      expect(picker(), findsNothing);
      expect(backend.setCalls, isEmpty);
    });

    testWidgets('leaving the screen mid-hold closes the bar', (tester) async {
      await pump(tester);
      final g = await hold(tester);
      expect(picker(), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      expect(picker(), findsNothing);
      await g.up();
      expect(tester.takeException(), isNull);
    });

    testWidgets('a tap still gives a 👍 and does not open the bar', (
      tester,
    ) async {
      await pump(tester);
      await tester.tap(find.byType(TextButton));
      await tester.pump();
      await tester.pump();
      expect(picker(), findsNothing);
      expect(backend.setCalls, [(target.key, ReactionType.like)]);
    });

    testWidgets('a disabled button does not open the bar', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Center(
              child: ReactionButton(
                controller: controller,
                target: target,
                live: ReactionSummary.empty,
                enabled: false,
              ),
            ),
          ),
        ),
      );
      final g = await tester.startGesture(
        tester.getCenter(find.byType(TextButton)),
      );
      await tester.pump(kLongPressTimeout + const Duration(seconds: 1));
      expect(picker(), findsNothing);
      await g.up();
    });

    testWidgets('works inside a scrolling list (the finger is not a drag)', (
      tester,
    ) async {
      await pump(tester, scrollable: true);
      final g = await hold(tester);
      expect(picker(), findsOneWidget);
      await g.moveTo(tester.getCenter(cell(ReactionType.clap)));
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(target.key, ReactionType.clap)]);
    });
  });

  group('placement and motion', () {
    testWidgets('the bar sits above the button where there is room', (
      tester,
    ) async {
      await pump(tester);
      final g = await hold(tester);
      final bar = tester.getRect(picker());
      final btn = tester.getRect(find.byType(TextButton));
      expect(bar.bottom, lessThanOrEqualTo(btn.top));
      await g.up();
      await tester.pumpAndSettle();
    });

    testWidgets('near the top of the screen the bar sits below the button', (
      tester,
    ) async {
      await pump(tester, at: Alignment.topLeft);
      final g = await hold(tester);
      final bar = tester.getRect(picker());
      final btn = tester.getRect(find.byType(TextButton));
      expect(bar.top, greaterThanOrEqualTo(btn.bottom));
      // Sliding there still works.
      await g.moveTo(tester.getCenter(cell(ReactionType.haha)));
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(target.key, ReactionType.haha)]);
    });

    testWidgets('reduced motion: the highlight is instant', (tester) async {
      await pump(tester, reduceMotion: true);
      final g = await hold(tester);
      await g.moveTo(tester.getCenter(cell(ReactionType.wow)));
      await tester.pump();
      final scale = tester.widget<AnimatedScale>(
        find.descendant(
          of: cell(ReactionType.wow),
          matching: find.byType(AnimatedScale),
        ),
      );
      expect(scale.duration, Duration.zero);
      expect(scale.scale, ReactionPicker.hoverScale);
      await g.up();
      await tester.pumpAndSettle();
    });

    testWidgets('the hovered emoji has an accent ring, even with no motion', (
      tester,
    ) async {
      await pump(tester, reduceMotion: true);
      final g = await hold(tester);
      await g.moveTo(tester.getCenter(cell(ReactionType.wow)));
      await tester.pump();
      final box = tester.widget<Container>(
        find.descendant(
          of: cell(ReactionType.wow),
          matching: find.byType(Container),
        ),
      );
      final deco = box.decoration! as BoxDecoration;
      final c = AppTheme.light.extension<AppColors>()!;
      expect(deco.border, Border.all(color: c.accent, width: 2));
      final other = tester.widget<Container>(
        find.descendant(
          of: cell(ReactionType.fire),
          matching: find.byType(Container),
        ),
      );
      expect(other.decoration, isNull);
      await g.up();
      await tester.pumpAndSettle();
    });

    testWidgets('normal motion uses the fast token', (tester) async {
      await pump(tester);
      final g = await hold(tester);
      final scale = tester.widget<AnimatedScale>(
        find.descendant(
          of: cell(ReactionType.wow),
          matching: find.byType(AnimatedScale),
        ),
      );
      expect(scale.duration, AppMotion.fast);
      await g.up();
      await tester.pumpAndSettle();
    });
  });

  group('themes and large text', () {
    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('the held bar uses the $name theme tokens', (tester) async {
        await pump(tester, theme: theme);
        final g = await hold(tester);
        final c = theme.extension<AppColors>()!;
        final material = tester.widget<Material>(picker());
        expect(material.color, c.card);
        await g.moveTo(tester.getCenter(cell(ReactionType.fire)));
        await tester.pump();
        await tester.pump(AppMotion.fast);
        final lifted = tester.widget<Container>(
          find.descendant(
            of: cell(ReactionType.fire),
            matching: find.byType(Container),
          ),
        );
        expect(
          (lifted.decoration! as BoxDecoration).color,
          c.accentSoft,
          reason: 'the emoji under the finger is highlighted',
        );
        await g.up();
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('at 200% text on a 320 wide screen the bar stays on screen '
        'and 48 dp, and sliding still picks', (tester) async {
      await pump(tester, width: 320, textScale: 2, at: Alignment.centerRight);
      final g = await hold(tester);
      final bar = tester.getRect(picker());
      expect(bar.left, greaterThanOrEqualTo(0));
      expect(bar.right, lessThanOrEqualTo(320));
      expect(tester.getSize(cell(ReactionType.fire)), const Size(48, 48));
      await g.moveTo(tester.getCenter(cell(ReactionType.love)));
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(target.key, ReactionType.love)]);
      expect(tester.takeException(), isNull);
    });
  });

  group('the item under the finger', () {
    testWidgets('a hold on comment B still reacts on B after a comment is '
        'inserted above it', (tester) async {
      final a = ReactionTarget.comment('p', 'a');
      final b = ReactionTarget.comment('p', 'b');
      late StateSetter set;
      var ids = ['b'];
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) {
                set = setState;
                return Column(
                  children: [
                    for (final id in ids)
                      ReactionButton(
                        key: ValueKey(id),
                        controller: controller,
                        target: ReactionTarget.comment('p', id),
                        live: ReactionSummary.empty,
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      );
      await tester.pump();
      final g = await tester.startGesture(
        tester.getCenter(find.byType(TextButton)),
      );
      await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
      await tester.pump(AppMotion.fast);
      // A comment arrives above B while the finger is down.
      set(() => ids = ['a', 'b']);
      await tester.pump();
      await g.moveTo(tester.getCenter(cell(ReactionType.fire)));
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(b.key, ReactionType.fire)]);
      expect(backend.setCalls.map((c) => c.$1), isNot(contains(a.key)));
    });

    testWidgets('a button that now stands for another item ends the hold', (
      tester,
    ) async {
      var id = 'b';
      late StateSetter set;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) {
                set = setState;
                return ReactionButton(
                  controller: controller,
                  target: ReactionTarget.comment('p', id),
                  live: ReactionSummary.empty,
                );
              },
            ),
          ),
        ),
      );
      await tester.pump();
      final g = await tester.startGesture(
        tester.getCenter(find.byType(TextButton)),
      );
      await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
      expect(picker(), findsOneWidget);
      set(() => id = 'c');
      await tester.pump();
      await tester.pump();
      expect(picker(), findsNothing);
      await g.up();
      await tester.pumpAndSettle();
      expect(backend.setCalls, isEmpty);
    });
  });
}
