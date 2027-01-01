// The followers and following lists on the real router: from a profile in
// its tab and over a full-screen page, to a person, another list, your own
// profile, and back all the way with one copy of the tabs.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/routing/open_link.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_lists_screen.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_person_row.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/notifications/widgets/notifications_screen.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:frisbee_app/ui/shell/widgets/app_shell.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:go_router/go_router.dart';

import '../testing/app_harness.dart';
import '../testing/fakes.dart';
import '../testing/follow_list_fakes.dart';
import '../ui_harness/harness.dart' show loadAppFonts;

void main() {
  void expectOneShell() =>
      expect(find.byType(AppShell, skipOffstage: false), findsOneWidget);

  Future<void> back(WidgetTester t) async {
    await t.tap(find.byType(BackButton).last);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expectOneShell();
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.tap(f);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expectOneShell();
  }

  Future<AppFakes> start(WidgetTester t, Size size) async {
    await loadAppFonts(t);
    final app = await pumpFullApp(t, size: size);
    for (final (uid, name) in [('maya', 'Maya Torres'), ('so', 'Sam Ortiz')]) {
      app.profiles.put(PlayerProfile(uid: uid, name: name));
      app.follows.followedByAnswers[uid] = followedBy(['jopark']);
    }
    app.follows.onList = (uid, kind, _, _) async => listPage(
      people: [
        listPerson('so', 'Sam Ortiz'),
        listPerson(testUser.uid, 'Alex', relation: FollowRelation.self),
      ],
    );
    return app;
  }

  Finder row(String name) => find.descendant(
    of: find.byType(FollowPersonRow),
    matching: find.text(name),
  );

  /// From Maya's profile: her list, a person, their list, your own
  /// profile and list, then back through each.
  Future<void> roundTrip(WidgetTester t) async {
    await tap(t, find.text('Followers').last);
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await tap(t, row('Sam Ortiz'));
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
    await tap(t, find.textContaining('Followed by').last);
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await tap(t, row('Alex'));
    expect(find.text('Edit profile'), findsOneWidget);
    await tap(t, find.text('Followers').last);
    expect(find.text('Your followers'), findsOneWidget);

    await back(t); // your profile
    expect(find.text('Edit profile'), findsOneWidget);
    await back(t); // Sam's followers
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await back(t); // Sam
    expect(find.text('Sam Ortiz'), findsWidgets);
    await back(t); // Maya's followers
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await back(t); // Maya
    expect(find.byType(FollowListsScreen), findsNothing);
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
    expect(find.text('Maya Torres'), findsWidgets);
  }

  for (final (size, name) in [
    (const Size(390, 844), 'phone'),
    (const Size(1280, 900), 'wide'),
  ]) {
    testWidgets('$name: from a profile in its tab', (t) async {
      await start(t, size);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      router.go(Routes.player('maya'));
      await t.pumpAndSettle();
      await roundTrip(t);
    });

    testWidgets('$name: from a profile over a full-screen page', (t) async {
      await start(t, size);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      unawaited(router.push(Routes.notifications));
      await t.pumpAndSettle();
      openPage(
        t.element(find.byType(NotificationsScreen)),
        Routes.player('maya'),
      );
      await t.pumpAndSettle();
      await roundTrip(t);
      await back(t);
      expect(find.byType(NotificationsScreen), findsOneWidget);
    });
  }

  testWidgets('a list that answers 404 (a block) says so, with a way back', (
    t,
  ) async {
    final app = await start(t, const Size(390, 844));
    app.follows.onList = (_, _, _, _) async =>
        Result.error(const ApiException('not_found', 'No such player.'));
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go(Routes.player('maya'));
    await t.pumpAndSettle();
    await tap(t, find.text('Followers').last);
    expect(find.text("This list isn't available."), findsOneWidget);
    await back(t);
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
  });

  testWidgets('a list opened from a link has a way back to the profile', (
    t,
  ) async {
    await start(t, const Size(390, 844));
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go(Routes.followingOf('maya'));
    await t.pumpAndSettle();
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await t.tap(find.byTooltip('Back'));
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
  });

  testWidgets("the website's list address opens the same list", (t) async {
    await start(t, const Size(390, 844));
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    router.go('/players/maya/following');
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expect(find.byType(FollowListsScreen), findsOneWidget);
    expect(
      router.routerDelegate.currentConfiguration.uri.path,
      Routes.followingOf('maya'),
    );
  });

  testWidgets('/profile/following and /settings/following still open', (
    t,
  ) async {
    await start(t, const Size(390, 844));
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    for (final path in [Routes.following, Routes.settingsFollowing]) {
      unawaited(router.push(path));
      await t.pumpAndSettle();
      expect(find.text('Not following anyone yet'), findsOneWidget);
      expect(t.takeException(), isNull);
      router.pop();
      await t.pumpAndSettle();
    }
  });

  testWidgets('a team in your Following tab opens over the list', (t) async {
    final app = await start(t, const Size(390, 844));
    await app.follows.follow(
      testUser.uid,
      const FollowTarget.team('t1', 'Northside Flyers'),
    );
    await t.tap(find.byTooltip('My profile'));
    await t.pumpAndSettle();
    await tap(t, find.text('Following').last);
    await tap(t, find.text('Northside Flyers'));
    await back(t);
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await back(t);
    expect(find.text('Edit profile'), findsOneWidget);
  });
}
