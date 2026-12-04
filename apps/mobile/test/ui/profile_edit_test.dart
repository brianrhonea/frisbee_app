import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/avatar.dart';
import 'package:frisbee_app/ui/core/ui/photo_viewer.dart';
import 'package:frisbee_app/ui/profile/view_models/player_profile_viewmodel.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:frisbee_app/ui/profile/view_models/profile_edit_form.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/services/image_compressor.dart';

import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../ui_harness/harness.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeProfileRepository profiles;
  late FakeFilePickerService picker;

  const me = AppUser(
    uid: 'u1',
    email: 'a@b.com',
    displayName: 'Alex Smith',
    username: 'alexs',
  );

  setUp(() {
    auth = FakeAuthRepository(user: me);
    profiles = FakeProfileRepository()
      ..put(
        const PlayerProfile(
          uid: 'u1',
          name: 'Alex Smith',
          username: 'alexs',
          details: ProfileDetails(
            bio: 'Handler.',
            pronouns: 'she/her',
            hometown: 'Denver',
            school: 'CU',
            playingSince: 2015,
            throwingHand: ThrowingHand.right,
            visibility: ProfileVisibility(stats: false),
          ),
        ),
      )
      ..put(
        const PlayerProfile(
          uid: 'p2',
          name: 'Pat Lee',
          photoUrl: 'https://img.test/pat.jpg',
        ),
      );
    picker = FakeFilePickerService()
      ..compressor = const ImageCompressor(enabled: false);
  });

  PlayerProfileViewModel vmOf(String uid) {
    final vm = PlayerProfileViewModel(
      uid: uid,
      profileRepository: profiles,
      authRepository: auth,
      teamRepository: FakeTeamRepository(),
      statsRepository: FakeStatsRepository(),
      directMessageRepository: FakeDirectMessageRepository(),
      filePicker: picker,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  group('edit state in the view model', () {
    test(
      'starting seeds a draft from what is saved; only on your own',
      () async {
        final vm = vmOf('u1');
        await pumpEventQueue();
        expect(vm.editing, isFalse);
        vm.startEditing();
        expect(vm.editing, isTrue);
        final f = vm.form!;
        expect(f.name, 'Alex Smith');
        expect(f.bio, 'Handler.');
        expect(f.location, 'Denver');
        expect(f.pronouns, 'she/her');
        expect(f.school, 'CU');
        expect(f.since, '2015');
        expect(f.hand, ThrowingHand.right);
        expect(vm.editDirty, isFalse);

        final other = vmOf('p2');
        await pumpEventQueue();
        other.startEditing();
        expect(other.editing, isFalse);
      },
    );

    test('typing makes it dirty, and putting it back makes it clean', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      var notified = 0;
      vm.addListener(() => notified++);
      vm.edit((f) => f.bio = 'Handler. Cutter.', ProfileField.bio);
      expect(vm.editDirty, isTrue);
      expect(notified, 1);
      vm.edit((f) => f.bio = 'Handler.', ProfileField.bio);
      expect(vm.editDirty, isFalse);
      vm.edit((f) => f.name = 'Alex S.', ProfileField.name);
      expect(vm.editDirty, isTrue);
      vm.edit((f) => f.name = 'Alex Smith', ProfileField.name);
      vm.edit((f) => f.hand = ThrowingHand.left);
      expect(vm.editDirty, isTrue);
    });

    test('discarding drops the draft and saves nothing', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.bio = 'Changed', ProfileField.bio);
      vm.discardEditing();
      expect(vm.editing, isFalse);
      expect(vm.editDirty, isFalse);
      expect(profiles.detailsSaves, 0);
      vm.startEditing();
      expect(vm.form!.bio, 'Handler.');
    });

    test('save checks the fields first and keeps editing on errors', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.name = '   ', ProfileField.name);
      vm.edit((f) => f.since = '1900', ProfileField.since);
      await vm.saveEdit.execute();
      expect(vm.editing, isTrue);
      expect(vm.fieldErrors[ProfileField.name], 'Enter your name');
      expect(vm.fieldErrors[ProfileField.since], contains('1960'));
      expect(profiles.detailsSaves, 0);
      expect(auth.currentUser?.displayName, 'Alex Smith');
      // Fixing a field clears its error.
      vm.edit((f) => f.name = 'Alex S.', ProfileField.name);
      expect(vm.fieldErrors.containsKey(ProfileField.name), isFalse);
      expect(vm.fieldErrors.containsKey(ProfileField.since), isTrue);
    });

    test('a year in the future is refused', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.since = '${DateTime.now().year + 1}');
      await vm.saveEdit.execute();
      expect(vm.fieldErrors[ProfileField.since], isNotNull);
      vm.edit((f) => f.since = '${DateTime.now().year}');
      await vm.saveEdit.execute();
      expect(vm.editing, isFalse);
    });

    test('save writes the name and the details, keeping visibility', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) {
        f
          ..name = 'Alex S. Smith'
          ..bio = 'Deep cutter.'
          ..location = 'Boulder'
          ..school = 'State'
          ..pronouns = 'they/them'
          ..since = '2012'
          ..hand = ThrowingHand.left;
      });
      await vm.saveEdit.execute();
      expect(vm.saveEdit.completed, isTrue);
      expect(vm.editing, isFalse);
      expect(auth.currentUser?.displayName, 'Alex S. Smith');
      final d = profiles.profiles['u1']!.details;
      expect(d.bio, 'Deep cutter.');
      expect(d.hometown, 'Boulder');
      expect(d.school, 'State');
      expect(d.pronouns, 'they/them');
      expect(d.playingSince, 2012);
      expect(d.throwingHand, ThrowingHand.left);
      // Set in Settings, untouched here.
      expect(d.visibility.stats, isFalse);
    });

    test('clearing the year saves no year', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.since = '');
      await vm.saveEdit.execute();
      expect(profiles.profiles['u1']!.details.playingSince, isNull);
    });

    test('only the name changed: details are not written', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.name = 'Alex S.');
      await vm.saveEdit.execute();
      expect(auth.currentUser?.displayName, 'Alex S.');
      expect(profiles.detailsSaves, 0);
    });

    test('nothing changed: leaves edit mode without writing', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      await vm.saveEdit.execute();
      expect(vm.editing, isFalse);
      expect(profiles.detailsSaves, 0);
    });

    test('a failed details save stays in edit mode with the error', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) {
        f
          ..name = 'Alex S.'
          ..bio = 'New bio';
      });
      profiles.nextSaveError = Exception('Offline');
      await vm.saveEdit.execute();
      expect(vm.editing, isTrue);
      expect(vm.saveError, isNotNull);
      expect(vm.saveEdit.error, isTrue);
      // The name already went through and isn't sent again.
      expect(auth.currentUser?.displayName, 'Alex S.');
      expect(vm.form!.nameChanged, isFalse);
      // Typing again clears the banner; retrying works.
      vm.edit((f) => f.bio = 'New bio!');
      expect(vm.saveError, isNull);
      await vm.saveEdit.execute();
      expect(vm.editing, isFalse);
      expect(profiles.profiles['u1']!.details.bio, 'New bio!');
    });

    test('a failed name save shows on the name field', () async {
      final vm = vmOf('u1');
      await pumpEventQueue();
      vm.startEditing();
      vm.edit((f) => f.name = 'Alex S.');
      auth.nextError = Exception('Offline');
      await vm.saveEdit.execute();
      expect(vm.editing, isTrue);
      expect(vm.fieldErrors[ProfileField.name], isNotNull);
      expect(profiles.detailsSaves, 0);
    });

    test(
      'a rename is written to the profile even if the account lags',
      () async {
        final lagging = _LaggingAuth(me);
        auth = lagging;
        final vm = vmOf('u1');
        await pumpEventQueue();
        vm.startEditing();
        vm.edit((f) {
          f
            ..name = 'Alex S. Smith'
            ..bio = 'Deep cutter.';
        });
        await vm.saveEdit.execute();
        expect(vm.editing, isFalse);
        // The account still reports the old name, yet the profile gets the
        // new one.
        expect(lagging.currentUser?.displayName, 'Alex Smith');
        expect(profiles.profiles['u1']!.name, 'Alex S. Smith');
        expect(profiles.profiles['u1']!.details.bio, 'Deep cutter.');
      },
    );

    test('the username is locked', () async {
      final vm = vmOf('u1');
      expect(vm.usernameLocked, isTrue);
      expect(vm.username, 'alexs');
    });
  });

  group('editing on the page', () {
    Future<PlayerProfileViewModel> pumpProfile(
      WidgetTester tester, {
      String uid = 'u1',
      double width = 390,
      double textScale = 1,
      Future<Uint8List?> Function(BuildContext, Uint8List)? crop,
      ThemeData? theme,
    }) async {
      tester.view.physicalSize = Size(width, 1500);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await loadAppFonts(tester);
      final vm = vmOf(uid);
      await tester.pumpWidget(
        MaterialApp(
          theme: theme ?? AppTheme.light,
          builder: (context, child) => MediaQuery.withClampedTextScaling(
            minScaleFactor: textScale,
            maxScaleFactor: textScale,
            child: child!,
          ),
          home: PlayerProfileScreen(
            viewModel: vm,
            cropCover: crop ?? (_, bytes) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();
      return vm;
    }

    Finder field(String label) => find.widgetWithText(TextField, label);

    testWidgets('Edit profile edits in place: title, Cancel and Save', (
      tester,
    ) async {
      await pumpProfile(tester);
      expect(find.text('Edit profile'), findsOneWidget);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      // The title is Edit profile now; the button is gone.
      expect(find.text('Edit profile'), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.text('Edit profile'),
        ),
        findsOneWidget,
      );
      for (final label in [
        'Name',
        'Username',
        'Bio',
        'Location',
        'Pronouns',
        'School',
        'Playing since (year)',
      ]) {
        expect(field(label), findsOneWidget, reason: label);
      }
      expect(find.text('More details'), findsOneWidget);
      expect(find.text('Throwing hand'), findsOneWidget);
      // The username can be read but not changed.
      expect(tester.widget<TextField>(field('Username')).enabled, isFalse);
      expect(find.text("Usernames can't be changed."), findsOneWidget);
      // Values are filled in.
      expect(
        tester.widget<TextField>(field('Bio')).controller!.text,
        'Handler.',
      );
      expect(
        tester.widget<TextField>(field('Location')).controller!.text,
        'Denver',
      );
      expect(find.text('Change cover'), findsOneWidget);
      expect(find.byTooltip('Change profile picture'), findsOneWidget);
      // Cancel and Save are at least 44 px.
      for (final label in ['Cancel', 'Save']) {
        final size = tester.getSize(
          find.ancestor(
            of: find.text(label),
            matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
          ),
        );
        expect(size.height, greaterThanOrEqualTo(44), reason: label);
        expect(size.width, greaterThanOrEqualTo(44), reason: label);
      }
      // The tabs and the stats card are not part of editing.
      expect(find.text('Overview'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Cancel with no changes leaves without asking', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(vm.editing, isFalse);
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Overview'), findsOneWidget);
    });

    testWidgets('Cancel with changes asks, and Keep editing stays', (
      tester,
    ) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Bio'), 'Something else');
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(vm.editing, isTrue);
      expect(
        tester.widget<TextField>(field('Bio')).controller!.text,
        'Something else',
      );
    });

    testWidgets('Cancel then Discard drops the edits', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Bio'), 'Something else');
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(vm.editing, isFalse);
      expect(find.text('Handler.'), findsOneWidget);
      expect(find.text('Something else'), findsNothing);
      expect(profiles.detailsSaves, 0);
    });

    testWidgets('Save writes the changes and shows them', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Name'), 'Alexandra Smith');
      await tester.enterText(field('Bio'), 'Deep cutter.');
      await tester.enterText(field('Location'), 'Boulder');
      await tester.enterText(field('School'), 'State');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(vm.editing, isFalse);
      expect(find.text('Profile saved'), findsOneWidget);
      expect(find.text('Deep cutter.'), findsOneWidget);
      expect(find.text('Alexandra Smith'), findsWidgets);
      expect(find.textContaining('Boulder'), findsWidgets);
      final d = profiles.profiles['u1']!.details;
      expect(d.bio, 'Deep cutter.');
      expect(d.visibility.stats, isFalse);
    });

    testWidgets('an empty name shows an error under the field and stays', (
      tester,
    ) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Name'), '');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(find.text('Enter your name'), findsOneWidget);
      expect(vm.editing, isTrue);
      expect(profiles.detailsSaves, 0);
      // Typing a name clears the error.
      await tester.enterText(field('Name'), 'Alex');
      await tester.pump();
      expect(find.text('Enter your name'), findsNothing);
    });

    testWidgets('a year out of range shows an error and stays', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Playing since (year)'), '1850');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Enter a year from 1960'), findsOneWidget);
      expect(vm.editing, isTrue);
    });

    testWidgets('a failed save keeps the edits and says why', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Bio'), 'New bio');
      profiles.nextSaveError = Exception('Could not reach the server');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(vm.editing, isTrue);
      expect(vm.saveError, isNotNull);
      expect(find.text(vm.saveError!), findsOneWidget);
      expect(find.text('Profile saved'), findsNothing);
      expect(
        tester.widget<TextField>(field('Bio')).controller!.text,
        'New bio',
      );
      // Save again works.
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(vm.editing, isFalse);
      expect(profiles.profiles['u1']!.details.bio, 'New bio');
    });

    testWidgets('throwing hand can be changed', (tester) async {
      final vm = await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.tap(find.text(ThrowingHand.left.label));
      await tester.pumpAndSettle();
      expect(vm.form!.hand, ThrowingHand.left);
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(profiles.profiles['u1']!.details.throwingHand, ThrowingHand.left);
    });

    testWidgets("someone else's profile has no edit controls", (tester) async {
      await pumpProfile(tester, uid: 'p2');
      expect(find.text('Edit profile'), findsNothing);
      expect(find.text('Change cover'), findsNothing);
    });

    testWidgets('fits at 200% text and in dark', (tester) async {
      await pumpProfile(tester, textScale: 2, theme: AppTheme.dark);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('Change cover opens the crop, and the cropped photo uploads', (
      tester,
    ) async {
      Uint8List? seen;
      await pumpProfile(
        tester,
        crop: (_, bytes) async {
          seen = bytes;
          return Uint8List.fromList([7, 7, 7]);
        },
      );
      picker.canUseCamera = true;
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Change cover'));
      await tester.pumpAndSettle();
      expect(find.text('Choose photo'), findsOneWidget);
      expect(find.text('Remove header photo'), findsNothing);
      picker.next = [FakeFilePickerService.file('beach.jpg', 4000)];
      await tester.tap(find.text('Choose photo'));
      await tester.pumpAndSettle();
      expect(seen, isNotNull);
      expect(seen!.length, 4000);
      // The cropped file is what's uploaded, as a JPEG.
      expect(profiles.uploads.single.$1, ProfileImage.header);
      expect(profiles.uploads.single.$2, 'cover.jpg');
      expect(profiles.headers['u1'], isNotNull);
    });

    testWidgets('cancelling the crop uploads nothing', (tester) async {
      await pumpProfile(tester, crop: (_, _) async => null);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Change cover'));
      await tester.pumpAndSettle();
      picker.next = [FakeFilePickerService.file('beach.jpg', 4000)];
      await tester.tap(find.text('Choose photo'));
      await tester.pumpAndSettle();
      expect(profiles.uploads, isEmpty);
      expect(profiles.headers, isEmpty);
    });

    testWidgets('the profile photo offers Change photo while editing', (
      tester,
    ) async {
      auth.setUser(me.withPhotoUrl('https://img.test/me.jpg'));
      await pumpProfile(tester);
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      // Tapping the photo itself offers the same menu as the camera badge,
      // and does not open the viewer.
      await tester.tap(find.byType(Avatar));
      await tester.pumpAndSettle();
      expect(find.text('Choose photo'), findsOneWidget);
      expect(find.byType(PhotoViewer), findsNothing);
    });
  });

  group('back while editing', () {
    Future<PlayerProfileViewModel> pumpRoute(WidgetTester tester) async {
      tester.view.physicalSize = const Size(390, 1500);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await loadAppFonts(tester);
      final vm = vmOf('u1');
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(context).push<void>(
                    MaterialPageRoute(
                      builder: (_) => PlayerProfileScreen(viewModel: vm),
                    ),
                  ),
                  child: const Text('open profile'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open profile'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Edit profile'));
      await tester.pumpAndSettle();
      return vm;
    }

    testWidgets('with no changes it just goes back', (tester) async {
      await pumpRoute(tester);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('open profile'), findsOneWidget);
      expect(find.byType(PlayerProfileScreen), findsNothing);
    });

    testWidgets('with changes it asks; Keep editing stays on the page', (
      tester,
    ) async {
      final vm = await pumpRoute(tester);
      await tester.enterText(find.widgetWithText(TextField, 'Bio'), 'Edited');
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(find.byType(PlayerProfileScreen), findsOneWidget);
      expect(vm.editing, isTrue);
      expect(vm.form!.bio, 'Edited');
    });

    testWidgets('with changes, Discard drops them and goes back', (
      tester,
    ) async {
      final vm = await pumpRoute(tester);
      await tester.enterText(find.widgetWithText(TextField, 'Bio'), 'Edited');
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(PlayerProfileScreen), findsNothing);
      expect(vm.editing, isFalse);
      expect(profiles.detailsSaves, 0);
    });
  });

  group('profile photo viewer', () {
    Future<void> pump(WidgetTester tester, String uid) async {
      tester.view.physicalSize = const Size(390, 1200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await loadAppFonts(tester);
      final vm = vmOf(uid);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: PlayerProfileScreen(viewModel: vm),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('tapping your photo opens it full screen; X closes it', (
      tester,
    ) async {
      auth.setUser(me.withPhotoUrl('https://img.test/me.jpg'));
      await pump(tester, 'u1');
      await tester.tap(find.byType(Hero));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoViewer), findsOneWidget);
      expect(find.byTooltip('Close'), findsOneWidget);
      expect(find.byType(InteractiveViewer), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoViewer), findsNothing);
    });

    testWidgets("it opens on anyone's profile, labelled with their name", (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester, 'p2');
      expect(find.bySemanticsLabel('Profile photo of Pat Lee'), findsOneWidget);
      await tester.tap(find.byType(Hero));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoViewer), findsOneWidget);
      expect(find.bySemanticsLabel('Profile photo of Pat Lee'), findsWidgets);
      handle.dispose();
    });

    testWidgets('with no photo, tapping the avatar opens nothing', (
      tester,
    ) async {
      await pump(tester, 'u1');
      expect(find.byType(Hero), findsNothing);
      await tester.tapAt(tester.getCenter(find.byType(Avatar)));
      await tester.pumpAndSettle();
      expect(find.byType(PhotoViewer), findsNothing);
    });
  });
}

/// An account whose display-name change reaches `currentUser` late.
class _LaggingAuth extends FakeAuthRepository {
  _LaggingAuth(AppUser user) : super(user: user);

  @override
  Future<Result<void>> updateDisplayName(String name) async =>
      const Result.ok(null);
}
