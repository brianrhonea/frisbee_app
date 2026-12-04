import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/services/shared_preferences_service.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team.dart';

/// Who can host a new tournament, hat tournament or league: the groups,
/// schools or clubs, and teams, the user has Manage events on. Events are
/// run by one of those (so they have an organizer team, a page and
/// followers), so someone who runs none yet is pointed at starting one.
class HostEventViewModel extends ChangeNotifier {
  HostEventViewModel({
    required TeamRepository teamRepository,
    required AuthRepository authRepository,
    SharedPreferencesService? prefs,
  }) : _uid = authRepository.currentUser?.uid ?? '',
       _prefs = prefs {
    _readRemembered();
    _sub = teamRepository
        .watchMyTeams(_uid)
        .listen(
          (l) {
            _hosts = [
              for (final t in l)
                if (t.has(_uid, TeamPermission.manageEvents)) t,
            ]..sort((a, b) => a.name.compareTo(b.name));
            _loaded = true;
            notifyListeners();
          },
          onError: (Object e) {
            _error = e;
            _loaded = true;
            notifyListeners();
          },
        );
  }

  final String _uid;
  final SharedPreferencesService? _prefs;

  /// The shared-prefs key that remembers the last host picked (the website
  /// uses the same name in localStorage).
  static const hostAsKey = 'stall10.hostAs';

  String? _chosenId;

  Future<void> _readRemembered() async {
    try {
      final id = await _prefs?.getString(hostAsKey);
      if (id != null && id != _chosenId) {
        _chosenId ??= id;
        notifyListeners();
      }
    } catch (_) {
      // Storage unavailable: the default host is used.
    }
  }

  late final StreamSubscription<List<Team>> _sub;
  List<Team> _hosts = const [];
  bool _loaded = false;
  Object? _error;

  bool get loaded => _loaded;

  HostedType _type = HostedType.league;

  /// What the user is about to host; the form starts on it.
  HostedType get type => _type;

  void setType(HostedType t) {
    _type = t;
    notifyListeners();
  }

  Object? get error => _error;

  /// The default host: the first official one, else the first team (the
  /// list is sorted by name), else the first.
  static Team? defaultHost(List<Team> hosts) {
    for (final t in hosts) {
      if (t.official) return t;
    }
    for (final t in hosts) {
      if (t.kind == TeamKind.team) return t;
    }
    return hosts.isEmpty ? null : hosts.first;
  }

  /// Who hosts: the remembered choice if it is still one of [hosts], else
  /// the default. Null when the user can host as nobody.
  Team? get host {
    for (final t in _hosts) {
      if (t.id == _chosenId) return t;
    }
    return defaultHost(_hosts);
  }

  /// Picks [t] as the host and remembers it.
  void pickHost(Team t) {
    _chosenId = t.id;
    notifyListeners();
    unawaited(() async {
      try {
        await _prefs?.setString(hostAsKey, t.id);
      } catch (_) {
        // The choice still holds for this visit.
      }
    }());
  }

  /// The line under a host's name: "Club team · Open", "Team",
  /// "School or club", "Pickup community" or "Official event" (as the
  /// website's hostSubtitle).
  static String subtitleOf(Team t) {
    if (t.official) return 'Official event';
    return switch (t.kind) {
      TeamKind.organization => 'School or club',
      TeamKind.community => 'Pickup community',
      TeamKind.team => '${t.level.label} team · ${t.division.label}',
    };
  }

  /// Where the user can host: official organizers first, then schools
  /// and clubs, groups, and teams.
  List<Team> get hosts => [for (final s in sections) ...s.teams];

  /// [hosts] in labelled sections, empty ones left out: official first,
  /// then teams, schools and clubs, and communities (the picker's order).
  List<HostSection> get sections => [
    for (final s in [
      HostSection(
        HostSectionKind.official,
        _hosts.where((t) => t.official).toList(),
      ),
      HostSection(
        HostSectionKind.teams,
        _hosts.where((t) => !t.official && t.kind == TeamKind.team).toList(),
      ),
      HostSection(
        HostSectionKind.organizations,
        _hosts
            .where((t) => !t.official && t.kind == TeamKind.organization)
            .toList(),
      ),
      HostSection(
        HostSectionKind.groups,
        _hosts
            .where((t) => !t.official && t.kind == TeamKind.community)
            .toList(),
      ),
    ])
      if (s.teams.isNotEmpty) s,
  ];

  @override
  void dispose() {
    _sub.cancel();
    super.dispose();
  }
}

enum HostSectionKind {
  official('HYLITE STAFF'),
  teams('Teams'),
  organizations('Schools and clubs'),
  groups('Communities');

  const HostSectionKind(this.title);
  final String title;
}

/// Hosts of one kind the user can host as.
class HostSection {
  const HostSection(this.kind, this.teams);
  final HostSectionKind kind;
  final List<Team> teams;
}
