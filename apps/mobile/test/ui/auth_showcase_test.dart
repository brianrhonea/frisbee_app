import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_in_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/sign_up_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/auth_showcase.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_in_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/sign_up_screen.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import '../testing/fakes.dart';

void main() {
  setUp(() => authShowcaseAutoPlay = true);
  tearDown(() => authShowcaseAutoPlay = false);

  Widget signIn() => SignInScreen(
    viewModel: SignInViewModel(authRepository: FakeAuthRepository()),
  );

  Future<void> pump(
    WidgetTester tester,
    Widget home, {
    Size size = const Size(390, 844),
    double scale = 1,
    bool reduced = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Builder(
          builder: (context) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: TextScaler.linear(scale),
              disableAnimations: reduced,
            ),
            child: home,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(); // The first frame after a change starts the clocks.
  }

  Future<void> pumpShowcase(
    WidgetTester tester, {
    bool paused = false,
    bool reduced = false,
  }) => pump(
    tester,
    Scaffold(
      body: SafeArea(child: AuthShowcase(paused: paused)),
    ),
    reduced: reduced,
  );

  Finder line(int i) => find.byWidgetPredicate(
    (w) => w is Text && w.textSpan?.toPlainText() == authShowcaseLines[i].text,
  );

  Finder bar(int i) => find.bySemanticsLabel('Show line ${i + 1} of 4');

  /// Which line is showing, by the text on screen.
  int shown(WidgetTester tester) {
    final found = [
      for (var i = 0; i < 4; i++)
        if (line(i).evaluate().isNotEmpty) i,
    ];
    expect(found.length, 1, reason: 'exactly one line at rest: $found');
    return found.single;
  }

  Future<void> settle(WidgetTester tester) async {
    // Frames in small steps (700 ms in all): the change is built, the
    // transition runs and the old line is removed.
    await tester.pump();
    for (var i = 0; i < 14; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
  }

  Future<void> advance(WidgetTester tester, Duration d) async {
    await tester.pump(d);
    await settle(tester);
  }

  test('the four lines are the approved text, in order', () {
    expect(authShowcaseLines.map((l) => l.text), [
      'The ultimate community, all in one place.',
      'Chat, plays and stats. Your whole team in one app.',
      'Every game, practice and event on one schedule.',
      'Find pickup and other teams near you.',
    ]);
    expect(authShowcaseLines.map((l) => l.accent), [
      'community',
      'team',
      'event',
      'pickup',
    ]);
  });

  testWidgets('the accent word is in the accent colour', (tester) async {
    await pumpShowcase(tester);
    final text = tester.widget<Text>(line(0));
    final accent = (text.textSpan! as TextSpan).children!
        .whereType<TextSpan>()
        .singleWhere((s) => s.text == 'community');
    expect(accent.style!.color, AppColors.of(tester.element(line(0))).accent);
  });

  testWidgets('auto-advances after 3.2 s and loops', (tester) async {
    await pumpShowcase(tester);
    expect(shown(tester), 0);
    await tester.pump(const Duration(milliseconds: 3100));
    expect(shown(tester), 0, reason: 'not yet');
    for (final next in [1, 2, 3, 0, 1]) {
      await advance(tester, const Duration(milliseconds: 3200));
      expect(shown(tester), next);
    }
  });

  testWidgets('the current bar fills; earlier bars are full', (tester) async {
    await pumpShowcase(tester);
    await advance(tester, const Duration(milliseconds: 3200));
    expect(shown(tester), 1);
    // Mid-way through line 2.
    await tester.pump(const Duration(milliseconds: 1600));
    final fills = tester
        .widgetList<FractionallySizedBox>(find.byType(FractionallySizedBox))
        .map((b) => b.widthFactor)
        .toList();
    expect(fills.length, 1, reason: 'only the current bar has a fill box');
    expect(fills.single, closeTo((700 + 1600) / 3200, 0.05));
  });

  testWidgets('tapping a bar jumps to its line', (tester) async {
    await pumpShowcase(tester);
    await tester.tap(bar(2));
    await settle(tester);
    expect(shown(tester), 2);
    await tester.tap(bar(0));
    await settle(tester);
    expect(shown(tester), 0);
    // The timer restarted: line 2 after a full 3.2 s.
    await advance(tester, const Duration(milliseconds: 3200));
    expect(shown(tester), 1);
  });

  testWidgets('tapping the text goes to the next line', (tester) async {
    await pumpShowcase(tester);
    await tester.tap(line(0));
    await settle(tester);
    expect(shown(tester), 1);
    await tester.tap(line(1));
    await settle(tester);
    expect(shown(tester), 2);
  });

  testWidgets('reduced motion: no auto-advance, bars full, taps work', (
    tester,
  ) async {
    await pumpShowcase(tester, reduced: true);
    expect(tester.hasRunningAnimations, isFalse);
    await tester.pump(const Duration(seconds: 10));
    expect(shown(tester), 0);
    await tester.tap(bar(2));
    await tester.pump();
    expect(shown(tester), 2, reason: 'no transition to wait for');
    // Bars 0..2 show full: 0 and 1 by being earlier, 2 as the current one.
    final current = tester.widget<FractionallySizedBox>(
      find.byType(FractionallySizedBox),
    );
    expect(current.widthFactor, 1.0);
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('paused while told to pause, and resumes after', (tester) async {
    await pumpShowcase(tester, paused: true);
    await tester.pump(const Duration(seconds: 10));
    expect(shown(tester), 0);
    await pumpShowcase(tester);
    await tester.pump();
    await advance(tester, const Duration(milliseconds: 3200));
    expect(shown(tester), 1);
  });

  testWidgets('pauses while the sign-in field has focus', (tester) async {
    await pump(tester, signIn());
    await tester.tap(find.widgetWithText(TextFormField, 'Email or username'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 10));
    expect(shown(tester), 0);
    // Focus away: it moves on again.
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pump();
    await tester.pump();
    await advance(tester, const Duration(milliseconds: 3200));
    expect(shown(tester), 1);
  });

  testWidgets('pauses while the app is not resumed', (tester) async {
    await pumpShowcase(tester);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await tester.pump(const Duration(seconds: 10));
    expect(shown(tester), 0);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump();
    await advance(tester, const Duration(milliseconds: 3200));
    expect(shown(tester), 1);
  });

  testWidgets('the keyboard being open pauses it', (tester) async {
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    addTearDown(tester.view.resetViewInsets);
    await pump(tester, signIn());
    await tester.pump(const Duration(seconds: 10));
    final fill = tester.widget<FractionallySizedBox>(
      find.byType(FractionallySizedBox, skipOffstage: false),
    );
    expect(fill.widthFactor, 0.0, reason: 'the bar never started filling');
  });

  testWidgets('everything is cancelled on dispose', (tester) async {
    await pumpShowcase(tester);
    await tester.pump(const Duration(milliseconds: 1000));
    expect(tester.hasRunningAnimations, isTrue);
    await tester.pumpWidget(const SizedBox());
    expect(tester.hasRunningAnimations, isFalse);
    // Nothing fires afterwards (a leaked ticker or timer would throw).
    await tester.pump(const Duration(seconds: 10));
    expect(tester.takeException(), isNull);
  });

  testWidgets('screen readers get one label with all four lines', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pumpShowcase(tester);
    final all = authShowcaseLines.map((l) => l.text).join(' ');
    expect(find.bySemanticsLabel(all), findsOneWidget);
    // Not a live region, and the bars are selectable buttons.
    expect(
      tester.getSemantics(find.bySemanticsLabel(all)),
      isNot(matchesSemantics(isLiveRegion: true)),
    );
    expect(
      tester.getSemantics(bar(0)),
      matchesSemantics(
        label: 'Show line 1 of 4',
        isButton: true,
        isSelected: true,
        hasTapAction: true,
        hasSelectedState: true,
      ),
    );
    expect(
      tester.getSemantics(bar(1)),
      matchesSemantics(
        label: 'Show line 2 of 4',
        isButton: true,
        isSelected: false,
        hasTapAction: true,
        hasSelectedState: true,
      ),
    );
    handle.dispose();
  });

  testWidgets('each bar has a tap target at least 44 px tall', (tester) async {
    await pumpShowcase(tester);
    for (var i = 0; i < 4; i++) {
      expect(tester.getSize(bar(i)).height, greaterThanOrEqualTo(44));
    }
  });

  for (final (label, size, scale) in [
    ('320 wide', const Size(320, 568), 1.0),
    ('320 wide, text at 200%', const Size(320, 568), 2.0),
    ('390 wide, text at 200%', const Size(390, 844), 2.0),
  ]) {
    testWidgets('no overflow on any line at $label', (tester) async {
      await pump(tester, signIn(), size: size, scale: scale);
      expect(tester.takeException(), isNull);
      for (var i = 0; i < 4; i++) {
        await tester.ensureVisible(bar(i));
        await tester.tap(bar(i));
        await settle(tester);
        expect(tester.takeException(), isNull, reason: 'line ${i + 1}');
      }
    });
  }

  testWidgets('changing line never moves the form', (tester) async {
    await pump(tester, signIn());
    final button = find.widgetWithText(FilledButton, 'Continue');
    final y = tester.getTopLeft(button).dy;
    for (var i = 0; i < 4; i++) {
      await tester.tap(bar(i));
      await tester.pump(
        authShowcaseTransition + const Duration(milliseconds: 50),
      );
      expect(tester.getTopLeft(button).dy, y);
    }
  });

  testWidgets('wide screens show it compact between lockup and form', (
    tester,
  ) async {
    await pump(tester, signIn(), size: const Size(1280, 800));
    expect(find.byType(AuthShowcase), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('absent on sign-in step 2', (tester) async {
    await pump(tester, signIn());
    expect(find.byType(AuthShowcase), findsOneWidget);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Email or username'),
      'pat@x.org',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Continue'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byType(AuthShowcase), findsNothing);
  });

  testWidgets('absent on sign up', (tester) async {
    await pump(
      tester,
      SignUpScreen(
        viewModel: SignUpViewModel(
          authRepository: FakeAuthRepository(),
          personalRepository: FakePersonalDetailsRepository(),
        ),
      ),
    );
    expect(find.byType(AuthShowcase), findsNothing);
  });
}
