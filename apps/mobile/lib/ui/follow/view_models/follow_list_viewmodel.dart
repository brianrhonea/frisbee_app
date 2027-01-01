import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/services/api_client.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/follow_list.dart';
import '../../../utils/result.dart';

/// Why a list couldn't be loaded.
enum FollowListProblem { private, notFound, offline, other }

/// One of [uid]'s lists, followers or following: its pages, the search, and
/// the buttons on its rows. Changes show at once and are put back when the
/// server turns them down.
class FollowListViewModel extends ChangeNotifier {
  FollowListViewModel({
    required this.uid,
    required this.kind,
    required this.me,
    required FollowRepository followRepository,
  }) : _follows = followRepository;

  /// Whose list this is.
  final String uid;
  final FollowListKind kind;

  /// The signed-in member.
  final String me;
  final FollowRepository _follows;

  /// Typing has to stop this long before a search is sent.
  static const searchDelay = Duration(milliseconds: 400);

  List<FollowPerson> _mutual = [];
  List<FollowPerson> _people = [];
  int _mutualCount = 0;
  String? _next;
  bool _searchCapped = false;
  final _seen = <String>{};
  final _followingAtLoad = <String>{};

  bool _started = false;
  bool _loading = true;
  bool _loadingMore = false;
  Exception? _error;
  Exception? _moreError;

  /// The search the list shows; empty for the whole list.
  String _query = '';
  Timer? _debounce;

  /// Bumped by every fresh load, so a slower, older answer is dropped.
  int _generation = 0;
  bool _disposed = false;

  final _busy = <String>{};
  StreamSubscription<List<Follow>>? _mine;
  Set<String>? _myFollowing;

  List<FollowPerson> get mutual => _mutual;
  List<FollowPerson> get people => _people;
  int get mutualCount => _mutualCount;
  String? get next => _next;
  String get query => _query;
  bool get loading => _loading;
  bool get loadingMore => _loadingMore;
  Object? get error => _error;
  Object? get moreError => _moreError;
  bool get isEmpty => _mutual.isEmpty && _people.isEmpty;

  /// The search answered as many as it can, so there may be more.
  bool get searchCapped => _searchCapped;

  /// Whether [person] followed back (was followed by the member) when the
  /// list was read: on their own followers, those rows offer Remove.
  bool followedWhenListed(String person) => _followingAtLoad.contains(person);

  /// Whether an action on [person] is still on its way.
  bool busy(String person) => _busy.contains(person);

  FollowListProblem? get problem => switch (_error) {
    null => null,
    ApiException(code: 'permission_denied') => FollowListProblem.private,
    ApiException(code: 'not_found') => FollowListProblem.notFound,
    ApiException(code: 'unavailable') => FollowListProblem.offline,
    _ => FollowListProblem.other,
  };

  /// Loads the first page, the first time the list is shown.
  void start() {
    if (_started) return;
    _started = true;
    // A follow or unfollow made elsewhere (on a profile opened from here)
    // shows on the rows on the way back. Only changes count: the server's
    // answer stands for everything else.
    _mine = _follows.watchFollows(me).listen(_onMyFollows, onError: (_) {});
    unawaited(_load());
  }

  void _onMyFollows(List<Follow> follows) {
    final now = {
      for (final f in follows)
        if (f.type == FollowType.user) f.target.id,
    };
    final before = _myFollowing;
    _myFollowing = now;
    if (before == null) return;
    var changed = false;
    for (final id in now.difference(before)) {
      if (!_busy.contains(id)) {
        changed = _setRelation(id, FollowRelation.following) || changed;
      }
    }
    for (final id in before.difference(now)) {
      if (!_busy.contains(id)) {
        changed = _setRelation(id, FollowRelation.none) || changed;
      }
    }
    if (changed) notifyListeners();
  }

  /// Reads the list again, keeping what shows meanwhile (pull to refresh).
  /// Answers the error when the rows had to be left as they were.
  Future<Object?> refresh() => _load(keep: true);

  /// Reads the list again after it failed.
  Future<void> retry() => _load();

  Future<Object?> _load({bool keep = false}) async {
    final generation = ++_generation;
    _loadingMore = false;
    _moreError = null;
    final keeping = keep && _error == null && !_loading;
    if (!keeping) {
      _loading = true;
      _error = null;
      _mutual = [];
      _people = [];
      _mutualCount = 0;
      _next = null;
      _searchCapped = false;
      notifyListeners();
    }
    final searched = _query;
    final result = await _follows.followList(
      uid,
      kind,
      query: searched.isEmpty ? null : searched,
    );
    if (_disposed || generation != _generation) return null;
    switch (result) {
      case Ok(:final value):
        _seen.clear();
        _followingAtLoad.clear();
        _mutual = _fresh(value.mutual);
        _people = _fresh(value.people);
        _mutualCount = value.mutualCount;
        _next = value.next;
        _searchCapped =
            searched.isNotEmpty &&
            value.mutual.length + value.people.length == followListSearchLimit;
        _error = null;
      case Error(:final error):
        // A list that turned private or went away must not stay up.
        final gone =
            error is ApiException &&
            (error.code == 'permission_denied' || error.code == 'not_found');
        if (keeping && !gone) return error;
        _mutual = [];
        _people = [];
        _next = null;
        _searchCapped = false;
        _error = error;
    }
    _loading = false;
    notifyListeners();
    return null;
  }

