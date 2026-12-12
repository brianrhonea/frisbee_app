import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/reaction/reaction_backend.dart';
import '../../../domain/models/reactions.dart';
import '../../../utils/result.dart';

/// The user's reactions on the items of one screen (posts, team posts and
/// comments), with one state per item so a tap on another post is never
/// dropped.
///
/// - **Mine.** The user's own reaction isn't in the live documents. It comes
///   from the API ([ensureState]; the asks made at the same moment go out
///   as one request) and from what the user does.
/// - **Counts.** Shown counts ([summary]) are the live document's
///   `reactionCounts` plus the user's pending change until the live
///   document shows it: the optimistic counts while a request is out, then
///   the API's counts until the live counts change. A change is never
///   counted twice, and doesn't flicker back when the answer or the
///   snapshot comes first.
/// - **Taps.** [react] and [toggle] change what's shown at once. An item
///   sends one request at a time; taps made meanwhile fold into the last
///   one wanted. A failed request puts back what the API last confirmed
///   and returns the error (for a snackbar).
/// - **Leaving.** Disposing the controller (the screen is left) stops
///   listeners only. A tap already made is still sent, and an item's queue
///   still drains, so the last wanted state reaches the server. Requests
///   are sent at once (no timer holds one back), so backgrounding the app
///   leaves at most the one follow-up behind a request already in flight,
///   and it goes out as soon as that answers. The PUT and DELETE are
///   idempotent and last-write-wins per person, so one request per item per
///   turn, in order, is both enough and safe. If the OS kills the app
///   mid-request, nothing can be done without a background-task plugin.
class ReactionsController extends ChangeNotifier {
  ReactionsController({required ReactionBackend backend}) : _backend = backend;

  final ReactionBackend _backend;
  final _items = <String, _Item>{};

  // The user's reactions on one post's comments, loaded once per post.
  final _commentLoads = <String, Future<Map<String, ReactionType>?>>{};
  bool _disposed = false;

  /// For the "who reacted" list.
  ReactionBackend get backend => _backend;

  _Item _item(ReactionTarget t) => _items.putIfAbsent(t.key, _Item.new);

  /// The user's reaction on [t] now (their pending change included); null
  /// for none, or while it isn't loaded ([isKnown]).
  ReactionType? myReaction(ReactionTarget t) => _items[t.key]?.mine;

  /// Whether the user may open "who reacted" on [t]: false only when the
  /// API said so (a team post's state); true while unknown.
  bool canListReactors(ReactionTarget t) =>
      _items[t.key]?.canListReactors ?? true;

  /// Whether the user's reaction on [t] has loaded.
  bool isKnown(ReactionTarget t) => _items[t.key]?.known ?? false;

  /// [live] (the item's own `reactionCounts`) with the user's pending change.
  ReactionSummary summary(ReactionTarget t, ReactionSummary live) {
    final item = _items[t.key];
    final o = item?.override;
    if (item == null || o == null) return live;
    if (item.pumping || live == o.base) return o.shown;
    // The live document has moved on: it shows the change now.
    item.override = null;
    return live;
  }

  /// Starts loading the user's reaction on [t], once: the cards ask as they
  /// appear. A failed load isn't retried until [invalidate] or the user
  /// reacts.
  void ensureState(ReactionTarget t) {
    final item = _item(t);
    if (item.known || item.loading != null || item.failed) return;
    unawaited(_load(t, item));
  }

  /// Forgets what's loaded (pulled to refresh): the cards ask again.
  void invalidate() {
    for (final item in _items.values) {
      if (item.pumping) continue;
      item.known = false;
      item.failed = false;
      item.override = null;
    }
    _commentLoads.clear();
    _notify();
  }

  Future<void> _load(ReactionTarget t, _Item item) =>
      item.loading ??= () async {
        ReactionType? mine;
        var ok = false;
        if (t.isComment) {
          final all = await (_commentLoads[t.post.key] ??= _loadComments(
            t.post,
          ));
          if (all != null) {
            ok = true;
            mine = all[_commentId(t)];
          }
        } else if (await _backend.state(t) case Ok(:final value)) {
          ok = true;
          mine = value?.myReaction;
          item.canListReactors = value?.canListReactors ?? true;
        }
        if (ok && !item.pumping) {
          item.mine = item.confirmed = item.wanted = mine;
          item.known = true;
        } else if (!ok) {
          item.failed = true;
        }
        item.loading = null;
        _notify();
      }();

