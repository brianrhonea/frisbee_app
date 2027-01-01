import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/outbox.dart';
import '../../../utils/result.dart';
import '../../services/api_client.dart';
import '../../services/connectivity_service.dart';
import '../../services/outbox_store.dart';
import '../../services/upload_client.dart';
import '../auth/auth_repository.dart';

/// How one kind of queued item goes out, registered by the repository that
/// makes it (so the item is written exactly as a direct send writes it).
class OutboxHandler {
  const OutboxHandler({required this.send, required this.sent});

  /// Sends [job] as [author], with its attachments, under the job's id.
  final Future<Result<void>> Function(
    OutboxJob job,
    List<NewAttachment> files,
    AppUser author,
  )
  send;

  /// Whether it's already on the server (an earlier try went through).
  final Future<bool> Function(OutboxJob job) sent;
}

/// How [error] is treated by the queue.
OutboxFailure outboxFailureFor(Object error) => switch (error) {
  ApiException(:final code) => outboxFailureOf(code),
  FirebaseException(:final code) => outboxFailureOf(code),
  TimeoutException() ||
  SocketException() ||
  http.ClientException() => OutboxFailure.network,
  _ => OutboxFailure.permanent,
};

String _messageOf(Object e) => switch (e) {
  ApiException(:final message) => message,
  FirebaseException(:final message) => message ?? "Couldn't be sent.",
  _ => "Couldn't be sent.",
};

/// The offline queue: messages, team chat, posts, team posts and comments
/// sent without a connection wait here (on the device, [OutboxStore]) and
/// go out by themselves, in order, once Stall 10 can be reached again.
/// Each keeps the id it was given when the user sent it, so nothing is
/// posted twice. Only items queued by the signed-in user are shown or
/// sent.
class OutboxRepository extends ChangeNotifier implements UploadLedger {
  OutboxRepository({
    required OutboxStore store,
    required ConnectivityService connectivity,
    required AuthRepository auth,
    DateTime Function()? now,
  }) : _store = store,
       _connectivity = connectivity,
       _auth = auth,
       _now = now ?? DateTime.now {
    _connectivity.addListener(_onConnectivity);
    _auth.addListener(_onAuth);
    // Deleting the account takes its queue with it. A lost session doesn't:
    // that only changes who is signed in ([_onAuth]).
    _auth.addAccountDeletedListener(discardFor);
    _loaded = _load();
  }

  final OutboxStore _store;
  final ConnectivityService _connectivity;
  final AuthRepository _auth;
  final DateTime Function() _now;
  final _handlers = <OutboxKind, OutboxHandler>{};
  final _queued = StreamController<OutboxJob>.broadcast();

  /// Uploads made for an item that isn't queued (yet): its first try is
  /// still going. They move onto the job if it's queued.
  final _ready = <String, Map<int, ReadyUpload>>{};
  late final Future<void> _loaded;
  List<OutboxJob> _jobs = [];

  // What [post] keeps beside the jobs, in memory only.

  /// Going out for the first time (or retried) with nothing wrong so far:
  /// not "waiting", so no banner or notice mentions it.
  final _fresh = <String>{};

  /// Posted and never tried: it can't be on the server, so don't look.
  final _untried = <String>{};

  /// Jobs not (yet) on the device: still being saved, or it couldn't be.
  final _unsaved = <String>{};

  /// Each posted job's save, finished before it's first sent.
  final _saving = <String, Future<void>>{};

  /// Attachment bytes by job id, until its message is on screen.
  final _memory = <String, List<NewAttachment>>{};

  /// Messages the server accepted that their thread hasn't seen arrive
  /// yet (see [landed]).
  final _delivered = <String, OutboxJob>{};

  /// When each of [_delivered] was accepted.
  final _acceptedAt = <String, DateTime>{};

  /// Seen in their thread while still going out.
  final _echoed = <String>{};

  /// Being sent by [submit] and not saved yet: only if it can't get through.
  final _direct = <String, OutboxJob>{};

  /// Accounts signing out: nothing of theirs starts meanwhile.
  final _held = <String>{};

