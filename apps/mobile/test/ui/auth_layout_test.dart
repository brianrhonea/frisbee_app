import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/agreement.dart';
import 'package:frisbee_app/ui/auth/view_models/agree_terms_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_in_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_up_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/agree_terms_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/auth_header.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_up_screen.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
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

  Finder wordmark(String asset) => find.byWidgetPredicate(
    (w) =>
        w is Image &&
        w.image is AssetImage &&
        (w.image as AssetImage).assetName == asset,
  );

  Future<void> pump(
    WidgetTester tester,
    Widget home, {
    ThemeData? theme,
    double scale = 1,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: theme ?? AppTheme.light,
        home: MediaQuery.withClampedTextScaling(
          minScaleFactor: scale,
          maxScaleFactor: scale,
          child: home,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('light: the small lockup, ink wordmark, no dark panel', (
    tester,
  ) async {
    view(tester, const Size(400, 860));
    await pump(tester, signUp());
    expect(find.byType(AuthHeader), findsOneWidget);
    expect(find.byType(HyliteMark), findsOneWidget);
    expect(wordmark(wordmarkInkAsset), findsOneWidget);
    expect(wordmark(wordmarkWhiteAsset), findsNothing);
    expect(find.text(authDescription), findsOneWidget);
    expect(find.text(hyliteTagline), findsNothing);
    // The H is about 44 wide and the wordmark about 24 high.
    expect(tester.getSize(find.byType(HyliteMark)).width, 44);
    expect(tester.getSize(wordmark(wordmarkInkAsset)).height, 24);
    final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
    expect(
      scaffold.backgroundColor,
      AppColors.of(tester.element(find.byType(Scaffold))).background,
    );
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('dark: white wordmark and the periwinkle H', (tester) async {
    view(tester, const Size(400, 860));
    await pump(tester, signIn(), theme: AppTheme.dark);
    expect(wordmark(wordmarkWhiteAsset), findsOneWidget);
    expect(wordmark(wordmarkInkAsset), findsNothing);
    final c = AppColors.of(tester.element(find.byType(Scaffold)));
    expect(
      tester.widget<Scaffold>(find.byType(Scaffold)).backgroundColor,
      c.background,
    );
  });

  testWidgets('the lockup says Hylite to a screen reader', (tester) async {
    view(tester, const Size(400, 860));
    final handle = tester.ensureSemantics();
    await pump(tester, signUp());
    expect(find.bySemanticsLabel('Hylite. $authDescription'), findsOneWidget);
    handle.dispose();
  });

  for (final (label, size) in [
    ('a phone', const Size(390, 844)),
    ('a tablet', const Size(768, 1024)),
    ('a wide screen', const Size(1280, 800)),
  ]) {
    testWidgets('sign in step 1 has no tagline under the lockup on $label; '
        'step 2 and sign up keep it', (tester) async {
      view(tester, size);
      await pump(tester, signIn());
      expect(find.byType(AuthHeader), findsOneWidget);
      expect(find.text(authDescription), findsNothing);
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email or username'),
        'pat@x.org',
      );
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Continue'));
      await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
      await tester.pumpAndSettle();
      expect(find.text(authDescription), findsOneWidget);
      await pump(tester, signUp());
      expect(find.text(authDescription), findsOneWidget);
    });
  }

  testWidgets('the other auth screens take the same lockup', (tester) async {
    view(tester, const Size(400, 860));
    final vm = AgreeTermsViewModel(
      agreementRepository: FakeAgreementRepository(agreed: false),
      authRepository: FakeAuthRepository(user: testUser),
    );
    await pump(tester, AgreeTermsScreen(viewModel: vm));
    expect(find.byType(AuthHeader), findsOneWidget);
    expect(find.text(agreementPoints.first), findsOneWidget);
    expect(wordmark(wordmarkInkAsset), findsOneWidget);
  });

  testWidgets('wide screens centre one column', (tester) async {
    view(tester, const Size(1280, 800));
    await pump(tester, signIn());
    final header = tester.getRect(find.byType(AuthHeader));
    final button = tester.getRect(
      find.widgetWithText(FilledButton, 'Continue'),
    );
    expect(header.center.dx, closeTo(640, 1));
    expect(button.width, lessThanOrEqualTo(440));
    expect(tester.takeException(), isNull);
  });

  for (final (name, screen) in [('sign-in', signIn), ('sign-up', signUp)]) {
    testWidgets('the whole $name form fits on a big phone without scrolling', (
      tester,
    ) async {
      // iPhone 17 Pro Max, in logical pixels.
      view(tester, const Size(440, 956));
      await pump(tester, screen());
      final scroll = tester.state<ScrollableState>(
        find.byType(Scrollable).first,
      );
      expect(scroll.position.maxScrollExtent, 0);
    });

    for (final theme in [AppTheme.light, AppTheme.dark]) {
      for (final (label, size, scale) in [
        ('a 320 x 568 phone', const Size(320, 568), 1.0),
        ('text at 200%', const Size(400, 860), 2.0),
        ('a 320 x 568 phone with text at 200%', const Size(320, 568), 2.0),
        ('a phone on its side', const Size(667, 375), 1.0),
        ('a phone on its side with text at 200%', const Size(667, 375), 2.0),
      ]) {
        testWidgets('$name: no overflow on $label, ${theme.brightness.name}', (
          tester,
        ) async {
          view(tester, size);
          await pump(tester, screen(), theme: theme, scale: scale);
          expect(tester.takeException(), isNull);
          expect(find.byType(HyliteMark), findsOneWidget);
        });
      }
    }
  }
}
