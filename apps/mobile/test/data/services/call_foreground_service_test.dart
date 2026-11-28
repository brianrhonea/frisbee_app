// Sprint 5, AND1 (M-B7): the microphone foreground service starts when a
// call connects and stops after, once each, on Android only.
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/call_foreground_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('stall10/call_service');
  late List<String> calls;
  late Object? Function(String method) reply;

  void install() => TestDefaultBinaryMessengerBinding
      .instance
      .defaultBinaryMessenger
      .setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        final r = reply(call.method);
        if (r is Exception) throw r;
        return r;
      });

  setUp(() {
    calls = [];
    reply = (_) => true;
    install();
  });
  tearDown(
    () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null),
  );

  CallForegroundService make({bool android = true}) =>
      CallForegroundService(channel: channel, isAndroid: android);

  test('start then stop, each once however often they are called', () async {
    final s = make();
    expect(await s.start(), isTrue);
    expect(await s.start(), isTrue);
    expect(s.running, isTrue);
    await s.stop();
    await s.stop();
    expect(s.running, isFalse);
    expect(calls, ['start', 'stop']);
  });

  test('stop without start does nothing', () async {
    await make().stop();
    expect(calls, isEmpty);
  });

  test(
    'refused by Android (no mic permission): not running, no stop',
    () async {
      reply = (_) => false;
      final s = make();
      expect(await s.start(), isFalse);
      expect(s.running, isFalse);
      await s.stop();
      expect(calls, ['start']);
    },
  );

  test('can start again after a refusal', () async {
    reply = (_) => false;
    final s = make();
    await s.start();
    reply = (_) => true;
    expect(await s.start(), isTrue);
    expect(calls, ['start', 'start']);
  });

  test('a platform error is swallowed: the call carries on', () async {
    reply = (_) => PlatformException(code: 'x');
    final s = make();
    expect(await s.start(), isFalse);
    expect(s.running, isFalse);
  });

  test('a missing handler (older build) is swallowed', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
    expect(await make().start(), isFalse);
  });

  test('other platforms never touch the channel', () async {
    final s = make(android: false);
    expect(await s.start(), isFalse);
    await s.stop();
    expect(calls, isEmpty);
  });
}
