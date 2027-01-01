import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/route_privacy.dart';
import 'package:frisbee_app/domain/models/workout_route.dart';

const mPerDeg = 6371008.8 * math.pi / 180;

final secret = List<int>.generate(32, (i) => i);
final other = List<int>.generate(32, (i) => 255 - i);

double _wrap(double d) => (d + 540) % 360 - 180;

/// The point [north] and [east] metres from (lat0, lng0).
RoutePoint at(
  double north,
  double east, {
  double lat0 = 40,
  double lng0 = -105,
}) => RoutePoint(
  lat0 + north / mPerDeg,
  _wrap(lng0 + east / (mPerDeg * math.cos(lat0 * math.pi / 180))),
);

/// Straight legs through [corners] (north, east), a point every [step] m.
List<RoutePoint> legs(
  List<(double, double)> corners, {
  double step = 20,
  double lat0 = 40,
  double lng0 = -105,
}) {
  final out = <RoutePoint>[];
  for (var i = 1; i < corners.length; i++) {
    final (an, ae) = corners[i - 1];
    final (bn, be) = corners[i];
    final len = math.sqrt(math.pow(bn - an, 2) + math.pow(be - ae, 2));
    final n = math.max(1, (len / step).ceil());
    for (var k = i == 1 ? 0 : 1; k <= n; k++) {
      final f = k / n;
      out.add(
        at(an + (bn - an) * f, ae + (be - ae) * f, lat0: lat0, lng0: lng0),
      );
    }
  }
  return out;
}

/// The nearest the drawn line [path] comes to [p], sampled every metre or so.
double nearest(List<RoutePoint> path, RoutePoint p) {
  var best = double.infinity;
  for (var i = 1; i < path.length; i++) {
    final a = path[i - 1];
    final b = path[i];
    final n = math.max(1, distanceBetween(a, b).ceil());
    for (var k = 0; k <= n; k++) {
      final f = k / n;
      final q = RoutePoint(
        a.lat + (b.lat - a.lat) * f,
        _wrap(a.lng + _wrap(b.lng - a.lng) * f),
      );
      best = math.min(best, distanceBetween(p, q));
    }
  }
  return best;
}

/// [path] as posted, checked to keep away from both true ends.
WorkoutRoute? hidden(List<RoutePoint> path, [List<int>? key]) {
  final out = hideEnds(WorkoutRoute(path: path), key ?? secret);
  if (out == null) return null;
  expect(nearest(out.path, path.first), greaterThanOrEqualTo(200));
  expect(nearest(out.path, path.last), greaterThanOrEqualTo(200));
  expect(out.pathMeters, greaterThanOrEqualTo(100));
  expect(out.path.length, inInclusiveRange(2, WorkoutRoute.maxPoints));
  // Posting re-encodes the path: nothing may move.
  expect(decodePolyline(encodePolyline(out.path)), out.path);
  return out;
}

