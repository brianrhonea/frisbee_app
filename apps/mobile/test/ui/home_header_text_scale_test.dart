import 'package:flutter/material.dart' show UniqueKey;
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

/// FX3: the Home header (top bar, search, greeting, summary tiles) at phone
/// widths with the text scaled up. Text is never clamped to make it fit.
void main() {
  final now = DateTime(2026, 10, 28, 9);

  Future<HomeViewModel> load({bool withTeam = true}) async {
    final teams = FakeTeamRepository();
    if (withTeam) {
      teams.teams['t1'] = Team(
        id: 't1',
        name: 'Northside Flyers',
        division: Division.mixed,
        level: CompetitionLevel.club,
        city: 'Denver',
        ownerId: testUser.uid,
        members: {testUser.uid: TeamRole.owner},
      );
    }
    final userPosts = FakeUserPostRepository()
      ..posts.add(
        UserPost(
          id: 'p1',
          authorId: 'sam',
          authorName: 'Sam',
          body: 'Practice moved to 6',
          createdAt: now.subtract(const Duration(hours: 1)),
        ),
      );
    final vm = HomeViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      eventRepository: FakeEventRepository(),
      teamPostRepository: FakeTeamPostRepository(),
      followRepository: FakeFollowRepository(),
      userPostRepository: userPosts,
      filePicker: FakeFilePickerService(),
      clock: () => now,
    );
    await pumpEventQueue();
    return vm;
  }

  for (final withTeam in [true, false]) {
    for (final theme in GoldenTheme.values) {
      for (final width in [320.0, 360.0, 430.0]) {
        for (final scale in [1.0, 1.3, 2.0, 3.0]) {
          testWidgets(
            'no overflow at ${width.toInt()} wide, ${(scale * 100).round()}% '
            'text, ${theme.name}, ${withTeam ? 'with a team' : 'new member'}',
            (tester) async {
              await loadAppFonts(tester);
              final vm = await tester.runAsync(() => load(withTeam: withTeam));
              await expectNoOverflowWithLargeText(
                tester,
                HomeScreen(viewModel: vm!),
                scale: scale,
                width: width,
                height: 800,
                theme: theme,
              );
              expect(find.text('Good morning, Alex'), findsOneWidget);
              expect(find.text('Wednesday, October 28'), findsOneWidget);
            },
          );
        }
      }
    }
  }

  for (final theme in GoldenTheme.values) {
    testWidgets(
      'golden: new member Home at 360 wide and 200% text, ${theme.name}',
      skip: goldenSkip != null,
      (tester) async {
        await loadAppFonts(tester);
        final vm = await tester.runAsync(() => load(withTeam: false));
        final key = UniqueKey();
        await pumpInApp(
          tester,
          HomeScreen(viewModel: vm!),
          theme: theme,
          width: 360,
          height: 1700,
          textScale: 2,
          boundaryKey: key,
        );
        // The wordmark image decodes off the test clock; wait for it so the
        // capture does not depend on what ran before.
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 300)),
        );
        await tester.pump();
        expect(tester.takeException(), isNull);
        await expectLater(
          find.byKey(key),
          matchesGoldenFile('goldens/home_header_200.${theme.name}.360.png'),
        );
      },
    );
  }
}
