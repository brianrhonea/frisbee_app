import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/route_privacy/route_privacy_repository.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';

class FakePrefs implements SharedPreferencesService {
  final values = <String, String>{};
  bool failRead = false;
  bool failWrite = false;

  @override
  Future<String?> getString(String key) async {
    if (failRead) throw Exception('read');
    return values[key];
  }

  @override
  Future<void> setString(String key, String value) async {
    if (failWrite) throw Exception('write');
    values[key] = value;
  }

  @override
  Future<void> remove(String key) async => values.remove(key);
}

void main() {
  late FakePrefs prefs;
  setUp(() => prefs = FakePrefs());

  test('one secret per account, kept on the phone', () async {
    final repo = RoutePrivacyRepository(prefs);
    final a = await repo.secretFor('a');
    expect(a, hasLength(32));
    expect(await repo.secretFor('a'), a);
    expect(await RoutePrivacyRepository(prefs).secretFor('a'), a);
    expect(await repo.secretFor('b'), isNot(a));
    expect(prefs.values, hasLength(2));
  });

  test('two asks at once make one secret', () async {
    final repo = RoutePrivacyRepository(prefs);
    final both = await Future.wait([repo.secretFor('a'), repo.secretFor('a')]);
    expect(both.first, both.last);
  });

  test("a secret that can't be read is a fresh one each time", () async {
    final repo = RoutePrivacyRepository(prefs);
    final kept = await repo.secretFor('a');
    final stored = Map.of(prefs.values);
    prefs.failRead = true;
    final one = await repo.secretFor('a');
    final two = await repo.secretFor('a');
    expect(one, hasLength(32));
    expect(one, isNot(kept));
    expect(one, isNot(two));
    expect(prefs.values, stored, reason: 'the kept one is not replaced');
  });

  test("a secret that can't be saved is a fresh one each time", () async {
    prefs.failWrite = true;
    final repo = RoutePrivacyRepository(prefs);
    expect(await repo.secretFor('a'), isNot(await repo.secretFor('a')));
  });

  test('a damaged secret is replaced', () async {
    prefs.values[RoutePrivacyRepository.keyFor('a')] = 'not base64!';
    final repo = RoutePrivacyRepository(prefs);
    final a = await repo.secretFor('a');
    expect(a, hasLength(32));
    expect(await repo.secretFor('a'), a);
  });
}
