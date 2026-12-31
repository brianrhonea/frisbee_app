import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;

/// Wakes the API (Cloud Run starts an instance on the first request, which
/// can take several seconds) before a screen needs it: one unauthenticated
/// `GET /health`, fired and forgotten.
///
/// It never blocks, never throws and never shows anything: the answer is
/// ignored. Builds without an `API_BASE_URL` do nothing.
class ApiWarmUp with WidgetsBindingObserver {
  ApiWarmUp({
    required Uri? baseUrl,
    http.Client Function()? client,
    DateTime Function()? now,
    this.timeout = const Duration(seconds: 5),
    this.idleAfter = const Duration(minutes: 5),
  }) : _base = baseUrl,
       _newClient = client ?? http.Client.new,
       _now = now ?? DateTime.now;

  static const _baseUrl = String.fromEnvironment('API_BASE_URL');

  /// For this build's `API_BASE_URL` (nothing to warm without one).
  factory ApiWarmUp.fromEnvironment() =>
      ApiWarmUp(baseUrl: _baseUrl.isEmpty ? null : Uri.tryParse(_baseUrl));

  final Uri? _base;
  final http.Client Function() _newClient;
  final DateTime Function() _now;

  /// How long the request may take before it is dropped.
  final Duration timeout;

  /// Backgrounded for longer than this, the app warms the API again when it
  /// returns (Cloud Run scales idle instances away).
  final Duration idleAfter;

  DateTime? _pausedAt;

  /// Starts the warm-up and returns at once. Safe to call anywhere.
  void warm() => unawaited(ping());

  /// The request itself; completes when it has ended. Never throws.
  Future<void> ping() async {
    final base = _base;
    if (base == null || !base.hasScheme || base.host.isEmpty) return;
    http.Client? client;
    try {
      client = _newClient();
      await client.get(base.resolve('/health')).timeout(timeout);
    } on Object {
      // Best effort: the real request will find out.
    } finally {
      try {
        client?.close();
      } on Object {
        // Nothing to do.
      }
    }
  }

  /// Listens to the app's lifecycle; call once, after the binding exists.
  void observe() => WidgetsBinding.instance.addObserver(this);

  void stopObserving() => WidgetsBinding.instance.removeObserver(this);

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.paused:
      case AppLifecycleState.hidden:
        _pausedAt ??= _now();
      case AppLifecycleState.resumed:
        final at = _pausedAt;
        _pausedAt = null;
        if (at != null && _now().difference(at) > idleAfter) warm();
      case AppLifecycleState.inactive:
      case AppLifecycleState.detached:
        break;
    }
  }
}
