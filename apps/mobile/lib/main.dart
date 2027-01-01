import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:logging/logging.dart';
import 'package:media_kit/media_kit.dart';
import 'package:provider/provider.dart';

import 'data/repositories/account_gate/account_gate.dart';
import 'config/app_flavor.dart';
import 'config/dependencies.dart';
import 'data/repositories/auth/auth_repository.dart';
import 'data/repositories/notification/notification_repository.dart';
import 'data/repositories/notification/unregister_retry.dart';
import 'data/repositories/theme/theme_repository.dart';
import 'data/repositories/theme/theme_repository_prefs.dart';
import 'data/services/api_warm_up.dart';
import 'data/services/app_check.dart';
import 'data/services/json_cache.dart';
import 'data/services/map_tile_cache.dart';
import 'data/services/crash_reporting.dart';
import 'data/services/shared_preferences_service.dart';
import 'data/services/user_cache_guard.dart';
import 'firebase_options.dart';
import 'routing/router.dart';
import 'ui/intro/widgets/hylite_intro.dart';
import 'ui/outbox/view_models/outbox_viewmodel.dart';
import 'ui/outbox/widgets/offline_banner.dart';
import 'ui/core/themes/theme.dart';
import 'ui/core/ui/brand.dart';
import 'ui/core/ui/tap_outside_unfocus.dart';
import 'ui/meetings/view_models/meeting_alerts_viewmodel.dart';
import 'ui/meetings/widgets/meeting_alerts.dart';
import 'routing/open_link.dart';
import 'ui/notifications/view_models/in_app_notices_viewmodel.dart';
import 'ui/notifications/widgets/in_app_notice_bubble.dart';
import 'ui/update/view_models/update_gate_viewmodel.dart';
import 'ui/update/widgets/update_gate.dart';
import 'domain/models/meta_flags.dart';
import 'data/repositories/meta_flags/meta_flags_repository.dart';

/// Run with `--dart-define=USE_EMULATORS=true` to use local Firebase emulators.
const _useEmulators = bool.fromEnvironment('USE_EMULATORS');

/// Run with `--dart-define=FIRESTORE_MEMORY_CACHE=true` to keep Firestore's
/// cache in memory. On desktop only one process can open the on-disk cache
/// (a second copy of the app crashes), so use this for the second copy when
/// testing two accounts on one computer.
const _memoryCache = bool.fromEnvironment('FIRESTORE_MEMORY_CACHE');

/// Keeps phones in portrait, like most social apps: a phone on its side is
/// wide enough for the tablet layout but too short for it. iPhones are
/// locked in Info.plist; this covers Android phones. Tablets still rotate.
Future<void> _lockPhonesToPortrait() async {
  if (defaultTargetPlatform != TargetPlatform.android) return;
  final view = WidgetsBinding.instance.platformDispatcher.implicitView;
  if (view == null) return;
  final size = view.physicalSize / view.devicePixelRatio;
  // Android's own phone/tablet line.
  if (size.shortestSide >= 600) return;
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Wake the API first thing (Cloud Run cold starts take seconds) and again
  // after a long stay in the background. Never waited for, never fails.
  ApiWarmUp.fromEnvironment()
    ..warm()
    ..observe();
  await _lockPhonesToPortrait();
  // Plays uploaded team videos.
  MediaKit.ensureInitialized();
  Logger.root.level = kDebugMode ? Level.ALL : Level.WARNING;
  Logger.root.onRecord.listen(
    (r) => debugPrint('${r.level.name} ${r.loggerName}: ${r.message}'),
  );

  DefaultFirebaseOptions.ensureConfigured();
  // A dev app on prod data (or the reverse): throws in debug, logs in release.
  AppFlavorGuard.verifyBuild(debug: kDebugMode);
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  // Crash reports (Crashlytics), off in debug builds. Right after Firebase
  // starts so the rest of startup is covered; never blocks the launch.
  await CrashReporting.init(
    FirebaseCrashReporter.new,
    debug: kDebugMode,
    previousFlutterHandler: FlutterError.onError,
    dispatcher: PlatformDispatcher.instance,
  );
  // Before anything talks to Firebase, so every request carries a token.
  await AppCheck.activate();
  // Offline, uploads would otherwise retry for 10 minutes before failing;
  // the offline queue keeps what didn't go out and tries again later.
  FirebaseStorage.instance.setMaxUploadRetryTime(const Duration(minutes: 1));
  if (_memoryCache) {
    FirebaseFirestore.instance.settings = const Settings(
      persistenceEnabled: false,
    );
  }
  if (_useEmulators) {
    final host = defaultTargetPlatform == TargetPlatform.android
        ? '10.0.2.2'
        : 'localhost';
    await FirebaseAuth.instance.useAuthEmulator(host, 9099);
    FirebaseFirestore.instance.useFirestoreEmulator(host, 8080);
    await FirebaseStorage.instance.useStorageEmulator(host, 9199);
  }

  final themeRepository = await ThemeRepositoryPrefs.load(
    SharedPreferencesService(),
  );

  runApp(
    MultiProvider(
      providers: [
        ...firebaseProviders,
        ChangeNotifierProvider<ThemeRepository>.value(value: themeRepository),
      ],
      child: const FrisbeeApp(),
    ),
  );
}