  Future<Map<String, ReactionType>?> _loadComments(ReactionTarget post) async {
    final r = await _backend.myCommentReactions(post);
    if (r case Ok(:final value)) return value;
    _commentLoads.remove(post.key);
    return null;
  }

  static String _commentId(ReactionTarget t) => switch (t) {
    CommentTarget(:final commentId) => commentId,
    TeamCommentTarget(:final commentId) => commentId,
    _ => '',
  };

  /// A plain tap: gives 👍, or takes the current reaction back. [live] is
  /// the item's own counts, as shown.
  Future<Result<void>> toggle(
    ReactionTarget t, {
    required ReactionSummary live,
  }) => _change(t, live, (mine) => mine == null ? defaultReaction : null);

  /// Sets the user's reaction on [t] (null removes it). Choosing the one
  /// they already have is a no-op.
  Future<Result<void>> react(
    ReactionTarget t,
    ReactionType? type, {
    required ReactionSummary live,
  }) => _change(t, live, (_) => type);

  Future<Result<void>> _change(
    ReactionTarget t,
    ReactionSummary live,
    ReactionType? Function(ReactionType? mine) choose,
  ) async {
    final item = _item(t);
    // Not loaded yet: wait for it, so a tap doesn't swap a 🔥 for a 👍.
    if (!item.known && !item.pumping) {
      item.failed = false;
      await _load(t, item);
    }
    // No `_disposed` check: a tap made before the screen was left is still
    // the user's wish, and is sent (see the class comment).
    final to = choose(item.mine);
    final from = item.mine;
    if (from == to) return const Result.ok(null);
    final current = summary(t, live);
    item.override = _Override(
      base: item.override?.base ?? live,
      shown: summarizeReactions(applyReaction(current.counts, from, to)),
      lastOk: item.override?.lastOk,
    );
    item.mine = item.wanted = to;
    item.known = true;
    final done = Completer<Result<void>>();
    item.waiters.add(done);
    _notify();
    if (!item.pumping) unawaited(_pump(t, item));
    return done.future;
  }

  Future<void> _pump(ReactionTarget t, _Item item) async {
    item.pumping = true;
    Result<void> last = const Result.ok(null);
    while (item.wanted != item.confirmed) {
      final to = item.wanted;
      final r = await _backend.set(t, to);
      switch (r) {
        case Ok(:final value):
          item.confirmed = value.reaction;
          final o = item.override;
          if (item.wanted == to) {
            item.mine = item.wanted = value.reaction;
          }
          if (o != null) {
            // More taps may follow: until then, what's shown is theirs.
            item.override = _Override(
              base: o.base,
              shown: item.wanted == item.confirmed ? value.reactions : o.shown,
              lastOk: value.reactions,
            );
          }
        case Error(:final error):
          last = Result.error(error);
          item.wanted = item.mine = item.confirmed;
          final o = item.override;
          final ok = o?.lastOk;
          item.override = o == null || ok == null
              ? null
              : _Override(base: o.base, shown: ok, lastOk: ok);
      }
      _notify();
      if (last is Error) break;
    }
    final waiters = List.of(item.waiters);
    item.waiters.clear();
    item.pumping = false;
    for (final w in waiters) {
      w.complete(last);
    }
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

class _Item {
  /// The user's reaction as shown (their pending change included).
  ReactionType? mine;

  /// What the API last said is saved.
  ReactionType? confirmed;

  /// What the user last asked for.
  ReactionType? wanted;
  bool known = false;
  bool failed = false;
  bool canListReactors = true;
  Future<void>? loading;
  bool pumping = false;
  final waiters = <Completer<Result<void>>>[];
  _Override? override;
}

/// The counts shown instead of the live ones while the user's change is
/// out, or not yet in the live document.
class _Override {
  const _Override({required this.base, required this.shown, this.lastOk});

  /// The live counts the change was made on: while they stand, the live
  /// document hasn't caught up.
  final ReactionSummary base;
  final ReactionSummary shown;

  /// The counts in the API's last answer.
  final ReactionSummary? lastOk;
}
