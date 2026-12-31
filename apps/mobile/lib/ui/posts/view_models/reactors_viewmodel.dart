import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/reaction/reaction_backend.dart';
import '../../../domain/models/reactions.dart';
import '../../../utils/result.dart';

/// One tab of the "who reacted" list: everyone (type null) or one reaction.
class ReactorTab {
  /// People loaded so far, newest first.
  final people = <Reactor>[];

  /// Goes back as `after` for the next page; null once there is none.
  String? next;
  bool loading = false;
  bool loaded = false;
  Object? error;

  bool get done => loaded && next == null;
}

/// Who reacted to one item, a page at a time per tab (All, then one tab per
/// type). Tabs load when first shown ([load]) and grow with [more].
class ReactorsViewModel extends ChangeNotifier {
  ReactorsViewModel({
    required ReactionBackend backend,
    required this.target,
    required ReactionSummary summary,
  }) : _backend = backend,
       types = [
         for (final t in ReactionType.values)
           if ((summary.counts[t] ?? 0) > 0) t,
       ],
       total = summary.total,
       counts = summary.counts;

  final ReactionBackend _backend;
  final ReactionTarget target;

  /// The reactions people used, in picker order.
  final List<ReactionType> types;
  final int total;
  final ReactionCounts counts;

  final _tabs = <ReactionType?, ReactorTab>{};
  bool _disposed = false;

  ReactorTab tab(ReactionType? type) => _tabs.putIfAbsent(type, ReactorTab.new);

  /// Loads the first page of [type]'s tab, once.
  Future<void> load(ReactionType? type) {
    final t = tab(type);
    if (t.loaded || t.loading || t.error != null) return Future.value();
    return _page(type, t);
  }

  /// The next page, if there is one.
  Future<void> more(ReactionType? type) {
    final t = tab(type);
    if (!t.loaded || t.done || t.loading) return Future.value();
    return _page(type, t);
  }

  /// Tries a failed tab or page again.
  Future<void> retry(ReactionType? type) {
    final t = tab(type);
    if (t.loading) return Future.value();
    t.error = null;
    return _page(type, t);
  }

  Future<void> _page(ReactionType? type, ReactorTab t) async {
    t.loading = true;
    t.error = null;
    _notify();
    final result = await _backend.reactors(target, type: type, after: t.next);
    if (_disposed) return;
    t.loading = false;
    switch (result) {
      case Ok(:final value):
        final have = {for (final p in t.people) p.uid};
        t.people.addAll(value.reactors.where((r) => have.add(r.uid)));
        t.next = value.next;
        t.loaded = true;
      case Error(:final error):
        t.error = error;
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
