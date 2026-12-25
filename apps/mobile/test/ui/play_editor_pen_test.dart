// The play editor is also the whiteboard: pen strokes on the setup or any
// step, stored once for the whole play. Ported from the old whiteboard tests.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/playbook/view_models/play_editor_viewmodel.dart';

import '../testing/fakes.dart';

void main() {
  late FakeTeamRepository teams;
  late FakePlayRepository plays;

  PlayEditorViewModel create({
    TeamRole role = TeamRole.coach,
    String? id,
    bool pen = false,
  }) {
    teams.teams['t1'] = teamWith({'owner': TeamRole.owner, 'u1': role});
    return PlayEditorViewModel(
      teamId: 't1',
      playId: id,
      playRepository: plays,
      teamRepository: teams,
      authRepository: FakeAuthRepository(user: testUser),
      startWithPen: pen,
    );
  }

  const a = FieldPoint(0.2, 0.2), b = FieldPoint(0.5, 0.4);

  setUp(() {
    teams = FakeTeamRepository();
    plays = FakePlayRepository();
  });

  test('the blank field opens with the pen selected', () {
    expect(create(pen: true).tool, EditorTool.pen);
    expect(create().tool, EditorTool.select);
  });

  test('coaches can save, players only sketch', () async {
    final coach = create();
    await pumpEventQueue();
    expect(coach.canSave, isTrue);
    final player = create(role: TeamRole.player);
    await pumpEventQueue();
    expect(player.canSave, isFalse);
    player
      ..setTool(EditorTool.pen)
      ..addStroke([a, b]);
    expect(player.play.drawings, hasLength(1));
    expect(player.dirty, isTrue);
  });

  test('a player never reaches a save call', () async {
    final player = create(role: TeamRole.player, pen: true);
    await pumpEventQueue();
    player.addStroke([a, b]);
    await player.save.execute();
    expect(plays.saves, 0);
    expect(plays.plays, isEmpty);
    expect(player.save.error, isTrue);
  });

  test('draws strokes in the chosen colour, ignoring dots', () {
    final vm = create()..setColor(DrawingColor.turf);
    expect(vm.tool, EditorTool.pen);
    vm.addStroke([a]);
    vm.addStroke([a, a]);
    expect(vm.play.drawings, isEmpty);
    expect(vm.dirty, isFalse);

    vm.addStroke([a, b, const FieldPoint(1.4, -0.1)]);
    final s = vm.play.drawings.single;
    expect(s.color, DrawingColor.turf);
    expect(s.points.last, const FieldPoint(1, 0));
    expect(vm.dirty, isTrue);
  });

  test('each of the four colours is kept', () {
    final vm = create();
    for (final c in DrawingColor.values) {
      vm
        ..setColor(c)
        ..addStroke([a, b]);
    }
    expect(vm.play.drawings.map((d) => d.color), DrawingColor.values);
    expect(DrawingColor.values, hasLength(4));
  });

  test('thins long strokes to the cap, keeping the ends', () {
    final vm = create();
    final pts = [for (var i = 0; i < 1000; i++) FieldPoint(i / 1000, 0.5)];
    vm.addStroke(pts);
    final s = vm.play.drawings.single.points;
    expect(s.length, lessThanOrEqualTo(Play.maxDrawingPoints));
    expect(s.first, pts.first);
    expect(s.last, pts.last);
  });

  test('stops at the stroke cap', () {
    final vm = create();
    for (var i = 0; i < Play.maxDrawings + 5; i++) {
      vm.addStroke([a, b]);
    }
    expect(vm.play.drawings, hasLength(Play.maxDrawings));
    expect(vm.strokesFull, isTrue);
  });

  test('pen works on a step and the stroke is whole-play', () {
    final vm = create()
      ..setTool(EditorTool.offense)
      ..placeAt(a)
      ..addStep();
    expect(vm.step, 1);
    // A step keeps the pen when it is the active tool.
    vm.setTool(EditorTool.pen);
    vm.addStroke([a, b]);
    expect(vm.play.drawings, hasLength(1));
    // Visible on setup and in every displayed frame.
    vm.selectStep(0);
    expect(vm.displayed.drawings, hasLength(1));
    vm.addStep();
    expect(vm.tool, EditorTool.pen);
    expect(vm.frameAt(1.5).drawings, hasLength(1));
    expect(vm.frameAt(0).drawings, hasLength(1));
    // Pieces and arrows still only go on the setup.
    vm
      ..setTool(EditorTool.offense)
      ..placeAt(b);
    expect(vm.play.elements, hasLength(1));
  });

  test('erasing a stroke works on a step; undo and redo cover strokes', () {
    final vm = create(pen: true)
      ..addStroke([a, b])
      ..addStroke([b, a])
      ..addStep();
    vm.setTool(EditorTool.erase);
    final first = vm.play.drawings.first.id;
    vm.deleteItem(first);
    expect(vm.play.drawings, hasLength(1));
    vm.undo();
    expect(vm.play.drawings, hasLength(2));
    vm.redo();
    expect(vm.play.drawings, hasLength(1));
    vm.eraseStroke('nothing');
    expect(vm.play.drawings, hasLength(1));
  });

  test('clear wipes strokes and is undoable', () {
    final vm = create(pen: true)
      ..addStroke([a, b])
      ..setTool(EditorTool.cone)
      ..placeAt(a);
    expect(vm.hasDiagram, isTrue);
    vm.clearDiagram();
    expect(vm.play.drawings, isEmpty);
    expect(vm.play.elements, isEmpty);
    expect(vm.hasDiagram, isFalse);
    vm.undo();
    expect(vm.play.drawings, hasLength(1));
    expect(vm.play.elements, hasLength(1));
  });

  test(
    'non-admins are asked to discard only while something is there',
    () async {
      final player = create(role: TeamRole.player, pen: true);
      await pumpEventQueue();
      expect(player.hasUnsaved, isFalse);
      player.addStroke([a, b]);
      expect(player.hasUnsaved, isTrue);
      player.clearDiagram();
      // A blank field drawn on and wiped has nothing to discard.
      expect(player.hasUnsaved, isFalse);

      final coach = create(pen: true);
      await pumpEventQueue();
      coach.addStroke([a, b]);
      expect(coach.hasUnsaved, isTrue);
    },
  );

  test('saving a blank field writes a play with its strokes', () async {
    final vm = create(pen: true);
    await pumpEventQueue();
    vm
      ..setColor(DrawingColor.amber)
      ..addStroke([a, b])
      ..setName('Zone O')
      ..setCategory(PlayCategory.endzone);
    await vm.save.execute();
    final saved = plays.plays.values.single;
    expect(saved.name, 'Zone O');
    expect(saved.category, PlayCategory.endzone);
    expect(saved.isWhiteboard, isFalse);
    expect(saved.toMap().containsKey('kind'), isFalse);
    expect(saved.drawings.single.color, DrawingColor.amber);
    expect(vm.dirty, isFalse);
  });

  test(
    'an old whiteboard opens in the editor and saves as a play with steps',
    () async {
      plays.plays['w1'] = const Play(
        id: 'w1',
        name: 'Zone talk',
        kind: PlayKind.whiteboard,
        elements: [
          PlayElement(id: 'o1', kind: ElementKind.offense, position: a),
        ],
        drawings: [
          PlayDrawing(id: 'k1', color: DrawingColor.white, points: [a, b]),
        ],
      );
      final vm = create(id: 'w1');
      await pumpEventQueue();
      expect(vm.play.name, 'Zone talk');
      expect(vm.play.isWhiteboard, isFalse);
      expect(vm.play.drawings.single.id, 'k1');
      expect(vm.dirty, isFalse);

      // Steps are allowed now; record a movement.
      vm.addStep();
      vm.beginMove('o1');
      vm.moveElement('o1', b);
      expect(vm.play.steps.single.paths['o1'], isNotEmpty);
      await vm.save.execute();

      final saved = plays.plays['w1']!;
      expect(saved.kind, PlayKind.play);
      expect(saved.toMap().containsKey('kind'), isFalse);
      expect(saved.steps, hasLength(1));
      expect(saved.drawings, hasLength(1));
      expect(plays.plays.keys, ['w1']);
    },
  );
}
