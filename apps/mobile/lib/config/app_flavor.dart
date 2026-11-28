import 'package:flutter/services.dart' show appFlavor;
import 'package:logging/logging.dart';

/// The two builds of the app: `prod` (the App Store app) and `dev` (the
/// TestFlight app that talks to the dev Firebase project). They install side
/// by side because their bundle IDs differ (docs/specifications/app-flavors.md).
///
/// Two settings say which one a build is, and they must agree:
///  * the native flavor (`--flavor dev|prod`), read through [appFlavor];
///  * `FIREBASE_ENV` in the secrets file, which picks the Firebase project.
/// A dev app pointed at prod data (or the reverse) is a release hazard, so
/// [verifyBuild] fails fast in debug builds and logs loudly in release builds
/// (it never bricks a shipped app).
abstract final class AppFlavorGuard {
  static final _log = Logger('AppFlavorGuard');

  /// `FIREBASE_ENV` of this build: "dev", "prod" or empty.
  static const _env = String.fromEnvironment('FIREBASE_ENV');

  /// A description of the problem, or null when the flavor and environment
  /// agree, or the build has no native flavor (tests, or a run without
  /// `--flavor`), in which case there is nothing to compare.
  static String? mismatch({required String? flavor, required String env}) {
    if (flavor == null || flavor.isEmpty) return null;
    if (flavor == env) return null;
    return 'App flavor "$flavor" does not match FIREBASE_ENV "$env". '
        'A "$flavor" build must use the "$flavor" secrets file '
        '(dev: secrets.local.json, prod: secrets.prod.local.json). '
        'See docs/specifications/app-flavors.md.';
  }

  /// True for a dev build: the dev flavor, or (with no flavor) anything that
  /// is not the prod Firebase project.
  static bool isDevBuild({required String? flavor, required String env}) {
    if (flavor == 'dev') return true;
    if (flavor == 'prod') return false;
    return env != 'prod';
  }

  /// [isDevBuild] for this build.
  static bool get isDev => isDevBuild(flavor: appFlavor, env: _env);

  /// Throws [StateError] on a mismatch when [debug]; in release it logs at
  /// severe level instead, so a shipped app still starts.
  static void check({
    required String? flavor,
    required String env,
    required bool debug,
  }) {
    final message = mismatch(flavor: flavor, env: env);
    if (message == null) return;
    if (debug) throw StateError(message);
    _log.severe(message);
  }

  /// [check] for this build, called at startup.
  static void verifyBuild({required bool debug}) =>
      check(flavor: appFlavor, env: _env, debug: debug);
}
