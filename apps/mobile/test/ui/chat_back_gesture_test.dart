// Sprint 5, AND1: Android's predictive back drags the chat page with the
// finger (BackGestureFollower), can be cancelled, and is skipped under
// reduced motion. The system gesture is simulated on the
// `flutter/backgesture` channel, as the Android embedding sends it.
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../testing/chat_transition_app.dart';

Future<void> _gesture(
  WidgetTester t,
  String method, [
  Map<String, Object?>? args,
]) => t.binding.defaultBinaryMessenger.handlePlatformMessage(
  'flutter/backgesture',
  const StandardMethodCodec().encodeMethodCall(MethodCall(method, args)),
  (_) {},
);

Map<String, Object?> _event(double progress, {bool button = false}) => {
  'touchOffset': button ? null : <double>[4, 300],
  'progress': progress,
  'swipeEdge': 0,
};

double _roomLeft(WidgetTester t) => t.getTopLeft(find.byKey(roomKey)).dx;

void main() {
  final android = TargetPlatformVariant.only(TargetPlatform.android);

  Future<void> open(WidgetTester t, {bool reduceMotion = false}) async {
    final router = chatTransitionRouter();
    addTearDown(router.dispose);
    await t.pumpWidget(chatTransitionApp(router, reduceMotion: reduceMotion));
    router.push('/room');
    await t.pumpAndSettle();
    expect(find.byKey(roomKey), findsOneWidget);
  }

  testWidgets('the page follows the finger and a full swipe pops it', (
    t,
  ) async {
    await open(t);
    expect(_roomLeft(t), 0);

    await _gesture(t, 'startBackGesture', _event(0));
    await t.pump();
    await _gesture(t, 'updateBackGestureProgress', _event(0.5));
    await t.pump();
    final half = _roomLeft(t);
    expect(half, greaterThan(0));
    await _gesture(t, 'updateBackGestureProgress', _event(0.8));
    await t.pump();
    expect(_roomLeft(t), greaterThan(half));

    await _gesture(t, 'commitBackGesture');
    await t.pumpAndSettle();
    expect(find.byKey(roomKey), findsNothing);
    expect(find.byKey(chatsKey), findsOneWidget);
  }, variant: android);

  testWidgets('letting go early cancels: the page springs back', (t) async {
    await open(t);
    await _gesture(t, 'startBackGesture', _event(0));
    await _gesture(t, 'updateBackGestureProgress', _event(0.3));
    await t.pump();
    expect(_roomLeft(t), greaterThan(0));

    await _gesture(t, 'cancelBackGesture');
    await t.pumpAndSettle();
    expect(find.byKey(roomKey), findsOneWidget);
    expect(_roomLeft(t), 0);
  }, variant: android);

  testWidgets('reduced motion: no drag, back still pops', (t) async {
    await open(t, reduceMotion: true);
    await _gesture(t, 'startBackGesture', _event(0));
    await _gesture(t, 'updateBackGestureProgress', _event(0.5));
    await t.pump();
    expect(_roomLeft(t), 0, reason: 'nothing slides');
    await _gesture(t, 'commitBackGesture');
    await t.pumpAndSettle();
    expect(find.byKey(roomKey), findsNothing);
  }, variant: android);

  testWidgets('the back button (no touch) pops without a drag', (t) async {
    await open(t);
    await _gesture(t, 'startBackGesture', _event(0, button: true));
    await t.pump();
    expect(_roomLeft(t), 0);
    await _gesture(t, 'commitBackGesture');
    await t.pumpAndSettle();
    expect(find.byKey(roomKey), findsNothing);
  }, variant: android);
}
