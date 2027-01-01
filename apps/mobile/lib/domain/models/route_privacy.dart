import 'dart:math' as math;

import '../../utils/sha256.dart';
import 'workout_route.dart';

// Hiding where a route starts and finishes, before it is posted.
//
// Each end has a hidden circle. It isn't centred on the true point, so the
// cut doesn't give that point away: the centre is the middle of the point's
// ~50 m grid cell, moved by up to 75 m. The move comes from a secret kept on
// the phone and the cell, so the same place always has the same circle and
// repeated posts can't be averaged. The radius covers 200 m around every
// point of the cell, however far the centre moved.

/// Nothing this close (straight line) to the true start or finish is saved.
const privacyMeters = 200.0;

/// A shorter stretch than this isn't worth drawing.
const minShownMeters = 100.0;

const _gridMeters = 50.0;
const _offsetMeters = 75.0;

/// Cut this far outside a circle, so that rounding to the saved 5 decimals
/// (under a metre) can't bring the line back inside.
const _marginMeters = 2.0;

const _earthRadius = 6371008.8;
const _metersPerDegree = _earthRadius * math.pi / 180;

/// A circle no saved route enters.
class PrivacyCircle {
  const PrivacyCircle(this.center, this.radius);

  final RoutePoint center;

  /// Metres.
  final double radius;
}

double _rad(double d) => d * math.pi / 180;

/// [degrees] as a longitude, from -180 up to 180.
double _wrap(double degrees) => (degrees + 180) % 360 - 180;

/// The hidden circle for the true point [p], for the owner of [secret].
PrivacyCircle privacyCircle(RoutePoint p, List<int> secret) {
  const height = _gridMeters / _metersPerDegree;
  final row = ((p.lat + 90) / height).floor();
  final lat = math.min(90.0, (row + 0.5) * height - 90);
  // Whole cells around the row, so none is split at the antimeridian.
  final count = math.max(
    1,
    (360 * _metersPerDegree * math.cos(_rad(lat)) / _gridMeters).floor(),
  );
  final width = 360 / count;
  final column = ((p.lng + 180) / width).floor() % count;
  final middle = RoutePoint(lat, (column + 0.5) * width - 180);

  // How far the cell reaches from its middle.
  var reach = 0.0;
  for (final dLat in [-height / 2, height / 2]) {
    for (final dLng in [-width / 2, width / 2]) {
      final corner = RoutePoint(
        (lat + dLat).clamp(-90.0, 90.0),
        middle.lng + dLng,
      );
      reach = math.max(reach, distanceBetween(middle, corner));
    }
  }

  final hash = sha256([...secret, ...'$row:$column'.codeUnits]);
  double unit(int at) =>
      (hash[at] << 24 | hash[at + 1] << 16 | hash[at + 2] << 8 | hash[at + 3]) /
      4294967296;
  return PrivacyCircle(
    _move(middle, unit(0) * 2 * math.pi, _offsetMeters * math.sqrt(unit(4))),
    privacyMeters + _offsetMeters + reach,
  );
}

/// [from], [meters] along [bearing] (radians) on the globe.
RoutePoint _move(RoutePoint from, double bearing, double meters) {
  final lat = _rad(from.lat);
  final d = meters / _earthRadius;
  final to = math.asin(
    (math.sin(lat) * math.cos(d) +
            math.cos(lat) * math.sin(d) * math.cos(bearing))
        .clamp(-1.0, 1.0),
  );
  final dLng = math.atan2(
    math.sin(bearing) * math.sin(d) * math.cos(lat),
    math.cos(d) - math.sin(lat) * math.sin(to),
  );
  return RoutePoint(to * 180 / math.pi, _wrap(from.lng + dLng * 180 / math.pi));
}

