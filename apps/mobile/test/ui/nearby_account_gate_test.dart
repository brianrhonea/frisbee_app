// Discover and an unfinished account, over the real API client, account
// gate and router: only a tap may take the person to their missing step.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/account_gate/account_gate.dart';
import 'package:frisbee_app/data/repositories/nearby/nearby_repository.dart';
import 'package:frisbee_app/data/services/json_cache.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/domain/models/nearby.dart';

import '../testing/api_fakes.dart';
import '../testing/app_harness.dart';
import '../testing/nearby_fakes.dart';

class _Prefs implements SharedPreferencesService {
  @override
  Future<String?> getString(String key) async => null;

  @override
  Future<void> setString(String key, String value) async {}

  @override
  Future<void> remove(String key) async {}
}

/// The real repository, keeping its device values in memory.
class _Repo extends NearbyRepositoryApi {
  _Repo(FakeApi api, AccountGate gate)
    : super(
        api: api.client(onIncomplete: (f) => gate.report(f.keys)),
        cache: JsonCache(),
        prefs: _Prefs(),
        suggestField: (_) => const Stream.empty(),
      );

  NearbyChoice _choice = const NearbyChoice();

  @override
  Future<NearbyChoice> savedChoice(String uid) async => _choice;

  @override
  Future<void> saveChoice(String uid, NearbyChoice choice) async =>
      _choice = choice;

  @override
  Future<bool> locationAsked() async => true;

  @override
  Future<void> markLocationAsked() async {}
}

void main() {
  Reply refusal(List<String> fields) => (
    status: 403,
    body: {
      'error': {
        'code': 'account_incomplete',
        'message': 'Finish setting up your account.',
        'fields': {for (final f in fields) f: 'Missing'},
      },
    },
  );

  for (final route in ['POST /v1/places/nearest', 'POST /v1/me/nearby']) {
    testWidgets('$route refused: nobody is moved until they tap', (
      tester,
    ) async {
      final api = FakeApi()
        ..on('POST /v1/places/nearest', {
          'place': {'id': 'p-denver', 'label': 'Denver, CO'},
        })
        ..on(route, refusal([AccountGate.age]));
      final gate = AccountGate();
      addTearDown(gate.dispose);
      await pumpFullApp(
        tester,
        nearby: _Repo(api, gate),
        deviceLocation: FakeNearbyLocation(),
        gate: gate,
      );

      Future<void> tab(String label) async {
        await tester.tap(find.text(label).last);
        await tester.pumpAndSettle();
      }

      await tab('Discover');
      await tab('Home');
      await tab('Discover');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();

      expect(api.to(route), isNotEmpty);
      expect(gate.first, isNull);
      expect(find.text('Near you'), findsOneWidget);
      expect(find.text('Finish setting up your account.'), findsOneWidget);

      // Only the nearby read has a button that leads there.
      if (route != 'POST /v1/me/nearby') return;
      await tester.tap(find.text('Finish setting up'));
      await tester.pumpAndSettle();
      expect(gate.first, AccountGate.age);
      expect(find.text('Near you'), findsNothing);
      expect(find.text('Finish setting up'), findsNothing);
    });
  }

  testWidgets('a profile Location search refused moves nobody', (tester) async {
    final api = FakeApi()
      ..on('POST /v1/places/search', refusal([AccountGate.terms]));
    final gate = AccountGate();
    addTearDown(gate.dispose);
    final repo = _Repo(api, gate);
    await tester.runAsync(() async {
      await repo.searchPlaces('Denver');
    });
    expect(api.to('POST /v1/places/search'), hasLength(1));
    expect(gate.first, isNull);
  });
}
