// The General settings page offers exactly two themes, Light and Dark.
// Parity: website theme picker.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/ui/profile/view_models/profile_viewmodel.dart';
import 'package:frisbee_app/ui/settings/widgets/settings_screen.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  testWidgets('shows exactly Light and Dark and switches between them', (
    tester,
  ) async {
    final theme = FakeThemeRepository();
    final vm = ProfileViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      themeRepository: theme,
      notificationRepository: FakeNotificationRepository(),
      directMessageRepository: FakeDirectMessageRepository(),
    );
    addTearDown(vm.dispose);
    await pumpInApp(
      tester,
      GeneralSettingsScreen(viewModel: vm),
      width: 390,
      height: 800,
    );
    await tester.pumpAndSettle();

    expect(find.text('Light'), findsOneWidget);
    expect(find.text('Dark'), findsOneWidget);
    expect(find.text('System'), findsNothing);
    expect(find.byIcon(Icons.brightness_auto_outlined), findsNothing);
    expect(find.textContaining('device'), findsNothing);
    expect(theme.themeMode, ThemeMode.light);

    await tester.tap(find.text('Dark'));
    await tester.pumpAndSettle();
    expect(theme.themeMode, ThemeMode.dark);
    expect(vm.themeMode, ThemeMode.dark);

    await tester.tap(find.text('Light'));
    await tester.pumpAndSettle();
    expect(theme.themeMode, ThemeMode.light);
  });
}
