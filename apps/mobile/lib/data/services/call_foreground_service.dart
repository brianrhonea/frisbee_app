import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:logging/logging.dart';

/// Keeps the microphone alive while a voice channel or meeting is in the
/// background. Android 14+ mutes the mic of a background app unless a
/// microphone-type foreground service runs, with an ongoing notification
/// ("In a voice call - Tap to return"). Elsewhere every call does nothing.
///
/// Native side: CallForegroundService.kt, started through MainActivity.kt.
/// [start] and [stop] are safe to repeat.
class CallForegroundService {
  CallForegroundService({MethodChannel? channel, bool? isAndroid})
    : _channel = channel ?? const MethodChannel('stall10/call_service'),
      _isAndroid = isAndroid ?? defaultTargetPlatform == TargetPlatform.android;

  final MethodChannel _channel;
  final bool _isAndroid;
  final _log = Logger('CallForegroundService');
  bool _running = false;

  /// Whether the service is running (started and not yet stopped).
  bool get running => _running;

  /// Starts the service once the call is connected and the microphone is
  /// allowed. Returns whether it is running; false when Android refused
  /// (e.g. no microphone permission yet), in which case the call goes on,
  /// only without background protection.
  Future<bool> start() async {
    if (!_isAndroid) return false;
    if (_running) return true;
    try {
      _running = await _channel.invokeMethod<bool>('start') ?? false;
    } on Exception catch (e) {
      // An older build without the handler, or Android refusing.
      _log.warning('Foreground service failed to start: $e');
      _running = false;
    }
    return _running;
  }

  /// Stops it after the call ends.
  Future<void> stop() async {
    if (!_isAndroid || !_running) return;
    _running = false;
    try {
      await _channel.invokeMethod<void>('stop');
    } on Exception catch (e) {
      _log.warning('Foreground service failed to stop: $e');
    }
  }
}