/// [route] as it may be posted: the longest unbroken stretch of its path
/// outside the circles of its true start and finish. Stretches are never
/// joined across a hidden part. Splits and climb stay whole. Null when less
/// than [minShownMeters] is left.
WorkoutRoute? hideEnds(WorkoutRoute route, List<int> secret) {
  final path = route.path;
  if (path.length < 2) return null;
  final circles = [
    privacyCircle(path.first, secret),
    privacyCircle(path.last, secret),
  ];

  var best = const <RoutePoint>[];
  var bestMeters = 0.0;
  var run = <RoutePoint>[];
  void close() {
    if (run.length > 1) {
      final meters = WorkoutRoute(path: run).pathMeters;
      if (meters > bestMeters) {
        best = run;
        bestMeters = meters;
      }
    }
    run = [];
  }

  void add(RoutePoint p) {
    // As it will be saved.
    final saved = RoutePoint(_round(p.lat), _round(p.lng));
    if (run.isEmpty || run.last != saved) run.add(saved);
  }

  /// Whether the stretch being built reaches the start of this segment.
  var open = false;
  for (var i = 1; i < path.length; i++) {
    final a = path[i - 1];
    final b = path[i];
    var shown = [(0.0, 1.0)];
    for (final circle in circles) {
      final hidden = _inside(a, b, circle);
      if (hidden == null) continue;
      shown = [
        for (final (from, to) in shown) ...[
          if (from < hidden.$1) (from, math.min(to, hidden.$1)),
          if (to > hidden.$2) (math.max(from, hidden.$2), to),
        ],
      ];
    }
    var reachesEnd = false;
    for (final (from, to) in shown) {
      if (!(open && from == 0)) {
        close();
        add(_between(a, b, from));
      }
      add(_between(a, b, to));
      reachesEnd = to == 1;
      open = false;
    }
    open = reachesEnd;
  }
  close();

  if (bestMeters < minShownMeters) return null;
  return WorkoutRoute(
    path: best,
    splitsMi: route.splitsMi,
    splitsKm: route.splitsKm,
    elevationGainMeters: route.elevationGainMeters,
  );
}

double _round(double degrees) => (degrees * 1e5).round() / 1e5;

// The map draws a segment straight in Web Mercator, so that is the line cut:
// x is the longitude, y the Mercator latitude, both in radians.
double _mercator(double lat) =>
    math.log(math.tan(math.pi / 4 + _rad(lat.clamp(-89.9999, 89.9999)) / 2));

/// The point a fraction [t] along the drawn line from [a] to [b].
RoutePoint _between(RoutePoint a, RoutePoint b, double t) {
  if (t == 0) return a;
  if (t == 1) return b;
  final ya = _mercator(a.lat);
  final y = ya + (_mercator(b.lat) - ya) * t;
  return RoutePoint(
    (2 * math.atan(math.exp(y)) - math.pi / 2) * 180 / math.pi,
    _wrap(a.lng + _wrap(b.lng - a.lng) * t),
  );
}

/// The part of the drawn line from [a] to [b] inside [circle], as fractions
/// of the way along it; null when none of it is.
(double, double)? _inside(RoutePoint a, RoutePoint b, PrivacyCircle circle) {
  final c = circle.center;
  final cy = _mercator(c.lat);
  // Metres per Mercator radian at the circle. Near it this is a true local
  // map (Mercator keeps shapes).
  final scale = _earthRadius * math.cos(_rad(c.lat));
  final ax = _rad(_wrap(a.lng - c.lng)) * scale;
  final ay = (_mercator(a.lat) - cy) * scale;
  final dx = _rad(_wrap(b.lng - a.lng)) * scale;
  final dy = (_mercator(b.lat) - _mercator(a.lat)) * scale;
  final r = circle.radius + _marginMeters;

  final qa = dx * dx + dy * dy;
  final qc = ax * ax + ay * ay - r * r;
  if (qa == 0) return qc <= 0 ? (0, 1) : null;
  final qb = 2 * (ax * dx + ay * dy);
  final under = qb * qb - 4 * qa * qc;
  if (under <= 0) return null;
  final from = (-qb - math.sqrt(under)) / (2 * qa);
  final to = (-qb + math.sqrt(under)) / (2 * qa);
  if (to <= 0 || from >= 1) return null;
  return (math.max(0, from), math.min(1, to));
}
