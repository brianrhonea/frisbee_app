import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_in_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_up_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/hylite_hero.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_up_screen.dart';
import 'package:frisbee_app/ui/core/ui/brand.dart';
import 'package:frisbee_app/ui/core/ui/hylite_lockup.dart';

import '../testing/fakes.dart';

void main() {
  Widget signIn() => SignInScreen(
    viewModel: SignInViewModel(authRepository: FakeAuthRepository()),
  );

  Widget signUp() => SignUpScreen(
    viewModel: SignUpViewModel(
      authRepository: FakeAuthRepository(),
      personalRepository: FakePersonalDetailsRepository(),
    ),
  );

  void view(WidgetTester tester, Size size) {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }

  Finder wordmark() => find.byWidgetPredicate(
    (w) =>
        w is Image &&
        w.image is AssetImage &&
        (w.image as AssetImage).assetName == wordmarkWhiteAsset,
  );

  testWidgets('the hero is the intro\'s finished frame: H, wordmark, tagline', (
    tester,
  ) async {
    view(tester, const Size(400, 860));
    await tester.pumpWidget(MaterialApp(home: signIn()));
    // Static: nothing to wait for, nothing running.
    expect(find.byType(HyliteHero), findsOneWidget);
    expect(find.byType(HyliteMark), findsOneWidget);
    expect(wordmark(), findsOneWidget);
    expect(find.text(hyliteTagline), findsOneWidget);
    expect(tester.hasRunningAnimations, isFalse);
    // The form below is the same as before.
    expect(
      find.text('Your team, from the pull to the final point.'),
      findsNothing,
      reason: 'the old disc-throw tagline is gone',
    );
    expect(find.text('Good to see you again.'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Sign in'), findsOneWidget);
  });

  testWidgets('the hero says Hylite to a screen reader', (tester) async {
    view(tester, const Size(400, 860));
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(MaterialApp(home: signIn()));
    expect(find.bySemanticsLabel('Hylite. made to stand out'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('the tagline is readable on the dark hero: 4.5:1', (
    tester,
  ) async {
    view(tester, const Size(400, 860));
    await tester.pumpWidget(MaterialApp(home: signIn()));
    final colour = tester.widget<Text>(find.text(hyliteTagline)).style!.color!;
    expect(colour.a, 1, reason: 'no alpha: it is composited over the dark');
    final hi = colour.computeLuminance();
    final lo = hyliteBackground.computeLuminance();
    expect((hi + 0.05) / (lo + 0.05), greaterThanOrEqualTo(4.5));
  });

  testWidgets('wide screens put the hero beside the form', (tester) async {
    view(tester, const Size(1280, 800));
    await tester.pumpWidget(MaterialApp(home: signIn()));
    await tester.pumpAndSettle();
    final hero = tester.getRect(find.byType(HyliteHero));
    final button = tester.getRect(find.widgetWithText(FilledButton, 'Sign in'));
    expect(hero.right, lessThanOrEqualTo(button.left));
    expect(tester.takeException(), isNull);
  });

  for (final (name, screen) in [('sign-in', signIn), ('sign-up', signUp)]) {
    testWidgets('the whole $name form fits on a big phone without scrolling', (
      tester,
    ) async {
      // iPhone 17 Pro Max, in logical pixels.
      view(tester, const Size(440, 956));
      await tester.pumpWidget(MaterialApp(home: screen()));
      await tester.pumpAndSettle();

      final scroll = tester.state<ScrollableState>(
        find.byType(Scrollable).first,
      );
      expect(scroll.position.maxScrollExtent, 0);
      expect(
        tester.getSize(find.byType(HyliteHero)).height,
        greaterThanOrEqualTo(200),
      );
    });

    // The hero shrinks to what the form leaves; it never overflows.
    for (final (label, size, scale) in [
      ('a 320 x 568 phone', const Size(320, 568), 1.0),
      ('text at 200%', const Size(400, 860), 2.0),
      ('a 320 x 568 phone with text at 200%', const Size(320, 568), 2.0),
      ('a phone on its side', const Size(667, 375), 1.0),
      ('a phone on its side with text at 200%', const Size(667, 375), 2.0),
    ]) {
      testWidgets('$name: the hero fits on $label', (tester) async {
        view(tester, size);
        // Collect layout errors: the sign-up form's name row is too tight at
        // 320 px wide with text at 200% (as before this change; the form is
        // unchanged), so tell the hero's own apart.
        final errors = <FlutterErrorDetails>[];
        final previous = FlutterError.onError;
        FlutterError.onError = errors.add;
        try {
          await tester.pumpWidget(
            MaterialApp(
              home: MediaQuery.withClampedTextScaling(
                minScaleFactor: scale,
                maxScaleFactor: scale,
                child: screen(),
              ),
            ),
          );
          await tester.pumpAndSettle();
        } finally {
          FlutterError.onError = previous;
        }
        expect(
          errors.where((e) => e.toString().contains('hylite_')),
          isEmpty,
          reason: 'the hero overflowed',
        );
        expect(find.byType(HyliteMark), findsOneWidget);
        expect(wordmark(), findsOneWidget);
        final hero = tester.getRect(find.byType(HyliteHero));
        final mark = tester.getRect(find.byType(HyliteMark));
        expect(mark.width, greaterThan(0));
        expect(hero.contains(mark.topLeft), isTrue);
        expect(hero.contains(mark.bottomRight - const Offset(0.5, 0.5)), true);
      });
    }
  }
}