  /// Items deleted by [discardFor]: never saved or sent again.
  final _dropped = <String>{};

  /// How many times each account's queue has been deleted, so a send that
  /// started before a deletion doesn't queue itself after it.
  final _discards = <String, int>{};

  /// The save in progress: saves go one after another.
  Future<void>? _lastSave;

  /// What's going out now: lane → its item. A thread is a lane of its
  /// own; everything else shares one (see [_laneOf]).
  final _busy = <String, String>{};
  final _runs = <String, Future<void>>{};

  /// Done when nothing is going out or can start.
  Completer<void>? _idle;

  /// A send couldn't reach the server: nothing new starts until the
  /// connection is found again.
  bool _stalled = false;
  bool _isLoaded = false;
  bool _disposed = false;
  Timer? _timer;
  bool _wasOnline = true;
  int _seenRecoveries = 0;

  /// Done once the saved queue is read.
  Future<void> get loaded => _loaded;

  String get _uid => _auth.currentUser?.uid ?? '';

  bool get online => _connectivity.online;

  /// Whether the device has a network (when offline, tells "no network"
  /// from "Stall 10 can't be reached").
  bool get hasNetwork => _connectivity.hasNetwork;

  /// The signed-in user's queued items, oldest first.
  List<OutboxJob> get jobs => [
    for (final j in _jobs)
      if (j.uid == _uid) j,
  ]..sort((a, b) => a.createdAt.compareTo(b.createdAt));

  /// Items still to go out. One [post]ed a moment ago and on its way isn't
  /// counted: nothing's wrong with it.
  int get waitingCount => jobs
      .where(
        (j) =>
            j.state != OutboxState.failed &&
            !_echoed.contains(j.id) &&
            !(online && _fresh.contains(j.id)),
      )
      .length;

  /// Everything of the signed-in user's that hasn't gone out, waiting,
  /// sending or failed: what signing out deletes.
  List<OutboxJob> get unsent {
    final queued = jobs;
    return [
      for (final j in queued)
        if (!_echoed.contains(j.id)) j,
      for (final j in _direct.values)
        if (j.uid == _uid && !queued.any((q) => q.id == j.id)) j,
    ];
  }

  /// Items the server turned down.
  int get failedCount =>
      jobs.where((j) => j.state == OutboxState.failed).length;

  /// The user's queued items of [kind] for [target], oldest first.
  List<OutboxJob> jobsFor(OutboxKind kind, String target) => [
    for (final j in jobs)
      if (j.kind == kind && j.target == target) j,
  ];

  /// What a thread shows besides the server's messages: everything queued
  /// for [target], and what was accepted but hasn't arrived yet. Oldest
  /// first.
  List<OutboxJob> threadItems(OutboxKind kind, String target) => [
    for (final j in jobsFor(kind, target))
      if (!_echoed.contains(j.id)) j,
    for (final j in _delivered.values)
      if (j.uid == _uid && j.kind == kind && j.target == target) j,
  ]..sort((a, b) => a.createdAt.compareTo(b.createdAt));

  /// How long an accepted message may stay out of its thread's list.
  static const deliveredGrace = Duration(seconds: 30);

  /// Threads sending at once, at most.
  static const maxThreadsAtOnce = 4;

  /// Starts [deliveredGrace] again for [target]: its thread has just
  /// loaded, so the list hasn't had its chance yet.
  void restartGrace(OutboxKind kind, String target) {
    for (final j in _delivered.values) {
      if (j.kind == kind && j.target == target) _acceptedAt[j.id] = _now();
    }
  }

  /// For a thread whose server list is loaded: lets go of what has had
  /// [deliveredGrace] to appear in it and still hasn't (removed by
  /// the server's word filter, or deleted since), so it doesn't say
  /// "sending" for good. Returns when to ask again, or null.
  Duration? releaseOverdue(OutboxKind kind, String target) {
    Duration? next;
    final overdue = <String>[];
    for (final j in _delivered.values) {
      if (j.uid != _uid || j.kind != kind || j.target != target) continue;
      // Offline, the list can't have had it yet.
      final left = !online
          ? deliveredGrace
          : deliveredGrace - _now().difference(_acceptedAt[j.id] ?? _now());
      if (left <= Duration.zero) {
        overdue.add(j.id);
      } else if (next == null || left < next) {
        next = left;
      }
    }
    if (overdue.isNotEmpty) {
      overdue.forEach(_forgetDelivered);
      _notify();
    }
    return next;
  }