  /// [page] without anyone already listed.
  List<FollowPerson> _fresh(List<FollowPerson> page) => [
    for (final p in page)
      if (_seen.add(p.uid)) _noted(p),
  ];

  FollowPerson _noted(FollowPerson p) {
    if (p.relation == FollowRelation.following) _followingAtLoad.add(p.uid);
    return p;
  }

  /// The next page, when there is one.
  Future<void> loadMore() async {
    final after = _next;
    if (after == null || _loading || _loadingMore) return;
    final generation = _generation;
    _loadingMore = true;
    _moreError = null;
    notifyListeners();
    final result = await _follows.followList(uid, kind, after: after);
    if (_disposed || generation != _generation) return;
    _loadingMore = false;
    switch (result) {
      case Ok(:final value):
        _people = [..._people, ..._fresh(value.people)];
        _next = value.next == after ? null : value.next;
      case Error(:final error):
        _moreError = error;
    }
    notifyListeners();
  }

  /// Searches for [text] once typing stops; under [followListSearchMin]
  /// characters shows the whole list.
  void search(String text) {
    _debounce?.cancel();
    var q = text.trim();
    if (q.length < followListSearchMin) q = '';
    if (q.length > followListSearchMax) {
      q = q.substring(0, followListSearchMax).trim();
    }
    if (q == _query) return;
    _debounce = Timer(searchDelay, () {
      _query = q;
      unawaited(_load());
    });
  }

  // Rows --------------------------------------------------------------------

  bool _setRelation(String person, FollowRelation relation) {
    var changed = false;
    List<FollowPerson> apply(List<FollowPerson> list) => [
      for (final p in list)
        if (p.uid == person &&
            p.relation != FollowRelation.self &&
            p.relation != relation)
          () {
            changed = true;
            return p.copyWith(relation: relation);
          }()
        else
          p,
    ];
    _mutual = apply(_mutual);
    _people = apply(_people);
    return changed;
  }

  Future<Result<void>> follow(FollowPerson person) => _act(
    person,
    person.isPrivate ? FollowRelation.requested : FollowRelation.following,
    () => _follows.followPerson(person.uid),
  );

  Future<Result<void>> unfollow(FollowPerson person) => _act(
    person,
    FollowRelation.none,
    () async =>
        _none(await _follows.unfollow(me, FollowTarget.userKey(person.uid))),
  );

  Future<Result<void>> cancelRequest(FollowPerson person) => _act(
    person,
    FollowRelation.none,
    () async => _none(await _follows.cancelFollowRequest(me, person.uid)),
  );

  Result<FollowRelation> _none(Result<void> result) => switch (result) {
    Ok() => const Result.ok(FollowRelation.none),
    Error(:final error) => Result.error(error),
  };

  /// Shows [expected] on [person]'s row at once, then what [send] answers,
  /// or the button as it was when it fails.
  Future<Result<void>> _act(
    FollowPerson person,
    FollowRelation expected,
    Future<Result<FollowRelation>> Function() send,
  ) async {
    if (!_busy.add(person.uid)) return const Result.ok(null);
    final before = person.relation;
    _setRelation(person.uid, expected);
    notifyListeners();
    final result = await send();
    _busy.remove(person.uid);
    if (_disposed) return const Result.ok(null);
    _setRelation(person.uid, switch (result) {
      Ok(:final value) => value,
      Error() => before,
    });
    notifyListeners();
    return switch (result) {
      Ok() => const Result.ok(null),
      Error(:final error) => Result.error(error),
    };
  }

  /// Removes [person] from the member's own followers.
  Future<Result<void>> removeFollower(FollowPerson person) async {
    if (!_busy.add(person.uid)) return const Result.ok(null);
    final generation = _generation;
    final inMutual = _mutual.indexWhere((p) => p.uid == person.uid);
    final inPeople = _people.indexWhere((p) => p.uid == person.uid);
    if (inMutual >= 0) {
      _mutual = [..._mutual]..removeAt(inMutual);
      if (_mutualCount > 0) _mutualCount--;
    }
    if (inPeople >= 0) _people = [..._people]..removeAt(inPeople);
    notifyListeners();
    final result = await _follows.removeFollower(person.uid);
    _busy.remove(person.uid);
    if (_disposed) return const Result.ok(null);
    // After a reload the rows are the server's again: nothing to put back.
    if (result is Error && generation == _generation) {
      List<FollowPerson> back(List<FollowPerson> list, int at) =>
          [...list]..insert(at > list.length ? list.length : at, person);
      if (inMutual >= 0) {
        _mutual = back(_mutual, inMutual);
        _mutualCount++;
      }
      if (inPeople >= 0) _people = back(_people, inPeople);
    }
    notifyListeners();
    return result;
  }

  @override
  void dispose() {
    _disposed = true;
    _debounce?.cancel();
    _mine?.cancel();
    super.dispose();
  }
}
