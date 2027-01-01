// The redesigned profile header: a 120 px photo on the cover's lower edge,
// one compact stats card on the name row, and editing in place. Goldens
// compare on Windows only (test/ui_harness/harness.dart).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/ui/core/ui/avatar.dart';
import 'package:frisbee_app/ui/core/ui/compact_stats.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';
import 'package:frisbee_app/ui/core/ui/summary_tiles.dart';
import 'package:frisbee_app/ui/profile/view_models/player_profile_viewmodel.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:provider/provider.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  const me = AppUser(
    uid: 'u1',
    email: 'a@b.com',
    displayName: 'Jamie Carter',
    username: 'jamiecarter',
  );
  late FakeAuthRepository auth;
  late FakeFollowRepository follows;
  late FakeProfileRepository profiles;

  setUp(() {
    auth = FakeAuthRepository(user: me);
    follows = FakeFollowRepository()
      ..counts[FollowTarget.userKey('u1')] = const FollowCounts(
        followers: 340,
        following: 85,
      );
    profiles = FakeProfileRepository()
      ..put(
        PlayerProfile(
          uid: 'u1',
          name: 'Jamie Carter',
          username: 'jamiecarter',
          details: const ProfileDetails(
            bio: 'Captain and ultimate fanatic. Handler, sometimes cutter.',
            hometown: 'Seattle, WA',
            school: 'UW',
            pronouns: 'she/her',
            playingSince: 2014,
          ),
          summary: ProfileSummary(
            teams: const [
              ProfileTeam(id: 't1', name: 'Riptide', role: 'Captain'),
            ],
          ),
        ),
      );
  });

  PlayerProfileViewModel vm() {
    final v = PlayerProfileViewModel(
      uid: 'u1',
      profileRepository: profiles,
      authRepository: auth,
      teamRepository: FakeTeamRepository(),
      statsRepository: FakeStatsRepository(),
      directMessageRepository: FakeDirectMessageRepository(),
      followRepository: follows,
      userPostRepository: FakeUserPostRepository(),
      filePicker: FakeFilePickerService(),
      // A fixed year, so "13 seasons" in the goldens doesn't age.
      clock: () => DateTime(2026, 6),
    );
    addTearDown(v.dispose);
    return v;
  }

  Widget screen(PlayerProfileViewModel v) => MultiProvider(
    providers: [
      Provider<UserPostRepository>.value(value: FakeUserPostRepository()),
      Provider<FollowRepository>.value(value: follows),
      Provider<TeamRepository>.value(value: FakeTeamRepository()),
      ChangeNotifierProvider<AuthRepository>.value(value: auth),
    ],
    child: PlayerProfileScreen(viewModel: v),
  );

  testWidgets('the three big tiles are gone; one stats card replaces them', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await pumpInApp(tester, screen(vm()), height: 900);
    expect(find.byType(SummaryTiles), findsNothing);
    expect(find.byType(CompactStats), findsOneWidget);
    expect(find.text('340'), findsOneWidget);
    expect(find.text('85'), findsOneWidget);
    // Photo 120, name and handle kept, tags/bio/location kept.
    expect(tester.getSize(find.byType(Avatar)).height, 120);
    expect(find.text('Jamie Carter'), findsWidgets);
    expect(find.text('@jamiecarter · she/her'), findsOneWidget);
    expect(find.textContaining('Captain and ultimate'), findsOneWidget);
    expect(find.textContaining('Seattle, WA'), findsWidgets);
    expect(find.text('Edit profile'), findsOneWidget);
    // The tabs stay rounded segments.
    for (final t in ['Overview', 'Posts', 'Stats', 'Teams']) {
      expect(find.text(t), findsWidgets);
    }
  });

  testWidgets('the stats card shares the name row, right-aligned', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await pumpInApp(tester, screen(vm()), height: 900);
    final name = tester.getRect(find.text('@jamiecarter · she/her'));
    final card = tester.getRect(find.byType(CompactStats));
    expect(card.top, lessThan(name.bottom));
    expect(card.left, greaterThan(name.right));
  });

  testWidgets('Followers and Following open the follow lists on your own', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await pumpInApp(tester, screen(vm()), height: 900);
    final stats = tester.widgetList<InkWell>(
      find.descendant(
        of: find.byType(CompactStats),
        matching: find.byType(InkWell),
      ),
    );
    // Followers and Following (not Posts).
    expect(stats.length, 2);
  });

  testWidgets('a header at 200% text has no overflow', (tester) async {
    await loadAppFonts(tester);
    await expectNoOverflowWithLargeText(tester, screen(vm()), height: 1200);
  });

  testWidgets('goldens: header, light and dark, phone and tablet', (
    tester,
  ) async {
    await expectGoldens(
      tester,
      screen(vm()),
      'profile_header',
      widths: [GoldenWidth.phone, GoldenWidth.tablet],
      height: 900,
    );
  }, skip: goldenSkip != null);

  testWidgets('goldens: editing in place, light and dark', (tester) async {
    await loadAppFonts(tester);
    final v = vm();
    for (final theme in GoldenTheme.values) {
      final key = UniqueKey();
      await pumpInApp(
        tester,
        screen(v),
        theme: theme,
        width: 360,
        height: 1500,
        boundaryKey: key,
      );
      v.startEditing();
      await tester.pumpAndSettle();
      await expectLater(
        find.byKey(key),
        matchesGoldenFile('goldens/profile_edit.${theme.name}.360.png'),
      );
      v.discardEditing();
      await tester.pumpAndSettle();
    }
  }, skip: goldenSkip != null);

  testWidgets('cover and avatar overlap by half, with a 6 px gap', (
    tester,
  ) async {
    await loadAppFonts(tester);
    await pumpInApp(tester, screen(vm()), height: 900);
    final cover = tester.getRect(find.byType(ClipRRect).first);
    final photo = tester.getRect(find.byType(Avatar));
    expect(cover.bottom - photo.top, closeTo(60, 0.5));
    expect(cover.height, closeTo(cover.width / 3, 0.5));
    expect(find.byType(CoverHeader), findsOneWidget);
  });
}
