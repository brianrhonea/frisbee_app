// The Followers and Following feature on the profile and the list page
// (contracts/follow-lists.md). Goldens compare on Windows only
// (test/ui_harness/harness.dart).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/domain/models/moderation.dart';
import 'package:frisbee_app/ui/core/ui/compact_stats.dart';
import 'package:frisbee_app/ui/core/ui/skeleton.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_person_row.dart';
import 'package:frisbee_app/ui/follow/widgets/followed_by_line.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/follow_list_fakes.dart';
import '../testing/follow_screens.dart';
import '../ui_harness/harness.dart';

void main() {
  late FollowWorld world;
  setUp(() => world = FollowWorld());

  Future<void> pump(
    WidgetTester tester,
    Widget screen, {
    double height = 900,
    double width = 390,
    GoldenTheme theme = GoldenTheme.light,
  }) => pumpInApp(tester, screen, width: width, height: height, theme: theme);

  /// Whether Followers and Following are links.
  int statLinks(WidgetTester tester) => tester
      .widgetList(
        find.descendant(
          of: find.byType(CompactStats),
          matching: find.byType(InkWell),
        ),
      )
      .length;

  bool lineIsLink(WidgetTester tester) => find
      .descendant(
        of: find.byType(FollowedByLine),
        matching: find.byType(InkWell),
      )
      .evaluate()
      .isNotEmpty;

  Finder rowOf(String name) => find.ancestor(
    of: find.text(name),
    matching: find.byType(FollowPersonRow),
  );

  Finder inRow(String name, String text) =>
      find.descendant(of: rowOf(name), matching: find.text(text));

  group('profile', () {
    Future<void> open(WidgetTester tester, ProfileCase which) async {
      await loadAppFonts(tester);
      final uid = await world.set(which);
      await pump(tester, world.profile(uid));
    }

    testWidgets('public: counts and Followed by open the lists', (
      tester,
    ) async {
      await open(tester, ProfileCase.public);
      expect(statLinks(tester), 2);
      expect(lineIsLink(tester), isTrue);
      expect(
        find.bySemanticsLabel(
          'Followed by samortiz, jopark and 6 others you follow',
        ),
        findsOneWidget,
      );
    });

    testWidgets('private, not followed: plain counts and line, the new '
        'notice', (tester) async {
      await open(tester, ProfileCase.privateLocked);
      expect(statLinks(tester), 0);
      expect(lineIsLink(tester), isFalse);
      expect(find.text('86'), findsOneWidget);
      expect(find.text('23'), findsOneWidget);
      expect(find.text('Posts'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Followed by jopark and alexkim'),
        findsOneWidget,
      );
      expect(
        find.text(
          'Follow Dev to see their posts, teams, stats, followers and '
          "following. They'll get a request to accept.",
        ),
        findsOneWidget,
      );
    });

    testWidgets('private: the Posts number without a line, 50+ at the cap, '
        'and none from an older server', (tester) async {
      world.follows.followedByAnswers['dev'] = followedBy([], posts: 50);
      await open(tester, ProfileCase.privateLocked);
      expect(find.byType(FollowedByLine), findsNothing);
      expect(find.text('50+'), findsOneWidget);
      world.follows.followedByAnswers['dev'] = followedBy(['jopark']);
      await tester.pumpWidget(const SizedBox());
      await open(tester, ProfileCase.privateLocked);
      expect(find.text('Posts'), findsNothing);
      expect(find.text('86'), findsOneWidget);
    });

    testWidgets('private, asked: still plain, Request sent', (tester) async {
      await open(tester, ProfileCase.privateRequested);
      expect(statLinks(tester), 0);
      expect(lineIsLink(tester), isFalse);
      expect(find.text('Requested'), findsOneWidget);
      expect(
        find.text(
          "Request sent. You'll see their posts, teams, stats and lists "
          'once Dev accepts.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('the notice changes as Follow sends the request', (
      tester,
    ) async {
      await open(tester, ProfileCase.privateLocked);
      await tester.tap(find.text('Follow'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Request sent.'), findsOneWidget);
    });

    testWidgets('private and approved: links', (tester) async {
      await open(tester, ProfileCase.privateApproved);
      expect(statLinks(tester), 2);
      expect(lineIsLink(tester), isTrue);
      expect(find.textContaining('to see their posts'), findsNothing);
    });

    testWidgets('your own: links, no Followed by and no call for it', (
      tester,
    ) async {
      await loadAppFonts(tester);
      await pump(tester, world.profile('u1'));
      expect(statLinks(tester), 2);
      expect(find.byType(FollowedByLine), findsNothing);
      expect(world.follows.followedByCalls, isEmpty);
    });

    testWidgets('an older server: no line, the rest as before', (tester) async {
      world.follows.followedByError = const ApiException(
        'not_found',
        'Not found.',
      );
      await open(tester, ProfileCase.public);
      expect(find.byType(FollowedByLine), findsNothing);
      expect(find.text('214'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('no one you follow: no line', (tester) async {
      world.follows.followedByAnswers.clear();
      await open(tester, ProfileCase.public);
      expect(find.byType(FollowedByLine), findsNothing);
      expect(world.follows.followedByCalls, ['maya']);
    });

    testWidgets('signed out: plain counts, no line and no call for it', (
      tester,
    ) async {
      await world.auth.signOut();
      await open(tester, ProfileCase.public);
      expect(statLinks(tester), 0);
      expect(find.byType(FollowedByLine), findsNothing);
      expect(world.follows.followedByCalls, isEmpty);
    });

    testWidgets('public profile is accessible in both themes', (tester) async {
      // With the test font: see loadAppFonts on contrast.
      for (final theme in GoldenTheme.values) {
        await pump(tester, world.profile('maya'), theme: theme);
        await expectAccessible(tester);
      }
    });

    testWidgets('blocked: no counts and no line', (tester) async {
      world.blocks = const BlockList(hidden: {'maya'});
      await open(tester, ProfileCase.public);
      expect(find.byType(CompactStats), findsNothing);
      expect(find.byType(FollowedByLine), findsNothing);
    });

    test('the words: one, two, one other', () {
      String words(List<String> n, int count) => FollowedByLine.parts(
        followedBy(n, count: count),
      ).map((p) => p.text).join();
      expect(words(['a'], 1), 'Followed by a');
      expect(words(['a', 'b'], 2), 'Followed by a and b');
      expect(
        words(['a', 'b', 'c'], 3),
        'Followed by a, b and 1 other you follow',
      );
    });
  });

  group('list page', () {
    Future<void> open(
      WidgetTester tester, {
      String uid = 'maya',
      FollowListKind kind = FollowListKind.followers,
      ConnectivityService? connectivity,
      double height = 900,
    }) async {
      await loadAppFonts(tester);
      await pump(
        tester,
        world.lists(uid, initial: kind, connectivity: connectivity),
        height: height,
      );
    }

    testWidgets('title, tabs, the two groups and a button for each relation', (
      tester,
    ) async {
      await open(tester);
      expect(find.text('Maya Torres'), findsOneWidget);
      expect(find.text('@mayatorres'), findsOneWidget);
      expect(find.text('214 Followers'), findsOneWidget);
      expect(find.text('167 Following'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Followers, 214')), findsOneWidget);
      expect(find.text('People you follow'), findsOneWidget);
      expect(find.text('8'), findsOneWidget);
      expect(find.text('Everyone else'), findsOneWidget);
      expect(inRow('Sam Ortiz', 'Following'), findsOneWidget);
      expect(inRow('Riley Chen', 'Follow'), findsOneWidget);
      expect(inRow('Dev Nair', 'Requested'), findsOneWidget);
      expect(
        find.descendant(
          of: rowOf('Dev Nair'),
          matching: find.byIcon(Icons.lock_outline),
        ),
        findsOneWidget,
      );
      expect(find.byType(PopupMenuButton<FollowRowAction>), findsNothing);
    });

    testWidgets('yourself in a list has no button', (tester) async {
      world.follows.onList = (_, _, _, _) async => listPage(
        people: [listPerson('u1', 'Alex', relation: FollowRelation.self)],
      );
      await open(tester);
      expect(
        find.descendant(
          of: rowOf('Alex'),
          matching: find.byType(ButtonStyleButton),
        ),
        findsNothing,
      );
    });

    testWidgets('the Following tab: You both follow', (tester) async {
      await open(tester);
      await tester.tap(find.text('167 Following'));
      await tester.pumpAndSettle();
      expect(find.text('You both follow'), findsOneWidget);
      expect(find.text('12'), findsOneWidget);
      expect(find.text('Hugo Vance'), findsOneWidget);
    });

    testWidgets('one group only has no heading', (tester) async {
      world.follows.onList = (_, _, _, _) async =>
          listPage(people: [listPerson('a', 'Ann')]);
      await open(tester);
      expect(find.text('Everyone else'), findsNothing);
      expect(find.text('People you follow'), findsNothing);
      expect(find.text('Ann'), findsOneWidget);
    });

    testWidgets('loading, then empty', (tester) async {
      final answer = Completer<Result<FollowListPage>>();
      world.follows.onList = (_, _, _, _) => answer.future;
      await loadAppFonts(tester);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(home: world.lists('maya')));
      await tester.pump();
      expect(find.byType(SkeletonList), findsOneWidget);
      answer.complete(listPage());
      await tester.pumpAndSettle();
      expect(find.text('No followers yet'), findsOneWidget);
    });

    testWidgets('private: says so, with no search box', (tester) async {
      world.follows.onList = (_, _, _, _) async => Result.error(
        const ApiException('permission_denied', 'This profile is private.'),
      );
      await open(tester);
      expect(find.text('This profile is private'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(FollowPersonRow), findsNothing);
    });

    testWidgets('404 (no such player, or a block): not available', (
      tester,
    ) async {
      world.follows.onList = (_, _, _, _) async =>
          Result.error(const ApiException('not_found', 'No such player.'));
      await open(tester);
      expect(find.text("This list isn't available."), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets('next can lead to an empty last page: the end, no error', (
      tester,
    ) async {
      world.follows.onList = (_, _, after, _) async => after == null
          ? listPage(people: [listPerson('a', 'Ann')], next: 'a')
          : listPage();
      await open(tester);
      expect(find.text('Ann'), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.textContaining("Couldn't"), findsNothing);
      expect(world.follows.listCalls, hasLength(2));
    });

    testWidgets('300 you follow and 500 matches build only what shows', (
      tester,
    ) async {
      final many = [
        for (var i = 0; i < 500; i++)
          listPerson('p$i', 'Person $i', relation: FollowRelation.following),
      ];
      world.follows.onList = (_, _, _, q) async => q == null
          ? listPage(mutual: many.take(300).toList())
          : listPage(people: many);
      await open(tester);
      expect(
        tester.widgetList(find.byType(FollowPersonRow)).length,
        lessThan(30),
      );
      await tester.enterText(find.byType(TextField), 'per');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      expect(find.text('Person 0'), findsOneWidget);
      expect(
        tester.widgetList(find.byType(FollowPersonRow)).length,
        lessThan(30),
      );
    });

    testWidgets('an error with Retry', (tester) async {
      var fail = true;
      world.follows.onList = (_, _, _, _) async => fail
          ? Result.error(const ApiException('internal', 'Something broke.'))
          : followersPage();
      await open(tester);
      expect(find.text("Couldn't load this list"), findsOneWidget);
      expect(find.text('Something broke.'), findsOneWidget);
      fail = false;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Sam Ortiz'), findsOneWidget);
    });

    testWidgets('offline', (tester) async {
      world.follows.onList = (_, _, _, _) async =>
          Result.error(const ApiException('unavailable', 'x'));
      await open(tester);
      expect(find.text("You're offline"), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
    });

    testWidgets('search: sent once typing stops, and no matches', (
      tester,
    ) async {
      world.follows.onList = (_, _, _, q) async =>
          q == null ? followersPage() : listPage();
      await open(tester);
      await tester.enterText(find.byType(TextField), 'zz');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      expect(world.follows.listCalls.last.query, 'zz');
      expect(find.text('No matches'), findsOneWidget);
      await tester.tap(find.byTooltip('Clear'));
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      expect(find.text('Sam Ortiz'), findsOneWidget);
    });

    testWidgets('scrolling loads the next pages once each', (tester) async {
      world.follows.onList = (_, _, after, _) async {
        final from = after == null ? 0 : int.parse(after.substring(1)) + 1;
        return listPage(
          people: [
            for (var i = from; i < from + 20; i++)
              listPerson('p$i', 'Person $i'),
          ],
          next: from + 20 >= 60 ? null : 'p${from + 19}',
        );
      };
      await open(tester, height: 700);
      for (var i = 0; i < 12; i++) {
        await tester.drag(find.byType(CustomScrollView), const Offset(0, -900));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
      }
      await tester.pumpAndSettle();
      expect(world.follows.listCalls.map((c) => c.after), [null, 'p19', 'p39']);
      expect(find.text('Person 59'), findsOneWidget);
    });

    testWidgets('a short first page asks for more by itself', (tester) async {
      world.follows.onList = (_, _, after, _) async => after == null
          ? listPage(people: [listPerson('a', 'Ann')], next: 'a')
          : listPage(people: [listPerson('b', 'Ben')]);
      await open(tester);
      expect(find.text('Ann'), findsOneWidget);
      expect(find.text('Ben'), findsOneWidget);
    });

    testWidgets('pull to refresh reads it again', (tester) async {
      await open(tester);
      final before = world.follows.listCalls.length;
      await tester.fling(
        find.byType(CustomScrollView),
        const Offset(0, 500),
        1000,
      );
      await tester.pumpAndSettle();
      expect(world.follows.listCalls.length, before + 1);
    });

    testWidgets('Follow changes at once and goes back when it fails', (
      tester,
    ) async {
      world.follows
        ..actionGate = Completer()
        ..actionError = Exception('No signal.');
      await open(tester);
      await tester.tap(inRow('Riley Chen', 'Follow'));
      await tester.pump();
      expect(inRow('Riley Chen', 'Following'), findsOneWidget);
      world.follows.actionGate!.complete();
      await tester.pumpAndSettle();
      expect(inRow('Riley Chen', 'Follow'), findsOneWidget);
      expect(
        find.text("Couldn't follow Riley Chen. No signal."),
        findsOneWidget,
      );
    });

    testWidgets('Unfollow asks first', (tester) async {
      await world.follows.follow('u1', const FollowTarget.user('so', 'Sam'));
      await open(tester);
      await tester.tap(inRow('Sam Ortiz', 'Following'));
      await tester.pumpAndSettle();
      expect(find.text('Unfollow Sam Ortiz?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(world.follows.follows['u1'], isNotEmpty);
      await tester.tap(inRow('Sam Ortiz', 'Following'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Unfollow'));
      await tester.pumpAndSettle();
      expect(world.follows.follows['u1'], isEmpty);
      expect(inRow('Sam Ortiz', 'Follow'), findsOneWidget);
    });

    testWidgets('Requested cancels the request', (tester) async {
      await world.follows.requestFollow(testUser, 'dn');
      await open(tester);
      await tester.tap(inRow('Dev Nair', 'Requested'));
      await tester.pumpAndSettle();
      expect(world.follows.requests['dn'], isEmpty);
      expect(inRow('Dev Nair', 'Follow'), findsOneWidget);
    });

    testWidgets('blocked people are not shown', (tester) async {
      world.blocks = const BlockList(hidden: {'rc'});
      await open(tester);
      expect(find.text('Riley Chen'), findsNothing);
    });

    testWidgets('your followers: headings, Remove, and a menu on the rest', (
      tester,
    ) async {
      await open(tester, uid: 'u1');
      expect(find.text('Your followers'), findsOneWidget);
      expect(find.text('Search your followers'), findsOneWidget);
      expect(find.text('You follow each other'), findsOneWidget);
      expect(find.text('31'), findsOneWidget);
      expect(find.text("You don't follow them yet"), findsOneWidget);
      expect(inRow('Sam Ortiz', 'Remove'), findsOneWidget);
      expect(inRow('Riley Chen', 'Follow'), findsOneWidget);
      expect(find.byTooltip('Options for Sam Ortiz'), findsNothing);
      expect(find.byTooltip('Options for Riley Chen'), findsOneWidget);

      await tester.tap(inRow('Sam Ortiz', 'Remove'));
      await tester.pumpAndSettle();
      expect(find.text('Remove Sam Ortiz?'), findsOneWidget);
      expect(
        find.text("They'll stop following you. They can follow you again."),
        findsOneWidget,
      );
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(world.follows.removedFollowers, isEmpty);
      await tester.tap(inRow('Sam Ortiz', 'Remove'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Remove'));
      await tester.pumpAndSettle();
      expect(world.follows.removedFollowers, ['so']);
      expect(find.text('Sam Ortiz'), findsNothing);
      expect(find.text('30'), findsOneWidget);

      await tester.tap(find.byTooltip('Options for Riley Chen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Remove follower'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Remove'));
      await tester.pumpAndSettle();
      expect(world.follows.removedFollowers, ['so', 'rc']);
    });

    testWidgets('a failed remove puts the row back and says so', (
      tester,
    ) async {
      world.follows.actionError = Exception('No signal.');
      await open(tester, uid: 'u1');
      await tester.tap(inRow('Sam Ortiz', 'Remove'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Remove'));
      await tester.pumpAndSettle();
      expect(find.text('Sam Ortiz'), findsOneWidget);
      expect(
        find.text("Couldn't remove Sam Ortiz. No signal."),
        findsOneWidget,
      );
    });

    testWidgets('your Following tab is what it was: teams and bells', (
      tester,
    ) async {
      await world.follows.follow(
        'u1',
        const FollowTarget.team('t9', 'Riptide'),
        notify: true,
      );
      await open(tester, uid: 'u1', kind: FollowListKind.following);
      expect(find.text('Following'), findsWidgets);
      expect(find.text('Riptide'), findsOneWidget);
      expect(find.byIcon(Icons.notifications_active_outlined), findsOneWidget);
      expect(world.follows.listCalls, isEmpty);
    });

    testWidgets('accessible in both themes', (tester) async {
      // With the test font: see loadAppFonts on contrast.
      for (final theme in GoldenTheme.values) {
        for (final uid in ['maya', 'u1']) {
          await pump(tester, world.lists(uid), theme: theme);
          await expectAccessible(tester);
        }
      }
    });

    testWidgets('200% text at 360 has no overflow', (tester) async {
      await loadAppFonts(tester);
      for (final uid in ['maya', 'u1']) {
        await expectNoOverflowWithLargeText(tester, world.lists(uid));
        await tester.drag(find.byType(CustomScrollView), const Offset(0, -600));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }
      for (final which in ProfileCase.values) {
        final uid = await world.set(which);
        await expectNoOverflowWithLargeText(
          tester,
          world.profile(uid),
          height: 1200,
        );
      }
    });
  });

  group('goldens', () {
    Future<void> goldens(
      WidgetTester tester,
      String name,
      Future<Widget> Function(FollowWorld) screen,
    ) async {
      await loadAppFonts(tester);
      for (final theme in GoldenTheme.values) {
        for (final width in [360.0, 390.0]) {
          final key = UniqueKey();
          await pumpInApp(
            tester,
            await screen(FollowWorld()),
            theme: theme,
            width: width,
            height: 844,
            boundaryKey: key,
          );
          await expectLater(
            find.byKey(key),
            matchesGoldenFile(
              'goldens/$name.${theme.name}.${width.toInt()}.png',
            ),
          );
        }
      }
    }

    for (final which in ProfileCase.values) {
      testWidgets('profile ${which.name}', (tester) async {
        await goldens(
          tester,
          'follow_profile_${which.name}',
          (w) async => w.profile(await w.set(which)),
        );
      }, skip: goldenSkip != null);
    }
    for (final (name, uid, kind) in [
      ('followers', 'maya', FollowListKind.followers),
      ('following', 'maya', FollowListKind.following),
      ('own_followers', 'u1', FollowListKind.followers),
    ]) {
      testWidgets(name, (tester) async {
        await goldens(
          tester,
          'follow_list_$name',
          (w) async => w.lists(uid, initial: kind),
        );
      }, skip: goldenSkip != null);
    }
    testWidgets('private list', (tester) async {
      await goldens(tester, 'follow_list_private', (w) async {
        w.follows.onList = (_, _, _, _) async => Result.error(
          const ApiException('permission_denied', 'This profile is private.'),
        );
        return w.lists('dev');
      });
    }, skip: goldenSkip != null);
  });
}
