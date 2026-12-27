// A play built through the editor (ids, kinds and colours exactly as the
// view model makes them) must read back unchanged after the repair-on-read
// parser (L7): anything it dropped would be deleted on the next save.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/playbook/view_models/play_editor_viewmodel.dart';

import '../testing/fakes.dart';

void main() {
  test('an editor-built play survives toMap -> fromMap unchanged', () {
    final teams = FakeTeamRepository();
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      'u1': TeamRole.coach,
    });
    final vm = PlayEditorViewModel(
      teamId: 't1',
      playId: null,
      playRepository: FakePlayRepository(),
      teamRepository: teams,
      authRepository: FakeAuthRepository(user: testUser),
    );
    vm.setName('Vert stack');
    vm.setNotes('Iso the 2.');
    for (final (tool, at) in [
      (EditorTool.offense, const FieldPoint(0.2, 0.3)),
      (EditorTool.offense, const FieldPoint(0.4, 0.3)),
      (EditorTool.defense, const FieldPoint(0.3, 0.4)),
      (EditorTool.disc, const FieldPoint(0.21, 0.31)),
      (EditorTool.cone, const FieldPoint(0.9, 0.9)),
    ]) {
      vm.setTool(tool);
      vm.placeAt(at);
    }
    vm.setTool(EditorTool.cut);
    vm.addArrow([
      for (var i = 0; i <= 30; i++) FieldPoint(0.2 + i * 0.01, 0.3 + i * 0.005),
    ]);
    vm.setTool(EditorTool.throw_);
    vm.addArrow(const [FieldPoint(0.2, 0.3), FieldPoint(0.7, 0.8)]);
    for (final color in DrawingColor.values) {
      vm.setColor(color);
      vm.addStroke([
        for (var i = 0; i < 40; i++) FieldPoint(0.1 + i * 0.01, 0.5),
      ]);
    }
    vm.addStep();
    vm.setStepNote('Cutter goes deep');
    final cutter = vm.play.elements.first.id;
    vm.beginMove(cutter);
    for (var i = 1; i <= 10; i++) {
      vm.moveElement(cutter, FieldPoint(0.2, 0.3 + i * 0.05));
    }
    vm.addStep();

    final built = vm.play;
    expect(built.elements, hasLength(5));
    expect(built.arrows, hasLength(2));
    expect(built.drawings, hasLength(DrawingColor.values.length));
    expect(built.steps, hasLength(2));
    expect(built.steps.first.paths[cutter], isNotEmpty);

    final map = built.toMap();
    final read = Play.fromMap('p1', map);
    expect(read.toMap(), equals(map));
  });
}
