// Cover designs on a profile: the view model (choose, remove, a photo
// replaces a design, a failure rolls the cover back, only the owner), and
// the header's edit menu and picker.
import 'dart:async';

import 'package:provider/provider.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/ui/core/ui/cover_art.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';
import 'package:frisbee_app/ui/profile/view_models/player_profile_viewmodel.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeProfileRepository profiles;
  late FakeFilePickerService picker;

  setUp(() {
    auth = FakeAuthRepository(user: testUser);
    profiles = FakeProfileRepository()
      ..put(PlayerProfile(uid: testUser.uid, name: testUser.label))
      ..put(const PlayerProfile(uid: 'p2', name: 'Pat Lee'));
    picker = FakeFilePickerService();
  });

  PlayerProfileViewModel profileOf(String uid, {bool canPick = true}) =>
      PlayerProfileViewModel(
        uid: uid,
        profileRepository: profiles,
        authRepository: auth,
        teamRepository: FakeTeamRepository(),
        statsRepository: FakeStatsRepository(),
        directMessageRepository: FakeDirectMessageRepository(),
        filePicker: canPick ? picker : null,
      );

  Future<PlayerProfileViewModel> ready(
    String uid, {
    bool canPick = true,
  }) async {
    final vm = profileOf(uid, canPick: canPick);
    addTearDown(vm.dispose);
    await pumpEventQueue();
    return vm;
  }

  group('view model', () {
    test('no cover chosen: the default design for the uid', () async {
      final vm = await ready(testUser.uid);
      expect(vm.coverPreset, isNull);
      expect(vm.hasCover, isFalse);
      expect(vm.cover, CoverDesign(defaultCoverPreset(testUser.uid)));
    });

    test('nothing is drawn before the profile has loaded', () {
      final vm = profileOf(testUser.uid);
      addTearDown(vm.dispose);
      expect(vm.cover, isNull);
    });

    test('a stored design shows, and a stored photo wins over it', () async {
      profiles.put(
        PlayerProfile(uid: 'p2', name: 'Pat Lee', coverPreset: 'beach'),
      );
      var vm = await ready('p2');
      expect(vm.cover, const CoverDesign('beach'));

      profiles.put(
        PlayerProfile(
          uid: 'p2',
          name: 'Pat Lee',
          headerUrl: 'https://img.test/h.jpg',
          coverPreset: 'beach',
        ),
      );
      vm = await ready('p2');
      expect(vm.cover, const CoverPhoto('https://img.test/h.jpg'));
    });

    test('choosing a design saves it and shows it', () async {
      final vm = await ready(testUser.uid);
      await vm.chooseCover.execute('grad-ocean');
      await pumpEventQueue();

      expect(vm.chooseCover.completed, isTrue);
      expect(profiles.coverPicks, [(testUser.uid, 'grad-ocean')]);
      expect(vm.coverPreset, 'grad-ocean');
      expect(vm.cover, const CoverDesign('grad-ocean'));
      expect(vm.hasCover, isTrue);
    });

    test('the choice shows at once, before the server answers', () async {
      final vm = await ready(testUser.uid);
      profiles.coverGate = Completer<void>();

      final saving = vm.chooseCover.execute('solid-teal');
      await pumpEventQueue();
      expect(vm.chooseCover.running, isTrue);
      expect(vm.cover, const CoverDesign('solid-teal'));

      profiles.coverGate!.complete();
      await saving;
      await pumpEventQueue();
      expect(vm.cover, const CoverDesign('solid-teal'));
      expect(profiles.coverOf(testUser.uid).design, 'solid-teal');
    });

    test('an error puts the old cover back and reports it', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      final vm = await ready(testUser.uid);
      profiles.nextCoverError = Exception('offline');

      await vm.chooseCover.execute('grad-dusk');
      await pumpEventQueue();

      expect(vm.chooseCover.error, isTrue);
      expect(vm.coverPreset, 'beach');
      expect(vm.cover, const CoverDesign('beach'));
    });

    test('an error while removing brings the design back', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      final vm = await ready(testUser.uid);
      profiles.nextCoverError = Exception('offline');

      await vm.removeCover.execute();

      expect(vm.removeCover.error, isTrue);
      expect(vm.coverPreset, 'beach');
      expect(vm.hasCover, isTrue);
    });

    test('removing a design goes back to the default design', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      final vm = await ready(testUser.uid);

      await vm.removeCover.execute();
      await pumpEventQueue();

      expect(profiles.coverPicks, [(testUser.uid, null)]);
      expect(vm.coverPreset, isNull);
      expect(vm.hasCover, isFalse);
      expect(vm.cover, CoverDesign(defaultCoverPreset(testUser.uid)));
    });

    test('removing a photo goes back to the default design', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          headerUrl: 'https://img.test/old.jpg',
        ),
      );
      final vm = await ready(testUser.uid);
      expect(vm.cover, const CoverPhoto('https://img.test/old.jpg'));

      await vm.removeCover.execute();
      await pumpEventQueue();

      expect(vm.headerUrl, isNull);
      expect(vm.cover, CoverDesign(defaultCoverPreset(testUser.uid)));
      expect(profiles.deleted, ['https://img.test/old.jpg']);
      expect(profiles.coverPicks, isEmpty);
    });

    test('removing with nothing to remove does nothing', () async {
      final vm = await ready(testUser.uid);
      await vm.removeCover.execute();
      expect(vm.removeCover.completed, isTrue);
      expect(profiles.coverPicks, isEmpty);
      expect(profiles.deleted, isEmpty);
    });

    test('choosing a design replaces the photo', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          headerUrl: 'https://img.test/old.jpg',
        ),
      );
      final vm = await ready(testUser.uid);

      await vm.chooseCover.execute('night-game');
      await pumpEventQueue();

      expect(vm.headerUrl, isNull);
      expect(vm.cover, const CoverDesign('night-game'));
      expect(profiles.coverOf(testUser.uid).header, isNull);
    });

    test('a new photo replaces the chosen design', () async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      final vm = await ready(testUser.uid);
      picker.next = [FakeFilePickerService.file('me.jpg', 4000)];

      await vm.changeImage.execute((ProfileImage.header, camera: false));
      await pumpEventQueue();

      expect(vm.coverPreset, isNull);
      expect(vm.cover, const CoverPhoto('https://img.test/u1/header-1'));
      expect(profiles.coverOf(testUser.uid).design, isNull);
    });

    test('a design this app does not list is still drawn', () async {
      profiles.put(
        PlayerProfile(
          uid: 'p2',
          name: 'Pat Lee',
          coverPreset: 'future-design-2027',
        ),
      );
      final vm = await ready('p2');
      expect(vm.cover, const CoverDesign('future-design-2027', known: false));
    });

    test("someone else's cover can't be changed", () async {
      final vm = await ready('p2');
      expect(vm.canEditImages, isFalse);

      await vm.chooseCover.execute('beach');
      await vm.removeCover.execute();

      expect(vm.chooseCover.error, isTrue);
      expect(profiles.coverPicks, isEmpty);
      expect(vm.coverPreset, isNull);
    });

    test('without a picker (view only) nothing can be changed', () async {
      final vm = await ready(testUser.uid, canPick: false);
      await vm.chooseCover.execute('beach');
      expect(vm.chooseCover.error, isTrue);
      expect(profiles.coverPicks, isEmpty);
    });
  });

  group('edit menu and picker', () {
    Future<PlayerProfileViewModel> pumpEditing(
      WidgetTester t, {
      String uid = 'u1',
      bool canPick = true,
    }) async {
      final vm = profileOf(uid, canPick: canPick);
      addTearDown(vm.dispose);
      final follows = FakeFollowRepository();
      await pumpInApp(
        t,
        MultiProvider(
          providers: [
            Provider<UserPostRepository>.value(value: FakeUserPostRepository()),
            Provider<FollowRepository>.value(value: follows),
            Provider<TeamRepository>.value(value: FakeTeamRepository()),
            ChangeNotifierProvider<AuthRepository>.value(value: auth),
          ],
          child: PlayerProfileScreen(viewModel: vm),
        ),
        height: 900,
      );
      await t.pumpAndSettle();
      if (uid == testUser.uid) {
        vm.startEditing();
        await t.pumpAndSettle();
      }
      return vm;
    }

    testWidgets('the cover menu offers Choose a design', (t) async {
      await pumpEditing(t);
      await t.tap(find.byTooltip('Change cover'));
      await t.pumpAndSettle();

      expect(find.text('Choose photo'), findsOneWidget);
      expect(find.text('Choose a design'), findsOneWidget);
      // Nothing to remove yet.
      expect(find.text('Remove cover'), findsNothing);
    });

    testWidgets('Remove cover shows once a design is chosen', (t) async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      await pumpEditing(t);
      await t.tap(find.byTooltip('Change cover'));
      await t.pumpAndSettle();
      expect(find.text('Remove cover'), findsOneWidget);
    });

    testWidgets('picking a design in the picker saves it', (t) async {
      final vm = await pumpEditing(t);
      await t.tap(find.byTooltip('Change cover'));
      await t.pumpAndSettle();
      await t.tap(find.text('Choose a design'));
      await t.pumpAndSettle();

      expect(find.text('Scenes'), findsOneWidget);
      await t.tap(find.bySemanticsLabel('Golden hour'));
      await t.pumpAndSettle();

      expect(profiles.coverPicks, [(testUser.uid, 'golden-hour')]);
      expect(vm.cover, const CoverDesign('golden-hour'));
      // The picker closed.
      expect(find.text('Scenes'), findsNothing);
    });

    testWidgets('Remove cover removes the design', (t) async {
      profiles.put(
        PlayerProfile(
          uid: testUser.uid,
          name: testUser.label,
          coverPreset: 'beach',
        ),
      );
      final vm = await pumpEditing(t);
      await t.tap(find.byTooltip('Change cover'));
      await t.pumpAndSettle();
      await t.tap(find.text('Remove cover'));
      await t.pumpAndSettle();

      expect(profiles.coverPicks, [(testUser.uid, null)]);
      expect(vm.hasCover, isFalse);
    });

    testWidgets('the header draws the default design when none is set', (
      t,
    ) async {
      await pumpEditing(t);
      final header = t.widget<CoverHeader>(find.byType(CoverHeader));
      expect(header.cover, CoverDesign(defaultCoverPreset(testUser.uid)));
      expect(find.byType(CoverArt), findsOneWidget);
    });

    testWidgets("someone else's profile has no cover menu", (t) async {
      await pumpEditing(t, uid: 'p2', canPick: false);
      expect(find.byTooltip('Change cover'), findsNothing);
      expect(find.text('Choose a design'), findsNothing);
    });
  });
}
