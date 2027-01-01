import 'dart:convert';
import 'dart:io';

import 'package:logging/logging.dart';
import 'package:path_provider/path_provider.dart';

final _log = Logger('JsonCache');

/// The last good answer of a read, kept on the device so a screen can show
/// it at once on the next open while the app asks the server again
/// (stale-while-revalidate).
///
/// Layout, under the app's support folder: `cache/public/<key>.json` for
/// lists anyone may see, `cache/users/<uid>/<key>.json` for anything
/// belonging to one signed-in user. A user's entries are only ever read with
/// that user's uid, and [clearUsers] removes every one of them (sign-out,
/// account deletion, a different account signing in).
///
/// Every entry is `{"v": 1, "savedAt": <ISO time>, "data": ...}`. An entry
/// older than [maxAge], from the future, of another format or unreadable is
/// deleted and read as a miss. The cache never throws: a failed read is a
/// miss and a failed write is dropped.
///
/// Writes and clears run one at a time, in the order asked for, and a write
/// for an account that [clearUsers] has since signed out is dropped, so a
/// late one can't put its data back. Caches on the same folder must share
/// that order (`shareWith`).
///
/// Never put chat or direct messages here.
class JsonCache {
  JsonCache({
    Future<Directory> Function()? root,
    DateTime Function()? now,
    this.maxAge = const Duration(days: 7),
    JsonCache? shareWith,
  }) : _root = root ?? getApplicationSupportDirectory,
       _now = now ?? DateTime.now,
       _order = shareWith?._order ?? _Order();

  final Future<Directory> Function() _root;
  final DateTime Function() _now;

  /// Entries older than this are ignored.
  final Duration maxAge;

  final _Order _order;

  static const _format = 1;
  static final _safe = RegExp(r'^[A-Za-z0-9_.-]{1,128}$');

  Future<Directory> _base() async => Directory('${(await _root()).path}/cache');

  /// Null when [key] or [uid] could point outside the cache folder.
  Future<File?> _file(String key, String? uid) async {
    if (!_safe.hasMatch(key) || key.contains('..')) return null;
    if (uid != null && (!_safe.hasMatch(uid) || uid.contains('..'))) {
      return null;
    }
    final base = (await _base()).path;
    final dir = uid == null ? '$base/public' : '$base/users/$uid';
    return File('$dir/$key.json');
  }

  /// The decoded JSON saved under [key] (for [uid], or the public one when
  /// null), or null when there is none or it can't be trusted.
  Future<Object?> read(String key, {String? uid}) async {
    File? file;
    try {
      file = await _file(key, uid);
      if (file == null || !await file.exists()) return null;
      final entry = jsonDecode(await file.readAsString());
      final at = entry is Map && entry['v'] == _format
          ? DateTime.tryParse('${entry['savedAt']}')
          : null;
      final now = _now();
      if (entry is! Map ||
          at == null ||
          !entry.containsKey('data') ||
          now.difference(at) > maxAge ||
          at.isAfter(now.add(const Duration(days: 1)))) {
        await _delete(file);
        return null;
      }
      return entry['data'];
    } on Object catch (e) {
      _log.fine('Cache read of $key failed', e);
      if (file != null) await _delete(file);
      return null;
    }
  }

  /// Saves [data] (JSON-encodable) under [key]; replaces the entry in one
  /// step so a crash keeps the old one.
  Future<void> write(String key, Object? data, {String? uid}) =>
      _order.run(() => _write(key, data, uid));

  Future<void> _write(String key, Object? data, String? uid) async {
    try {
      final file = await _file(key, uid);
      if (file == null || (uid != null && !_order.mayKeep(uid))) return;
      await file.parent.create(recursive: true);
      final tmp = File('${file.path}.tmp');
      await tmp.writeAsString(
        jsonEncode({
          'v': _format,
          'savedAt': _now().toUtc().toIso8601String(),
          'data': data,
        }),
      );
      // Looked at here, as late as can be: the account may have changed
      // while this was waiting or writing.
      if (uid != null && !_order.mayKeep(uid)) {
        await _delete(tmp);
        return;
      }
      await tmp.rename(file.path);
    } on Object catch (e) {
      _log.fine('Cache write of $key failed', e);
    }
  }

  /// Removes everything saved for any user (not the public lists), except
  /// the folder of [except] (the signed-in user) when given. From this call
  /// on, only [except]'s writes are kept.
  Future<void> clearUsers({String? except}) {
    _order.signedIn(except);
    return _order.run(() => _clearUsers(except));
  }

  Future<void> _clearUsers(String? except) async {
    try {
      final dir = Directory('${(await _base()).path}/users');
      if (!await dir.exists()) return;
      if (except == null) {
        await dir.delete(recursive: true);
        return;
      }
      await for (final entry in dir.list(followLinks: false)) {
        final name = entry.uri.pathSegments.lastWhere(
          (s) => s.isNotEmpty,
          orElse: () => '',
        );
        if (name == except) continue;
        await entry.delete(recursive: true);
      }
    } on Object catch (e) {
      _log.warning('Clearing user caches failed', e);
    }
  }

  /// Removes everything, public lists included.
  Future<void> clearAll() => _order.run(_clearAll);

  Future<void> _clearAll() async {
    try {
      final dir = await _base();
      if (await dir.exists()) await dir.delete(recursive: true);
    } on Object catch (e) {
      _log.warning('Clearing the cache failed', e);
    }
  }

  Future<void> _delete(File file) async {
    try {
      await file.delete();
    } on Object {
      // Already gone.
    }
  }
}

/// The queue of writes and clears, and who may be written for.
class _Order {
  Future<void>? _last;
  bool _known = false;
  String? _uid;

  void signedIn(String? uid) {
    _known = true;
    _uid = uid;
  }

  /// Anyone until the first [signedIn]; then only that account.
  bool mayKeep(String uid) => !_known || uid == _uid;

  /// [task] once everything asked for before it has finished.
  Future<void> run(Future<void> Function() task) {
    final before = _last;
    return _last = before == null ? task() : before.then((_) => task());
  }
}
