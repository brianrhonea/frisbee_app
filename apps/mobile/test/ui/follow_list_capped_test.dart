// The follow list's search answers 50 people at most; and an unfinished
// account isn't a private profile.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_person_row.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/follow_list_fakes.dart';
import '../testing/follow_screens.dart';
import '../ui_harness/harness.dart';

const _note = 'Showing the first 50. Type more to narrow it.';

/// [mutual] people the member follows and [others] they don't.
Result<FollowListPage> _found(int mutual, int others, {String? next}) =>
    listPage(
      mutual: [for (var i = 0; i < mutual; i++) listPerson('m$i', 'Mutual $i')],
      people: [for (var i = 0; i < others; i++) listPerson('p$i', 'Person $i')],
      next: next,
    );

void main() {
  late FollowWorld world;
  setUp(() => world = FollowWorld());

  Future<void> open(WidgetTester tester) async {
    await loadAppFonts(tester);
    // Tall enough for every row and the line under them.
    await pumpInApp(tester, world.lists('maya'), width: 390, height: 5000);
  }

  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
  }

  for (final (mutual, others, shown) in [
    (0, 50, true),
    (20, 30, true),
    (50, 0, true),
    (0, 49, false),
    (1, 1, false),
  ]) {
    testWidgets('a search finding $mutual + $others', (tester) async {
      world.follows.onList = (_, _, _, q) async =>
          q == null ? _found(0, 3) : _found(mutual, others);
      await open(tester);
      await search(tester, 'er');
      expect(find.byType(FollowPersonRow), findsNWidgets(mutual + others));
      expect(find.text(_note), shown ? findsOneWidget : findsNothing);
    });
  }

  testWidgets('not under the whole list, and goes when the search does', (
    tester,
  ) async {
    world.follows.onList = (_, _, _, _) async => _found(0, 50);
    await open(tester);
    expect(find.text(_note), findsNothing);
    await search(tester, 'er');
    expect(find.text(_note), findsOneWidget);
    await tester.tap(find.byTooltip('Clear'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text(_note), findsNothing);
  });

  group('an unfinished account (account_incomplete)', () {
    Result<FollowListPage> refused() => Result.error(
      const ApiException('account_incomplete', 'Finish setting up first.'),
    );

    testWidgets('is a load error with Retry, not a private profile', (
      tester,
    ) async {
      var answer = refused();
      world.follows.onList = (_, _, _, _) async => answer;
      await open(tester);
      expect(find.text('This profile is private'), findsNothing);
      expect(find.text("Couldn't load this list"), findsOneWidget);
      expect(find.textContaining('Finish setting up first.'), findsOneWidget);
      // The search stays, as for any other failure.
      expect(find.byType(TextField), findsOneWidget);

      answer = _found(0, 1);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Person 0'), findsOneWidget);
    });
  });
}
