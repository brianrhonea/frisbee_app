import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_warm_up.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final base = Uri.parse('https://api.test');

  test('pings /health once, unauthenticated', () async {
    final seen = <http.Request>[];
    final warm = ApiWarmUp(
      baseUrl: base,
      client: () => MockClient((r) async {
        seen.add(r);
        return http.Response('ok', 200);
      }),
    );
    await warm.ping();
    expect(seen, hasLength(1));
    expect(seen.single.url, Uri.parse('https://api.test/health'));
    expect(seen.single.method, 'GET');
    expect(seen.single.headers.containsKey('authorization'), isFalse);
  });

  test('without an API_BASE_URL nothing is sent and nothing throws', () async {
    var made = 0;
    final warm = ApiWarmUp(
      baseUrl: null,
      client: () {
        made++;
        return MockClient((_) async => http.Response('', 200));
      },
    );
    warm.warm();
    await warm.ping();
    expect(made, 0);
  });

  test('warm() returns at once and a hung server is dropped', () async {
    final hang = Completer<http.Response>();
    final warm = ApiWarmUp(
      baseUrl: base,
      timeout: const Duration(milliseconds: 20),
      client: () => MockClient((_) => hang.future),
    );
    warm.warm(); // not awaited: must not block
    await warm.ping(); // completes after the timeout, no throw
  });

  test('network errors, 500s and a failing client are swallowed', () async {
    await ApiWarmUp(
      baseUrl: base,
      client: () => MockClient((_) async => throw http.ClientException('x')),
    ).ping();
    await ApiWarmUp(
      baseUrl: base,
      client: () => MockClient((_) async => http.Response('no', 500)),
    ).ping();
    await ApiWarmUp(baseUrl: base, client: () => throw StateError('x')).ping();
  });

  group('after the app was in the background', () {
    late int pings;
    late DateTime clock;
    late ApiWarmUp warm;
    setUp(() {
      pings = 0;
      clock = DateTime(2026, 12, 4, 12);
      warm = ApiWarmUp(
        baseUrl: base,
        now: () => clock,
        client: () => MockClient((_) async {
          pings++;
          return http.Response('ok', 200);
        }),
      );
    });

    test('more than 5 minutes: warms again on return', () async {
      warm.didChangeAppLifecycleState(AppLifecycleState.paused);
      clock = clock.add(const Duration(minutes: 6));
      warm.didChangeAppLifecycleState(AppLifecycleState.resumed);
      await pumpEventQueue();
      expect(pings, 1);
    });

    test('a short stay does not', () async {
      warm.didChangeAppLifecycleState(AppLifecycleState.inactive);
      warm.didChangeAppLifecycleState(AppLifecycleState.paused);
      clock = clock.add(const Duration(minutes: 2));
      warm.didChangeAppLifecycleState(AppLifecycleState.resumed);
      await pumpEventQueue();
      expect(pings, 0);
    });

    test('a resume without a pause does not', () async {
      warm.didChangeAppLifecycleState(AppLifecycleState.resumed);
      await pumpEventQueue();
      expect(pings, 0);
    });
  });
}
