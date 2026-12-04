import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/theme/theme_repository_prefs.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/utils/result.dart';

class _MemoryPrefs implements SharedPreferencesService {
  final values = <String, String>{};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;

  @override
  Future<void> remove(String key) async => values.remove(key);
}

Future<ThemeRepositoryPrefs> _load(_MemoryPrefs prefs, Brightness device) =>
    ThemeRepositoryPrefs.load(prefs, platformBrightness: () => device);

void main() {
  test('no saved value and a dark device resolves to dark and saves', () async {
    final prefs = _MemoryPrefs();
    final repo = await _load(prefs, Brightness.dark);
    expect(repo.themeMode, ThemeMode.dark);
    expect(prefs.values['themeMode'], 'dark');
  });

  test(
    'no saved value and a light device resolves to light and saves',
    () async {
      final prefs = _MemoryPrefs();
      final repo = await _load(prefs, Brightness.light);
      expect(repo.themeMode, ThemeMode.light);
      expect(prefs.values['themeMode'], 'light');
    },
  );

  test('a legacy "system" value is migrated once', () async {
    final prefs = _MemoryPrefs()..values['themeMode'] = 'system';
    final repo = await _load(prefs, Brightness.dark);
    expect(repo.themeMode, ThemeMode.dark);
    expect(prefs.values['themeMode'], 'dark');
  });

  test('an invalid saved value is resolved and replaced', () async {
    final prefs = _MemoryPrefs()..values['themeMode'] = 'neon';
    final repo = await _load(prefs, Brightness.light);
    expect(repo.themeMode, ThemeMode.light);
    expect(prefs.values['themeMode'], 'light');
  });

  test('a saved choice wins over the device', () async {
    final prefs = _MemoryPrefs()..values['themeMode'] = 'light';
    final repo = await _load(prefs, Brightness.dark);
    expect(repo.themeMode, ThemeMode.light);
    expect(prefs.values['themeMode'], 'light');
  });

  test('saves the choice and loads it next launch', () async {
    final prefs = _MemoryPrefs();
    final repo = await _load(prefs, Brightness.light);
    var notified = 0;
    repo.addListener(() => notified++);

    await repo.setThemeMode(ThemeMode.dark);
    expect(repo.themeMode, ThemeMode.dark);
    expect(notified, 1);
    expect(prefs.values['themeMode'], 'dark');

    final reopened = await _load(prefs, Brightness.light);
    expect(reopened.themeMode, ThemeMode.dark);
  });

  test('ThemeMode.system is never accepted', () async {
    final repo = await _load(_MemoryPrefs(), Brightness.dark);
    final result = await repo.setThemeMode(ThemeMode.system);
    expect(result, isA<Ok<void>>());
    expect(repo.themeMode, ThemeMode.dark);
  });
}
