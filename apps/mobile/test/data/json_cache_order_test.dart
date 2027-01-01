// A write that arrives late can't put a signed-out user's data back.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/json_cache.dart';

void main() {
  late Directory dir;
  late JsonCache cache;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('json_cache_order_test');
    cache = JsonCache(root: () async => dir);
  });
  tearDown(() => dir.deleteSync(recursive: true));

  Future<Object?> onDisk(String uid) => cache.read('home', uid: uid);

  test('a write not yet landed is cleared with the rest', () async {
    for (var i = 0; i < 20; i++) {
      await cache.clearUsers(except: 'A');
      final write = cache.write('home', [i], uid: 'A');
      final clear = cache.clearUsers();
      await Future.wait([write, clear]);
      expect(await onDisk('A'), isNull, reason: 'try $i');
    }
  });

  test('a write asked for after sign-out is dropped', () async {
    await cache.clearUsers();
    await cache.write('home', [1], uid: 'A');
    await cache.write('events', [2]);
    expect(await onDisk('A'), isNull);
    expect(await cache.read('events'), [2], reason: 'public lists stay');
    expect(
      dir.listSync(recursive: true).where((f) => f.path.contains('users')),
      isEmpty,
    );
  });

  test('only the signed-in account is written for', () async {
    await cache.clearUsers(except: 'B');
    await cache.write('home', [1], uid: 'A');
    await cache.write('home', [2], uid: 'B');
    expect(await onDisk('A'), isNull);
    expect(await onDisk('B'), [2]);
    // A signs in again: theirs are kept once more.
    await cache.clearUsers(except: 'A');
    await cache.write('home', [3], uid: 'A');
    expect(await onDisk('A'), [3]);
  });

  test('a second cache on the same folder keeps the same order', () async {
    final second = JsonCache(root: () async => dir, shareWith: cache);
    await cache.clearUsers(except: 'A');
    final write = second.write('choice', [1], uid: 'A');
    final clear = cache.clearUsers();
    await Future.wait([write, clear]);
    await second.write('choice', [2], uid: 'A');
    expect(await second.read('choice', uid: 'A'), isNull);
  });
}