void main() {
  test('splits and climb stay whole', () {
    final out = hideEnds(
      WorkoutRoute(
        path: legs([(0, 0), (2000, 0)]),
        splitsMi: const [480],
        splitsKm: const [300, 300],
        elevationGainMeters: 15,
      ),
      secret,
    )!;
    expect(out.splitsMi, [480]);
    expect(out.splitsKm, [300, 300]);
    expect(out.elevationGainMeters, 15);
  });

  test('a straight route loses each end at its circle', () {
    final out = hidden(legs([(0, 0), (2000, 0)]))!;
    // Between 202 m and 423 m goes from each end, whatever the secret.
    expect(out.pathMeters, inInclusiveRange(1150, 1600));
  });

  test('out and back', () {
    final out = hidden(legs([(0, 0), (1500, 0), (0, 5)]))!;
    expect(out.pathMeters, greaterThan(2000));
  });

  test('a loop', () {
    expect(
      hidden(legs([(0, 0), (800, 0), (800, 800), (0, 800), (0, 0)])),
      isNotNull,
    );
  });

  test('several laps past home keep one stretch, never joined', () {
    const lap = [(600.0, 0.0), (600.0, 600.0), (0.0, 600.0), (0.0, 0.0)];
    final out = hidden(legs([(0, 0), ...lap, ...lap, ...lap]))!;
    // One lap less what is hidden, not three.
    expect(out.pathMeters, lessThan(2400));
    for (var i = 1; i < out.path.length; i++) {
      expect(distanceBetween(out.path[i - 1], out.path[i]), lessThan(25));
    }
  });

  test('slow wandering at the start', () {
    final r = math.Random(3);
    expect(
      hidden(
        legs([
          (0, 0),
          for (var i = 0; i < 60; i++)
            (r.nextDouble() * 300 - 150, r.nextDouble() * 300 - 150),
          (1500, 0),
        ], step: 3),
      ),
      isNotNull,
    );
  });

  test('start and finish far apart', () {
    expect(hidden(legs([(0, 0), (5000, 2000)])), isNotNull);
  });

  test('a route that crosses back over its start', () {
    final path = legs([
      (0, 0),
      (700, 0),
      (700, 700),
      (-700, -700),
      (-700, 900),
    ]);
    expect(hidden(path), isNotNull);
  });

  test('two far-apart points straddling a circle are cut at its edge', () {
    // Out, then one straight piece from 2 km west to 2 km east of home.
    final path = [at(0, 0), at(0, -2000), at(0, 2000), at(1500, 2000)];
    expect(hidden(path), isNotNull);
  });

  test('across the antimeridian', () {
    for (final lng0 in [179.995, -179.995, 180.0]) {
      final out = hidden(legs([(0, -1500), (0, 1500)], lat0: -17, lng0: lng0))!;
      expect(out.pathMeters, inInclusiveRange(2200, 2530));
    }
  });

  test('too little left is no route', () {
    for (final meters in [10.0, 300.0, 410.0, 411.0]) {
      expect(hidden(legs([(0, 0), (meters, 0)])), isNull, reason: '$meters m');
    }
    // Laps of a garden.
    expect(hidden(legs([(0, 0), (80, 0), (80, 80), (0, 80), (0, 0)])), isNull);
    expect(hideEnds(const WorkoutRoute(path: []), secret), isNull);
  });

  group('the hidden circle', () {
    test('always holds the 200 m around the true point', () {
      final r = math.Random(1);
      for (final lat in [0.0, 12.0, 45.0, -60.0, 70.0, 84.9, -89.0, 89.999]) {
        for (var i = 0; i < 300; i++) {
          final p = RoutePoint(
            (lat + r.nextDouble() * 0.01).clamp(-90.0, 90.0),
            r.nextDouble() * 360 - 180,
          );
          final c = privacyCircle(p, secret);
          expect(
            distanceBetween(p, c.center) + privacyMeters,
            lessThanOrEqualTo(c.radius),
            reason: '$p',
          );
          expect(c.radius, lessThan(420), reason: '$p');
        }
      }
    });

    test('is the same for the same place, and not centred on it', () {
      final p = at(0, 0);
      final c = privacyCircle(p, secret);
      expect(privacyCircle(p, List.of(secret)).center, c.center);
      expect(c.center, isNot(p));
    });

    test('20 jittered starts give at most four circles', () {
      final r = math.Random(2);
      final centres = {
        for (var i = 0; i < 20; i++)
          privacyCircle(
            at(r.nextDouble() * 30 - 15, r.nextDouble() * 30 - 15),
            secret,
          ).center,
      };
      expect(centres.length, lessThanOrEqualTo(4));
    });

    test('differs between accounts', () {
      expect(
        privacyCircle(at(0, 0), secret).center,
        isNot(privacyCircle(at(0, 0), other).center),
      );
    });
  });

  test('no saved point or segment is within 200 m of either true end', () {
    final r = math.Random(2027);
    var kept = 0;
    for (var run = 0; run < 250; run++) {
      final lat0 = [0.0, 40.0, -55.0, 68.0, 82.0][run % 5];
      final lng0 = run % 7 == 0 ? 180.0 : r.nextDouble() * 360 - 180;
      var n = 0.0, e = 0.0;
      final corners = <(double, double)>[(n, e)];
      for (var i = 0; i < 4 + r.nextInt(25); i++) {
        // Short steps, long jumps, and trips back past home.
        if (r.nextInt(5) == 0) {
          n = r.nextDouble() * 200 - 100;
          e = r.nextDouble() * 200 - 100;
        } else {
          final reach = r.nextInt(8) == 0 ? 1500 : 250;
          n += r.nextDouble() * 2 * reach - reach;
          e += r.nextDouble() * 2 * reach - reach;
        }
        corners.add((n, e));
      }
      final path = legs(
        corners,
        step: run.isEven ? 15 : 5000,
        lat0: lat0,
        lng0: lng0,
      );
      final key = List<int>.generate(32, (_) => r.nextInt(256));
      if (hidden(path, key) != null) kept++;
    }
    expect(kept, greaterThan(150));
  });

  test('4,000 points are quick', () {
    final path = [for (var i = 0; i < 4000; i++) at(i * 10.0, (i % 2) * 30.0)];
    final clock = Stopwatch()..start();
    final out = hideEnds(WorkoutRoute(path: path), secret)!;
    expect(clock.elapsed, lessThan(const Duration(seconds: 1)));
    expect(out.path.length, lessThanOrEqualTo(4000));
  });
}
