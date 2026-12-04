import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';
import 'package:logging/logging.dart';

import '../../../utils/result.dart';
import '../../services/shared_preferences_service.dart';
import 'theme_repository.dart';

/// [ThemeRepository] saved on the device.
class ThemeRepositoryPrefs extends ThemeRepository {
  ThemeRepositoryPrefs._(this._prefs, this._themeMode);

  static const _key = 'themeMode';
  static final _log = Logger('ThemeRepository');

  /// Reads the saved preference first, so the app opens in the right theme
  /// instead of flashing the default.
  ///
  /// With nothing saved (or a legacy "system" or invalid value) the theme is
  /// resolved once from [platformBrightness] and saved as light or dark. After
  /// that only the saved choice counts.
  static Future<ThemeRepositoryPrefs> load(
    SharedPreferencesService prefs, {
    Brightness Function()? platformBrightness,
  }) async {
    ThemeMode? saved;
    try {
      final raw = await prefs.getString(_key);
      saved = switch (raw) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => null,
      };
    } on Exception catch (e) {
      _log.warning('Theme preference failed to load', e);
    }
    if (saved != null) return ThemeRepositoryPrefs._(prefs, saved);

    final brightness =
        (platformBrightness ??
        () => PlatformDispatcher.instance.platformBrightness)();
    final mode = brightness == Brightness.dark
        ? ThemeMode.dark
        : ThemeMode.light;
    try {
      await prefs.setString(_key, mode.name);
    } on Exception catch (e) {
      _log.warning('Theme preference failed to save', e);
    }
    return ThemeRepositoryPrefs._(prefs, mode);
  }

  final SharedPreferencesService _prefs;
  ThemeMode _themeMode;

  @override
  ThemeMode get themeMode => _themeMode;

  @override
  Future<Result<void>> setThemeMode(ThemeMode mode) async {
    // There is no "system" choice; treat it as the current look.
    if (mode == ThemeMode.system) return const Result.ok(null);
    _themeMode = mode;
    notifyListeners();
    try {
      await _prefs.setString(_key, mode.name);
      return const Result.ok(null);
    } on Exception catch (e) {
      // Still applied for this session; it just won't be remembered.
      _log.warning('Theme preference failed to save', e);
      return Result.error(e);
    }
  }
}
