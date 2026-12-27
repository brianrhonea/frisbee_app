import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import 'model_utils.dart';

enum PlayCategory {
  offense('Offense'),
  defense('Defense'),
  pull('Pull'),
  endzone('Endzone');

  const PlayCategory(this.label);
  final String label;
}

enum ElementKind { offense, defense, disc, cone }

enum ArrowKind { cut, throw_ }

/// A play to run, or a saved whiteboard sketch (pieces and pen strokes, no
/// steps) listed under the playbook's Whiteboard switch.
enum PlayKind { play, whiteboard }

/// Pen colours for freehand strokes, stored by name so each platform draws
/// its own shade.
enum DrawingColor { ink, turf, amber, white }

/// A point on the field, normalized to 0–1 in both axes so diagrams scale to
/// any canvas size. x runs along the field width, y along its length.
class FieldPoint {
  const FieldPoint(this.x, this.y);

  final double x;
  final double y;

  /// A stored point clamped to the field, or null when it has no finite
  /// numeric x and y (mirrors `points` in the website's playDoc.ts).
  static FieldPoint? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final x = raw['x'], y = raw['y'];
    if (x is! num || y is! num) return null;
    final dx = x.toDouble(), dy = y.toDouble();
    if (!dx.isFinite || !dy.isFinite) return null;
    return FieldPoint(dx.clamp(0.0, 1.0), dy.clamp(0.0, 1.0));
  }

  Map<String, dynamic> toMap() => {'x': x, 'y': y};

  @override
  bool operator ==(Object other) =>
      other is FieldPoint && other.x == x && other.y == y;

  @override
  int get hashCode => Object.hash(x, y);
}

class PlayElement {
  const PlayElement({
    required this.id,
    required this.kind,
    required this.position,
    this.label = '',
  });

  final String id;
  final ElementKind kind;
  final FieldPoint position;
  final String label;

  PlayElement copyWith({FieldPoint? position, String? label}) => PlayElement(
    id: id,
    kind: kind,
    position: position ?? this.position,
    label: label ?? this.label,
  );

  /// Repairs a stored element; null when it can't be (unknown kind, no
  /// usable position). The id is checked by [Play.fromMap].
  static PlayElement? tryParse(Map<String, dynamic> map) {
    final kind = Play._known(ElementKind.values, map['kind']);
    final position = FieldPoint.tryParse(map['position']);
    if (kind == null || position == null) return null;
    final label = map['label'];
    return PlayElement(
      id: map['id'] as String,
      kind: kind,
      position: position,
      label: label is String ? Play._cut(label, Play.maxLabel) : '',
    );
  }

  Map<String, dynamic> toMap() => {
    'id': id,
    'kind': kind.name,
    'position': position.toMap(),
    'label': label,
  };
}

class PlayArrow {
  const PlayArrow({required this.id, required this.kind, required this.points});

  final String id;
  final ArrowKind kind;
  final List<FieldPoint> points;

  /// Repairs a stored arrow; null for an unknown kind or fewer than two
  /// usable points.
  static PlayArrow? tryParse(Map<String, dynamic> map) {
    final kind = Play._known(ArrowKind.values, map['kind']);
    final pts = Play._points(map['points'], Play.maxArrowPoints);
    if (kind == null || pts.length < 2) return null;
    return PlayArrow(id: map['id'] as String, kind: kind, points: pts);
  }

  Map<String, dynamic> toMap() => {
    'id': id,
    'kind': kind.name,
    'points': [for (final p in points) p.toMap()],
  };
}

/// A freehand pen stroke, as drawn on the whiteboard.
class PlayDrawing {
  const PlayDrawing({
    required this.id,
    required this.points,
    this.color = DrawingColor.ink,
  });

  final String id;
  final DrawingColor color;
  final List<FieldPoint> points;

  /// Repairs a stored stroke; null for an unknown colour or fewer than two
  /// usable points.
  static PlayDrawing? tryParse(Map<String, dynamic> map) {
    final color = Play._known(DrawingColor.values, map['color']);
    final pts = Play._points(map['points'], Play.maxDrawingPoints);
    if (color == null || pts.length < 2) return null;
    return PlayDrawing(id: map['id'] as String, color: color, points: pts);
  }

  Map<String, dynamic> toMap() => {
    'id': id,
    'color': color.name,
    'points': [for (final p in points) p.toMap()],
  };
}

/// One beat of an animated play. Elements listed in [paths] move during the
/// step; everyone else holds position.
class PlayStep {
  const PlayStep({required this.id, this.note = '', this.paths = const {}});

  final String id;

  /// Caption shown while the step plays, e.g. "Break-side swing".
  final String note;

  /// Element id → waypoints after its starting position. The last point is
  /// where the element ends the step; the start is wherever the previous
  /// step left it, so editing the setup never leaves a path dangling.
  final Map<String, List<FieldPoint>> paths;

  PlayStep copyWith({String? note, Map<String, List<FieldPoint>>? paths}) =>
      PlayStep(id: id, note: note ?? this.note, paths: paths ?? this.paths);

