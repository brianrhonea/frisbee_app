import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_in_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/auth_header.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';

import '../testing/fakes.dart';

void main() {
  late FakeAuthRepository auth;

  Future<void> pump(WidgetTester tester, {Size? size}) async {
    tester.view.physicalSize = size ?? const Size(800, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final vm = SignInViewModel(authRepository: auth);
    addTearDown(vm.dispose);
    await tester.pumpWidget(MaterialApp(home: SignInScreen(viewModel: vm)));
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  Finder button(String label) => find.widgetWithText(FilledButton, label);

  /// Step 1: the identifier and Continue.
  Future<void> next(WidgetTester tester, String id) async {
    await tester.enterText(field('Email or username'), id);
    await tester.ensureVisible(button('Continue'));
    await tester.tap(button('Continue'));
    await tester.pumpAndSettle();
  }

  Future<void> signIn(WidgetTester tester, String id) async {
    await next(tester, id);
    await tester.enterText(field('Password'), 'secret');
    await tester.tap(button('Sign in'));
    await tester.pumpAndSettle();
  }

  /// The field's EditableText, shown or offstage.
  List<EditableText> editables(WidgetTester tester) => tester
      .widgetList<EditableText>(find.byType(EditableText, skipOffstage: false))
      .toList();

  setUp(() {
    auth = FakeAuthRepository()..emailsByUsername['pat.lee'] = 'pat@x.org';
  });

  testWidgets('signs in with an email', (tester) async {
    await pump(tester);
    await signIn(tester, 'pat@x.org');
    expect(auth.currentUser?.email, 'pat@x.org');
  });

  testWidgets('signs in with a username, @ or not', (tester) async {
    await pump(tester);
    await signIn(tester, '@Pat.Lee');
    expect(auth.currentUser?.email, 'pat@x.org');
  });

  testWidgets('an unknown username reads like a wrong password', (
    tester,
  ) async {
    await pump(tester);
    await signIn(tester, 'nobody');
    expect(auth.currentUser, isNull);
    expect(find.text('Incorrect username or password.'), findsOne);
  });

  testWidgets('resetting the password needs the email', (tester) async {
    await pump(tester);
    await next(tester, 'pat.lee');
    await tester.tap(find.text('Forgot password?'));
    await tester.pump();
    expect(find.text('Enter your email to reset your password.'), findsOne);
  });

  group('two steps', () {
    testWidgets('step 1 asks for one thing: the email or username', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Sign in'), findsOneWidget); // the title
      expect(field('Email or username'), findsOneWidget);
      expect(field('Password'), findsNothing);
      expect(button('Continue'), findsOneWidget);
      expect(button('Sign in'), findsNothing);
      expect(find.text('Forgot password?'), findsNothing);
      expect(find.text('Welcome back'), findsNothing);
    });

    testWidgets('Continue shows the identifier and the password field', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('pat@x.org'), findsOneWidget);
      expect(find.text('Change'), findsOneWidget);
      expect(field('Password'), findsOneWidget);
      expect(find.text('Forgot password?'), findsOneWidget);
      expect(button('Sign in'), findsOneWidget);
      expect(button('Continue'), findsNothing);
      expect(field('Email or username'), findsNothing, reason: 'offstage');
    });

    testWidgets('moving to step 2 asks the server nothing', (tester) async {
      await pump(tester);
      await next(tester, 'nobody-at-all');
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Incorrect username or password.'), findsNothing);
      expect(auth.currentUser, isNull);
    });

    testWidgets('Change goes back to step 1 with the value kept', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      await tester.tap(find.text('Change'));
      await tester.pumpAndSettle();
      expect(find.text('Sign in'), findsOneWidget);
      expect(button('Continue'), findsOneWidget);
      expect(field('Password'), findsNothing);
      final id = tester.widget<TextFormField>(field('Email or username'));
      expect(id.controller!.text, 'pat@x.org');
      // And forward again.
      await tester.tap(button('Continue'));
      await tester.pumpAndSettle();
      expect(field('Password'), findsOneWidget);
    });

    testWidgets('Back on step 2 goes to step 1, not off the page', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(button('Continue'), findsOneWidget);
      expect(find.text('Welcome back'), findsNothing);
      expect(find.byType(SignInScreen), findsOneWidget);
    });

    testWidgets('an empty identifier blocks Continue', (tester) async {
      await pump(tester);
      await tester.tap(button('Continue'));
      await tester.pumpAndSettle();
      expect(find.text('Enter your email or username'), findsOneWidget);
      expect(find.text('Welcome back'), findsNothing);
      expect(field('Password'), findsNothing);
    });

    testWidgets('a too-short identifier is blocked the same way', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'ab');
      expect(find.text('Enter your email or username'), findsOneWidget);
      expect(find.text('Welcome back'), findsNothing);
    });

    testWidgets('an empty password is caught on step 2', (tester) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      await tester.tap(button('Sign in'));
      await tester.pumpAndSettle();
      expect(find.text('Enter your password'), findsOneWidget);
      expect(auth.currentUser, isNull);
    });

    testWidgets('a wrong password shows the error only on step 2', (
      tester,
    ) async {
      await pump(tester);
      auth.nextError = Exception('Bad password');
      await next(tester, 'pat@x.org');
      expect(find.text('Bad password'), findsNothing);
      await tester.enterText(field('Password'), 'nope');
      await tester.tap(button('Sign in'));
      await tester.pumpAndSettle();
      expect(find.text('Bad password'), findsOneWidget);
      // Still on step 2, to try again.
      expect(field('Password'), findsOneWidget);
      expect(find.text('Welcome back'), findsOneWidget);
    });
  });

  group('password managers', () {
    testWidgets('one autofill group holds both fields on step 1', (
      tester,
    ) async {
      await pump(tester);
      expect(find.byType(AutofillGroup), findsOneWidget);
      final hints = [for (final e in editables(tester)) ...?e.autofillHints];
      expect(hints, containsAll([AutofillHints.username, AutofillHints.email]));
      expect(hints, contains(AutofillHints.password));
    });

    testWidgets('on step 2 the identifier stays in the group, with its value', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      expect(find.byType(AutofillGroup), findsOneWidget);
      final inGroup = editables(tester);
      final id = inGroup.singleWhere(
        (e) => e.autofillHints?.contains(AutofillHints.username) ?? false,
      );
      final pw = inGroup.singleWhere(
        (e) => e.autofillHints?.contains(AutofillHints.password) ?? false,
      );
      expect(id.autofillHints, contains(AutofillHints.email));
      expect(id.controller.text, 'pat@x.org');
      expect(pw.obscureText, isTrue);
      // Both are under the same group.
      final group = find.byType(AutofillGroup);
      expect(
        find.descendant(
          of: group,
          matching: find.byType(EditableText, skipOffstage: false),
          skipOffstage: false,
        ),
        findsNWidgets(2),
      );
    });

    testWidgets(
      'a password the platform fills in on step 1 signs straight in',
      (tester) async {
        await pump(tester);
        await tester.enterText(field('Email or username'), 'pat@x.org');
        final pw = editables(tester).singleWhere(
          (e) => e.autofillHints?.contains(AutofillHints.password) ?? false,
        );
        pw.controller.text = 'filled-by-keychain';
        await tester.tap(button('Continue'));
        await tester.pumpAndSettle();
        expect(auth.currentUser?.email, 'pat@x.org');
      },
    );

    testWidgets('a successful sign-in closes the autofill context', (
      tester,
    ) async {
      await pump(tester);
      tester.testTextInput.log.clear();
      await signIn(tester, 'pat@x.org');
      expect(
        tester.testTextInput.log.map((c) => c.method),
        contains('TextInput.finishAutofillContext'),
      );
    });

    testWidgets('a failed sign-in does not', (tester) async {
      await pump(tester);
      auth.nextError = Exception('Bad password');
      tester.testTextInput.log.clear();
      await signIn(tester, 'pat@x.org');
      expect(
        tester.testTextInput.log.map((c) => c.method),
        isNot(contains('TextInput.finishAutofillContext')),
      );
    });
  });

  group('social and links', () {
    testWidgets('Google and Apple are labelled icon buttons that sign in', (
      tester,
    ) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      try {
        final handle = tester.ensureSemantics();
        await pump(tester);
        expect(find.text('or continue with'), findsOneWidget);
        expect(find.bySemanticsLabel('Continue with Google'), findsOneWidget);
        expect(find.bySemanticsLabel('Continue with Apple'), findsOneWidget);
        // Round and small, with a 48 px tap area.
        final size = tester.getSize(find.byKey(signInGoogleKey));
        expect(size.width, inInclusiveRange(44, 48));
        await tester.tap(find.byKey(signInGoogleKey));
        await tester.pumpAndSettle();
        expect(auth.currentUser, isNotNull);
        handle.dispose();
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    testWidgets('the Apple button calls the Apple handler', (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      try {
        await pump(tester);
        await tester.tap(find.byKey(signInAppleKey));
        await tester.pumpAndSettle();
        expect(auth.currentUser, isNotNull);
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    testWidgets('the social buttons are on step 1 only', (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      try {
        await pump(tester);
        await next(tester, 'pat@x.org');
        expect(find.byKey(signInGoogleKey), findsNothing);
        expect(find.text('or continue with'), findsNothing);
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    testWidgets('Apple is not offered where it is not supported', (
      tester,
    ) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.fuchsia;
      try {
        await pump(tester);
        expect(find.byKey(signInGoogleKey), findsNothing);
        expect(find.byKey(signInAppleKey), findsNothing);
        expect(find.text('or continue with'), findsNothing);
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });

    testWidgets('the create-account, Terms and Privacy links are there', (
      tester,
    ) async {
      await pump(tester);
      expect(
        find.textContaining('New to Hylite?', findRichText: true),
        findsOneWidget,
      );
      expect(
        find.textContaining('Create an account', findRichText: true),
        findsOneWidget,
      );
      expect(find.widgetWithText(TextButton, 'Terms'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Privacy Policy'), findsOneWidget);
    });

    testWidgets('Terms and Privacy stay on step 2; Create an account goes', (
      tester,
    ) async {
      await pump(tester);
      await next(tester, 'pat@x.org');
      expect(find.widgetWithText(TextButton, 'Terms'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Privacy Policy'), findsOneWidget);
      expect(
        find.textContaining('Create an account', findRichText: true),
        findsNothing,
      );
    });
  });

  group('layout', () {
    for (final (label, size) in [
      ('320 x 568', const Size(320, 568)),
      ('landscape', const Size(667, 375)),
    ]) {
      testWidgets('both steps fit at $label', (tester) async {
        await pump(tester, size: size);
        expect(tester.takeException(), isNull);
        await next(tester, 'pat@x.org');
        expect(tester.takeException(), isNull);
        expect(button('Sign in'), findsOneWidget);
      });
    }
    for (final size in [const Size(390, 844), const Size(440, 956)]) {
      testWidgets('phone ${size.width.toInt()} x ${size.height.toInt()}: '
          'lockup in the top third, button in the lower half', (tester) async {
        await pump(tester, size: size);
        for (final primary in ['Continue', 'Sign in']) {
          if (primary == 'Sign in') await next(tester, 'pat@x.org');
          final lockup = tester.getRect(find.byType(AuthHeader));
          final b = tester.getRect(button(primary));
          expect(lockup.bottom, lessThan(size.height / 3), reason: primary);
          expect(b.top, greaterThan(size.height / 2), reason: primary);
          expect(tester.takeException(), isNull);
        }
      });
    }

    testWidgets('wide screens keep the form up, not anchored low', (
      tester,
    ) async {
      await pump(tester, size: const Size(1280, 800));
      expect(tester.getRect(button('Continue')).top, lessThan(520));
    });

    for (final size in [const Size(390, 844), const Size(440, 956)]) {
      testWidgets('keyboard open on ${size.width.toInt()} x '
          '${size.height.toInt()}: field and button stay visible', (
        tester,
      ) async {
        tester.view.viewInsets = const FakeViewPadding(bottom: 300);
        addTearDown(tester.view.resetViewInsets);
        await pump(tester, size: size);
        final visible = size.height - 300;
        await tester.tap(field('Email or username'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          tester.getRect(field('Email or username')).bottom,
          lessThanOrEqualTo(visible),
        );
        expect(
          tester.getRect(button('Continue')).bottom,
          lessThanOrEqualTo(visible),
        );
        await tester.enterText(field('Email or username'), 'pat@x.org');
        await tester.tap(button('Continue'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          tester.getRect(field('Password')).bottom,
          lessThanOrEqualTo(visible),
        );
        expect(
          tester.getRect(button('Sign in')).bottom,
          lessThanOrEqualTo(visible),
        );
      });
    }

    testWidgets('keyboard open on a 320 x 568 phone: no overflow, the field '
        'is visible and the button scrolls into reach', (tester) async {
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      addTearDown(tester.view.resetViewInsets);
      await pump(tester, size: const Size(320, 568));
      await tester.ensureVisible(field('Email or username'));
      await tester.tap(field('Email or username'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(field('Email or username'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(
        tester.getRect(field('Email or username')).bottom,
        lessThanOrEqualTo(268),
      );
      await tester.ensureVisible(button('Continue'));
      await tester.pumpAndSettle();
      expect(tester.getRect(button('Continue')).bottom, lessThanOrEqualTo(268));
    });
  });
}
