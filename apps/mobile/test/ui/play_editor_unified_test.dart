// The unified playbook: one list, one editor (pen + steps), old whiteboard
// links and docs still work. Ported from the old whiteboard widget tests.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/status_views.dart';
import 'package:frisbee_app/ui/playbook/view_models/play_editor_viewmodel.dart';
import 'package:frisbee_app/ui/playbook/widgets/field_geometry.dart';
import 'package:frisbee_app/ui/playbook/widgets/play_canvas.dart';
import 'package:frisbee_app/ui/playbook/widgets/play_editor_screen.dart';
import 'package:frisbee_app/ui/playbook/widgets/playbook_tab.dart';
import 'package:frisbee_app/ui/teams/view_models/team_detail_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:go_router/go_router.dart';

import '../testing/fakes.dart';

const _field = Size(164, 451);

void main() {
  late FakeTeamRepository teams;
  late FakePlayRepository plays;
  final auth = FakeAuthRepository(user: testUser);

  void seed(TeamRole role) {
    teams = FakeTeamRepository();
    plays = FakePlayRepository();
    teams.teams['t1'] = teamWith({'owner': TeamRole.owner, 'u1': role});
    plays.plays['p1'] = const Play(id: 'p1', name: 'Ho stack');
    plays.plays['w1'] = const Play(
      id: 'w1',
      name: 'Zone talk',
      kind: PlayKind.whiteboard,
      elements: [
        PlayElement(
          id: 'o1',
          kind: ElementKind.offense,
          position: FieldPoint(0.4, 0.4),
        ),
      ],
    );
  }

  PlayEditorViewModel editor({String? id, bool pen = true}) =>
      PlayEditorViewModel(
        teamId: 't1',
        playId: id,
        playRepository: plays,
        teamRepository: teams,
        authRepository: auth,
        startWithPen: pen,
      );

  /// [child] on a route pushed over a home page, so it can be left.
  Future<void> pumpRouted(
    WidgetTester tester,
    Widget child, {
    ThemeData? theme,
  }) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => const Scaffold(body: Text('Playbook home')),
          routes: [GoRoute(path: 'wb', builder: (_, _) => child)],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: theme ?? AppTheme.light, routerConfig: router),
    );
    router.push('/wb');
    await tester.pumpAndSettle();
  }

  TeamDetailViewModel teamVm() => TeamDetailViewModel(
    teamId: 't1',
    teamRepository: teams,
    playRepository: plays,
    eventRepository: FakeEventRepository(),
    authRepository: auth,
  );

  Future<void> pumpTab(WidgetTester tester, TeamDetailViewModel vm) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: PlaybookTab(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('playbook tab: one list', () {
    testWidgets('no Plays|Whiteboard switch; old whiteboards are plays', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final vm = teamVm();
      addTearDown(vm.dispose);
      await pumpTab(tester, vm);

      expect(find.text('Whiteboard'), findsNothing);
      expect(find.text('Saved whiteboards'), findsNothing);
      expect(find.text('Ho stack'), findsOneWidget);
      expect(find.text('Zone talk'), findsOneWidget);
      expect(find.text('Offense'), findsWidgets);
      expect(find.text('New play'), findsOneWidget);
      expect(find.text('Blank field'), findsOneWidget);
    });

    testWidgets('players see Blank field but not New play', (tester) async {
      seed(TeamRole.player);
      final vm = teamVm();
      addTearDown(vm.dispose);
      await pumpTab(tester, vm);
      expect(find.text('Blank field'), findsOneWidget);
      expect(find.text('New play'), findsNothing);
      expect(find.byTooltip('Delete'), findsNothing);
    });

    testWidgets('an untitled old whiteboard reads "Untitled play"', (
      tester,
    ) async {
      seed(TeamRole.player);
      plays.plays['w2'] = const Play(
        id: 'w2',
        name: '',
        kind: PlayKind.whiteboard,
      );
      final vm = teamVm();
      addTearDown(vm.dispose);
      await pumpTab(tester, vm);
      expect(find.text('Untitled play'), findsOneWidget);
      expect(find.text('Untitled whiteboard'), findsNothing);
    });

    testWidgets('delete copy refers to plays only', (tester) async {
      seed(TeamRole.coach);
      final vm = teamVm();
      addTearDown(vm.dispose);
      await pumpTab(tester, vm);
      await tester.tap(find.byTooltip('Delete').last);
      await tester.pumpAndSettle();
      expect(
        find.text('This play will be removed from the playbook.'),
        findsOneWidget,
      );
      expect(find.textContaining('whiteboard'), findsNothing);
    });

    testWidgets('empty playbook still offers the blank field', (tester) async {
      seed(TeamRole.player);
      plays.plays.clear();
      final vm = teamVm();
      addTearDown(vm.dispose);
      await pumpTab(tester, vm);
      expect(find.text('No plays yet'), findsOneWidget);
      expect(find.text('Blank field'), findsOneWidget);
    });

    testWidgets('Blank field opens the blank field route', (tester) async {
      seed(TeamRole.player);
      final vm = teamVm();
      addTearDown(vm.dispose);
      String? pushed;
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, _) => PlaybookTab(viewModel: vm),
          ),
          GoRoute(
            path: '/teams/:id/plays/new',
            builder: (_, s) {
              pushed = s.uri.toString();
              return const Scaffold(body: Text('editor'));
            },
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        MaterialApp.router(theme: AppTheme.light, routerConfig: router),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Open'));
      await tester.pumpAndSettle();
      expect(pushed, '/teams/t1/plays/new?board=1');
      expect(Routes.blankField('t1'), '/teams/t1/plays/new?board=1');
    });
  });

  group('editor canvas', () {
    testWidgets('a finger drag with the pen draws; the eraser wipes it', (
      tester,
    ) async {
      seed(TeamRole.player);
      final vm = editor();
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Center(
              child: SizedBox.fromSize(
                size: _field,
                child: PlayCanvas(viewModel: vm),
              ),
            ),
          ),
        ),
      );
      final origin = tester.getTopLeft(find.byType(PlayCanvas));
      final g = FieldGeometry(_field, horizontal: false);
      Offset at(FieldPoint p) => origin + g.toCanvas(p);

      Future<void> drag(FieldPoint from, Offset by) async {
        final gesture = await tester.startGesture(at(from));
        for (var i = 0; i < 20; i++) {
          await gesture.moveBy(by / 20);
          await tester.pump(const Duration(milliseconds: 16));
        }
        await gesture.up();
        await tester.pump();
      }

      await drag(const FieldPoint(0.2, 0.3), const Offset(80, 120));
      expect(vm.play.drawings, hasLength(1));
      expect(vm.play.drawings.single.points.length, greaterThan(2));

      // A piece tool taps a player down; a drag from it moves it and
      // doesn't draw.
      vm.setTool(EditorTool.offense);
      await tester.tapAt(at(const FieldPoint(0.5, 0.8)));
      await tester.pump();
      expect(vm.play.elements, hasLength(1));
      vm.setTool(EditorTool.select);
      await drag(const FieldPoint(0.5, 0.8), const Offset(0, -60));
      expect(vm.play.drawings, hasLength(1));
      expect(vm.play.elements.single.position.y, lessThan(0.8));

      // The eraser wipes the stroke it's dragged across.
      vm.setTool(EditorTool.erase);
      final pts = vm.play.drawings.single.points;
      await drag(pts[pts.length ~/ 2], const Offset(6, 0));
      expect(vm.play.drawings, isEmpty);
      expect(vm.play.elements, hasLength(1));
    });

    testWidgets('pen draws on a step too', (tester) async {
      seed(TeamRole.coach);
      final vm = editor()..addStep();
      addTearDown(vm.dispose);
      vm.setTool(EditorTool.pen);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Center(
              child: SizedBox.fromSize(
                size: _field,
                child: PlayCanvas(viewModel: vm),
              ),
            ),
          ),
        ),
      );
      final origin = tester.getTopLeft(find.byType(PlayCanvas));
      final gesture = await tester.startGesture(origin + const Offset(40, 100));
      for (var i = 0; i < 10; i++) {
        await gesture.moveBy(const Offset(8, 12));
        await tester.pump(const Duration(milliseconds: 16));
      }
      await gesture.up();
      await tester.pump();
      expect(vm.step, 1);
      expect(vm.play.drawings, hasLength(1));
    });
  });

  group('editor screen', () {
    testWidgets('toolbar order and accessible labels, light and dark', (
      tester,
    ) async {
      for (final theme in [AppTheme.light, AppTheme.dark]) {
        seed(TeamRole.coach);
        final vm = editor();
        addTearDown(vm.dispose);
        await pumpRouted(tester, PlayEditorScreen(viewModel: vm), theme: theme);
        final labels = [
          'Select / move',
          'Draw freehand',
          'Offense player',
          'Defense player',
          'Disc',
          'Cone',
          'Draw cut',
          'Draw throw',
          'Erase',
        ];
        var lastX = -1.0;
        for (final l in labels) {
          final f = find.byTooltip(l);
          expect(f, findsOneWidget, reason: l);
          final x = tester.getTopLeft(f).dx;
          expect(x, greaterThan(lastX), reason: l);
          lastX = x;
          expect(
            tester.getSize(f).shortestSide,
            greaterThanOrEqualTo(44),
            reason: l,
          );
        }
        for (final c in ['White pen', 'Navy pen', 'Turf pen', 'Amber pen']) {
          expect(find.byTooltip(c), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('a pen colour tap selects the pen with that colour', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final vm = editor(pen: false);
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      await tester.tap(find.byTooltip('Amber pen'));
      await tester.pump();
      expect(vm.tool, EditorTool.pen);
      expect(vm.color, DrawingColor.amber);
    });

    testWidgets('step view keeps the pen and colours', (tester) async {
      seed(TeamRole.coach);
      final vm = editor()..addStep();
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      expect(find.byTooltip('Draw freehand'), findsOneWidget);
      expect(find.byTooltip('Turf pen'), findsOneWidget);
      expect(find.byTooltip('Offense player'), findsNothing);
    });

    testWidgets('admins save from a button, naming a blank field first', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final vm = editor();
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      await tester.pumpAndSettle();
      vm.addStroke(const [FieldPoint(0.1, 0.1), FieldPoint(0.6, 0.6)]);
      await tester.pump();

      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();
      final dialogSave = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, 'Save'),
      );
      expect(find.text('Save play'), findsOneWidget);
      // A name is required.
      expect(tester.widget<FilledButton>(dialogSave).onPressed, isNull);
      expect(plays.saves, 0);
      await tester.enterText(find.byType(TextField).first, 'Zone D');
      await tester.pump();
      await tester.tap(dialogSave);
      await tester.pumpAndSettle();
      expect(plays.saves, 1);
      final saved = plays.plays.values.firstWhere((p) => p.name == 'Zone D');
      expect(saved.isWhiteboard, isFalse);
      expect(saved.drawings, hasLength(1));
    });

    testWidgets(
      'players have no Save, see the hint, and are asked to discard',
      (tester) async {
        seed(TeamRole.player);
        final vm = editor();
        addTearDown(vm.dispose);
        await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
        await tester.pumpAndSettle();
        expect(find.text('Save'), findsNothing);
        expect(find.textContaining("Only the team's admins"), findsOneWidget);
        expect(find.byTooltip('Notes'), findsOneWidget);
        // They can still add a step.
        expect(find.text('Add step'), findsOneWidget);

        // Nothing drawn: back just leaves.
        await tester.pageBack();
        await tester.pumpAndSettle();
        expect(find.text('Playbook home'), findsOneWidget);
      },
    );

    testWidgets('a player leaving with a sketch gets "Discard sketch?"', (
      tester,
    ) async {
      seed(TeamRole.player);
      final vm = editor();
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      await tester.pumpAndSettle();
      vm.addStroke(const [FieldPoint(0.1, 0.1), FieldPoint(0.6, 0.6)]);
      await tester.pump();

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Discard sketch?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.byType(PlayEditorScreen), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Discard'));
      await tester.pumpAndSettle();
      expect(find.text('Playbook home'), findsOneWidget);
      expect(plays.saves, 0);
    });

    testWidgets('an admin leaving with changes gets "Discard changes?"', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final vm = editor();
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      await tester.pumpAndSettle();
      vm.addStroke(const [FieldPoint(0.1, 0.1), FieldPoint(0.6, 0.6)]);
      await tester.pump();
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Discard changes?'), findsOneWidget);
    });

    testWidgets('a full field says so', (tester) async {
      seed(TeamRole.coach);
      final vm = editor();
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      for (var i = 0; i < Play.maxDrawings; i++) {
        vm.addStroke(const [FieldPoint(0.1, 0.1), FieldPoint(0.6, 0.6)]);
      }
      await tester.pump();
      expect(find.textContaining('erase one to draw another'), findsOneWidget);
    });

    testWidgets('an old whiteboard opens in the editor, no redirect', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final vm = editor(id: 'w1', pen: false);
      addTearDown(vm.dispose);
      await pumpRouted(tester, PlayEditorScreen(viewModel: vm));
      await tester.pumpAndSettle();
      expect(find.text('Zone talk'), findsOneWidget);
      expect(find.byType(PlayCanvas), findsOneWidget);
      expect(find.text('Add step'), findsOneWidget);
    });

    testWidgets('load error shows retry; loading shows progress', (
      tester,
    ) async {
      seed(TeamRole.coach);
      final slow = Completer<Result<Play>>();
      plays = _SlowPlays(slow.future);
      final vm = editor(id: 'p1');
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.dark,
          home: PlayEditorScreen(viewModel: vm),
        ),
      );
      expect(find.byType(LoadingState), findsOneWidget);
      slow.complete(const Result.error(_Boom()));
      await tester.pumpAndSettle();
      expect(find.byType(PlayCanvas), findsNothing);
      expect(find.text('Retry'), findsOneWidget);
    });
  });
}

class _Boom implements Exception {
  const _Boom();
}

class _SlowPlays extends FakePlayRepository {
  _SlowPlays(this._result);

  final Future<Result<Play>> _result;

  @override
  Future<Result<Play>> getPlay(String teamId, String playId) => _result;
}
