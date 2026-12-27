// Regression tests for the playbook hardening review (L2, L3a, L4, pen row).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/playbook/view_models/play_editor_viewmodel.dart';
import 'package:frisbee_app/ui/playbook/widgets/play_editor_screen.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';

/// Holds each save until the test lets it finish.
class _SlowPlayRepository extends FakePlayRepository {
  final gate = Completer<void>();

  @override
  Future<Result<String>> savePlay(String teamId, Play play, String uid) async {
    await gate.future;
    return super.savePlay(teamId, play, uid);
  }
}

void main() {
  late FakeTeamRepository teams;
  late FakePlayRepository plays;

  PlayEditorViewModel create() {
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      'u1': TeamRole.coach,
    });
    return PlayEditorViewModel(
      teamId: 't1',
      playId: null,
      playRepository: plays,
      teamRepository: teams,
      authRepository: FakeAuthRepository(user: testUser),
    );
  }

  setUp(() {
    teams = FakeTeamRepository();
    plays = FakePlayRepository();
  });

  const a = FieldPoint(0.1, 0.1), b = FieldPoint(0.6, 0.7);

  group('L2: limits the API and rules enforce', () {
    test('no more than 100 arrows', () {
      final vm = create()..setTool(EditorTool.throw_);
      for (var i = 0; i < 120; i++) {
        vm.addArrow([a, b]);
      }
      expect(vm.play.arrows, hasLength(Play.maxArrows));
      expect(vm.arrowsFull, isTrue);
    });

    test('a long cut is thinned to 200 points, keeping its ends', () {
      final vm = create()..setTool(EditorTool.cut);
      final path = [
        for (var i = 0; i < 1000; i++) FieldPoint(i / 1000, (i % 50) / 100),
      ];
      vm.addArrow(path);
      final pts = vm.play.arrows.single.points;
      expect(pts.length, lessThanOrEqualTo(Play.maxArrowPoints));
      expect(pts.first, path.first);
      expect(pts.last, path.last);
    });

    test('a short cut keeps every point', () {
      final vm = create()..setTool(EditorTool.cut);
      final path = [for (var i = 0; i < 30; i++) FieldPoint(i / 30, 0.2)];
      vm.addArrow(path);
      expect(vm.play.arrows.single.points, path);
    });

    test('a long pen stroke is thinned to 200 points, keeping its ends', () {
      final vm = create()..setTool(EditorTool.pen);
      final path = [
        for (var i = 0; i < 1500; i++) FieldPoint(i / 1500, (i % 7) / 10),
      ];
      vm.addStroke(path);
      final pts = vm.play.drawings.single.points;
      expect(pts.length, lessThanOrEqualTo(Play.maxDrawingPoints));
      expect(pts.first, path.first);
      expect(pts.last, path.last);
    });

    test('decimate hits exactly the limit', () {
      final path = [for (var i = 0; i < 201; i++) FieldPoint(i / 201, 0)];
      final out = Play.decimate(path, 200);
      expect(out, hasLength(200));
      expect(out.first, path.first);
      expect(out.last, path.last);
    });

    testWidgets('name and notes fields stop at the rules limits', (
      tester,
    ) async {
      final vm = create();
      addTearDown(vm.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: PlayEditorScreen(viewModel: vm),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Details'));
      await tester.pumpAndSettle();
      final fields = tester
          .widgetList<TextField>(find.byType(TextField))
          .toList();
      expect(fields[0].maxLength, 100);
      expect(fields[1].maxLength, 5000);
      expect(Play.maxName, 100);
      expect(Play.maxNotes, 5000);

      await tester.enterText(find.byType(TextField).first, 'x' * 150);
      expect(
        tester
            .widget<TextField>(find.byType(TextField).first)
            .controller!
            .text
            .length,
        100,
      );
    });
  });

  group('L3a: edits during a save', () {
    test('an edit while the save is in flight keeps hasUnsaved', () async {
      final slow = _SlowPlayRepository();
      plays = slow;
      final vm = create();
      await pumpEventQueue();
      vm
        ..setName('Stack')
        ..setTool(EditorTool.throw_)
        ..addArrow([a, b]);
      expect(vm.hasUnsaved, isTrue);

      final saving = vm.save.execute();
      await pumpEventQueue();
      vm.addArrow([b, a]); // drawn while the save is out
      slow.gate.complete();
      await saving;

      expect(vm.save.error, isFalse);
      expect(vm.hasUnsaved, isTrue);
      expect(vm.dirty, isTrue);
    });

    test('a save with no edits meanwhile clears the flag', () async {
      final vm = create();
      await pumpEventQueue();
      vm
        ..setName('Stack')
        ..setTool(EditorTool.throw_)
        ..addArrow([a, b]);
      await vm.save.execute();
      expect(vm.hasUnsaved, isFalse);
    });
  });

  group('L4: malformed play docs', () {
    test('bad nested data is skipped, good data kept', () {
      final play = Play.fromMap('p', {
        'name': 'Ho',
        'drawings': [
          {'points': 'x'},
          {
            'id': 'd1',
            'color': 'turf',
            'points': [
              {'x': 0.1, 'y': 0.2},
              {'x': 0.3, 'y': 0.4},
            ],
          },
          'junk',
        ],
        'elements': 'bad',
        'arrows': [
          {'id': 'a1', 'kind': 'cut', 'points': 5},
          {
            'id': 'a2',
            'kind': 'throw_',
            'points': [
              {'x': 0, 'y': 0},
              {'x': 1, 'y': 1},
            ],
          },
        ],
        'steps': [
          7,
          {'id': 's1', 'paths': 'nope'},
          {'id': 's2', 'note': 'ok'},
        ],
      });
      expect(play.name, 'Ho');
      expect(play.elements, isEmpty);
      expect(play.drawings.single.id, 'd1');
      expect(play.arrows.single.id, 'a2');
      expect(play.steps.map((s) => s.id), ['s1', 's2']);
    });

    test('elements with a missing id or bad position are dropped', () {
      final play = Play.fromMap('p', {
        'elements': [
          {
            'kind': 'offense',
            'position': {'x': 0.5, 'y': 0.5},
          },
          {'id': 'e2', 'kind': 'offense', 'position': 'here'},
          {
            'id': 'e3',
            'kind': 'defense',
            'position': {'x': 0.5, 'y': 0.5},
          },
        ],
      });
      expect(play.elements.map((e) => e.id), ['e3']);
    });

    test('wrongly typed top-level fields fall back to defaults', () {
      final play = Play.fromMap('p', {'name': 4, 'notes': [], 'steps': {}});
      expect(play.name, '');
      expect(play.notes, '');
      expect(play.steps, isEmpty);
    });

    test('a valid play round-trips unchanged', () {
      const original = Play(
        id: 'p',
        name: 'Ho',
        notes: 'n',
        elements: [
          PlayElement(
            id: 'e1',
            kind: ElementKind.offense,
            position: a,
            label: '1',
          ),
        ],
        arrows: [
          PlayArrow(id: 'a1', kind: ArrowKind.cut, points: [a, b]),
        ],
        steps: [
          PlayStep(
            id: 's1',
            note: 'go',
            paths: {
              'e1': [b],
            },
          ),
        ],
        drawings: [
          PlayDrawing(id: 'd1', points: [a, b]),
        ],
      );
      expect(Play.fromMap('p', original.toMap()).toMap(), original.toMap());
    });

    test('tryFromMap drops an unreadable doc instead of throwing', () {
      expect(Play.tryFromMap('x', 'not a map'), isNull);
      expect(Play.tryFromMap('x', null), isNull);
    });

    test('one bad doc among good ones leaves the rest', () {
      final docs = <String, Object?>{
        'good1': {'name': 'A'},
        'bad': 'garbage',
        'good2': {'name': 'B', 'elements': 'bad'},
      };
      final list = [
        for (final e in docs.entries) Play.tryFromMap(e.key, e.value),
      ].whereType<Play>().toList();
      expect(list.map((p) => p.name), ['A', 'B']);
    });
  });

  group('pen colours on a phone', () {
    for (final width in [360.0, 390.0]) {
      testWidgets('are visible and tappable at ${width.toInt()} dp', (
        tester,
      ) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final vm = create()..setTool(EditorTool.pen);
        addTearDown(vm.dispose);
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light,
            home: PlayEditorScreen(viewModel: vm),
          ),
        );
        await tester.pumpAndSettle();
        for (final label in [
          'White pen',
          'Navy pen',
          'Turf pen',
          'Amber pen',
        ]) {
          final f = find.byTooltip(label);
          expect(f, findsOneWidget, reason: label);
          final r = tester.getRect(f);
          expect(r.left, greaterThanOrEqualTo(0), reason: label);
          expect(r.right, lessThanOrEqualTo(width), reason: label);
        }
        await tester.tap(find.byTooltip('Amber pen'));
        await tester.pump();
        expect(vm.color, DrawingColor.amber);
        expect(vm.tool, EditorTool.pen);
        expect(tester.takeException(), isNull);
      });
    }
  });
}
