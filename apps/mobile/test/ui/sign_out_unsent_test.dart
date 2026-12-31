import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/account_gate/account_gate.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/ui/auth/view_models/account_check_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/adults_only_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/agree_terms_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/choose_username_viewmodel.dart';
import 'package:frisbee_app/ui/auth/view_models/verify_email_viewmodel.dart';
import 'package:frisbee_app/ui/auth/widgets/account_check_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/adults_only_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/agree_terms_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/choose_username_screen.dart';
import 'package:frisbee_app/ui/auth/widgets/verify_email_screen.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/confirm_dialog.dart';
import 'package:frisbee_app/ui/outbox/view_models/sign_out_viewmodel.dart';
import 'package:frisbee_app/ui/personal/view_models/personal_details_viewmodel.dart';
import 'package:frisbee_app/ui/personal/widgets/personal_details_screen.dart';
import 'package:frisbee_app/ui/profile/view_models/profile_viewmodel.dart';
import 'package:frisbee_app/ui/settings/widgets/settings_screen.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/outbox_fakes.dart';
import '../ui_harness/harness.dart';

/// Every screen with a Sign out button.
const _screens = [
  'settings',
  'personal details',
  'agree terms',
  'verify email',
  'choose username',
  'adults only',
  'account check',
];

void main() {
  late FakeAuthRepository auth;
  late MemoryOutboxStore store;
  late ConnectivityService connectivity;
  late StreamController<bool> network;
  OutboxRepository? made;

  /// Made inside the test, so its futures run on the test's clock.
  OutboxRepository queueRepository() => made ??= OutboxRepository(
    store: store,
    connectivity: connectivity,
    auth: auth,
  );

  setUp(() {
    auth = FakeAuthRepository(user: testUser);
    store = MemoryOutboxStore();
    network = StreamController<bool>();
    connectivity = ConnectivityService(
      networkChanges: network.stream,
      probe: () async => false,
      probeEvery: const Duration(hours: 1),
      grace: Duration.zero,
    );
    made = null;
  });

  Widget screen(String name) {
    switch (name) {
      case 'settings':
        return SettingsScreen(
          viewModel: ProfileViewModel(
            authRepository: auth,
            themeRepository: FakeThemeRepository(),
            notificationRepository: FakeNotificationRepository(),
            directMessageRepository: FakeDirectMessageRepository(),
          ),
        );
      case 'personal details':
        return PersonalDetailsScreen(
          viewModel: PersonalDetailsViewModel(
            personalRepository: FakePersonalDetailsRepository(),
            authRepository: auth,
            finishing: true,
          ),
        );
      case 'agree terms':
        return AgreeTermsScreen(
          viewModel: AgreeTermsViewModel(
            agreementRepository: FakeAgreementRepository(agreed: false),
            authRepository: auth,
          ),
        );
      case 'verify email':
        return VerifyEmailScreen(
          viewModel: VerifyEmailViewModel(
            authRepository: auth,
            accountGate: AccountGate(auth: auth),
          ),
        );
      case 'choose username':
        return ChooseUsernameScreen(
          viewModel: ChooseUsernameViewModel(authRepository: auth),
        );
      case 'adults only':
        return AdultsOnlyScreen(
          viewModel: AdultsOnlyViewModel(authRepository: auth),
        );
      default:
        return AccountCheckScreen(
          viewModel: AccountCheckViewModel(
            agreementRepository: FakeAgreementRepository(agreed: false),
            personalRepository: FakePersonalDetailsRepository(),
            authRepository: auth,
          ),
        );
    }
  }

  Future<void> pump(
    WidgetTester tester,
    String name, {
    ThemeData? theme,
    Size size = const Size(1000, 1600),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      ChangeNotifierProvider<OutboxRepository>.value(
        value: queueRepository(),
        child: MaterialApp(
          theme: theme ?? AppTheme.light,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: screen(name),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  /// Queues [count] items of [kind] while offline.
  Future<void> queue(
    WidgetTester tester, {
    int count = 1,
    OutboxKind kind = OutboxKind.directMessage,
    String prefix = 'j',
  }) async {
    network.add(false);
    await tester.pump();
    for (var i = 0; i < count; i++) {
      queueRepository().post(
        kind: kind,
        id: '$prefix$i',
        target: 't',
        label: 'Item',
        payload: {'text': 'x'},
        files: [
          NewAttachment(name: 'a.jpg', bytes: Uint8List.fromList([1])),
        ],
      );
    }
    await tester.pump();
  }

  Future<void> tapSignOut(WidgetTester tester) async {
    // A button's label, not a heading that says the same.
    final button = find.descendant(
      of: find.byWidgetPredicate((w) => w is ButtonStyleButton),
      matching: find.text('Sign out'),
    );
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  Future<void> press(WidgetTester tester, String label) async {
    await tester.tap(find.text(label));
    await tester.pumpAndSettle();
  }

  testWidgets('dialog goldens, light and dark', skip: goldenSkip != null, (
    tester,
  ) async {
    Widget dialog(String title, String message) => ConfirmDialog(
      title: title,
      message: message,
      cancelLabel: UnsentQuestion.stay,
      confirmLabel: UnsentQuestion.confirm,
      destructive: true,
    );
    await expectGoldens(
      tester,
      dialog(
        'Sign out and delete unsent messages?',
        "You have 2 unsent messages. They'll be deleted from this device.",
      ),
      'sign_out_unsent',
      height: 480,
    );
  });

  for (final name in _screens) {
    testWidgets('$name: asks, and Stay signed in keeps everything', (
      tester,
    ) async {
      await pump(tester, name);
      await queue(tester, count: 2);
      await tapSignOut(tester);

      expect(find.text('Sign out and delete unsent messages?'), findsOneWidget);
      expect(
        find.text(
          "You have 2 unsent messages. They'll be deleted from this device.",
        ),
        findsOneWidget,
      );
      // One question, not two.
      expect(find.text('Sign out?'), findsNothing);

      await press(tester, 'Stay signed in');
      expect(auth.currentUser, isNotNull);
      expect(queueRepository().unsent, hasLength(2));
      expect(store.files, hasLength(2));
    });

    testWidgets('$name: Sign out and delete does both', (tester) async {
      await pump(tester, name);
      await queue(tester, count: 2);
      await tapSignOut(tester);
      await press(tester, 'Sign out and delete');

      expect(auth.currentUser, isNull);
      expect(store.saved, isEmpty);
      expect(store.files, isEmpty);
    });

    testWidgets('$name: a sign-out that fails says so and keeps them', (
      tester,
    ) async {
      await pump(tester, name);
      await queue(tester);
      await tapSignOut(tester);
      auth.nextError = Exception('boom');
      await press(tester, 'Sign out and delete');

      expect(
        find.text(
          "Couldn't sign out. Your unsent messages haven't been deleted. "
          'Try again.',
        ),
        findsOneWidget,
      );
      expect(auth.currentUser, isNotNull);
      expect(queueRepository().unsent, hasLength(1));
      expect(store.files, hasLength(1));
    });

    testWidgets('$name: nothing unsent, signs out as before', (tester) async {
      await pump(tester, name);
      await tapSignOut(tester);
      if (name == 'settings') {
        expect(find.text('Are you sure you want to sign out?'), findsOneWidget);
        await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
        await tester.pumpAndSettle();
      } else {
        expect(find.byType(AlertDialog), findsNothing);
      }
      expect(auth.currentUser, isNull);
    });
  }

  testWidgets('one message is singular', (tester) async {
    await pump(tester, 'settings');
    await queue(tester, kind: OutboxKind.teamChat);
    await tapSignOut(tester);
    expect(find.text('Sign out and delete unsent messages?'), findsOneWidget);
    expect(
      find.text(
        "You have 1 unsent message. It'll be deleted from this device.",
      ),
      findsOneWidget,
    );
  });

  for (final kind in [
    OutboxKind.userPost,
    OutboxKind.teamPost,
    OutboxKind.comment,
  ]) {
    testWidgets('with a ${kind.name} they are "items"', (tester) async {
      await pump(tester, 'settings');
      await queue(tester);
      await queue(tester, kind: kind, prefix: 'other');
      await tapSignOut(tester);
      expect(find.text('Sign out and delete unsent items?'), findsOneWidget);
      expect(
        find.text(
          "You have 2 unsent items. They'll be deleted from this device.",
        ),
        findsOneWidget,
      );
    });
  }

  testWidgets("another account's items are neither counted nor touched", (
    tester,
  ) async {
    auth.setUser(const AppUser(uid: 'other'));
    await pump(tester, 'settings');
    await queue(tester, count: 3, prefix: 'theirs');
    auth.setUser(testUser);
    await tester.pumpAndSettle();
    await tapSignOut(tester);
    expect(find.text('Are you sure you want to sign out?'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    expect(store.saved, hasLength(3));
    expect(store.files, hasLength(3));
  });

  testWidgets('deleting the account from the adults-only screen clears them '
      'without another question', (tester) async {
    await pump(tester, 'adults only');
    await queue(tester, count: 2);
    await tester.tap(find.byKey(const Key('adults-only-delete')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('adults-only-password')),
      'secret',
    );
    await tester.tap(find.byKey(const Key('adults-only-confirm-delete')));
    await tester.pumpAndSettle();

    expect(auth.deleted, isTrue);
    expect(find.textContaining('unsent'), findsNothing);
    expect(store.saved, isEmpty);
    expect(store.files, isEmpty);
  });

  for (final (name, theme) in [
    ('light', AppTheme.light),
    ('dark', AppTheme.dark),
  ]) {
    testWidgets('$name: the dialog on a small phone at 200% text', (
      tester,
    ) async {
      await pump(tester, 'settings', theme: theme);
      await queue(tester, count: 12);
      // The dialog alone at phone size and large text.
      tester.view.physicalSize = const Size(320, 568);
      await tester.pumpWidget(
        ChangeNotifierProvider<OutboxRepository>.value(
          value: queueRepository(),
          child: MaterialApp(
            theme: theme,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: const TextScaler.linear(2)),
              child: child!,
            ),
            home: screen('settings'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.widgetWithText(OutlinedButton, 'Sign out'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(tester.takeException(), isNull, reason: 'the screen behind');
      await tapSignOut(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('Sign out and delete unsent messages?'), findsOneWidget);
      for (final label in ['Stay signed in', 'Sign out and delete']) {
        expect(find.text(label).hitTestable(), findsOneWidget);
      }
      // Destructive: the safe button has the focus, so Enter can't delete.
      final stay = tester.widget<ButtonStyleButton>(
        find.ancestor(
          of: find.text('Stay signed in'),
          matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
        ),
      );
      expect(stay.autofocus, isTrue);
      final delete = tester.widget<ButtonStyleButton>(
        find.ancestor(
          of: find.text('Sign out and delete'),
          matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
        ),
      );
      final fill = delete.style?.backgroundColor?.resolve({});
      expect(fill, theme.colorScheme.error);

      await press(tester, 'Stay signed in');
      expect(auth.currentUser, isNotNull);
    });
  }
}
