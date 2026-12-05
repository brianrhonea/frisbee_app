import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/config/app_flavor.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/settings/widgets/version_label.dart';
import 'package:logging/logging.dart';

void main() {
  group('mismatch', () {
    test('agreeing flavor and environment is fine', () {
      expect(AppFlavorGuard.mismatch(flavor: 'dev', env: 'dev'), isNull);
      expect(AppFlavorGuard.mismatch(flavor: 'prod', env: 'prod'), isNull);
    });

    test('a build without a native flavor has nothing to compare', () {
      expect(AppFlavorGuard.mismatch(flavor: null, env: 'dev'), isNull);
      expect(AppFlavorGuard.mismatch(flavor: '', env: 'prod'), isNull);
    });

    test('a dev app on prod data, and a prod app on dev data, are caught', () {
      expect(AppFlavorGuard.mismatch(flavor: 'dev', env: 'prod'), isNotNull);
      expect(AppFlavorGuard.mismatch(flavor: 'prod', env: 'dev'), isNotNull);
      expect(AppFlavorGuard.mismatch(flavor: 'prod', env: ''), isNotNull);
    });
  });

  group('check', () {
    test('throws in a debug build on a mismatch', () {
      expect(
        () => AppFlavorGuard.check(flavor: 'dev', env: 'prod', debug: true),
        throwsA(isA<StateError>()),
      );
    });

    test('only logs severe in a release build, never throws', () {
      final records = <LogRecord>[];
      Logger.root.level = Level.ALL;
      final sub = Logger.root.onRecord.listen(records.add);
      addTearDown(sub.cancel);
      AppFlavorGuard.check(flavor: 'prod', env: 'dev', debug: false);
      expect(records.where((r) => r.level == Level.SEVERE), hasLength(1));
      expect(records.single.message, contains('does not match'));
    });

    test('is silent when they agree', () {
      final records = <LogRecord>[];
      Logger.root.level = Level.ALL;
      final sub = Logger.root.onRecord.listen(records.add);
      addTearDown(sub.cancel);
      AppFlavorGuard.check(flavor: 'dev', env: 'dev', debug: false);
      AppFlavorGuard.check(flavor: 'prod', env: 'prod', debug: true);
      expect(records, isEmpty);
    });
  });

  group('isDevBuild', () {
    test('follows the flavor first', () {
      expect(AppFlavorGuard.isDevBuild(flavor: 'dev', env: 'prod'), isTrue);
      expect(AppFlavorGuard.isDevBuild(flavor: 'prod', env: 'dev'), isFalse);
    });

    test('without a flavor, anything but prod is dev', () {
      expect(AppFlavorGuard.isDevBuild(flavor: null, env: 'dev'), isTrue);
      expect(AppFlavorGuard.isDevBuild(flavor: null, env: ''), isTrue);
      expect(AppFlavorGuard.isDevBuild(flavor: null, env: 'prod'), isFalse);
    });
  });

  test('under flutter test the build check passes', () {
    expect(() => AppFlavorGuard.verifyBuild(debug: true), returnsNormally);
  });

  group('VersionLabel DEV marker', () {
    Future<void> pump(WidgetTester t, {required bool dev}) => t.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(body: VersionLabel(debug: false, devBuild: dev)),
      ),
    );

    testWidgets('a dev build says DEV', (t) async {
      await pump(t, dev: true);
      expect(find.textContaining('DEV'), findsOneWidget);
    });

    testWidgets('a prod build shows the plain version line', (t) async {
      await pump(t, dev: false);
      expect(find.textContaining('DEV'), findsNothing);
      expect(find.textContaining(' v'), findsOneWidget);
    });
  });
}
