import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../../../domain/models/workout.dart';
import '../../../domain/models/workout_route.dart';
import '../../groups/widgets/group_map.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/app_segmented_button.dart';
import 'route_map_layers.dart';

/// Miles or kilometres, from the device's region.
/// Safe to call from `initState`: it doesn't depend on inherited widgets.
DistanceUnit distanceUnitOf(BuildContext context) => DistanceUnit.forCountry(
  WidgetsBinding.instance.platformDispatcher.locale.countryCode,
);

LatLng latLngOfPoint(RoutePoint p) => LatLng(p.lat, p.lng);

/// A recorded route on a map: the path, a green start and a finish flag,
/// framed to fit. Read only unless [interactive]. No mile markers: a saved
/// route may have had its ends hidden, so its miles can't be numbered.
class RouteMap extends StatelessWidget {
  const RouteMap({
    super.key,
    required this.path,
    this.interactive = false,
    this.current,
    this.controller,
  });

  final List<RoutePoint> path;
  final bool interactive;

  /// Where the user is now, while recording; replaces the finish flag.
  final RoutePoint? current;
  final MapController? controller;

  @override
  Widget build(BuildContext context) {
    final points = [for (final p in path) latLngOfPoint(p)];
    final here = current == null ? null : latLngOfPoint(current!);
    final frame = [...points, ?here];
    final map = FlutterMap(
      mapController: controller,
      options: MapOptions(
        initialCenter: frame.isEmpty ? const LatLng(0, 0) : frame.first,
        initialZoom: frame.isEmpty ? 2 : 16,
        initialCameraFit: frame.length < 2
            ? null
            : CameraFit.coordinates(
                coordinates: frame,
                padding: const EdgeInsets.all(28),
                maxZoom: 17,
              ),
        // Plain ground while tiles are missing (offline).
        backgroundColor: AppColors.of(context).field,
        interactionOptions: InteractionOptions(
          // A read-only map in a scrolling feed shouldn't steal scrolls.
          flags: interactive
              ? InteractiveFlag.all & ~InteractiveFlag.rotate
              : InteractiveFlag.none,
        ),
      ),
      children: [
        ...osmTileLayers(),
        if (points.length >= 2) routeLine(context, points),
        MarkerLayer(
          markers: [
            if (points.isNotEmpty) startMarker(points.first),
            if (here != null)
              positionMarker(here, label: 'You are here')
            else if (points.length >= 2)
              finishMarker(context, points.last),
          ],
        ),
        _RouteCredit([
          if (points.isNotEmpty) points.first,
          if (here != null) here else if (points.length >= 2) points.last,
        ]),
      ],
    );
    // Names the map's own node, which would otherwise read as the credit.
    return Semantics(label: 'Map of the route', child: map);
  }
}

/// The map credit, in the first corner that covers none of [marks] (the
/// start, and the finish or where the user is): bottom right, top right,
/// bottom left, then top left.
class _RouteCredit extends StatelessWidget {
  const _RouteCredit(this.marks);

  final List<LatLng> marks;

  /// Half the largest of those marks, and its shadow. "You are here" has a
  /// wider, faint halo, which may pass under the credit.
  static const _reach = 15.0;

  static const _corners = [
    Alignment.bottomRight,
    Alignment.topRight,
    Alignment.bottomLeft,
    Alignment.topLeft,
  ];

  @override
  Widget build(BuildContext context) {
    // Rebuilds as the map moves.
    final camera = MapCamera.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        const pad = AppSpace.xs;
        final area = (Offset.zero & box.biggest).deflate(pad);
        final dots = [
          for (final mark in marks)
            Rect.fromCircle(
              center: camera.latLngToScreenOffset(mark),
              radius: _reach,
            ),
        ];
        // On one line where there's room; with large text, on two.
        for (final width in [area.width, area.width * 0.6]) {
          final size = OsmCredit.sizeIn(context, width);
          for (final corner in _corners) {
            if (!dots.any(corner.inscribe(size, area).overlaps)) {
              return _at(corner, width);
            }
          }
        }
        // A map too small to clear them all keeps the usual corner: the
        // credit is drawn over the marks, so it is readable anywhere.
        return _at(_corners.first, area.width);
      },
    );
  }

  Widget _at(Alignment corner, double width) => Align(
    alignment: corner,
    child: Padding(
      padding: const EdgeInsets.all(AppSpace.xs),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: width),
        child: const OsmCredit(),
      ),
    ),
  );
}

