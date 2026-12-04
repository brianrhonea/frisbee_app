import 'package:flutter/material.dart';

import '../../../utils/result.dart';

/// The user's light/dark preference. Always [ThemeMode.light] or
/// [ThemeMode.dark], never [ThemeMode.system].
abstract class ThemeRepository extends ChangeNotifier {
  ThemeMode get themeMode;

  Future<Result<void>> setThemeMode(ThemeMode mode);
}