  void _forgetDelivered(String id) {
    _delivered.remove(id);
    _acceptedAt.remove(id);
    _memory.remove(id);
  }

  /// Whether the server accepted [id] and it hasn't arrived back yet.
  bool isDelivered(String id) => _delivered.containsKey(id);

  /// Whether [id] is on its way right now, rather than waiting.
  bool inFlight(String id) =>
      _delivered.containsKey(id) ||
      (online &&
          (_fresh.contains(id) ||
              _jobs.any((j) => j.id == id && j.state == OutboxState.sending)));

  /// The bytes of attachment [index] of the item [id].
  Uint8List? heldBytes(String id, int index) {
    final held = _memory[id];
    return held != null && index < held.length ? held[index].bytes : null;
  }

  /// As [heldBytes], reading the device's copy if it isn't in memory.
  Future<Uint8List> attachmentBytes(String id, int index) async {
    if (heldBytes(id, index) case final bytes?) return bytes;
    final job = _jobs.where((j) => j.id == id).firstOrNull ?? _delivered[id];
    return _store.readFile(job!.files[index]);
  }

  /// The thread has these from the server: they're done with here. One
  /// still going out is left to finish.
  void landed(Iterable<String> ids) {
    var changed = false;
    for (final id in ids) {
      if (_delivered.containsKey(id)) {
        _forgetDelivered(id);
        changed = true;
        continue;
      }
      final job = _jobs.where((j) => j.id == id).firstOrNull;
      if (job == null || _echoed.contains(id)) continue;
      changed = true;
      if (job.state == OutboxState.sending) {
        _echoed.add(id);
      } else {
        unawaited(_remove(job).then((_) => _saveQuietly()));
      }
    }
    if (changed) _notify();
  }

  /// Each item queued (for a "will send when you're back" notice).
  Stream<OutboxJob> get queued => _queued.stream;

  @override
  Map<int, ReadyUpload> readyFor(String jobId) => Map.of(
    _jobs.where((j) => j.id == jobId).firstOrNull?.uploads ??
        _ready[jobId] ??
        const {},
  );

  @override
  Future<void> markReady(String jobId, int index, ReadyUpload upload) async {
    // Deleted while its files went up: stops before it's posted.
    if (_dropped.contains(jobId)) throw Exception('Deleted before sending.');
    final job = _jobs.where((j) => j.id == jobId).firstOrNull;
    if (job == null) {
      (_ready[jobId] ??= {})[index] = upload;
      return;
    }
    _replace(job.copyWith(uploads: {...job.uploads, index: upload}));
    // Only spares a second upload: not worth failing the send over.
    await _saveQuietly();
  }

  /// Called by the repository that makes [kind].
  void register(OutboxKind kind, OutboxHandler handler) {
    _handlers[kind] = handler;
    unawaited(drain());
  }

  Future<void> _load() async {
    final saved = await _store.load();
    // Deleted last time, but the device couldn't finish removing them.
    var discarded = const <String>{};
    try {
      discarded = await _store.loadDiscarded();
    } catch (_) {}
    _dropped.addAll(discarded);
    _jobs = [
      ..._jobs,
      ...saved.where(
        (s) => !discarded.contains(s.id) && !_jobs.any((j) => j.id == s.id),
      ),
    ];
    _isLoaded = true;
    _notify();
    if (discarded.isNotEmpty) await _erase(discarded);
    unawaited(drain());
  }

