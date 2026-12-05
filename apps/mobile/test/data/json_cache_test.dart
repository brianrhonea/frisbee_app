import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/json_cache.dart';

void main() {
  late Directory dir;
  var clock = DateTime.utc(2026, 12, 4, 12);
  late JsonCache cache;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('json_cache_test');
    clock = DateTime.utc(2026, 12, 4, 12);
    cache = JsonCache(root: () async => dir, now: () => clock);
  });
  tearDown(() => dir.deleteSync(recursive: true));

  File publicFile(String key) => File('${dir.path}/cache/public/$key.json');

  test('a miss is null; a write reads back', () async {
    expect(await cache.read('events'), isNull);
    await cache.write('events', [
      {'id': 'a'},
    ]);
    expect(await cache.read('events'), [
      {'id': 'a'},
    ]);
  });

  test('a newer write replaces the old one', () async {
    await cache.write('k', {'v': 1});
    await cache.write('k', {'v': 2});
    expect(await cache.read('k'), {'v': 2});
  });

  test('an entry older than 7 days is a miss and is deleted', () async {
    await cache.write('k', [1]);
    clock = clock.add(const Duration(days: 6, hours: 23));
    expect(await cache.read('k'), [1]);
    clock = clock.add(const Duration(hours: 2));
    expect(await cache.read('k'), isNull);
    expect(publicFile('k').existsSync(), isFalse);
  });

  test('an entry saved in the future is not trusted', () async {
    await cache.write('k', [1]);
    clock = clock.subtract(const Duration(days: 3));
    expect(await cache.read('k'), isNull);
  });

  test('a corrupt file is discarded', () async {
    publicFile('k')
      ..createSync(recursive: true)
      ..writeAsStringSync('{not json');
    expect(await cache.read('k'), isNull);
    expect(publicFile('k').existsSync(), isFalse);
  });

  test('an old-format or malformed entry is discarded', () async {
    for (final body in [
      jsonEncode({'v': 0, 'savedAt': clock.toIso8601String(), 'data': 1}),
      jsonEncode({'v': 1, 'savedAt': 'yesterday', 'data': 1}),
      jsonEncode({'v': 1, 'savedAt': clock.toIso8601String()}),
      jsonEncode([1, 2]),
    ]) {
      publicFile('k')
        ..createSync(recursive: true)
        ..writeAsStringSync(body);
      expect(await cache.read('k'), isNull, reason: body);
      expect(publicFile('k').existsSync(), isFalse, reason: body);
    }
  });

  test("users are isolated: one never reads another's entry", () async {
    await cache.write('home', ['mine'], uid: 'u1');
    expect(await cache.read('home', uid: 'u1'), ['mine']);
    expect(await cache.read('home', uid: 'u2'), isNull);
    expect(await cache.read('home'), isNull);
    await cache.write('shared', ['all']);
    expect(await cache.read('shared', uid: 'u1'), isNull);
  });

  test('clearUsers removes every user entry and keeps public ones', () async {
    await cache.write('home', [1], uid: 'u1');
    await cache.write('home', [2], uid: 'u2');
    await cache.write('events', [3]);
    await cache.clearUsers();
    expect(await cache.read('home', uid: 'u1'), isNull);
    expect(await cache.read('home', uid: 'u2'), isNull);
    expect(await cache.read('events'), [3]);
    await cache.clearAll();
    expect(await cache.read('events'), isNull);
  });

  test(
    'clearUsers(except:) keeps only that user and the public lists',
    () async {
      await cache.write('home', [1], uid: 'u1');
      await cache.write('home', [2], uid: 'u2');
      await cache.write('events', [3]);
      await cache.clearUsers(except: 'u1');
      expect(await cache.read('home', uid: 'u1'), [1]);
      expect(await cache.read('home', uid: 'u2'), isNull);
      expect(await cache.read('events'), [3]);
      await cache.clearUsers(except: 'nobody');
      expect(await cache.read('home', uid: 'u1'), isNull);
      // No users folder at all is fine.
      await cache.clearUsers(except: 'u1');
    },
  );

  test('keys and uids that could leave the folder are refused', () async {
    await cache.write('../evil', [1]);
    await cache.write('k', [1], uid: '../x');
    expect(await cache.read('../evil'), isNull);
    expect(await cache.read('k', uid: '../x'), isNull);
    expect(File('${dir.path}/evil.json').existsSync(), isFalse);
  });

  test('a folder that cannot be written never throws', () async {
    final blocked = JsonCache(
      root: () async => Directory('${dir.path}/nope/\u0000bad'),
    );
    await blocked.write('k', [1]);
    expect(await blocked.read('k'), isNull);
    await blocked.clearUsers();
  });
}
