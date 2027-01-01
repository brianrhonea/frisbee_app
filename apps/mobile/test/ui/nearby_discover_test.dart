import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import 'package:frisbee_app/data/repositories/nearby/nearby_repository.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/repositories/ranking/ranking_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/routing/route_builders.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/explore/widgets/nearby_section.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../testing/app_harness.dart';
import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';
import '../testing/nearby_fakes.dart';
import '../testing/social_fakes.dart';
import 'explore_test.dart' show FakeRankingRepository;

void main() {
  late FakeNearbyRepository repo;

  /// The Discover page as the router builds it.
  Future<void> pump(
    WidgetTester tester, {
    bool provideNearby = true,
    String at = '/explore',
  }) async {
    repo = FakeNearbyRepository();
    tester.view.physicalSize = const Size(390, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = GoRouter(
      initialLocation: at,
      routes: [
        GoRoute(
          path: Routes.explorePath,
          builder: (_, state) => explorePage(state),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthRepository>.value(
            value: FakeAuthRepository(user: testUser),
          ),
          Provider<TeamRepository>.value(value: FakeTeamRepository()),
          Provider<ProfileRepository>.value(value: FakeProfileRepository()),
          Provider<FollowRepository>.value(value: FakeFollowRepository()),
          Provider<HostedTournamentRepository>.value(
            value: FakeHostedTournamentRepository(),
          ),
          Provider<RankingRepository>.value(value: FakeRankingRepository()),
          if (provideNearby) ...[
            Provider<NearbyRepository>.value(value: repo),
            Provider<LocationService>.value(value: FakeNearbyLocation()),
          ],
        ],
        child: MaterialApp.router(theme: AppTheme.light, routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tapChip(WidgetTester tester, String label) async {
    await tester.ensureVisible(find.text(label).first);
    await tester.tap(find.text(label).first);
    await tester.pumpAndSettle();
  }

  group('the first-run ask in the real app', () {
    testWidgets('once, on Home', (tester) async {
      final nearby = FakeNearbyRepository();
      await pumpFullApp(tester, nearby: nearby);
      expect(nearby.asked, isTrue);
    });

    testWidgets('not while the intro covers the app', (tester) async {
      final nearby = FakeNearbyRepository();
      await pumpFullApp(tester, nearby: nearby, intro: true);
      await tester.pump(const Duration(milliseconds: 500));
      expect(nearby.asked, isFalse);
      // The intro's animation, hold and fade.
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 500));
      }
      await tester.pumpAndSettle();
      expect(nearby.asked, isTrue);
    });

    testWidgets('Discover reads the place each time its tab shows', (
      tester,
    ) async {
      final nearby = FakeNearbyRepository()..asked = true;
      final location = FakeNearbyLocation();
      await pumpFullApp(tester, nearby: nearby, deviceLocation: location);
      expect(location.checks, 0, reason: 'only Home has shown');

      Future<void> tab(String label) async {
        await tester.tap(find.text(label).last);
        await tester.pumpAndSettle();
      }

      await tab('Discover');
      expect(location.checks, 1);
      expect(location.readings, 1);
      expect(find.text('Communities to join'), findsOneWidget);
      await tab('Home');
      await tab('Discover');
      expect(location.checks, 2);
      expect(location.readings, 1, reason: 'within 10 minutes');
      expect(location.requests, 0);
    });

    testWidgets('not signed out', (tester) async {
      final nearby = FakeNearbyRepository();
      await pumpFullApp(tester, nearby: nearby, signedIn: false);
      expect(nearby.asked, isFalse);
    });
  });

  testWidgets('sits under the search chips', (tester) async {
    await pump(tester);
    final near = tester.getTopLeft(find.text('Near you')).dy;
    expect(near, greaterThan(tester.getTopLeft(find.text('All')).dy));
    expect(near, lessThan(tester.getTopLeft(find.text('Coming up')).dy));
  });

  testWidgets('only with the All chip', (tester) async {
    await pump(tester);
    await tapChip(tester, 'Teams');
    expect(find.byType(NearbySection), findsNothing);
    await tapChip(tester, 'All');
    expect(find.text('Communities to join'), findsOneWidget);
    expect(repo.loads, hasLength(1), reason: 'still fresh');
  });

  testWidgets('not with a filter from the link', (tester) async {
    await pump(tester, at: '/explore?only=teams');
    expect(find.byType(NearbySection), findsNothing);
  });

  testWidgets('not with any search text, even one letter', (tester) async {
    await pump(tester);
    await tester.enterText(find.byType(TextField).first, 'a');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.byType(NearbySection), findsNothing);
    await tester.enterText(find.byType(TextField).first, '');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.text('Near you'), findsOneWidget);
  });

  testWidgets('Discover without it is as before', (tester) async {
    await pump(tester, provideNearby: false);
    expect(find.text('Near you'), findsNothing);
    expect(find.text('Coming up'), findsOneWidget);
  });
}