  /// Signs the current user out with [signOut] (true once they're out),
  /// then deletes their queue. The person has agreed to lose it.
  ///
  /// The order matters: nothing of theirs starts while signing out, and
  /// nothing is deleted unless it succeeded.
  Future<bool> signOutDiscarding(Future<bool> Function() signOut) async {
    final uid = _uid;
    if (uid.isEmpty) return signOut();
    _held.add(uid);
    try {
      final out = await signOut();
      if (out) await discardFor(uid);
      return out;
    } finally {
      _held.remove(uid);
      unawaited(drain());
    }
  }

  /// Deletes everything [uid] has queued, with its files, including what's
  /// going out now. Other accounts' items aren't touched. Never throws:
  /// what the device can't remove now is noted and removed at next start.
  Future<void> discardFor(String uid) async {
    await _loaded.catchError((Object _) {});
    _discards[uid] = (_discards[uid] ?? 0) + 1;
    final ids = {
      for (final j in _jobs)
        if (j.uid == uid) j.id,
      for (final j in _delivered.values)
        if (j.uid == uid) j.id,
    };
    // Not saved yet, and now it won't be; an upload stops before it posts.
    _dropped.addAll([
      for (final j in _direct.values)
        if (j.uid == uid) j.id,
    ]);
    if (ids.isEmpty) return;
    _dropped.addAll(ids);
    final saving = [for (final id in ids) ?_saving[id]];
    _jobs = _jobs.where((j) => !ids.contains(j.id)).toList();
    for (final id in ids) {
      _fresh.remove(id);
      _untried.remove(id);
      _unsaved.remove(id);
      _saving.remove(id);
      _echoed.remove(id);
      _ready.remove(id);
      _forgetDelivered(id);
    }
    _notify();
    try {
      await _store.saveDiscarded({...await _store.loadDiscarded(), ...ids});
    } catch (_) {}
    // Files still being written are written before they're removed.
    await Future.wait(saving).catchError((Object _) => <void>[]);
    await _erase(ids);
  }

