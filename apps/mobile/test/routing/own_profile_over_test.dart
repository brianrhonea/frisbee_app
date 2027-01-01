// Your own profile opened over a full-screen page (your name on a post, a
// comment, a chat): it used to push a second copy of the tabs over the
// first, which left a blank screen on the way back.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/routing/open_link.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_list_view.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_lists_screen.dart';
import 'package:frisbee_app/ui/core/ui/linkified_text.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/messages/widgets/direct_chat_screen.dart';
import 'package:frisbee_app/ui/notifications/widgets/notifications_screen.dart';
import 'package:frisbee_app/ui/people/widgets/following_screen.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:frisbee_app/ui/shell/widgets/app_shell.dart';
import 'package:go_router/go_router.dart';

import '../testing/app_harness.dart';
import '../testing/fakes.dart';
import '../ui_harness/harness.dart' show loadAppFonts;

void main() {
  /// One copy of the tabs, wherever we are.
  void expectOneShell() =>
      expect(find.byType(AppShell, skipOffstage: false), findsOneWidget);

  Future<void> back(WidgetTester t) async {
    await t.tap(find.byType(BackButton).last);
    await t.pumpAndSettle();
  }

  for (final (size, name) in [
    (const Size(390, 844), 'phone'),
    (const Size(1280, 900), 'wide'),
  ]) {
    testWidgets('$name: own profile over a page, $name Following, and back '
        'all the way', (t) async {
      await loadAppFonts(t);
      await pumpFullApp(t, size: size);
      final router = GoRouter.of(t.element(find.byType(HomeScreen)));
      unawaited(router.push(Routes.notifications));
      await t.pumpAndSettle();
      openPage(
        t.element(find.byType(NotificationsScreen)),
        Routes.player(testUser.uid),
      );
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
      expect(find.byType(PlayerProfileScreen), findsOneWidget);
      expect(find.text('Edit profile'), findsOneWidget);
      expectOneShell();

      for (final (label, list) in [
        ('Followers', FollowListView),
        ('Following', FollowingBody),
      ]) {
        await t.tap(find.text(label).last);
        await t.pumpAndSettle();
        expect(find.byType(FollowListsScreen), findsOneWidget);
        expect(find.byType(list), findsOneWidget);
        await back(t);
        expect(find.byType(FollowListsScreen), findsNothing);
        expect(find.byType(PlayerProfileScreen), findsOneWidget);
        expect(find.text('Edit profile'), findsOneWidget);
        expectOneShell();
      }

      await back(t);
      expect(find.byType(NotificationsScreen), findsOneWidget);
      router.pop();
      await t.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  // The owner's report (2026-12-31, iPhone): a chat, the other person's
  // profile, your own from there, Followers, back: a blank screen.
  testWidgets('from a chat: their profile, your own, Followers, and back all '
      'the way', (t) async {
    await loadAppFonts(t);
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    unawaited(router.push(Routes.conversation('u1_u2')));
    await t.pumpAndSettle();
    expect(find.byType(DirectChatScreen), findsOneWidget);
    for (final uid in ['u2', testUser.uid]) {
      unawaited(router.push(Routes.personOver(uid)));
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
      expect(find.byType(PlayerProfileScreen), findsOneWidget);
      expectOneShell();
    }
    expect(find.text('Edit profile'), findsOneWidget);

    await t.tap(find.text('Followers').last);
    await t.pumpAndSettle();
    expect(find.byType(FollowListsScreen), findsOneWidget);
    await back(t);
    expect(find.byType(FollowListsScreen), findsNothing);
    expect(find.text('Edit profile'), findsOneWidget);
    expectOneShell();
    await back(t);
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
    expect(find.text('Edit profile'), findsNothing);
    await back(t);
    expect(find.byType(DirectChatScreen), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  for (final label in ['Followers', 'Following']) {
    testWidgets('the Profile tab: $label and back shows the profile', (
      t,
    ) async {
      await loadAppFonts(t);
      await pumpFullApp(t);
      await t.tap(find.byTooltip('My profile'));
      await t.pumpAndSettle();
      await t.tap(find.text(label).last);
      await t.pumpAndSettle();
      expect(find.byType(FollowListsScreen), findsOneWidget);
      expect(
        find.byType(label == 'Followers' ? FollowListView : FollowingBody),
        findsOneWidget,
      );
      await back(t);
      expect(find.byType(PlayerProfileScreen), findsOneWidget);
      expect(find.text('Edit profile'), findsOneWidget);
      expectOneShell();
    });
  }

  testWidgets('a player opened from a team over another page', (t) async {
    await loadAppFonts(t);
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    unawaited(router.push(Routes.notifications));
    await t.pumpAndSettle();
    unawaited(router.push('${Routes.teamsOverPath}/t1?section=roster'));
    await t.pumpAndSettle();
    await t.tap(find.text('Members').first);
    await t.pumpAndSettle();
    // The harness team has no saved names, so its owner shows as
    // "Member (you)".
    final row = find.textContaining('(you)');
    await t.ensureVisible(row.first);
    await t.tap(row.first);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expect(find.byType(PlayerProfileScreen), findsOneWidget);
    expectOneShell();
  });

  testWidgets('a team link in text over another page keeps one copy of the '
      'tabs and a way back', (t) async {
    await loadAppFonts(t);
    await pumpFullApp(t);
    final router = GoRouter.of(t.element(find.byType(HomeScreen)));
    unawaited(router.push(Routes.notifications));
    await t.pumpAndSettle();
    unawaited(
      showDialog<void>(
        context: t.element(find.byType(NotificationsScreen)),
        builder: (_) =>
            const Dialog(child: LinkifiedText('https://stall10.app/g/t1')),
      ),
    );
    await t.pumpAndSettle();
    await t.tap(find.byType(LinkifiedText));
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expect(
      router.routerDelegate.currentConfiguration.last.matchedLocation,
      '${Routes.teamsOverPath}/t1',
    );
    expectOneShell();
  });
}
