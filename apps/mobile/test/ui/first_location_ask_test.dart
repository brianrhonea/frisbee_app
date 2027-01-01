import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/notification.dart';
import 'package:frisbee_app/ui/explore/view_models/first_location_ask.dart';
import 'package:frisbee_app/ui/intro/widgets/app_cover.dart';
import 'package:frisbee_app/ui/shell/view_models/shell_viewmodel.dart';
import 'package:frisbee_app/ui/shell/widgets/notification_offers.dart';

import '../testing/fakes.dart';
import '../testing/nearby_fakes.dart';

void main() {
  late FakeNearbyRepository repo;
  late FakeNearbyLocation location;

  setUp(() {
    repo = FakeNearbyRepository();
    location = FakeNearbyLocation()..access = LocationAccess.denied;
  });

  FirstLocationAsk ask() =>
      FirstLocationAsk(nearbyRepository: repo, locationService: location);

  group('whether', () {
    test('asks once, ever', () async {
      await ask().run();
      location.access = LocationAccess.denied;
      await ask().run();
      expect(location.requests, 1);
      expect(repo.asked, isTrue);
    });

    for (final access in [
      LocationAccess.granted,
      LocationAccess.deniedForever,
      LocationAccess.serviceOff,
    ]) {
      test('$access: no prompt, and never later', () async {
        location.access = access;
        await ask().run();
        location.access = LocationAccess.denied;
        await ask().run();
        expect(location.requests, 0);
        expect(repo.asked, isTrue);
      });
    }

    test('not where there is no server for it', () async {
      repo.available = false;
      await ask().run();
      expect(location.requests, 0);
      expect(repo.asked, isFalse);
    });

    test('not on a computer', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.windows;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      await ask().run();
      expect(location.requests, 0);
      debugDefaultTargetPlatformOverride = null;
    });
  });

  group('when', () {
    late FakeNotificationRepository notifications;

    Future<void> pump(
      WidgetTester tester, {
      bool offerPush = false,
      bool onHome = true,
      bool covered = false,
      ShellViewModel? model,
    }) async {
      notifications = FakeNotificationRepository(
        offerPush: offerPush,
        status: PushStatus.notDetermined,
      );
      final vm =
          model ??
          ShellViewModel(
            authRepository: FakeAuthRepository(user: testUser),
            teamRepository: FakeTeamRepository(),
            directMessageRepository: FakeDirectMessageRepository(),
            notificationRepository: notifications,
            locationAsk: ask(),
          );
      if (model == null) addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: AppCover(
            covering: covered,
            child: NotificationOffers(
              viewModel: vm,
              onHome: onHome,
              child: const Scaffold(body: Text('Home')),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('on Home, with no notification offer', (tester) async {
      await pump(tester);
      expect(location.requests, 1);
    });

    testWidgets('only after the notification offer is answered', (
      tester,
    ) async {
      await pump(tester, offerPush: true);
      expect(find.text('Turn on notifications?'), findsOneWidget);
      expect(location.requests, 0);
      expect(location.checks, 0);

      await tester.tap(find.text('Not now'));
      await tester.pumpAndSettle();
      expect(location.requests, 1);
    });

    testWidgets('after the notification prompt itself', (tester) async {
      await pump(tester, offerPush: true);
      await tester.tap(find.text('Turn on'));
      await tester.pumpAndSettle();
      expect(location.requests, 1);
    });

    testWidgets('not away from Home', (tester) async {
      await pump(tester, onHome: false);
      expect(location.requests, 0);
      expect(repo.asked, isFalse);
    });

    testWidgets('not under the intro, then once it has gone', (tester) async {
      final vm = ShellViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: FakeTeamRepository(),
        directMessageRepository: FakeDirectMessageRepository(),
        notificationRepository: FakeNotificationRepository(),
        locationAsk: ask(),
      );
      addTearDown(vm.dispose);
      await pump(tester, covered: true, model: vm);
      expect(location.requests, 0);
      await pump(tester, model: vm);
      expect(location.requests, 1);
    });

    testWidgets('not over a dialog, then once it closes', (tester) async {
      final vm = ShellViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        teamRepository: FakeTeamRepository(),
        directMessageRepository: FakeDirectMessageRepository(),
        notificationRepository: FakeNotificationRepository(),
        locationAsk: ask(),
      );
      addTearDown(vm.dispose);
      await pump(tester, onHome: false, model: vm);
      showDialog<void>(
        context: tester.element(find.text('Home')),
        builder: (_) => const AlertDialog(title: Text('Something else')),
      );
      await tester.pumpAndSettle();
      await pump(tester, model: vm);
      expect(find.text('Something else'), findsOneWidget);
      expect(location.requests, 0);

      Navigator.of(tester.element(find.text('Something else'))).pop();
      await tester.pumpAndSettle();
      expect(location.requests, 1);
    });

    testWidgets('not while the app is in the background', (tester) async {
      tester.binding.handleAppLifecycleStateChanged(
        AppLifecycleState.inactive,
      );
      await pump(tester);
      expect(location.requests, 0);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(location.requests, 1);
    });
  });
}
