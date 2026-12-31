import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/discover/discover_repository.dart';
import '../../../data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../domain/models/discover.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team.dart';
import '../../../domain/models/tournament_live_gate.dart';
import '../../../utils/result.dart';

/// A list of hosted tournaments: one host's (its Tournaments section,
/// drafts included for its managers) or, with no [hostId], every
/// upcoming one, for finding tournaments to play in or follow.
class HostedTournamentsViewModel extends ChangeNotifier {
  HostedTournamentsViewModel({
    this.hostId,
    required HostedTournamentRepository tournamentRepository,
    TeamRepository? teamRepository,
    required AuthRepository authRepository,
    DiscoverRepository? discoverRepository,
    DateTime Function()? now,
  }) : _repo = tournamentRepository,
       _now = now ?? DateTime.now,
       _uid = authRepository.currentUser?.uid ?? '' {
    if (discoverRepository != null) _loadSpots(discoverRepository);
    final id = hostId;
    if (id == null) {
      _listen(_repo.watchUpcoming());
    } else {
      _hostSub = teamRepository?.watchTeam(id).listen((t) {
        _host = t;
        _watchHost();
        _watchEntered();
        notifyListeners();
      }, onError: _onError);
    }
  }

  final String? hostId;
  final HostedTournamentRepository _repo;
  final String _uid;
  final DateTime Function() _now;
  StreamSubscription<Team?>? _hostSub;
  StreamSubscription<List<HostedTournament>>? _sub;
  StreamSubscription<List<EnteredTournament>>? _enteredSub;
  List<EnteredTournament> _entered = const [];
  Map<String, TournamentSpots> _spots = const {};
  bool _disposed = false;

  /// Team spots left in [tournamentId] while registration is open (from
  /// the API's public list, as the website shows them); null when it
  /// shows none, or without the API.
  TournamentSpots? spotsOf(String tournamentId) => _spots[tournamentId];

  Future<void> _loadSpots(DiscoverRepository repo) async {
    // No spots is fine: the cards just don't say.
    if (await repo.tournamentSpots() case Ok(:final value)) {
      if (_disposed || value.isEmpty) return;
      _spots = value;
      notifyListeners();
    }
  }

  /// Tournaments this team plays in (or has applied to, or been invited
  /// to), for its members. Empty for groups, and for everyone else.
  List<EnteredTournament> get playingIn => [
    for (final e in _entered)
      if (e.isCurrent) e,
  ];

  /// Members of a team see what it plays in; it's private to them.
  void _watchEntered() {
    final id = hostId;
    final t = _host;
    if (id == null || t == null || _enteredSub != null) return;
    if (t.kind != TeamKind.team || !t.members.containsKey(_uid)) return;
    _enteredSub = _repo.watchEnteredBy(id).listen(
      (l) {
        _entered = l;
        notifyListeners();
      },
      // Not being able to see them shouldn't hide the hosted list.
      onError: (Object _) {},
    );
  }

  bool? _watchingAsManager;

  Team? _host;
  List<HostedTournament> _list = const [];
  bool _loaded = false;
  Object? _error;
  String _query = '';
  HostedStatus? _status;
  HostedType? _type;
  Set<HostedType>? _kinds;

  bool get loaded => _loaded || _error != null;
  Object? get error => _error;
  Team? get host => _host;
  String get query => _query;

  /// The kind of event [tournaments] is narrowed to; null for all.
  HostedType? get typeFilter => _type;

  /// The kinds of event Discover's filter keeps (Tournaments: tournaments
  /// and hat tournaments; Leagues: leagues); null for every kind.
  Set<HostedType>? get kindsFilter => _kinds;

  void setKindsFilter(Set<HostedType>? kinds) {
    _kinds = kinds;
    notifyListeners();
  }

  /// How many events of each kind there are, only for kinds some are.
  Map<HostedType, int> get typeCounts {
    final counts = <HostedType, int>{};
    for (final t in _list) {
      counts[t.type] = (counts[t.type] ?? 0) + 1;
    }
    return {for (final e in HostedType.values) e: ?counts[e]};
  }

  /// Whether there's more than one kind to filter by.
  bool get filtersByType => typeCounts.length > 1;

  void setTypeFilter(HostedType? type) {
    _type = type;
    notifyListeners();
  }

  /// The status [tournaments] is narrowed to; null for all.
  HostedStatus? get statusFilter => _status;

  /// The status to show [t] with: live only from its first game (the live
  /// gate), scheduled before.
  HostedStatus statusOf(HostedTournament t) => t.statusAt(_now());

  /// How many of the [query]'s matches are in each status, in the order
  /// a tournament goes through them; only statuses some have.
  Map<HostedStatus, int> get statusCounts {
    final counts = <HostedStatus, int>{};
    for (final t in _matching) {
      final s = statusOf(t);
      counts[s] = (counts[s] ?? 0) + 1;
    }
    return {for (final s in HostedStatus.values) s: ?counts[s]};
  }

  /// Whether there's more than one status to filter by.
  bool get filtersByStatus => statusCounts.length > 1;

  /// Matching [query] (name, host or place) and [statusFilter].
  List<HostedTournament> get tournaments {
    final status = filtersByStatus ? _status : null;
    final matching = _matching;
    if (status == null) return matching;
    return [
      for (final t in matching)
        if (statusOf(t) == status) t,
    ];
  }

  /// Matching [query] (and the kinds filter), whatever their status:
  /// Discover's search results.
  List<HostedTournament> get matches => _matching;

  /// Matching [query] only.
  List<HostedTournament> get _matching {
    final q = _query.trim().toLowerCase();
    final type = filtersByType ? _type : null;
    return [
      for (final t in _list)
        if ((type == null || t.type == type) &&
            (_kinds?.contains(t.type) ?? true) &&
            (q.isEmpty ||
                '${t.name} ${t.hostName} ${t.location} ${t.type.label}'
                    .toLowerCase()
                    .contains(q)))
          t,
    ];
  }

  void setStatusFilter(HostedStatus? status) {
    _status = status;
    notifyListeners();
  }

  /// Members with Manage events host tournaments here.
  bool get canHost => _host?.has(_uid, TeamPermission.manageEvents) ?? false;

  void setQuery(String q) {
    _query = q;
    notifyListeners();
  }

  void _onError(Object e) {
    _error = e;
    _loaded = true;
    notifyListeners();
  }

  /// Drafts are only readable by managers, so the query depends on the
  /// role; re-subscribe when it changes.
  void _watchHost() {
    final id = hostId;
    if (id == null || _host == null) {
      _loaded = true;
      return;
    }
    final manager = canHost;
    if (_watchingAsManager == manager) return;
    _watchingAsManager = manager;
    _listen(_repo.watchHostedBy(id, manager: manager));
  }

  void _listen(Stream<List<HostedTournament>> stream) {
    _sub?.cancel();
    _sub = stream.listen((l) {
      _list = l;
      _loaded = true;
      _error = null;
      notifyListeners();
    }, onError: _onError);
  }

  @override
  void dispose() {
    _disposed = true;
    _hostSub?.cancel();
    _sub?.cancel();
    _enteredSub?.cancel();
    super.dispose();
  }
}
