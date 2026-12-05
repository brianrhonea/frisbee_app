// Cover designs on a team, group or club page: the view model (choose,
// remove, error rollback, who may change it) and the header's edit menu.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/cover_header.dart';
import 'package:frisbee_app/ui/teams/view_models/team_home_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_home_screen.dart';

import '../testing/fakes.dart';

void main() {
  late FakeTeamRepository teams;
  late FakeAuthRepository auth;

  setUp(() {
    teams = FakeTeamRepository();
    auth = FakeAuthRepository(user: testUser);
  });

  void addTeam(Map<String, TeamRole> members, {String? coverPreset}) {
    final team = teamWith(members).copyWith(coverPreset: () => coverPreset);
    teams.teams[team.id] = team;
    teams.listings[team.id] = TeamListing.of(team);
  }

  TeamHomeViewModel homeVm() {
    final vm = TeamHomeViewModel(
      teamId: 't1',
      teamRepository: teams,
      eventRepository: FakeEventRepository(),
      teamPostRepository: FakeTeamPostRepository(),
      authRepository: auth,
      filePicker: FakeFilePickerService(),
    );
    addTearDown(vm.dispose);
    return vm;
  }

  group('view model', () {
    test('no design chosen: the default design for the team id', () async {
      addTeam({testUser.uid: TeamRole.owner});
      final vm = homeVm();
      await pumpEventQueue();
      expect(vm.coverPreset, isNull);
      expect(vm.hasCover, isFalse);
      expect(vm.cover, CoverDesign(defaultCoverPreset('t1')));
    });

    test('a stored design shows to members and to outsiders', () async {
      addTeam({
        'owner': TeamRole.owner,
        testUser.uid: TeamRole.player,
      }, coverPreset: 'grad-dusk');
      var vm = homeVm();
      await pumpEventQueue();
      expect(vm.cover, const CoverDesign('grad-dusk'));

      // An outsider reads the directory listing.
      teams.teams.clear();
      teams.listings['t1'] = const TeamListing(
        id: 't1',
        name: 'Team',
        division: Division.mixed,
        level: CompetitionLevel.club,
        coverPreset: 'grad-dusk',
      );
      vm = homeVm();
      await pumpEventQueue();
      expect(vm.isMember, isFalse);
      expect(vm.cover, const CoverDesign('grad-dusk'));
    });

    test('nothing is drawn until the team or listing has loaded', () {
      final vm = homeVm();
      expect(vm.cover, isNull);
    });

    test('an admin chooses a design: saved, shown, listing in step', () async {
      addTeam({testUser.uid: TeamRole.owner});
      final vm = homeVm();
      await pumpEventQueue();
      expect(vm.canEditCover, isTrue);

      await vm.chooseCover.execute('night-stadium');
      await pumpEventQueue();

      expect(vm.chooseCover.completed, isTrue);
      expect(teams.coverPicks, [('t1', 'night-stadium')]);
      expect(vm.cover, const CoverDesign('night-stadium'));
      expect(teams.listings['t1']?.coverPreset, 'night-stadium');
    });

    test('the choice shows at once, before the server answers', () async {
      addTeam({testUser.uid: TeamRole.owner});
      final vm = homeVm();
      await pumpEventQueue();
      teams.coverGate = Completer<void>();

      final saving = vm.chooseCover.execute('solid-amber');
      await pumpEventQueue();
      expect(vm.chooseCover.running, isTrue);
      expect(vm.cover, const CoverDesign('solid-amber'));

      teams.coverGate!.complete();
      await saving;
      await pumpEventQueue();
      expect(vm.cover, const CoverDesign('solid-amber'));
    });

    test('an error puts the old cover back and reports it', () async {
      addTeam({testUser.uid: TeamRole.owner}, coverPreset: 'beach');
      final vm = homeVm();
      await pumpEventQueue();
      teams.nextCoverError = Exception('not allowed');

      await vm.chooseCover.execute('grad-sunrise');
      await pumpEventQueue();

      expect(vm.chooseCover.error, isTrue);
      expect(vm.cover, const CoverDesign('beach'));
      expect(teams.teams['t1']?.coverPreset, 'beach');
    });

    test('removing goes back to the default design', () async {
      addTeam({testUser.uid: TeamRole.owner}, coverPreset: 'beach');
      final vm = homeVm();
      await pumpEventQueue();
      expect(vm.hasCover, isTrue);

      await vm.removeCover.execute();
      await pumpEventQueue();

      expect(teams.coverPicks, [('t1', null)]);
      expect(vm.hasCover, isFalse);
      expect(vm.cover, CoverDesign(defaultCoverPreset('t1')));
      expect(teams.listings['t1']?.coverPreset, isNull);
    });

    test('an error while removing brings the design back', () async {
      addTeam({testUser.uid: TeamRole.owner}, coverPreset: 'beach');
      final vm = homeVm();
      await pumpEventQueue();
      teams.nextCoverError = Exception('offline');

      await vm.removeCover.execute();

      expect(vm.removeCover.error, isTrue);
      expect(vm.cover, const CoverDesign('beach'));
    });

    test('removing with nothing to remove does nothing', () async {
      addTeam({testUser.uid: TeamRole.owner});
      final vm = homeVm();
      await pumpEventQueue();
      await vm.removeCover.execute();
      expect(teams.coverPicks, isEmpty);
    });

    test('a player (no manageTeam) cannot change it', () async {
      addTeam({'owner': TeamRole.owner, testUser.uid: TeamRole.player});
      final vm = homeVm();
      await pumpEventQueue();
      expect(vm.canEditCover, isFalse);

      await vm.chooseCover.execute('beach');

      expect(vm.chooseCover.error, isTrue);
      expect(teams.coverPicks, isEmpty);
      expect(vm.cover, CoverDesign(defaultCoverPreset('t1')));
    });

    test('an outsider cannot change it', () async {
      addTeam({'owner': TeamRole.owner});
      final vm = homeVm();
      await pumpEventQueue();
      expect(vm.canEditCover, isFalse);
      await vm.chooseCover.execute('beach');
      expect(teams.coverPicks, isEmpty);
    });

    test('the listing carries the design and notices a mismatch', () {
      final team = teamWith({
        'o': TeamRole.owner,
      }).copyWith(coverPreset: () => 'beach');
      final listing = TeamListing.of(team);
      expect(listing.coverPreset, 'beach');
      expect(listing.toMap()['coverPreset'], 'beach');
      expect(listing.sameAs(team), isTrue);
      expect(listing.sameAs(team.copyWith(coverPreset: () => 'park')), isFalse);
      expect(listing.sameAs(team.copyWith(coverPreset: () => null)), isFalse);
      final none = TeamListing.of(team.copyWith(coverPreset: () => null));
      expect(none.toMap().containsKey('coverPreset'), isFalse);
      expect(
        TeamListing.fromMap('t1', {...listing.toMap()}).coverPreset,
        'beach',
      );
    });

    test('editing the details keeps the design', () async {
      addTeam({testUser.uid: TeamRole.owner}, coverPreset: 'beach');
      final vm = homeVm();
      await pumpEventQueue();
      await vm.updateTeam.execute(vm.team!.copyWith(city: 'Denver'));
      await pumpEventQueue();
      expect(vm.cover, const CoverDesign('beach'));
      expect(teams.listings['t1']?.coverPreset, 'beach');
      // Editing never writes it: it isn't in the edit map.
      expect(vm.team!.toEditableMap().containsKey('coverPreset'), isFalse);
    });
  });

  group('header menu', () {
    Future<TeamHomeViewModel> pump(WidgetTester tester) async {
      final vm = homeVm();
      tester.view.physicalSize = const Size(800, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: TeamHomeScreen(viewModel: vm),
        ),
      );
      await tester.pumpAndSettle();
      return vm;
    }

    testWidgets(
      'an admin sees Change cover, Choose a design opens the picker',
      (tester) async {
        addTeam({testUser.uid: TeamRole.owner});
        final vm = await pump(tester);
        expect(
          tester.widget<CoverHeader>(find.byType(CoverHeader)).cover,
          CoverDesign(defaultCoverPreset('t1')),
        );

        await tester.tap(find.byTooltip('Change cover'));
        await tester.pumpAndSettle();
        expect(find.text('Choose a design'), findsOneWidget);
        expect(find.text('Remove cover'), findsNothing);
        // A team has no photo to upload.
        expect(find.text('Choose photo'), findsNothing);

        await tester.tap(find.text('Choose a design'));
        await tester.pumpAndSettle();
        expect(find.text('Scenes'), findsOneWidget);
        await tester.tap(find.bySemanticsLabel('Night stadium'));
        await tester.pumpAndSettle();

        expect(teams.coverPicks, [('t1', 'night-stadium')]);
        expect(vm.cover, const CoverDesign('night-stadium'));
      },
    );

    testWidgets('Remove cover shows once a design is chosen', (tester) async {
      addTeam({testUser.uid: TeamRole.owner}, coverPreset: 'beach');
      await pump(tester);
      await tester.tap(find.byTooltip('Change cover'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Remove cover'));
      await tester.pumpAndSettle();
      expect(teams.coverPicks, [('t1', null)]);
    });

    testWidgets('a player sees the cover but no menu', (tester) async {
      addTeam({
        'owner': TeamRole.owner,
        testUser.uid: TeamRole.player,
      }, coverPreset: 'beach');
      await pump(tester);
      expect(
        tester.widget<CoverHeader>(find.byType(CoverHeader)).cover,
        const CoverDesign('beach'),
      );
      expect(find.byTooltip('Change cover'), findsNothing);
    });

    testWidgets('an outsider sees the cover but no menu', (tester) async {
      addTeam({'owner': TeamRole.owner}, coverPreset: 'beach');
      await pump(tester);
      expect(
        tester.widget<CoverHeader>(find.byType(CoverHeader)).cover,
        const CoverDesign('beach'),
      );
      expect(find.byTooltip('Change cover'), findsNothing);
    });
  });
}
