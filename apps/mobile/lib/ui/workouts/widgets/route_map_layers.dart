import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../../../domain/models/workout_route.dart';
import '../../core/themes/theme.dart';

/// The route maps' colours (the approved 2027-01-01 mockups; the website
/// uses the same).
abstract final class RouteMapStyle {
  static const lineWidth = 5.5;
  static const casingWidth = 9.0;
  static const glowWidth = 16.0;
  static const glowOpacity = 0.28;

  static const _lightLine = Color(0xFF4F46E5);
  static const _lightCasing = Color(0xFFFFFFFF);
  static const _darkLine = Color(0xFFA5B4FC);
  static const _darkCasing = Color(0xFF1E1B4B);

  static const start = Color(0xFF22C55E);
  static const position = Color(0xFF6366F1);
  static const ring = Color(0xFFFFFFFF);

  static const recording = Color(0xFFEF4444);
  static const paused = Color(0xFFF59E0B);
  static const finished = Color(0xFF22C55E);

  static bool _dark(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark;

  static Color line(BuildContext context) =>
      _dark(context) ? _darkLine : _lightLine;

  static Color casing(BuildContext context) =>
      _dark(context) ? _darkCasing : _lightCasing;
}

/// A whole mile (or kilometre) along a route.
typedef UnitMark = ({int number, RoutePoint at});

/// Where each whole [unitMeters] of [track] was passed, by the distance
/// recorded (so ground covered while paused doesn't count). Long routes
/// are marked every 5 or 10 to keep the map readable.
List<UnitMark> unitMarks(List<TrackPoint> track, double unitMeters) {
  if (track.length < 2) return const [];
  final total = track.last.distanceMeters ~/ unitMeters;
  final every = total <= 20
      ? 1
      : total <= 50
      ? 5
      : 10;
  final marks = <UnitMark>[];
  var next = 1;
  for (var i = 1; i < track.length; i++) {
    final a = track[i - 1];
    final b = track[i];
    while (b.distanceMeters >= next * unitMeters) {
      if (next % every == 0) {
        final span = b.distanceMeters - a.distanceMeters;
        final f = span <= 0
            ? 1.0
            : (next * unitMeters - a.distanceMeters) / span;
        marks.add((
          number: next,
          at: RoutePoint(
            a.point.lat + (b.point.lat - a.point.lat) * f,
            a.point.lng + (b.point.lng - a.point.lng) * f,
          ),
        ));
      }
      next++;
    }
  }
  return marks;
}

/// The route: a soft glow, a casing and the line.
PolylineLayer routeLine(BuildContext context, List<LatLng> points) {
  final line = RouteMapStyle.line(context);
  Polyline stroke(double width, Color color) =>
      Polyline(points: points, strokeWidth: width, color: color);
  return PolylineLayer(
    polylines: [
      stroke(
        RouteMapStyle.glowWidth,
        line.withValues(alpha: RouteMapStyle.glowOpacity),
      ),
      stroke(RouteMapStyle.casingWidth, RouteMapStyle.casing(context)),
      stroke(RouteMapStyle.lineWidth, line),
    ],
  );
}

Marker _marker(LatLng at, double size, String label, Widget child) => Marker(
  point: at,
  width: size,
  height: size,
  child: Semantics(container: true, label: label, child: child),
);

Widget _disc(Color fill, Color ring, double ringWidth, [Widget? child]) =>
    DecoratedBox(
      decoration: BoxDecoration(
        color: fill,
        shape: BoxShape.circle,
        border: Border.all(color: ring, width: ringWidth),
        boxShadow: const [BoxShadow(blurRadius: 3, color: Color(0x55000000))],
      ),
      child: Center(child: child),
    );

Marker startMarker(LatLng at) =>
    _marker(at, 19, 'Start', _disc(RouteMapStyle.start, RouteMapStyle.ring, 3));

Marker finishMarker(BuildContext context, LatLng at) {
  final c = AppColors.of(context);
  return _marker(
    at,
    23,
    'Finish',
    _disc(c.ink, c.card, 3, Icon(Icons.flag, size: 12, color: c.card)),
  );
}

Marker unitMarker(BuildContext context, UnitMark mark, DistanceUnit unit) {
  final c = AppColors.of(context);
  return _marker(
    LatLng(mark.at.lat, mark.at.lng),
    24,
    '${unit == DistanceUnit.mi ? 'Mile' : 'Kilometre'} ${mark.number}',
    ExcludeSemantics(
      child: _disc(
        c.card,
        RouteMapStyle.line(context),
        2,
        // A fixed size: it has to fit the circle.
        Text(
          '${mark.number}',
          textScaler: TextScaler.noScaling,
          style: AppText.caption.copyWith(
            fontWeight: FontWeight.w800,
            color: c.ink,
          ),
        ),
      ),
    ),
  );
}

/// Where the person is now, with a halo that pulses while [pulse] (never
/// when the platform asks for reduced motion).
Marker positionMarker(LatLng at, {String label = 'You', bool pulse = false}) =>
    _marker(at, 52, label, RepaintBoundary(child: PositionDot(pulse: pulse)));

class PositionDot extends StatefulWidget {
  const PositionDot({super.key, required this.pulse});

  final bool pulse;

  @override
  State<PositionDot> createState() => _PositionDotState();
}

class _PositionDotState extends State<PositionDot>
    with SingleTickerProviderStateMixin {
  late final _beat = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  );

  void _run() {
    if (widget.pulse && !MediaQuery.disableAnimationsOf(context)) {
      if (!_beat.isAnimating) _beat.repeat(reverse: true);
    } else {
      _beat
        ..stop()
        ..value = 1;
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _run();
  }

  @override
  void didUpdateWidget(PositionDot old) {
    super.didUpdateWidget(old);
    _run();
  }

  @override
  void dispose() {
    _beat.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
    alignment: Alignment.center,
    children: [
      ScaleTransition(
        scale: Tween(begin: 0.6, end: 1.0).animate(_beat),
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: RouteMapStyle.line(context).withValues(alpha: 0.25),
          ),
          child: const SizedBox.expand(),
        ),
      ),
      SizedBox.square(
        dimension: 24,
        child: _disc(RouteMapStyle.position, RouteMapStyle.ring, 4),
      ),
    ],
  );
}