  /// Repairs a stored step: the note is cut, and a path is kept (thinned)
  /// only for a piece in [pieces] with a valid key.
  static PlayStep tryParse(Map<String, dynamic> map, Set<String> pieces) {
    final paths = <String, List<FieldPoint>>{};
    final raw = map['paths'];
    if (raw is Map) {
      for (final e in raw.entries) {
        final k = e.key;
        if (k is String &&
            Play._validId(k) &&
            pieces.contains(k) &&
            e.value is List) {
          paths[k] = Play._points(e.value, Play.maxPathPoints);
        }
      }
    }
    final note = map['note'];
    return PlayStep(
      id: map['id'] as String,
      note: note is String ? Play._cut(note, Play.maxStepNote) : '',
      paths: paths,
    );
  }

  Map<String, dynamic> toMap() => {
    'id': id,
    'note': note,
    'paths': {
      for (final e in paths.entries)
        e.key: [for (final p in e.value) p.toMap()],
    },
  };
}

class Play {
  const Play({
    required this.id,
    required this.name,
    this.category = PlayCategory.offense,
    this.notes = '',
    this.elements = const [],
    this.arrows = const [],
    this.steps = const [],
    this.kind = PlayKind.play,
    this.drawings = const [],
    this.updatedAt,
    this.updatedBy,
  });

  /// Empty id means the play has not been saved yet.
  final String id;
  final String name;
  final PlayCategory category;
  final String notes;
  final List<PlayElement> elements;
  final List<PlayArrow> arrows;

  /// Animation beats after the setup ([elements] positions). Empty for a
  /// static diagram.
  final List<PlayStep> steps;

  /// [PlayKind.whiteboard] for a saved whiteboard sketch.
  final PlayKind kind;

  /// Freehand pen strokes, drawn under the arrows and pieces.
  final List<PlayDrawing> drawings;
  final DateTime? updatedAt;
  final String? updatedBy;

  /// Caps shared with the rules and `playLimits` (packages/shared).
  static const maxElements = 100;
  static const maxDrawings = 100;
  static const maxDrawingPoints = 200;
  static const maxArrows = 100;
  static const maxArrowPoints = 200;
  static const maxName = 100;
  static const maxNotes = 5000;
  static const maxSteps = 30;
  static const maxLabel = 20;
  static const maxStepNote = 200;
  static const maxPathPoints = 48;

  static final _idPattern = RegExp(r'^[A-Za-z0-9_-]{1,64}$');
  static bool _validId(Object? v) => v is String && _idPattern.hasMatch(v);

  static String _cut(String v, int max) =>
      v.length <= max ? v : v.substring(0, max);

  /// The enum value named [name], or null (no fallback: an unknown value
  /// drops the entry, as on the website).
  static T? _known<T extends Enum>(List<T> values, Object? name) {
    for (final v in values) {
      if (v.name == name) return v;
    }
    return null;
  }

  /// The usable points of [raw], clamped, thinned to [max] (ends kept).
  static List<FieldPoint> _points(Object? raw, int max) {
    if (raw is! List) return const [];
    return decimate([for (final p in raw) ?FieldPoint.tryParse(p)], max);
  }

  /// [points] thinned to at most [max] points, evenly along the path. The
  /// first and last points are always kept.
  static List<FieldPoint> decimate(List<FieldPoint> points, int max) {
    if (points.length <= max || max < 2) return points;
    final last = points.length - 1;
    return [
      for (var i = 0; i < max; i++) points[(i * last / (max - 1)).round()],
    ];
  }

  /// Like [fromMap], but null (and a debug note) when the doc can't be read
  /// at all, so one bad play never takes the rest of the list with it.
  static Play? tryFromMap(String id, Object? map) {
    try {
      if (map is! Map) throw FormatException('play $id is not a map');
      return Play.fromMap(id, Map<String, dynamic>.from(map));
    } catch (e) {
      debugPrint('Skipping unreadable play $id: $e');
      return null;
    }
  }

  /// Repairs each entry of [raw] with [parse] (null = can't be repaired),
  /// keeping each valid id once and at most [cap] entries (the first ones).
  /// A [raw] that is not a list gives an empty list.
  static List<T> _parseList<T>(
    Object? raw,
    int cap,
    T? Function(Map<String, dynamic>) parse,
  ) {
    if (raw is! List) return const [];
    final seen = <String>{};
    final out = <T>[];
    for (final item in raw) {
      try {
        if (item is! Map) continue;
        final m = Map<String, dynamic>.from(item);
        final id = m['id'];
        if (!_validId(id) || seen.contains(id)) continue;
        final fixed = parse(m);
        if (fixed == null) continue;
        seen.add(id as String);
        out.add(fixed);
      } catch (e) {
        debugPrint('Skipping malformed play entry: $e');
      }
    }
    return out.length > cap ? out.sublist(0, cap) : out;
  }

  bool get isNew => id.isEmpty;
  bool get isWhiteboard => kind == PlayKind.whiteboard;