class FrisbeeApp extends StatefulWidget {
  const FrisbeeApp({super.key});

  @override
  State<FrisbeeApp> createState() => _FrisbeeAppState();
}

class _FrisbeeAppState extends State<FrisbeeApp> {
  late final AuthRepository _auth = context.read();
  late final NotificationRepository _notifications = context.read();
  late final GoRouter _router = router(
    _auth,
    context.read(),
    context.read(),
    gate: context.read<AccountGate>(),
  );
  late final MeetingAlertsViewModel _meetingAlerts;

  /// Whether this build is still allowed to run (meta/flags.minBuild, #6).
  /// Started without waiting: the app shows at once and the "Update
  /// required" screen covers it if the flags say so.
  late final UpdateGateViewModel _updateGate = UpdateGateViewModel(
    repository: context.read<MetaFlagsRepository>(),
    platform: switch (defaultTargetPlatform) {
      TargetPlatform.iOS => AppPlatform.ios,
      TargetPlatform.android => AppPlatform.android,
      _ => null,
    },
    build: appBuild,
  );
  late final OutboxViewModel _outbox = OutboxViewModel(outbox: context.read());
  late final InAppNoticesViewModel _notices = InAppNoticesViewModel(
    authRepository: _auth,
    notificationRepository: _notifications,
    currentLocation: () => currentLocationOf(_router),
  );
  final _messengerKey = GlobalKey<ScaffoldMessengerState>();
  StreamSubscription<String>? _opened;
  String? _syncedUid;
  late final UnregisterRetry _unregisterRetry;
  late final UserCacheGuard _cacheGuard = UserCacheGuard(
    context.read<JsonCache>(),
    clearTiles: MapTileCache.instance.clear,
  );

  /// A tapped notification waiting for sign-in to finish.
  String? _pendingRoute;

  @override
  void initState() {
    super.initState();
    _auth.addListener(_onAuth);
    unawaited(_updateGate.start());
    _unregisterRetry = UnregisterRetry(
      auth: _auth,
      notifications: _notifications,
      connectivity: context.read(),
    );
    _meetingAlerts = MeetingAlertsViewModel(
      authRepository: _auth,
      notificationRepository: _notifications,
      presence: context.read(),
    );
    _opened = _notifications.openedRoutes.listen((route) {
      _pendingRoute = route;
      _openPending();
    });
    _onAuth();
  }

  /// Registers this device for push whenever someone signs in.
  void _onAuth() {
    final uid = _auth.currentUser?.uid;
    if (uid != null && uid != _syncedUid) {
      unawaited(_notifications.syncDevice(uid));
    }
    // Whatever was kept on the device for a user goes when they sign out,
    // delete their account or another account signs in, including one left
    // by an earlier launch (checked on the first resolved sign-in state).
    _cacheGuard.onAuth(ready: _auth.isReady, uid: uid);
    _syncedUid = uid;
    _openPending();
  }

  void _openPending() {
    final route = _pendingRoute;
    if (route == null || !_auth.isReady || !_auth.isAuthenticated) return;
    _pendingRoute = null;
    // After the redirect away from the splash page has settled.
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => _router.openFromOutside(route),
    );
  }

  @override
  void dispose() {
    _auth.removeListener(_onAuth);
    _opened?.cancel();
    _unregisterRetry.dispose();
    _meetingAlerts.dispose();
    _updateGate.dispose();
    _notices.dispose();
    _outbox.dispose();
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
    title: appName,
    debugShowCheckedModeBanner: false,
    theme: AppTheme.light,
    darkTheme: AppTheme.dark,
    themeMode: context.watch<ThemeRepository>().themeMode,
    routerConfig: _router,
    scaffoldMessengerKey: _messengerKey,
    builder: (_, child) => HyliteIntroGate(
      // The brand intro covers the app on every cold start; the app itself
      // starts underneath, as before.
      ready: _auth,
      isReady: () => _auth.isReady,
      child: UpdateGate(
        viewModel: _updateGate,
        child: TapOutsideUnfocus(
          child: MeetingAlerts(
            viewModel: _meetingAlerts,
            router: _router,
            messengerKey: _messengerKey,
            child: InAppNoticeBubble(
              viewModel: _notices,
              onOpen: _router.openFromOutside,
              child: OfflineBanner(
                viewModel: _outbox,
                messengerKey: _messengerKey,
                navigatorContext: () =>
                    _router.routerDelegate.navigatorKey.currentContext,
                child: child ?? const SizedBox.shrink(),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
