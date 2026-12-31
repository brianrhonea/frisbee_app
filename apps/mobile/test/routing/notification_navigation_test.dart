// Fix: a tapped notification opens inside the app shell with a way back.
// A calendar invite (`/settings/calendar`) used to be built with `go` as
// Settings > Calendars, two full-screen pages with no tab bar beneath and
// nothing to go back to once Settings was reached.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/routing/open_link.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/calendar/widgets/calendars_screen.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/schedule/widgets/schedule_screen.dart';
import 'package:frisbee_app/ui/settings/widgets/settings_screen.dart';
import 'package:go_router/go_router.dart';

import '../testing/app_harness.dart';
import '../testing/fakes.dart';

/// Every `route` the notification code sends that is not a tab page itself
/// (firebase/functions/src/notifications/*.ts, apps/api/src/moderation).
const _routes = <String>[
  '/teams/t1/chats/r1',
  '/messages/c1',
  '/teams/t1/whiteboards/p1',
  '/teams/t1/plays/p1',
  '/team-videos/t1/v1',
  '/settings/calendar',
  '/team-meetings/t1/m1',
  '/posts/p1',
  '/settings/follow-requests',
  '/tournaments/x1',
  '/tournaments/x1/respond?team=t1',
  '/my-events/m1',
  '/team-events/t1/e1',
  '/guidelines',
];

void main() {
  group('pushParent: the page each notification opens over', () {
    test('a calendar invite opens over Schedule', () {
      expect(pushParent('/settings/calendar'), Routes.schedule);
    });
    test('team events and meetings open over the team', () {
      expect(pushParent('/team-events/t1/e1'), Routes.teamEvents('t1'));
      expect(pushParent('/team-meetings/t1/m1'), Routes.teamEvents('t1'));
      expect(pushParent('/team-meetings/t1/m1/room'), Routes.teamEvents('t1'));
    });
    test('a film opens over the team videos', () {
      expect(pushParent('/team-videos/t1/v1'), Routes.teamVideos('t1'));
    });
    test('a personal event opens over Schedule, a post over Home', () {
      expect(pushParent('/my-events/m1'), Routes.schedule);
      expect(pushParent('/posts/p1'), Routes.home);
    });
    test('tournaments open over Discover', () {
      expect(pushParent('/tournaments/x1'), Routes.explorePath);
      expect(pushParent('/tournaments/x1/respond?team=t1'), Routes.explorePath);
    });
    test('pages go_router already stacks have no parent to push over', () {
      for (final r in [
        '/teams/t1/chats/r1',
        '/messages/c1',
        '/teams/t1',
        '/schedule',
        '/settings',
        '/settings/privacy',
      ]) {
        expect(pushParent(r), isNull, reason: r);
      }
    });
  });

  group('a notification opens inside the shell, with a way back', () {
    for (final route in _routes) {
      testWidgets('$route has the tabs beneath it', (t) async {
        await pumpFullApp(t);
        final router = GoRouter.of(t.element(find.byType(HomeScreen)));
        router.openFromOutside(route);
        await t.pumpAndSettle();
        final matches = router.routerDelegate.currentConfiguration.matches;
        expect(
          matches.first,
          isA<ShellRouteMatch>(),
          reason: '$route is built with no tabs beneath it',
        );
        expect(router.canPop(), isTrue, reason: route);
        router.pop();
        await t.pumpAndSettle();
        // Back lands on a tab page, with the tab bar.
        expect(find.byType(NavigationBar), findsOneWidget, reason: route);
        expect(t.takeException(), isNull);
      });
    }
  });

  group('calendar invite', () {
    testWidgets('warm: opens Calendars over Schedule; back is Schedule with '
        'the tab bar', (t) async {
      await pumpFullApp(t);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      router.openFromOutside(Routes.settingsCalendar);
      await t.pumpAndSettle();
      expect(find.byType(CalendarsScreen), findsOneWidget);
      expect(find.byType(SettingsScreen), findsNothing);
      expect(router.canPop(), isTrue);
      expect(find.byType(BackButton), findsWidgets);

      router.pop();
      await t.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsOneWidget);
      expect(find.byType(CalendarsScreen), findsNothing);
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(router.canPop(), isFalse);
    });

    testWidgets('the back arrow on the page leaves it', (t) async {
      await pumpFullApp(t);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      router.openFromOutside(Routes.settingsCalendar);
      await t.pumpAndSettle();
      await t.tap(find.byType(BackButton).first);
      await t.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsOneWidget);
    });

    testWidgets('cold start: held until sign-in, then opens over Schedule', (
      t,
    ) async {
      // main.dart keeps the tapped route until sign-in settles, then calls
      // openFromOutside on the router sitting on Home.
      final app = await pumpFullApp(t, signedIn: false);
      final router = GoRouter.of(t.element(find.byType(Scaffold).first));
      app.auth.setUser(testUser);
      await t.pumpAndSettle();
      router.openFromOutside(Routes.settingsCalendar);
      await t.pumpAndSettle();
      expect(find.byType(CalendarsScreen), findsOneWidget);
      router.pop();
      await t.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsOneWidget);
      expect(find.byType(NavigationBar), findsOneWidget);
    });

    testWidgets('while another page is open, it still opens over Schedule', (
      t,
    ) async {
      await pumpFullApp(t);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      router.openFromOutside('/posts/p1');
      await t.pumpAndSettle();
      router.openFromOutside(Routes.settingsCalendar);
      await t.pumpAndSettle();
      expect(find.byType(CalendarsScreen), findsOneWidget);
      router.pop();
      await t.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsOneWidget);
    });

    testWidgets('from the Notifications list, back is Schedule', (t) async {
      await pumpFullApp(t);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      router.openFromNotifications(Routes.settingsCalendar);
      await t.pumpAndSettle();
      expect(find.byType(CalendarsScreen), findsOneWidget);
      router.pop();
      await t.pumpAndSettle();
      expect(find.byType(ScheduleScreen), findsOneWidget);
    });
  });
}
