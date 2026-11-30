// H10: sign in and sign up with the shared buttons and type scale. Every
// sign-in option stays. Parity: website sign-in and sign-up pages.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_in_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_up_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_up_screen.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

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

  testWidgets('sign in: step 1 has the field, primary button and the link', (
    tester,
  ) async {
    await pumpInApp(tester, signIn(), width: 390, height: 844);
    await tester.pumpAndSettle();
    expect(find.text('Email or username'), findsOneWidget);
    expect(find.widgetWithText(AppButton, 'Continue'), findsOneWidget);
    expect(
      find.textContaining('Create an account', findRichText: true),
      findsOneWidget,
    );
  });

  testWidgets('sign in: step 2 has the password, forgot link and button', (
    tester,
  ) async {
    await pumpInApp(tester, signIn(), width: 390, height: 844);
    await tester.enterText(find.byType(TextFormField), 'pat@x.org');
    await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Forgot password?'), findsOneWidget);
    expect(find.widgetWithText(AppButton, 'Sign in'), findsOneWidget);
  });

  testWidgets('sign in: empty fields show the errors in words', (tester) async {
    await pumpInApp(tester, signIn(), width: 390, height: 844);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email or username'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField), 'pat@x.org');
    await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your password'), findsOneWidget);
  });

  for (final (label, size, scale) in [
    ('360 wide', const Size(360, 900), 1.0),
    ('320 wide with text at 200%', const Size(320, 568), 2.0),
  ]) {
    testWidgets('sign up: first and last name stack, $label', (tester) async {
      await pumpInApp(
        tester,
        signUp(),
        width: size.width,
        height: size.height,
        textScale: scale,
      );
      final first = tester.getRect(
        find.widgetWithText(TextFormField, 'First name'),
      );
      final last = tester.getRect(
        find.widgetWithText(TextFormField, 'Last name'),
      );
      expect(last.top, greaterThanOrEqualTo(first.bottom));
      expect(last.left, first.left);
      expect(last.width, first.width);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('sign up: keeps the same fields, the 18+ rule and one button', (
    tester,
  ) async {
    await pumpInApp(tester, signUp(), width: 390, height: 1000);
    for (final label in [
      'First name',
      'Last name',
      'Date of birth',
      'Email',
      'Password',
      'Confirm password',
    ]) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(find.text('Must be 18 or older. Only you see it.'), findsOneWidget);
    expect(find.byType(FilledButton), findsOneWidget);
    expect(find.textContaining('Google'), findsNothing);
    expect(find.textContaining('Apple'), findsNothing);
    expect(find.byKey(signInGoogleKey), findsNothing);
  });

  testWidgets('sign up: create account is the primary button', (tester) async {
    await pumpInApp(tester, signUp(), width: 390, height: 1000);
    await tester.pumpAndSettle();
    expect(find.widgetWithText(AppButton, 'Create account'), findsOneWidget);
  });

  for (final (name, build, height) in [
    ('sign in', signIn, 844.0),
    ('sign up', signUp, 1000.0),
  ]) {
    for (final theme in GoldenTheme.values) {
      testWidgets('$name meets accessibility guidelines, ${theme.name}', (
        tester,
      ) async {
        await pumpInApp(
          tester,
          build(),
          theme: theme,
          width: 390,
          height: height,
        );
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      });
    }

    testWidgets('$name fits at text scale 2.0', (tester) async {
      await expectNoOverflowWithLargeText(
        tester,
        build(),
        width: 390,
        height: height,
      );
    });
  }

  testWidgets(
    'goldens of sign in step 2, light and dark',
    skip: goldenSkip != null,
    (tester) async {
      await loadAppFonts(tester);
      for (final theme in GoldenTheme.values) {
        final key = UniqueKey();
        await pumpInApp(
          tester,
          signIn(),
          theme: theme,
          width: 360,
          height: 844,
          boundaryKey: key,
        );
        await tester.enterText(find.byType(TextFormField), 'alex@example.com');
        await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
        await tester.pumpAndSettle();
        // Drop the cursor and focus ring so the picture is steady.
        FocusManager.instance.primaryFocus?.unfocus();
        await tester.pumpAndSettle();
        await expectLater(
          find.byKey(key),
          matchesGoldenFile('goldens/sign_in_step2_h10.${theme.name}.360.png'),
        );
      }
    },
  );

  testWidgets(
    'goldens at phone and tablet widths, light and dark',
    skip: goldenSkip != null,
    (tester) async {
      await expectGoldens(
        tester,
        signIn(),
        'sign_in_h10',
        widths: const [GoldenWidth.phone, GoldenWidth.tablet],
        height: 844,
      );
      await expectGoldens(
        tester,
        signUp(),
        'sign_up_h10',
        widths: const [GoldenWidth.phone, GoldenWidth.tablet],
        height: 1000,
      );
    },
  );
}
