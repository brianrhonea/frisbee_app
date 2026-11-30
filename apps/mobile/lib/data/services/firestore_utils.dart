import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:logging/logging.dart';

/// Counts the document reads Firestore bills listeners for, by query
/// label, and in debug builds logs the totals every minute. Reads served
/// from the local cache aren't billed and aren't counted.
abstract final class FirestoreReads {
  static final _log = Logger('FirestoreReads');
  static final _counts = <String, int>{};
  static Timer? _timer;

  /// Reads so far per label.
  static Map<String, int> get counts => Map.unmodifiable(_counts);

  static int get total => _counts.values.fold(0, (a, b) => a + b);

  static void add(String label, int reads) {
    if (reads <= 0) return;
    _counts.update(label, (n) => n + reads, ifAbsent: () => reads);
    if (kDebugMode) {
      _timer ??= Timer.periodic(const Duration(minutes: 1), (_) => _report());
    }
  }

  static void _report() {
    final top = _counts.entries.toList()..sort((a, b) => b.value - a.value);
    _log.info(
      'Firestore reads: $total total; '
      '${top.take(12).map((e) => '${e.key}=${e.value}').join(', ')}',
    );
  }

  static void reset() => _counts.clear();
}

/// [query]'s snapshots, counting the documents each server snapshot is
/// billed for under [label]: every document the first time, then each
/// changed one.
Stream<QuerySnapshot<Map<String, dynamic>>> countedSnapshots(
  Query<Map<String, dynamic>> query,
  String label,
) => query.snapshots().map((s) {
  // An empty result still costs one read.
  if (!s.metadata.isFromCache) {
    FirestoreReads.add(label, s.docChanges.isEmpty ? 1 : s.docChanges.length);
  }
  return s;
});

/// [ref]'s snapshots, counting one read per server snapshot under [label].
Stream<DocumentSnapshot<Map<String, dynamic>>> countedDocSnapshots(
  DocumentReference<Map<String, dynamic>> ref,
  String label,
) => ref.snapshots().map((s) {
  if (!s.metadata.isFromCache) FirestoreReads.add(label, 1);
  return s;
});

/// Converts Firestore-specific values (e.g. [Timestamp]) into plain Dart
/// types so domain models never depend on Firebase.
Map<String, dynamic> plainData(Map<String, dynamic>? data) =>
    (data ?? const {}).map((k, v) => MapEntry(k, _plain(v)));

Object? _plain(Object? value) => switch (value) {
  Timestamp t => t.toDate(),
  Map m => m.map((k, v) => MapEntry('$k', _plain(v))),
  List l => l.map(_plain).toList(),
  _ => value,
};

/// Deletes [refs] in batches (a batch holds at most 500 writes).
Future<void> deleteDocs(
  FirebaseFirestore db,
  Iterable<DocumentReference<Object?>> refs,
) async {
  final all = refs.toList();
  for (var i = 0; i < all.length; i += 450) {
    final batch = db.batch();
    for (final r in all.skip(i).take(450)) {
      batch.delete(r);
    }
    await batch.commit();
  }
}

/// Emits [combine] of the latest value of each stream once both have one.
Stream<T> combineLatest<A, B, T>(
  Stream<A> a,
  Stream<B> b,
  T Function(A, B) combine,
) {
  late final StreamController<T> controller;
  StreamSubscription<A>? subA;
  StreamSubscription<B>? subB;
  late A lastA;
  late B lastB;
  var hasA = false;
  var hasB = false;
  void emit() {
    if (hasA && hasB) controller.add(combine(lastA, lastB));
  }

  controller = StreamController<T>(
    onListen: () {
      subA = a.listen((v) {
        lastA = v;
        hasA = true;
        emit();
      }, onError: controller.addError);
      subB = b.listen((v) {
        lastB = v;
        hasB = true;
        emit();
      }, onError: controller.addError);
    },
    onCancel: () => Future.wait([
      if (subA != null) subA!.cancel(),
      if (subB != null) subB!.cancel(),
    ]),
  );
  return controller.stream;
}

/// Thrown when firestore.rules turned a write down because Cloud Functions
/// muted the user for flooding (functions/src/api).
class RateLimitedException implements Exception {
  const RateLimitedException(this.until);

  final DateTime until;

  @override
  String toString() {
    final minutes = until.difference(DateTime.now()).inMinutes + 1;
    return "You're going too fast. Try again in "
        '${minutes <= 1 ? 'a minute' : '$minutes minutes'}.';
  }
}

/// Runs the write in [body]; when the rules deny it because [uid] is muted
/// (`limits/{uid}.mutedUntil`), throws [RateLimitedException] instead of a
/// bare permission error.
Future<T> muteAware<T>(
  FirebaseFirestore db,
  String uid,
  Future<T> Function() body,
) async {
  try {
    return await body();
  } on FirebaseException catch (e) {
    if (e.code != 'permission-denied') rethrow;
    DateTime? until;
    try {
      final limits = await db.doc('limits/$uid').get();
      final t = limits.data()?['mutedUntil'];
      if (t is Timestamp) until = t.toDate();
    } on Exception {
      // Can't tell; report the original denial.
    }
    if (until != null && until.isAfter(DateTime.now())) {
      throw RateLimitedException(until);
    }
    rethrow;
  }
}

/// One page of [query] after the document ([afterId], whose [field] is
/// [afterValue]) in `orderBy(field, descending)` order: a cursor read that
/// bills only the page, unlike re-listening with a bigger limit. The
/// document id breaks ties between equal values.
Future<List<QueryDocumentSnapshot<Map<String, dynamic>>>> pageAfter(
  Query<Map<String, dynamic>> query, {
  required String field,
  required Object? afterValue,
  required String afterId,
  required int limit,
  bool descending = true,
  String? label,
}) async {
  final snap = await query
      .orderBy(field, descending: descending)
      .orderBy(FieldPath.documentId, descending: descending)
      .startAfter([
        if (afterValue is DateTime)
          Timestamp.fromDate(afterValue)
        else
          afterValue,
        afterId,
      ])
      .limit(limit)
      .get();
  if (label != null && !snap.metadata.isFromCache) {
    FirestoreReads.add(label, snap.docs.length);
  }
  return snap.docs;
}

/// Whether [ref] exists on the server (not just in the local cache): the
/// offline queue's check that an earlier try already went through.
Future<bool> existsOnServer(
  DocumentReference<Map<String, dynamic>> ref,
) async => (await ref.get(const GetOptions(source: Source.server))).exists;

/// Creates [ref] with [data], where [ref]'s id was chosen by the client for
/// this one user action. If the same create already landed (the response was
/// lost, or the user tapped twice), the rules refuse the second write as an
/// update; when the stored document is the caller's own ([ownerField] is
/// [uid]) that is a replay and counts as done, changing nothing.
Future<void> createOnce(
  DocumentReference<Map<String, dynamic>> ref,
  Map<String, dynamic> data, {
  required String ownerField,
  required String uid,
}) async {
  try {
    await ref.set(data);
  } on FirebaseException catch (e) {
    if (e.code != 'permission-denied') rethrow;
    final DocumentSnapshot<Map<String, dynamic>> snap;
    try {
      snap = await ref.get();
    } catch (_) {
      // ignore: use_rethrow_when_possible
      throw e;
    }
    if (!snap.exists || snap.data()?[ownerField] != uid) rethrow;
  }
}
