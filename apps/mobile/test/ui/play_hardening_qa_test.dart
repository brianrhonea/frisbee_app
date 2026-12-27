// QA additions for the playbook hardening: pen colour layout matrix, throws,
// watchPlays through a fake Firestore, and save races.
import 'dart:async';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/playbook/play_repository_firebase.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/playbook/view_models/play_editor_viewmodel.dart';
import 'package:frisbee_app/ui/playbook/widgets/play_editor_screen.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';

class _Slow extends FakePlayRepository {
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
  PlayEditorViewModel create([FakePlayRepository? repo]) {
    teams.teams['t1'] = teamWith({
      'owner': TeamRole.owner,
      'u1': TeamRole.coach,
    });
    return PlayEditorViewModel(
      teamId: 't1',
      playId: null,
      playRepository: repo ?? plays,
      teamRepository: teams,
      authRepository: FakeAuthRepository(user: testUser),
    );
  }

  setUp(() {
    teams = FakeTeamRepository();
    plays = FakePlayRepository();
  });
  const a = FieldPoint(0.1, 0.1), b = FieldPoint(0.6, 0.7);

  test('a throw stays exactly two points even when drawn with many', () {
    final vm = create()..setTool(EditorTool.throw_);
    vm.addArrow([for (var i = 0; i < 500; i++) FieldPoint(i / 500, 0.3)]);
    expect(vm.play.arrows.single.points, hasLength(2));
  });

  test('a cut of exactly 200 points is untouched; 201 keeps ends at 200', () {
    final vm = create()..setTool(EditorTool.cut);
    final p200 = [for (var i = 0; i < 200; i++) FieldPoint(i / 200, 0.3)];
    vm.addArrow(p200);
    expect(vm.play.arrows.last.points, p200);
    final p201 = [for (var i = 0; i < 201; i++) FieldPoint(i / 201, 0.6)];
    vm.addArrow(p201);
    final pts = vm.play.arrows.last.points;
    expect(pts, hasLength(200));
    expect(pts.first, p201.first);
    expect(pts.last, p201.last);
  });

  test('the 101st arrow is refused and leaves nothing unsaved-changed', () {
    final vm = create()..setTool(EditorTool.cut);
    for (var i = 0; i < 100; i++) {
      vm.addArrow([a, b]);
    }
    final before = vm.play.arrows.length;
    vm.addArrow([a, b]);
    expect(vm.play.arrows.length, before);
  });

  test('an edit during an in-flight save of an existing-id play stays dirty',
      () async {
    final slow = _Slow();
    final vm = create(slow);
    await pumpEventQueue();
    vm
      ..setName('Vert')
      ..setTool(EditorTool.cut)
      ..addArrow([a, b]);
    final f = vm.save.execute();
    await pumpEventQueue();
    vm.addArrow([b, a]);
    vm.addArrow([a, b]);
    slow.gate.complete();
    await f;
    expect(vm.hasUnsaved, isTrue);
  });

  test('watchPlays keeps good docs when one is malformed', () async {
    final db = FakeFirebaseFirestore();
    final col = db.collection('teams').doc('t1').collection('plays');
    await col.doc('good').set({'name': 'Good', 'category': 'offense'});
    await col.doc('mal').set({
      'name': 7,
      'elements': 'x',
      'arrows': [
        {'id': 'a1'},
        'junk',
        {
          'id': 'a2',
          'kind': 'cut',
          'points': [
            {'x': 0.1, 'y': 0.1},
            {'x': 0.2, 'y': 0.2},
          ],
        },
      ],
      'steps': [5, null],
      'drawings': {'a': 1},
    });
    final repo = PlayRepositoryFirebase(firestore: db);
    final list = await repo.watchPlays('t1').first;
    expect(list.map((p) => p.id), containsAll(['good', 'mal']));
    expect(list.firstWhere((p) => p.id == 'good').name, 'Good');
  });

  group('pen colours layout', () {
    Future<void> pump(
      WidgetTester t,
      double width,
      Brightness br,
      double scale, {
      int step = 0,
    }) async {
      t.view.physicalSize = Size(width, 800);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final vm = create()..setTool(EditorTool.pen);
      if (step > 0) {
        vm.addStep();
      }
      addTearDown(vm.dispose);
      await t.pumpWidget(
        MaterialApp(
          theme: br == Brightness.dark ? AppTheme.dark : AppTheme.light,
          builder: (c, w) => MediaQuery(
            data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
            child: w!,
          ),
          home: PlayEditorScreen(viewModel: vm),
        ),
      );
      await t.pumpAndSettle();
    }

    for (final width in [320.0, 360.0, 390.0, 599.0, 600.0, 800.0]) {
      for (final br in Brightness.values) {
        for (final scale in [1.0, 1.3]) {
          for (final step in [0, 1]) {
            testWidgets(
              '${width.toInt()}dp ${br.name} x$scale step$step: 4 pens on screen',
              (t) async {
                await pump(t, width, br, scale, step: step);
                final tops = <double>{};
                for (final label in [
                  'White pen',
                  'Navy pen',
                  'Turf pen',
                  'Amber pen',
                ]) {
                  final f = find.byTooltip(label);
                  expect(f, findsOneWidget, reason: label);
                  final r = t.getRect(f);
                  expect(r.left, greaterThanOrEqualTo(0), reason: label);
                  expect(r.right, lessThanOrEqualTo(width), reason: label);
                  tops.add(r.top);
                }
                expect(tops, hasLength(1)); // one row
                await t.tap(find.byTooltip('Turf pen'));
                await t.pump();
                expect(t.takeException(), isNull);
                // Inline (same row as the Cut tool) at >=600, below it under 600.
                
                final cutTop = step == 0 ? t.getRect(find.byTooltip('Draw freehand')).top : 0.0;
                final penTop = t.getRect(find.byTooltip('White pen')).top;
                if (step == 0) {
                  if (width >= 600) {
                    expect((penTop - cutTop).abs(), lessThan(40));
                  } else {
                    expect(penTop, greaterThan(cutTop + 20));
                  }
                }
              },
            );
          }
        }
      }
    }
  });
}