  /// Removes the deleted [ids] from the device, and the note about them
  /// once that's all done.
  Future<void> _erase(Set<String> ids) async {
    var clean = true;
    for (final id in ids) {
      try {
        await _store.deleteFiles(id);
      } catch (_) {
        clean = false;
      }
    }
    try {
      await _save();
    } catch (_) {
      clean = false;
    }
    if (!clean) return;
    try {
      final noted = await _store.loadDiscarded();
      await _store.saveDiscarded(noted.difference(ids));
    } catch (_) {}
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  Future<void> _save() {
    Future<void> write() => _store.save([
      for (final j in _jobs)
        if (!_unsaved.contains(j.id)) j,
    ]);
    final last = _lastSave;
    final next = last == null ? write() : last.then((_) => write());
    _lastSave = next.then((_) {}, onError: (Object _) {});
    return next;
  }

  /// [_save], carrying on if the device can't be written to.
  Future<void> _saveQuietly() => _save().catchError((Object _) {});

  /// Kinds shown as messages in a thread.
  static bool _inThread(OutboxKind kind) =>
      kind == OutboxKind.directMessage || kind == OutboxKind.teamChat;

  static const _tooMuch =
      "You're offline and too much is already waiting to send. "
      'Try again once you have a connection.';

  bool _hasRoom(int bytes) {
    final mine = jobs;
    return mine.length < OutboxLimits.maxItems &&
        mine.fold(0, (n, j) => n + j.bytes) + bytes <= OutboxLimits.maxBytes;
  }

  /// Whether an earlier item for the same place is held up: a new one
  /// waits behind it.
  bool _heldUp(OutboxKind kind, String target, {String? besides}) =>
      jobsFor(kind, target).any(
        (j) =>
            j.id != besides &&
            j.state != OutboxState.failed &&
            !_fresh.contains(j.id),
      );

  /// Takes an item to send in the background and returns at once: it's
  /// listed straight away, saved on the device, then sent by [drain] in
  /// order behind anything already waiting for [target]. A refused one is
  /// kept as failed. An error means it wasn't taken at all.
  Result<void> post({
    required OutboxKind kind,
    required String id,
    required String target,
    required String label,
    required Map<String, Object?> payload,
    List<NewAttachment> files = const [],
  }) {
    final uid = _uid;
    if (uid.isEmpty) return Result.error(Exception('Not signed in'));
    // With a connection it goes out even with no room to keep it.
    final keep = _hasRoom(files.fold(0, (n, f) => n + f.size));
    if (!keep && !online) return Result.error(Exception(_tooMuch));
    // Strictly after the last, so order never depends on the clock.
    var at = _now();
    final last = jobsFor(kind, target).lastOrNull?.createdAt;
    if (last != null && !at.isAfter(last)) {
      at = last.add(const Duration(microseconds: 1));
    }
    final job = OutboxJob(
      id: id,
      uid: uid,
      kind: kind,
      createdAt: at,
      target: target,
      label: label,
      payload: Map<String, Object?>.from(jsonSafe(payload) as Map),
      files: [
        for (final f in files) OutboxFile(name: f.name, path: '', size: f.size),
      ],
    );
    final quiet = online && !_stalled && !_heldUp(kind, target);
    _jobs = [..._jobs, job];
    _unsaved.add(id);
    _untried.add(id);
    if (quiet) _fresh.add(id);
    if (files.isNotEmpty) _memory[id] = List.of(files);
    _saving[id] = _persist(id, files, keep: keep, announce: !quiet);
    _notify();
    unawaited(drain());
    return const Result.ok(null);
  }

  Future<void> _persist(
    String id,
    List<NewAttachment> files, {
    required bool keep,
    required bool announce,
  }) async {
    try {
      await _loaded;
      if (keep) {
        final kept = [
          for (final (i, f) in files.indexed) await _store.putFile(id, i, f),
        ];
        final job = _jobs.where((j) => j.id == id).firstOrNull;
        if (job == null) {
          await _store.deleteFiles(id);
          return;
        }
        _replace(job.copyWith(files: kept));
        _unsaved.remove(id);
        await _save();
      }
    } catch (_) {
      // Not kept on the device: it still goes out from memory.
    }
    if (announce) _announce(id);
  }

  void _announce(String id) {
    final job = _jobs.where((j) => j.id == id).firstOrNull;
    if (job != null && !_queued.isClosed) _queued.add(job);
  }

  void _onConnectivity() {
    final online = _connectivity.online;
    // Back online, or a check found the server fine after a failed send
    // (which queued that item without the app ever going offline).
    final recovered = _connectivity.recoveries != _seenRecoveries;
    _seenRecoveries = _connectivity.recoveries;
    // Back from offline: the lists have yet to catch up.
    if (online && !_wasOnline) {
      for (final id in _delivered.keys) {
        _acceptedAt[id] = _now();
      }
    }
    if (online && (!_wasOnline || recovered)) {
      _stalled = false;
      unawaited(drain());
    }
    _wasOnline = online;
    _notify();
  }

  void _onAuth() {
    _stalled = false;
    _notify();
    unawaited(drain());
  }

  /// Sends now when Stall 10 can be reached, else (or when the send can't
  /// get through) queues it to go out later under the same [id]. Ok means
  /// sent or queued; an error means the server turned it down.
  Future<Result<void>> submit({
    required OutboxKind kind,
    required String id,
    required String target,
    required String label,
    required Map<String, Object?> payload,
    List<NewAttachment> files = const [],
    required Future<Result<void>> Function() sendNow,
  }) async {
    await _loaded;
    final uid = _uid;
    if (uid.isEmpty) return sendNow();
    final discards = _discards[uid] ?? 0;
    _direct[id] = OutboxJob(
      id: id,
      uid: uid,
      kind: kind,
      createdAt: _now(),
      target: target,
      label: label,
      payload: const {},
    );
    try {
      return await _submit(
        discards: discards,
        uid: uid,
        kind: kind,
        id: id,
        target: target,
        label: label,
        payload: payload,
        files: files,
        sendNow: sendNow,
      );
    } finally {
      _direct.remove(id);
      // Queued, the uploads are on the job; otherwise they're done with.
      _ready.remove(id);
    }
  }

  Future<Result<void>> _submit({
    required int discards,
    required String uid,
    required OutboxKind kind,
    required String id,
    required String target,
    required String label,
    required Map<String, Object?> payload,
    required List<NewAttachment> files,
    required Future<Result<void>> Function() sendNow,
  }) async {
    Future<Result<void>> queue(OutboxFailure failure) => _enqueue(
      OutboxJob(
        id: id,
        uid: uid,
        kind: kind,
        createdAt: _now(),
        target: target,
        label: label,
        payload: Map<String, Object?>.from(jsonSafe(payload) as Map),
        uploads: Map.of(_ready[id] ?? const {}),
        // A server error waits before trying again.
        attempts: failure == OutboxFailure.retry ? 1 : 0,
        nextTryAt: failure == OutboxFailure.retry
            ? _now().add(outboxBackoff(0))
            : null,
      ),
      files,
      discards,
    );
    if (!online) return queue(OutboxFailure.network);
    // A message never overtakes an earlier one to the same place.
    if (_inThread(kind) &&
        jobsFor(kind, target).any((j) => j.state != OutboxState.failed)) {
      final kept = await queue(OutboxFailure.network);
      unawaited(drain());
      return kept;
    }
    final Result<void> result;
    try {
      // Offline, a Firestore write waits instead of failing; uploads take
      // longer, so they get longer.
      result = await sendNow().timeout(
        files.isEmpty ? OutboxLimits.sendTimeout : const Duration(minutes: 2),
      );
    } on TimeoutException {
      _connectivity.reportFailure();
      return queue(OutboxFailure.network);
    }
    switch (result) {
      case Ok():
        _connectivity.reportOnline();
        return result;
      case Error(:final error):
        final failure = outboxFailureFor(error);
        switch (failure) {
          case OutboxFailure.network:
            _connectivity.reportFailure();
            return queue(failure);
          case OutboxFailure.retry:
            return queue(failure);
          case OutboxFailure.sent:
            return const Result.ok(null);
          case OutboxFailure.permanent:
            return result;
        }
    }
  }

  Future<Result<void>> _enqueue(
    OutboxJob job,
    List<NewAttachment> files,
    int discards,
  ) async {
    final mine = jobs;
    final bytes = files.fold(0, (n, f) => n + f.size);
    if (mine.length >= OutboxLimits.maxItems ||
        mine.fold(0, (n, j) => n + j.bytes) + bytes > OutboxLimits.maxBytes) {
      return Result.error(Exception(_tooMuch));
    }
    try {
      // Fails here (not after the queue has changed) if it can't be saved.
      jsonEncode(job.toJson());
      final kept = [
        for (final (i, f) in files.indexed) await _store.putFile(job.id, i, f),
      ];
      final queued = OutboxJob(
        id: job.id,
        uid: job.uid,
        kind: job.kind,
        createdAt: job.createdAt,
        target: job.target,
        label: job.label,
        payload: job.payload,
        uploads: job.uploads,
        version: job.version,
        files: kept,
        attempts: job.attempts,
        nextTryAt: job.nextTryAt,
      );
      // Its account's queue was deleted while this one was being sent.
      if ((_discards[job.uid] ?? 0) != discards) {
        await _store.deleteFiles(job.id);
        return Result.error(Exception('Signed out before it was sent.'));
      }
      _jobs = [..._jobs.where((j) => j.id != job.id), queued];
      await _save();
      _notify();
      if (!_queued.isClosed && !_dropped.contains(job.id)) _queued.add(queued);
      _schedule(_now());
      return const Result.ok(null);
    } catch (e) {
      _jobs = _jobs.where((j) => j.id != job.id).toList();
      await _store.deleteFiles(job.id).catchError((Object _) {});
      return Result.error(
        e is Exception ? e : Exception("Couldn't keep it to send later."),
      );
    }
  }

  void _replace(OutboxJob job) {
    _jobs = [
      for (final j in _jobs)
        if (j.id == job.id) job else j,
    ];
  }

  Future<void> _remove(OutboxJob job) async {
    _jobs = _jobs.where((j) => j.id != job.id).toList();
    _fresh.remove(job.id);
    _untried.remove(job.id);
    _unsaved.remove(job.id);
    _saving.remove(job.id);
    _echoed.remove(job.id);
    if (!_delivered.containsKey(job.id)) _memory.remove(job.id);
    await _store.deleteFiles(job.id).catchError((Object _) {});
  }

  /// Tries the failed item [id] again.
  Future<void> retry(String id) async {
    final job = _jobs.where((j) => j.id == id && j.uid == _uid).firstOrNull;
    if (job == null || job.state == OutboxState.sending) return;
    // The user asked, so it's tried even after a network failure.
    _stalled = false;
    _replace(
      job.copyWith(
        state: OutboxState.waiting,
        nextTryAt: () => null,
        error: () => null,
        // A try the server turned down may have refused its uploads (gone,
        // or made for something else): upload afresh.
        uploads: const {},
      ),
    );
    if (online && !_heldUp(job.kind, job.target, besides: id)) {
      _fresh.add(id);
    }
    await _saveQuietly();
    _notify();
    if (!online) unawaited(_connectivity.check());
    unawaited(drain());
    // Done with this item's try, not with other threads' uploads.
    await _runs[id];
  }

  /// Drops the item [id] without sending it.
  Future<void> discard(String id) async {
    final job = _jobs.where((j) => j.id == id && j.uid == _uid).firstOrNull;
    if (job == null || job.state == OutboxState.sending) return;
    await _remove(job);
    await _saveQuietly();
    _notify();
  }

  /// Sends what's due: in order within a thread, different threads side by
  /// side (up to [maxThreadsAtOnce]); posts and comments one at a time.
  /// Completes when nothing is going out and nothing more can start.
  Future<void> drain() {
    if (_disposed) return Future.value();
    final idle = _idle ??= Completer<void>();
    if (_isLoaded) {
      _fill();
    } else {
      _loaded.whenComplete(_fill).ignore();
    }
    return idle.future;
  }

  static String _laneOf(OutboxJob job) =>
      _inThread(job.kind) ? '${job.kind.name}/${job.target}' : '';

  /// Starts whatever can start now.
  void _fill() {
    final now = _now();
    final uid = _uid;
    final author = _auth.currentUser;
    if (!_disposed &&
        online &&
        !_stalled &&
        author != null &&
        !_held.contains(uid)) {
      for (final job in dueJobs(_jobs, uid, now)) {
        if (!_handlers.containsKey(job.kind)) continue;
        final lane = _laneOf(job);
        if (_busy.containsKey(lane)) continue;
        if (lane.isNotEmpty &&
            _busy.keys.where((l) => l.isNotEmpty).length >= maxThreadsAtOnce) {
          continue;
        }
        // Claimed before anything is awaited, so it can't go twice.
        _busy[lane] = job.id;
        _runs[job.id] = _run(job, lane, author);
      }
    }
    _schedule(now);
    if (_busy.isEmpty) {
      _idle?.complete();
      _idle = null;
    }
  }

  Future<void> _run(OutboxJob job, String lane, AppUser author) async {
    try {
      await _try(job, author);
    } finally {
      _busy.remove(lane);
      unawaited(_runs.remove(job.id));
      _fill();
    }
  }

  /// One try at [due].
  Future<void> _try(OutboxJob due, AppUser author) async {
    // Saved on the device before it goes (or given up on saving).
    await _saving[due.id];
    final job = _jobs.where((j) => j.id == due.id).firstOrNull;
    // Gone, or the account changed while it was being saved.
    if (job == null || job.state != OutboxState.waiting || job.uid != _uid) {
      return;
    }
    final handler = _handlers[job.kind]!;
    final first = _untried.remove(job.id);
    _replace(job.copyWith(state: OutboxState.sending));
    _notify();
    OutboxFailure? failure;
    String? message;
    try {
      if (!first && await handler.sent(job)) {
        failure = OutboxFailure.sent;
      } else {
        final files =
            _memory[job.id] ??
            [
              for (final f in job.files)
                NewAttachment(name: f.name, bytes: await _store.readFile(f)),
            ];
        // Deleted while it was being looked up or read.
        if (_dropped.contains(job.id)) return;
        // Kept to show until the message arrives back.
        if (_inThread(job.kind) && files.isNotEmpty) {
          _memory[job.id] = files;
        }
        // Signed out while reading the files: it isn't this account's to
        // send.
        if (job.uid != _uid) {
          _leaveWaiting(job.id);
          return;
        }
        final r = await handler
            .send(job, files, author)
            .timeout(
              files.isEmpty
                  ? OutboxLimits.sendTimeout
                  : const Duration(minutes: 2),
            );
        if (r case Error(:final error)) {
          failure = outboxFailureFor(error);
          message = _messageOf(error);
        }
      }
      // Turned down: maybe an earlier try (or Firestore's own pending
      // write) got there first, and this was the second copy.
      if (failure == OutboxFailure.permanent && await handler.sent(job)) {
        failure = OutboxFailure.sent;
      }
    } catch (e) {
      // Anything thrown, so the item never stays stuck as "Sending…".
      failure = outboxFailureFor(e);
      message = _messageOf(e);
    }
    // Deleted while it was going out: nothing of it is kept or tried again.
    if (_dropped.contains(job.id)) return;
    // Another account took over mid-send, so a refusal says nothing about
    // this item: it goes again when its sender is back.
    if (job.uid != _uid && failure != null && failure != OutboxFailure.sent) {
      _leaveWaiting(job.id);
      await _saveQuietly();
      return;
    }
    // The uploads noted while sending are on the saved copy.
    final next = afterTry(
      _jobs.where((j) => j.id == job.id).firstOrNull ?? job,
      failure,
      _now(),
      message: message,
    );
    if (next == null) {
      if (_inThread(job.kind) && !_echoed.contains(job.id)) {
        _delivered[job.id] =
            _jobs.where((j) => j.id == job.id).firstOrNull ?? job;
        _acceptedAt[job.id] = _now();
        // No thread asked after the oldest: let them go.
        while (_delivered.length > OutboxLimits.maxItems) {
          _forgetDelivered(_delivered.keys.first);
        }
      }
      await _remove(job);
    } else {
      _replace(next);
    }
    // Held up now: it and whatever is behind it are waiting, and say so.
    if (failure == OutboxFailure.network || failure == OutboxFailure.retry) {
      final told = _fresh.contains(job.id);
      _fresh.removeAll([for (final j in jobsFor(job.kind, job.target)) j.id]);
      if (told) _announce(job.id);
    } else if (failure == OutboxFailure.permanent) {
      _fresh.remove(job.id);
    }
    if (failure == OutboxFailure.network) {
      // Before the check is asked for, so its answer can lift this.
      _stalled = true;
      _connectivity.reportFailure();
    } else if (failure == null || failure == OutboxFailure.sent) {
      _connectivity.reportOnline();
    }
    await _saveQuietly();
    _notify();
  }

  void _leaveWaiting(String id) {
    final job = _jobs.where((j) => j.id == id).firstOrNull;
    if (job != null) _replace(job.copyWith(state: OutboxState.waiting));
    _fresh.remove(id);
    _notify();
  }

  /// Wakes up for the next item waiting out its backoff. One already due
  /// is picked up by [_fill], now or when its lane is free.
  void _schedule(DateTime now) {
    _timer?.cancel();
    if (_disposed) return;
    final next = jobs
        .where(
          (j) =>
              j.state == OutboxState.waiting &&
              (j.nextTryAt?.isAfter(now) ?? false),
        )
        .map((j) => j.nextTryAt!)
        .fold<DateTime?>(null, (a, b) => a == null || b.isBefore(a) ? b : a);
    if (next == null) return;
    _timer = Timer(next.difference(now), () {
      unawaited(drain());
    });
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    _idle?.complete();
    _idle = null;
    _connectivity.removeListener(_onConnectivity);
    _auth.removeListener(_onAuth);
    _auth.removeAccountDeletedListener(discardFor);
    unawaited(_queued.close());
    super.dispose();
  }
}
