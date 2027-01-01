import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../../../domain/models/team.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/directions_sheet.dart';
import 'osm_tiles.dart';

export 'osm_tiles.dart';

LatLng latLngOf(GroupLocation l) => LatLng(l.latitude, l.longitude);

/// A map centred on [center] with a pin on [pin], if any. Read only
/// unless [onTap] is given.
class GroupMap extends StatelessWidget {
  const GroupMap({
    super.key,
    required this.center,
    this.pin,
    this.zoom = 15,
    this.onTap,
    this.controller,
  });

  final LatLng center;
  final LatLng? pin;
  final double zoom;
  final ValueChanged<LatLng>? onTap;
  final MapController? controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FlutterMap(
      mapController: controller,
      options: MapOptions(
        initialCenter: center,
        initialZoom: zoom,
        // Plain ground while tiles are missing (offline).
        backgroundColor: AppColors.of(context).field,
        onTap: onTap == null ? null : (_, point) => onTap!(point),
        interactionOptions: InteractionOptions(
          // A read-only map in a scrolling page shouldn't steal scrolls.
          flags: onTap == null
              ? InteractiveFlag.none
              : InteractiveFlag.all & ~InteractiveFlag.rotate,
        ),
      ),
      children: [
        ...osmTileLayers(),
        if (pin != null)
          MarkerLayer(
            markers: [
              Marker(
                point: pin!,
                width: 40,
                height: 40,
                alignment: Alignment.topCenter,
                child: Icon(
                  Icons.location_on,
                  size: 40,
                  color: theme.colorScheme.error,
                ),
              ),
            ],
          ),
        osmAttribution(),
      ],
    );
  }
}

/// The group's location on its home page: a small map, the address and a
/// button to open it in the device's maps app.
class GroupMapCard extends StatelessWidget {
  const GroupMapCard({super.key, required this.location});

  final GroupLocation location;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final point = latLngOf(location);
    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 180,
            child: GroupMap(center: point, pin: point),
          ),
          ListTile(
            leading: const Icon(Icons.place_outlined),
            title: Text(
              location.address.isEmpty ? 'Where we play' : location.address,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodyMedium,
            ),
            trailing: TextButton.icon(
              onPressed: () => showDirectionsSheet(
                context,
                point: (location.latitude, location.longitude),
              ),
              icon: const Icon(Icons.directions_outlined),
              label: const Text('Directions'),
            ),
          ),
        ],
      ),
    );
  }
}
