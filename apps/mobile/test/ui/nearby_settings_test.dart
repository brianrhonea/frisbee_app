import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/nearby/nearby_repository.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/repositories/theme/theme_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/ui/profile/view_models/profile_viewmodel.dart';
import 'package:frisbee_app/ui/settings/view_models/suggest_nearby_viewmodel.dart';
import 'package:frisbee_app/ui/settings/widgets/settings_screen.dart';
import 'package:frisbee_app/ui/settings/widgets/suggest_nearby_group.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/nearby_fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  late FakeNearbyRepository repo;
  late FakeProfileRepository profiles;
  late FakeAuthRepository auth;

  setUp(() {
    repo = FakeNearbyRepository();
    profiles = FakeProfileRepository()..viewer = testUser.uid;
    auth = FakeAuthRepository(user: testUser);
  });

  void profile({String location = '', bool private = false}) => profiles.put(
    PlayerProfile(
      uid: testUser.uid,
      name: 'Me',
      isPrivate: private,
      details: ProfileDetails(hometown: location),
    ),
  );

  SuggestNearbyViewModel model() {
    final vm = SuggestNearbyViewModel(
      nearbyRepository: repo,
      authRepository: auth,
      profileRepository: profiles,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  Widget group() => ListView(
    padding: const EdgeInsets.all(16),
    children: [SuggestNearbyGroup(viewModel: model())],
  );

  Finder toggle() => find.byType(SwitchListTile);

  testWidgets('off at first, with what it means', (tester) async {
    profile(location: 'Denver, CO');
    await pumpInApp(tester, group());
    expect(find.text('Suggest me to players nearby'), findsOneWidget);
    expect(find.text(SuggestNearbyGroup.explanation), findsOneWidget);
    expect(tester.widget<SwitchListTile>(toggle()).value, isFalse);
    expect(find.textContaining('Shown in'), findsNothing);
  });

  testWidgets('turning it on writes it and says where', (tester) async {
    profile(location: 'Denver, CO');
    await pumpInApp(tester, group());
    await tester.tap(toggle());
    await tester.pumpAndSettle();
    expect(repo.suggestWrites, [true]);
    expect(find.text('Shown in Denver, CO'), findsOneWidget);
  });

  testWidgets('on with no Location', (tester) async {
    profile();
    repo.suggestOn = true;
    await pumpInApp(tester, group());
    expect(
      find.text('Add a Location to your profile to be suggested.'),
      findsOneWidget,
    );
  });

  testWidgets('on with a private profile', (tester) async {
    profile(location: 'Denver, CO', private: true);
    repo.suggestOn = true;
    await pumpInApp(tester, group());
    expect(
      find.text("Your profile is private, so you won't be suggested."),
      findsOneWidget,
    );
  });

  testWidgets('follows the account live', (tester) async {
    profile(location: 'Denver, CO');
    await pumpInApp(tester, group());
    repo.suggest.add(true);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(toggle()).value, isTrue);
  });

  testWidgets('a refused write goes back and says why', (tester) async {
    profile(location: 'Denver, CO');
    repo.suggestError = const ApiException('unavailable', 'No connection.');
    await pumpInApp(tester, group());
    await tester.tap(toggle());
    await tester.pumpAndSettle();
    expect(find.text('No connection.'), findsOneWidget);
    expect(tester.widget<SwitchListTile>(toggle()).value, isFalse);
  });

  testWidgets('a failure with no words of its own', (tester) async {
    profile(location: 'Denver, CO');
    repo.suggestError = Exception('boom');
    await pumpInApp(tester, group());
    await tester.tap(toggle());
    await tester.pumpAndSettle();
    expect(find.text("Couldn't save. Try again."), findsOneWidget);
  });

  for (final theme in GoldenTheme.values) {
    testWidgets('meets the guidelines, ${theme.name}', (tester) async {
      profile(location: 'Denver, CO');
      repo.suggestOn = true;
      await pumpInApp(tester, group(), theme: theme);
      await expectAccessible(tester);
    });
  }

  testWidgets('fits at text scale 2.0', (tester) async {
    profile(location: 'Denver, CO');
    repo.suggestOn = true;
    await loadAppFonts(tester);
    await expectNoOverflowWithLargeText(tester, group(), height: 900);
  });

  testWidgets('goldens', skip: goldenSkip != null, (tester) async {
    profile(location: 'Denver, CO');
    repo.suggestOn = true;
    await expectGoldens(tester, group(), 'near_you_setting', height: 400);
  });

  const message = "Couldn't check whether you're being suggested.";

  testWidgets('unreadable: says so, with Retry, not a dead switch', (
    tester,
  ) async {
    profile(location: 'Denver, CO');
    repo
      ..suggestOn = true
      ..suggestReadError = Exception('unavailable');
    await pumpInApp(tester, group());
    expect(toggle(), findsNothing);
    expect(find.text(message), findsOneWidget);

    repo.suggestReadError = null;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(repo.suggestReads, 2);
    expect(tester.widget<SwitchListTile>(toggle()).value, isTrue);
    expect(find.text(message), findsNothing);
  });

  testWidgets('unreadable: it can still be turned off', (tester) async {
    profile(location: 'Denver, CO');
    repo.suggestReadError = Exception('unavailable');
    await pumpInApp(tester, group());
    await tester.tap(find.text('Turn off'));
    await tester.pumpAndSettle();
    expect(repo.suggestWrites, [false]);
    expect(tester.widget<SwitchListTile>(toggle()).value, isFalse);
    expect(find.text(message), findsNothing);
  });

  testWidgets('unreadable: a failed turn off keeps the error and says why', (
    tester,
  ) async {
    repo
      ..suggestReadError = Exception('unavailable')
      ..suggestError = Exception('offline');
    await pumpInApp(tester, group());
    await tester.tap(find.text('Turn off'));
    await tester.pumpAndSettle();
    expect(find.text("Couldn't save. Try again."), findsOneWidget);
    expect(find.text(message), findsOneWidget);
  });

  testWidgets('unreadable: fits at text scale 2.0', (tester) async {
    repo.suggestReadError = Exception('unavailable');
    await loadAppFonts(tester);
    await expectNoOverflowWithLargeText(tester, group(), height: 900);
  });

  testWidgets('sits in Privacy, after read receipts', (tester) async {
    profile(location: 'Denver, CO');
    final vm = ProfileViewModel(
      authRepository: auth,
      themeRepository: FakeThemeRepository(),
      notificationRepository: FakeNotificationRepository(),
      directMessageRepository: FakeDirectMessageRepository(),
      profileRepository: profiles,
    );
    addTearDown(vm.dispose);
    tester.view.physicalSize = const Size(390, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthRepository>.value(value: auth),
          ChangeNotifierProvider<ThemeRepository>.value(
            value: FakeThemeRepository(),
          ),
          Provider<NotificationRepository>.value(
            value: FakeNotificationRepository(),
          ),
          Provider<DirectMessageRepository>.value(
            value: FakeDirectMessageRepository(),
          ),
          Provider<ProfileRepository>.value(value: profiles),
          Provider<NearbyRepository>.value(value: repo),
        ],
        child: MaterialApp(home: PrivacySettingsScreen(viewModel: vm)),
      ),
    );
    await tester.pumpAndSettle();
    final receipts = tester.getTopLeft(find.text('Read receipts')).dy;
    final suggest = tester
        .getTopLeft(find.text('Suggest me to players nearby'))
        .dy;
    final show = tester.getTopLeft(find.text('SHOW ON MY PROFILE')).dy;
    expect(suggest, greaterThan(receipts));
    expect(suggest, lessThan(show));
  });
}