/// How long each mile (or kilometre) took, with a bar for how fast it was
/// next to the quickest. A switch flips between miles and kilometres.
class WorkoutSplits extends StatefulWidget {
  const WorkoutSplits({super.key, required this.workout});

  final Workout workout;

  @override
  State<WorkoutSplits> createState() => _WorkoutSplitsState();
}

class _WorkoutSplitsState extends State<WorkoutSplits> {
  DistanceUnit? _unit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final unit = _unit ?? distanceUnitOf(context);
    final w = widget.workout;
    final route = w.route;
    final meters = w.meters;
    if (route == null || meters == null) return const SizedBox.shrink();
    final rows = splitRows(w, unit);
    if (rows.isEmpty) return const SizedBox.shrink();
    final fastest = rows.map((r) => r.secondsPerUnit).reduce(math.min);
    final speed = w.activity.showsSpeed;
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Text('Splits', style: theme.textTheme.titleMedium),
            const Spacer(),
            AppSegmentedButton<DistanceUnit>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: DistanceUnit.mi, label: Text('mi')),
                ButtonSegment(value: DistanceUnit.km, label: Text('km')),
              ],
              selected: {unit},
              onSelectionChanged: (s) => setState(() => _unit = s.first),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            SizedBox(
              width: 56,
              child: Text(
                unit == DistanceUnit.mi ? 'Mile' : 'Km',
                style: muted,
              ),
            ),
            SizedBox(
              width: 84,
              child: Text(speed ? 'Speed' : 'Pace', style: muted),
            ),
            Expanded(child: Text('Time', style: muted)),
          ],
        ),
        const Divider(height: 12),
        for (final r in rows)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              children: [
                SizedBox(
                  width: 56,
                  child: Text(r.label, style: theme.textTheme.bodyMedium),
                ),
                SizedBox(
                  width: 84,
                  child: Text(
                    (speed
                            ? formatSpeed(r.seconds, r.meters, unit)
                            : formatPace(r.seconds, r.meters, unit)) ??
                        '–',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
                Expanded(
                  child: Row(
                    children: [
                      Expanded(
                        child: FractionallySizedBox(
                          alignment: Alignment.centerLeft,
                          widthFactor: (fastest / r.secondsPerUnit).clamp(
                            0.05,
                            1.0,
                          ),
                          child: Container(
                            height: 10,
                            decoration: BoxDecoration(
                              color: scheme.primary.withValues(alpha: 0.75),
                              borderRadius: BorderRadius.circular(5),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 56,
                        child: Text(
                          formatClock(Duration(seconds: r.seconds.round())),
                          textAlign: TextAlign.end,
                          style: muted?.copyWith(
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        if (route.elevationGainMeters case final g? when g >= 1) ...[
          const SizedBox(height: 8),
          Text(
            'Elevation gain '
            '${unit == DistanceUnit.mi ? '${(g * 3.28084).round()} ft' : '${g.round()} m'}',
            style: muted,
          ),
        ],
      ],
    );
  }
}

/// One row of [WorkoutSplits].
typedef SplitRow = ({
  String label,
  double seconds,
  double meters,
  double secondsPerUnit,
});

/// The whole miles (or km), then the part left over if it's big enough to
/// mean anything.
List<SplitRow> splitRows(Workout w, DistanceUnit unit) {
  final route = w.route;
  final total = w.meters;
  if (route == null || total == null) return const [];
  final splits = route.splits(unit);
  final rows = <SplitRow>[
    for (final (i, s) in splits.indexed)
      (
        label: '${i + 1}',
        seconds: s.toDouble(),
        meters: unit.meters,
        secondsPerUnit: s.toDouble(),
      ),
  ];
  final restMeters = total - splits.length * unit.meters;
  final restSeconds =
      w.duration.inSeconds - splits.fold<int>(0, (a, b) => a + b);
  if (restMeters >= unit.meters * 0.05 && restSeconds > 0) {
    rows.add((
      label: (restMeters / unit.meters).toStringAsFixed(2),
      seconds: restSeconds.toDouble(),
      meters: restMeters,
      secondsPerUnit: restSeconds * unit.meters / restMeters,
    ));
  }
  return rows;
}
