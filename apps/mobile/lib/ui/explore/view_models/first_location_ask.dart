import 'package:flutter/foundation.dart';

import '../../../data/repositories/nearby/nearby_repository.dart';
import '../../../data/services/location_service.dart';

/// The one time the app asks for location permission by itself, for "Near
/// you" on Discover. The shell decides when (after the notification offer,
/// with Home showing and nothing else on top); this decides whether.
class FirstLocationAsk {
  FirstLocationAsk({
    required NearbyRepository nearbyRepository,
    required LocationService locationService,
  }) : _nearby = nearbyRepository,
       _location = locationService;

  final NearbyRepository _nearby;
  final LocationService _location;

  bool _done = false;

  /// True once there is nothing left to do in this session.
  bool get done => _done;

  /// Only phones and tablets ask.
  static bool get _mobile =>
      defaultTargetPlatform == TargetPlatform.iOS ||
      defaultTargetPlatform == TargetPlatform.android;

  Future<void> run() async {
    if (_done) return;
    _done = true;
    try {
      if (!_mobile || !_nearby.available) return;
      if (await _nearby.locationAsked()) return;
      final access = await _location.checkAccess();
      // Written before the prompt, so a crash or a kill while it's open
      // never asks twice. Already decided, or location off: never ask.
      await _nearby.markLocationAsked();
      if (access == LocationAccess.denied) await _location.requestAccess();
    } on Exception catch (e) {
      debugPrint('Location permission ask failed: ${e.runtimeType}');
    }
  }
}
