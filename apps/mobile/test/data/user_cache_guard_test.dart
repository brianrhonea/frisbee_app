import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/json_cache.dart';
import 'package:frisbee_app/data/services/user_cache_guard.dart';

void main() {
  late Directory dir;
  late JsonCache cache;

  setUp(() async {
    dir = Directory.systemTemp.createTempSync('user_cache_guard_test');
    cache = JsonCache(root: () async => dir);
    await cache.write('home', ['a'], uid: 'A');
    await cache.write('home', ['b'], uid: 'B');
    await cache.write('events', ['pub']);
  });
  tearDown(() => dir.deleteSync(recursive: true));

  Future<void> settle() =>
      Future<void>.delayed(const Duration(milliseconds: 50));

  test('launch with B signed in removes A and keeps B and public', () async {
    UserCacheGuard(cache).onAuth(ready: true, uid: 'B');
    await settle();
    expect(await cache.read('home', uid: 'A'), isNull);
    expect(await cache.read('home', uid: 'B'), ['b']);
    expect(await cache.read('events'), ['pub']);
  });

  test('launch with A signed in keeps A', () async {
    UserCacheGuard(cache).onAuth(ready: true, uid: 'A');
    await settle();
    expect(await cache.read('home', uid: 'A'), ['a']);
    expect(await cache.read('home', uid: 'B'), isNull);
  });

  test('launch signed out removes every user', () async {
    UserCacheGuard(cache).onAuth(ready: true, uid: null);
    await settle();
    expect(await cache.read('home', uid: 'A'), isNull);
    expect(await cache.read('home', uid: 'B'), isNull);
    expect(await cache.read('events'), ['pub']);
  });

  test('nothing is cleared before auth is ready', () async {
    UserCacheGuard(cache).onAuth(ready: false, uid: null);
    await settle();
    expect(await cache.read('home', uid: 'A'), ['a']);
    expect(await cache.read('home', uid: 'B'), ['b']);
  });

  test('map tiles go when the account changes, not at every start', () async {
    var cleared = 0;
    UserCacheGuard guard() =>
        UserCacheGuard(cache, clearTiles: () async => cleared++);
    guard()
      ..onAuth(ready: false, uid: null)
      ..onAuth(ready: true, uid: 'A')
      ..onAuth(ready: true, uid: 'A');
    expect(cleared, 0, reason: 'still the same person at this start');

    final g = guard()..onAuth(ready: true, uid: 'A');
    g.onAuth(ready: true, uid: null);
    expect(cleared, 1);
    g.onAuth(ready: true, uid: 'B');
    g.onAuth(ready: true, uid: 'A');
    expect(cleared, 3);

    // Signed out at a start: whatever an earlier launch left.
    guard().onAuth(ready: true, uid: null);
    expect(cleared, 4);
    await settle();
  });

  test('a later change of account clears the previous one', () async {
    final guard = UserCacheGuard(cache)..onAuth(ready: true, uid: 'A');
    await settle();
    await cache.write('home', ['a2'], uid: 'A');
    guard.onAuth(ready: true, uid: 'A'); // same state: no clear
    await settle();
    expect(await cache.read('home', uid: 'A'), ['a2']);
    guard.onAuth(ready: true, uid: 'B');
    await settle();
    expect(await cache.read('home', uid: 'A'), isNull);
    guard.onAuth(ready: true, uid: null); // sign-out
    await settle();
    expect(await cache.read('home', uid: 'B'), isNull);
  });
}
