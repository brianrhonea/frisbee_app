// Mirrors apps/web/tests/unit/PlayDoc.test.tsx: a stored play is repaired
// on read, the way the website's cleanPlay does (security finding L7).
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/play.dart';

Map<String, dynamic> pt(num x, num y) => {'x': x, 'y': y};
List<Map<String, dynamic>> line(int n) => [
  for (var i = 0; i < n; i++) pt(i / (n - 1), 0.5),
];
Map<String, dynamic> el(String id, [Map<String, dynamic>? extra]) => {
  'id': id,
  'kind': 'offense',
  'position': pt(0.5, 0.5),
  ...?extra,
};
Map<String, dynamic> arrow(String id, Object? points, [String kind = 'cut']) =>
    {'id': id, 'kind': kind, 'points': points};

Play read(Map<String, dynamic> m) => Play.fromMap('p', m);

void main() {
  test('a 300-point arrow becomes 200, ends kept', () {
    final raw = line(300);
    final a = read({
      'arrows': [arrow('a', raw)],
    }).arrows.single;
    expect(a.points, hasLength(200));
    expect(a.points.first, FieldPoint(0, 0.5));
    expect(a.points.last, FieldPoint(1, 0.5));
  });

  test('a 300-point drawing becomes 200, ends kept', () {
    final d = read({
      'drawings': [
        {'id': 'd', 'color': 'ink', 'points': line(300)},
      ],
    }).drawings.single;
    expect(d.points, hasLength(200));
    expect(d.points.first, FieldPoint(0, 0.5));
    expect(d.points.last, FieldPoint(1, 0.5));
  });

  test('out-of-range points are clamped', () {
    final a = read({
      'arrows': [
        arrow('a', [pt(-3, 2), pt(5, -1)]),
      ],
      'elements': [
        el('e', {'position': pt(9, -9)}),
      ],
    });
    expect(a.arrows.single.points, [FieldPoint(0, 1), FieldPoint(1, 0)]);
    expect(a.elements.single.position, FieldPoint(1, 0));
  });

  test('a bad point inside an arrow drops only that point', () {
    final a = read({
      'arrows': [
        arrow('a', [
          pt(0, 0),
          {'x': 'q', 'y': 1},
          {'x': double.nan, 'y': 1},
          'junk',
          pt(1, 1),
          pt(0.5, 0.5),
        ]),
      ],
    }).arrows.single;
    expect(a.points, [
      FieldPoint(0, 0),
      FieldPoint(1, 1),
      FieldPoint(0.5, 0.5),
    ]);
  });

  test('a bad point inside a step path drops only that point', () {
    final p = read({
      'elements': [el('e')],
      'steps': [
        {
          'id': 's',
          'note': 'keep me',
          'paths': {
            'e': [
              pt(0.1, 0.1),
              {'x': null},
              pt(0.2, 0.2),
            ],
          },
        },
      ],
    });
    expect(p.steps.single.note, 'keep me');
    expect(p.steps.single.paths['e'], [
      FieldPoint(0.1, 0.1),
      FieldPoint(0.2, 0.2),
    ]);
  });

  test('an arrow or drawing left with under 2 points is dropped', () {
    final p = read({
      'arrows': [
        arrow('a', [pt(0, 0), 'x']),
      ],
      'drawings': [
        {
          'id': 'd',
          'color': 'ink',
          'points': [pt(0, 0)],
        },
      ],
    });
    expect(p.arrows, isEmpty);
    expect(p.drawings, isEmpty);
  });

  test('an unknown kind or colour drops the entry, not coerced', () {
    final p = read({
      'elements': [
        el('e1', {'kind': 'ref'}),
        el('e2'),
      ],
      'arrows': [arrow('a1', line(3), 'lob'), arrow('a2', line(3))],
      'drawings': [
        {'id': 'd1', 'color': 'pink', 'points': line(3)},
        {'id': 'd2', 'color': 'amber', 'points': line(3)},
      ],
    });
    expect(p.elements.map((e) => e.id), ['e2']);
    expect(p.arrows.map((e) => e.id), ['a2']);
    expect(p.drawings.map((e) => e.id), ['d2']);
  });

  test('bad and duplicate ids are dropped', () {
    final p = read({
      'elements': [
        el('ok'),
        el('ok'),
        el(''),
        el('has space'),
        el('x' * 65),
        {'kind': 'offense', 'position': pt(0, 0)},
        el('ok_2-b'),
      ],
      'steps': [
        {'id': 's'},
        {'id': 's'},
        {'id': 'bad id'},
        {'note': 'no id'},
      ],
    });
    expect(p.elements.map((e) => e.id), ['ok', 'ok_2-b']);
    expect(p.steps.map((e) => e.id), ['s']);
  });

  test('an element with no usable position is dropped', () {
    final p = read({
      'elements': [
        el('a', {'position': 'x'}),
        el('b', {
          'position': {'x': 1},
        }),
        el('c'),
      ],
    });
    expect(p.elements.map((e) => e.id), ['c']);
  });

  test('a long label, step note, name and notes are truncated', () {
    final p = read({
      'name': 'n' * 150,
      'notes': 'z' * 6000,
      'elements': [
        el('e', {'label': 'L' * 50}),
      ],
      'steps': [
        {'id': 's', 'note': 'N' * 500},
      ],
    });
    expect(p.name, hasLength(100));
    expect(p.notes, hasLength(5000));
    expect(p.elements.single.label, hasLength(20));
    expect(p.steps.single.note, hasLength(200));
  });

  test('a long step path is decimated to 48, ends kept', () {
    final p = read({
      'elements': [el('e')],
      'steps': [
        {
          'id': 's',
          'paths': {'e': line(300)},
        },
      ],
    });
    final path = p.steps.single.paths['e']!;
    expect(path, hasLength(48));
    expect(path.first, FieldPoint(0, 0.5));
    expect(path.last, FieldPoint(1, 0.5));
  });

  test('a path for a missing piece or with a bad key is dropped', () {
    final p = read({
      'elements': [el('e')],
      'steps': [
        {
          'id': 's',
          'paths': {
            'e': [pt(0.1, 0.1)],
            'ghost': [pt(0.2, 0.2)],
            'bad key': [pt(0.3, 0.3)],
          },
        },
      ],
    });
    expect(p.steps.single.paths.keys, ['e']);
  });

  test('a step whose paths are not a map is kept with no paths', () {
    final p = read({
      'steps': [
        {'id': 's', 'note': 'hi', 'paths': 'nope'},
      ],
    });
    expect(p.steps.single.note, 'hi');
    expect(p.steps.single.paths, isEmpty);
  });

  test('non-list fields give empty lists', () {
    final p = read({
      'elements': 'x',
      'arrows': 5,
      'drawings': {'a': 1},
      'steps': null,
    });
    expect(p.elements, isEmpty);
    expect(p.arrows, isEmpty);
    expect(p.drawings, isEmpty);
    expect(p.steps, isEmpty);
  });

  test('category keeps a valid value and falls back to offense', () {
    expect(read({'category': 'pull'}).category, PlayCategory.pull);
    expect(read({'category': 'zone'}).category, PlayCategory.offense);
  });

  test('counts are capped on read, keeping the first ones', () {
    final p = read({
      'elements': [for (var i = 0; i < 120; i++) el('e$i')],
      'arrows': [for (var i = 0; i < 120; i++) arrow('a$i', line(3))],
      'drawings': [
        for (var i = 0; i < 120; i++)
          {'id': 'd$i', 'color': 'ink', 'points': line(3)},
      ],
      'steps': [
        for (var i = 0; i < 40; i++) {'id': 's$i'},
      ],
    });
    expect(p.elements, hasLength(100));
    expect(p.arrows, hasLength(100));
    expect(p.drawings, hasLength(100));
    expect(p.steps, hasLength(30));
    expect(p.elements.first.id, 'e0');
    expect(p.steps.last.id, 's29');
  });
}