  Play copyWith({
    String? id,
    String? name,
    PlayCategory? category,
    String? notes,
    List<PlayElement>? elements,
    List<PlayArrow>? arrows,
    List<PlayStep>? steps,
    PlayKind? kind,
    List<PlayDrawing>? drawings,
  }) => Play(
    id: id ?? this.id,
    name: name ?? this.name,
    category: category ?? this.category,
    notes: notes ?? this.notes,
    elements: elements ?? this.elements,
    arrows: arrows ?? this.arrows,
    steps: steps ?? this.steps,
    kind: kind ?? this.kind,
    drawings: drawings ?? this.drawings,
    updatedAt: updatedAt,
    updatedBy: updatedBy,
  );

  /// Reads a stored play defensively, mirroring the website's `cleanPlay`:
  /// entries are repaired (points clamped and thinned, text cut) and only
  /// what can't be repaired is left out, so a re-save doesn't delete data.
  factory Play.fromMap(String id, Map<String, dynamic> map) {
    final elements = _parseList(
      map['elements'],
      maxElements,
      PlayElement.tryParse,
    );
    final pieces = {for (final e in elements) e.id};
    return Play(
      id: id,
      name: map['name'] is String ? _cut(map['name'] as String, maxName) : '',
      category: enumByName(
        PlayCategory.values,
        map['category'],
        PlayCategory.offense,
      ),
      notes: map['notes'] is String
          ? _cut(map['notes'] as String, maxNotes)
          : '',
      elements: elements,
      arrows: _parseList(map['arrows'], maxArrows, PlayArrow.tryParse),
      steps: _parseList(
        map['steps'],
        maxSteps,
        (m) => PlayStep.tryParse(m, pieces),
      ),
      kind: enumByName(PlayKind.values, map['kind'], PlayKind.play),
      drawings: _parseList(map['drawings'], maxDrawings, PlayDrawing.tryParse),
      updatedAt: parseDate(map['updatedAt']),
      updatedBy: map['updatedBy'] is String ? map['updatedBy'] as String : null,
    );
  }

  Map<String, dynamic> toMap() => {
    'name': name,
    'category': category.name,
    'notes': notes,
    'elements': [for (final e in elements) e.toMap()],
    'arrows': [for (final a in arrows) a.toMap()],
    'steps': [for (final st in steps) st.toMap()],
    // Only when set, so a plain play's doc keeps its original fields.
    if (kind != PlayKind.play) 'kind': kind.name,
    if (drawings.isNotEmpty) 'drawings': [for (final d in drawings) d.toMap()],
  };

  // ---- Animation timeline ----------------------------------------------
  //
  // Time t runs from 0 (setup) to steps.length; t in [k, k + 1] plays
  // steps[k].

  /// Element id → position once [step] steps have played (0 = setup).
  Map<String, FieldPoint> positionsAfter(int step) {
    final pos = {for (final e in elements) e.id: e.position};
    for (final st in steps.take(step)) {
      for (final e in st.paths.entries) {
        if (pos.containsKey(e.key) && e.value.isNotEmpty) {
          pos[e.key] = e.value.last;
        }
      }
    }
    return pos;
  }

  /// Full path (start included) [elementId] travels during steps[step].
  List<FieldPoint> pathIn(int step, String elementId) {
    final waypoints = steps[step].paths[elementId];
    final start = positionsAfter(step)[elementId];
    if (waypoints == null || start == null) return const [];
    return [start, ...waypoints];
  }

  /// Element id → position at time [t], easing each step in and out.
  Map<String, FieldPoint> positionsAt(double t) {
    if (steps.isEmpty || t <= 0) return positionsAfter(0);
    if (t >= steps.length) return positionsAfter(steps.length);
    final k = t.floor();
    final f = _easeInOut(t - k);
    final pos = positionsAfter(k);
    for (final id in steps[k].paths.keys) {
      final path = pathIn(k, id);
      if (path.length > 1) pos[id] = pointAlong(path, f);
    }
    return pos;
  }

  /// [elements] moved to their positions at time [t].
  List<PlayElement> elementsAt(double t) {
    final pos = positionsAt(t);
    return [for (final e in elements) e.copyWith(position: pos[e.id])];
  }

  static double _easeInOut(double x) =>
      x < 0.5 ? 4 * x * x * x : 1 - math.pow(-2 * x + 2, 3) / 2;

  /// Point at fraction [f] (0–1) of the arc length of [path].
  static FieldPoint pointAlong(List<FieldPoint> path, double f) {
    if (path.length == 1 || f <= 0) return path.first;
    if (f >= 1) return path.last;
    double dist(FieldPoint a, FieldPoint b) =>
        math.sqrt(math.pow(a.x - b.x, 2) + math.pow(a.y - b.y, 2));
    var total = 0.0;
    for (var i = 1; i < path.length; i++) {
      total += dist(path[i - 1], path[i]);
    }
    if (total == 0) return path.last;
    var remaining = total * f;
    for (var i = 1; i < path.length; i++) {
      final d = dist(path[i - 1], path[i]);
      if (remaining <= d) {
        final r = d == 0 ? 0.0 : remaining / d;
        final a = path[i - 1], b = path[i];
        return FieldPoint(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r);
      }
      remaining -= d;
    }
    return path.last;
  }
}
