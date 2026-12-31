// The Hylite intro on every cold start (the "Slash" animation): it covers
// the app, which starts underneath as usual, and goes when both the
// animation and the app are ready. Parity: the website has its own intro
// task; this is the app's.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';
import 'package:frisbee_app/ui/core/ui/brand.dart';
import 'package:frisbee_app/ui/core/ui/hylite_lockup.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/intro/widgets/hylite_intro.dart';

import '../testing/app_harness.dart';

void main() {
  const intro = Duration(milliseconds: hyliteIntroMillis);
  const settle = Duration(milliseconds: 1200);
  const skipHold = Duration(milliseconds: 400);
  final overlay = find.byKey(HyliteIntroGate.overlayKey);

  /// Plays the animation, the hold and the fade out.
  Future<void> played(WidgetTester tester) async {
    await tester.pump(const Duration(milliseconds: 1));
    await tester.pump(intro);
    await tester.pump(settle + const Duration(milliseconds: 100));
    await tester.pumpAndSettle();
  }

  group('the gate', () {
    late ValueNotifier<bool> ready;

    setUp(() => ready = ValueNotifier(true));
    tearDown(() => ready.dispose());

    Widget gate({
      bool reduceMotion = false,
      Widget child = const Text('App'),
      Duration maxWait = const Duration(seconds: 5),
    }) => MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(disableAnimations: reduceMotion),
        child: HyliteIntroGate(
          ready: ready,
          isReady: () => ready.value,
          maxWait: maxWait,
          child: child,
        ),
      ),
    );

    HyliteMark markInOverlay(WidgetTester tester) => tester.widget<HyliteMark>(
      find.descendant(of: overlay, matching: find.byType(HyliteMark)),
    );

    double taglineOpacity(WidgetTester tester) => tester
        .widget<Opacity>(
          find
              .ancestor(
                of: find.descendant(
                  of: overlay,
                  matching: find.text(hyliteTagline),
                ),
                matching: find.byType(Opacity),
              )
              .first,
        )
        .opacity;

    testWidgets('plays over the app, then goes', (tester) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      expect(overlay, findsOneWidget);
      // The app is already there underneath.
      expect(find.text('App'), findsOneWidget);

      // The H's halves are flying in; the tagline isn't there yet.
      await tester.pump(const Duration(milliseconds: 300));
      final split = markInOverlay(tester).split;
      expect(split, isNotNull);
      expect(split, inExclusiveRange(0, 1));
      expect(taglineOpacity(tester), 0);

      // Locked, wordmark in, tagline on its way.
      await tester.pump(const Duration(milliseconds: 1000));
      expect(overlay, findsOneWidget);
      expect(taglineOpacity(tester), greaterThan(0));

      await played(tester);
      expect(overlay, findsNothing);
      expect(find.text('App'), findsOneWidget);
    });

    testWidgets('the app starts at once, not after the intro', (tester) async {
      final starts = <Duration>[];
      var elapsed = Duration.zero;
      await tester.pumpWidget(
        gate(child: _Probe(onInit: () => starts.add(elapsed))),
      );
      expect(starts, [Duration.zero], reason: 'built in the first frame');
      elapsed += const Duration(milliseconds: 600);
      await tester.pump(const Duration(milliseconds: 600));
      await played(tester);
      expect(starts, hasLength(1), reason: 'never rebuilt from scratch');
    });

    testWidgets('while it shows, the app is hidden from a screen reader', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      expect(find.bySemanticsLabel('App'), findsNothing);
      await played(tester);
      expect(find.bySemanticsLabel('App'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('waits for the app to know where to go', (tester) async {
      ready.value = false;
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(intro);
      await tester.pump(const Duration(seconds: 2));
      expect(overlay, findsOneWidget, reason: 'animation done, app not ready');

      ready.value = true;
      // The auth repository notifies; so does this.
      ready.notifyListeners();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('never holds the app for more than maxWait', (tester) async {
      ready.value = false;
      await tester.pumpWidget(gate(maxWait: const Duration(seconds: 3)));
      await tester.pump();
      await tester.pump(intro);
      await tester.pump(const Duration(seconds: 1));
      expect(overlay, findsOneWidget, reason: '2.4 s in');
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing, reason: '3.4 s in');
    });

    testWidgets('a tap anywhere skips to the end', (tester) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(const Duration(milliseconds: 200));
      await tester.tapAt(const Offset(40, 40));
      await tester.pump();
      // The finished frame is held briefly, not cut.
      await tester.pump(const Duration(milliseconds: 300));
      expect(overlay, findsOneWidget);
      expect(markInOverlay(tester).split, isNull, reason: 'finished frame');
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
      expect(find.text('App'), findsOneWidget);
    });

    testWidgets('holds the finished frame, then fades out over 350 ms', (
      tester,
    ) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(intro);
      // End of the animation: tagline fully shown, still on screen.
      expect(overlay, findsOneWidget);
      expect(markInOverlay(tester).split, isNull);
      expect(taglineOpacity(tester), 1);
      // Just before the hold ends.
      await tester.pump(const Duration(milliseconds: 1100));
      expect(overlay, findsOneWidget);
      expect(taglineOpacity(tester), 1);
      // Hold over: fading, not yet gone.
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pump(const Duration(milliseconds: 200));
      expect(overlay, findsOneWidget, reason: 'mid-fade');
      // Gone after the hold plus the fade.
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
      expect(find.text('App'), findsOneWidget);
    });

    testWidgets('a tap during the hold leaves at once', (tester) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(intro);
      await tester.pump(const Duration(milliseconds: 100));
      await tester.tap(overlay);
      await tester.pump();
      // Only the fade is left, far short of the 1.2 s hold.
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('a tap during the animation holds the end for ~400 ms', (
      tester,
    ) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(const Duration(milliseconds: 200));
      await tester.tap(overlay);
      await tester.pump();
      expect(taglineOpacity(tester), 1, reason: 'jumped to the finished frame');
      await tester.pump(const Duration(milliseconds: 300));
      expect(overlay, findsOneWidget, reason: 'still held');
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('an app that is ready mid-hold still gets the full hold', (
      tester,
    ) async {
      ready.value = false;
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(intro);
      ready.value = true;
      ready.notifyListeners();
      await tester.pump(const Duration(milliseconds: 500));
      expect(overlay, findsOneWidget, reason: 'ready, but still holding');
      await tester.pump(const Duration(milliseconds: 800));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('after the hold it keeps waiting while the app is not ready', (
      tester,
    ) async {
      ready.value = false;
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(intro);
      await tester.pump(settle + const Duration(milliseconds: 500));
      await tester.pump(const Duration(seconds: 1));
      expect(overlay, findsOneWidget);
      ready.value = true;
      ready.notifyListeners();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('reduced motion: 1.5 s hold, no fade, a tap leaves at once', (
      tester,
    ) async {
      await tester.pumpWidget(gate(reduceMotion: true));
      await tester.pump(const Duration(milliseconds: 1400));
      expect(overlay, findsOneWidget);
      await tester.pump(const Duration(milliseconds: 150));
      await tester.pump();
      expect(overlay, findsNothing, reason: 'no fade');
    });

    testWidgets('reduced motion: a tap during the hold leaves at once', (
      tester,
    ) async {
      await tester.pumpWidget(gate(reduceMotion: true));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(overlay);
      await tester.pump();
      expect(overlay, findsNothing);
    });

    testWidgets('a tap does not reach the app underneath', (tester) async {
      var taps = 0;
      await tester.pumpWidget(
        gate(
          child: Center(
            child: GestureDetector(
              onTap: () => taps++,
              child: const SizedBox(width: 300, height: 300),
            ),
          ),
        ),
      );
      await tester.tapAt(const Offset(400, 300));
      await tester.pumpAndSettle();
      expect(taps, 0);
    });

    testWidgets('a tap still waits for the app', (tester) async {
      ready.value = false;
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.tap(overlay);
      await tester.pump(skipHold + const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
      expect(overlay, findsOneWidget);
      ready.value = true;
      ready.notifyListeners();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
    });

    testWidgets('with reduced motion it holds the finished frame, then goes', (
      tester,
    ) async {
      await tester.pumpWidget(gate(reduceMotion: true));
      expect(overlay, findsOneWidget);
      expect(markInOverlay(tester).split, isNull, reason: 'H already locked');
      expect(taglineOpacity(tester), 1, reason: 'finished frame');
      expect(tester.hasRunningAnimations, isFalse);

      // Long enough to read the tagline.
      await tester.pump(const Duration(milliseconds: 1400));
      expect(overlay, findsOneWidget);
      await tester.pump(const Duration(milliseconds: 150));
      await tester.pump();
      expect(overlay, findsNothing);
      expect(find.text('App'), findsOneWidget);
    });

    testWidgets('does not run twice when the app rebuilds', (tester) async {
      await tester.pumpWidget(gate());
      // The first frame only starts the animation's clock.
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(const Duration(milliseconds: 700));
      // Rebuilt mid-way (a theme change, say): carries on, doesn't restart.
      await tester.pumpWidget(gate(child: const Text('App again')));
      await tester.pump(const Duration(milliseconds: 700));
      expect(overlay, findsOneWidget, reason: 'animation done, holding');
      await tester.pump(settle + const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing, reason: 'done after the hold');

      await tester.pumpWidget(gate(child: const Text('And again')));
      await tester.pump(intro);
      expect(overlay, findsNothing);
      expect(find.text('And again'), findsOneWidget);
    });
  });

  group('in the real app', () {
    testWidgets('signed out: the intro, then Sign in', (tester) async {
      await pumpFullApp(tester, signedIn: false, intro: true);
      await tester.pump(const Duration(milliseconds: 100));
      expect(overlay, findsOneWidget);

      await played(tester);
      expect(overlay, findsNothing);
      expect(find.byType(SignInScreen), findsOneWidget);
    });

    testWidgets('signed in: the intro, then Home', (tester) async {
      await pumpFullApp(tester, intro: true);
      await tester.pump(const Duration(milliseconds: 100));
      expect(overlay, findsOneWidget);

      await played(tester);
      expect(overlay, findsNothing);
      expect(find.byType(HomeScreen), findsOneWidget);
    });

    testWidgets('a tap skips it, and the app carries on as signed out', (
      tester,
    ) async {
      await pumpFullApp(tester, signedIn: false, intro: true);
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(overlay);
      await tester.pump(skipHold + const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
      expect(overlay, findsNothing);
      expect(find.byType(SignInScreen), findsOneWidget);
    });
  });

  group('the H', () {
    test('the two halves cover the whole H and overlap a little', () {
      final whole = hylitePath();
      final left = hyliteLeftHalf();
      final right = hyliteRightHalf();
      var overlap = 0;
      for (var x = 0.5; x < hyliteWidth; x += 1.5) {
        for (var y = 0.5; y < hyliteHeight; y += 1.5) {
          final p = Offset(x, y);
          if (!whole.contains(p)) {
            expect(
              left.contains(p) || right.contains(p),
              isFalse,
              reason: '$p',
            );
            continue;
          }
          expect(left.contains(p) || right.contains(p), isTrue, reason: '$p');
          if (left.contains(p) && right.contains(p)) overlap++;
        }
      }
      expect(overlap, greaterThan(0), reason: 'no seam');
    });

    test('the cut runs through the crossbar, near vertical', () {
      final left = hyliteLeftHalf();
      final right = hyliteRightHalf();
      expect(left.getBounds().left, closeTo(0, 0.5));
      expect(right.getBounds().right, closeTo(190, 0.5));
      // The crossbar: left of the cut is the left half only, right of it the
      // right half only.
      expect(left.contains(const Offset(70, 70)), isTrue);
      expect(right.contains(const Offset(70, 70)), isFalse);
      expect(right.contains(const Offset(125, 55)), isTrue);
      expect(left.contains(const Offset(125, 55)), isFalse);
    });

    testWidgets('draws at the size asked, in a gradient or a colour', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Column(
            children: [
              HyliteMark(width: 190),
              HyliteMark(width: 95, color: hyliteIndigo),
              HyliteMark(width: 95, gradient: hyliteOnDark, split: 0.5),
            ],
          ),
        ),
      );
      expect(tester.getSize(find.byType(HyliteMark).at(0)).height, 122);
      expect(tester.getSize(find.byType(HyliteMark).at(1)).width, 95);
      expect(tester.takeException(), isNull);
    });
  });
}

class _Probe extends StatefulWidget {
  const _Probe({required this.onInit});

  final VoidCallback onInit;

  @override
  State<_Probe> createState() => _ProbeState();
}

class _ProbeState extends State<_Probe> {
  @override
  void initState() {
    super.initState();
    widget.onInit();
  }

  @override
  Widget build(BuildContext context) => const Text('Probe');
}
