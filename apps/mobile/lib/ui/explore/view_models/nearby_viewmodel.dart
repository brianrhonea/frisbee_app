import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/nearby/nearby_repository.dart';
import '../../../data/repositories/profile/profile_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/services/api_client.dart';
import '../../../data/services/location_service.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/follow_list.dart';
import '../../../domain/models/nearby.dart';
import '../../../domain/models/team.dart';
import '../../../utils/result.dart';
import 'location_picker_viewmodel.dart';

enum NearbyStatus {
  /// No section at all: the server has no "Near you".
  hidden,
  loading,

  /// No place yet: the card that asks for one.
  firstVisit,
  ready,
  offline,
  error,
}

/// What a card's button did.
enum NearbyDone {
  joined('Joined'),
  requested('Requested'),
  following('Following');

  const NearbyDone(this.label);
  final String label;
}

/// How "Use my current location" went.
enum LocateOutcome {
  found,

  /// Permission refused, or location is off: Settings turns it on.
  off,

  /// Allowed, but the position or the city couldn't be read this time.
  failed,

  /// Read, but no city is near it.
  noCity,

  /// The server has no "Near you": the section goes.
  missing,
}

/// Old results shown without a connection (the website's `offlineRetryText`).
const nearbyOffline = "You're offline. Check your connection and try again.";

/// A request that couldn't connect, in the website's words.
const nearbyUnreachable =
    "Couldn't reach Hylite. Check your connection and try again.";

/// The API's own words for a refusal, else [fallback] (as the website).
String nearbyProblem(Object? error, String fallback) => switch (error) {
  ApiException(code: 'unavailable') => nearbyUnreachable,
  ApiException(:final message) => message,
  _ => fallback,
};

/// "Near you" on Discover: where to look (the device's city or a chosen
/// one), what is there, and the cards' Join and Follow buttons.
///
/// The device's position is read once, handed to the repository (which
/// rounds it) and dropped; only the city it resolves to is kept.
class NearbyViewModel extends ChangeNotifier {
  NearbyViewModel({
    required NearbyRepository nearbyRepository,
    required LocationService locationService,
    required AuthRepository authRepository,
    required TeamRepository teamRepository,
    required FollowRepository followRepository,
    ProfileRepository? profileRepository,
    DateTime Function()? clock,
  }) : _nearby = nearbyRepository,
       _location = locationService,
       _auth = authRepository,
       _teams = teamRepository,
       _follows = followRepository,
       _profiles = profileRepository,
       _now = clock ?? DateTime.now,
       _uid = authRepository.currentUser?.uid {
    if (!_nearby.available || _uid == null) _status = NearbyStatus.hidden;
  }

  /// The device's city is worked out again at most this often; the results
  /// are read again after the same time.
  static const staleAfter = Duration(minutes: 10);

  final NearbyRepository _nearby;
  final LocationService _location;
  final AuthRepository _auth;
  final TeamRepository _teams;
  final FollowRepository _follows;
  final ProfileRepository? _profiles;
  final DateTime Function() _now;

  /// Whose view this is: nothing is saved once someone else is signed in.
  final String? _uid;

  NearbyStatus _status = NearbyStatus.loading;
  NearbyStatus get status => _status;

  NearbyChoice _choice = const NearbyChoice();
  bool _restored = false;

  NearbyMode get mode => _choice.mode;
  int get miles => _choice.miles;

  Place? _place;

  /// The city looked around, once known.
  Place? get place => _place;

  NearbyPage? _page;
  NearbyPage? get page => _page;
  DateTime? _loadedAt;

  Object? _error;
  Object? get error => _error;

  /// What shows couldn't be read again for want of a connection.
  bool get offline => _offline;
  bool _offline = false;

  static bool _unreachable(Object error) =>
      error is ApiException && error.code == 'unavailable';

  void _setOffline(bool value) {
    if (_offline == value) return;
    _offline = value;
    _changed();
  }

  /// The read was refused because the account isn't finished.
  bool get accountIncomplete => switch (_error) {
    ApiException(accountIncomplete: true) => true,
    _ => false,
  };

  /// Set by [finishAccount] for the one read that follows the tap.
  bool _finishing = false;

  /// Bumped by every change of place or distance, so that a slower, older
  /// answer is dropped.
  int _generation = 0;
  bool _disposed = false;
  Future<void>? _opening;

  final _done = <String, NearbyDone>{};
  final _busy = <String>{};

  /// What a card's button has done, or the join request the server says is
  /// already waiting.
  NearbyDone? doneFor(String id) =>
      _done[id] ?? (_asked(id) ? NearbyDone.requested : null);

  bool _asked(String id) {
    final page = _page;
    if (page == null) return false;
    return [
      page.communities,
      page.farther,
    ].any((list) => list.any((l) => l.requested && l.listing.id == id));
  }

  bool busy(String id) => _busy.contains(id);

  bool get _signedIn => !_disposed && _auth.currentUser?.uid == _uid;

  /// Where permission stands, without asking.
  Future<LocationAccess> _access() async {
    try {
      return await _location.checkAccess();
    } on Object {
      return LocationAccess.denied;
    }
  }

  /// A fresh "Choose a location" sheet.
  LocationPickerViewModel newPicker() => LocationPickerViewModel(
    nearbyRepository: _nearby,
    miles: miles,
    onMissing: _serverMissing,
  );

  /// A 404 from any of the place routes: an older server, so the whole
  /// section goes (contracts/near-you.md section 4).
  void _serverMissing(Object error) {
    // Anything still on its way is dropped.
    _generation++;
    _page = null;
    _fail(error);
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  Future<void> _restore() async {
    if (_restored) return;
    final saved = await _nearby.savedChoice(_uid!);
    // A choice made while the device was being read wins.
    if (_restored) return;
    _choice = saved;
    _restored = true;
  }

  Future<void> _save(NearbyChoice choice) async {
    _choice = choice;
    _restored = true;
    if (_signedIn) await _nearby.saveChoice(_uid!, choice);
  }

  bool _fresh(DateTime? at) {
    if (at == null) return false;
    final age = _now().difference(at);
    return !age.isNegative && age < staleAfter;
  }

  /// Discover is showing (again): works out the place when it is due, and
  /// reads what is there when that is new or old.
  Future<void> opened() {
    if (_uid == null || !_nearby.available) return Future.value();
    return _opening ??= _open().whenComplete(() => _opening = null);
  }

  Future<void> _open() async {
    // A server without the endpoint, asked lately: the device isn't read
    // and nothing is sent.
    if (_status == NearbyStatus.hidden && _fresh(_loadedAt)) return;
    final settled = _status == NearbyStatus.ready;
    final generation = _generation;
    await _restore();
    final found = await _findPlace(generation);
    if (_disposed || generation != _generation) return;
    switch (found) {
      case _Found(:final place):
        if (settled && _fresh(_loadedAt) && place.id == _place?.id) {
          return _setOffline(false);
        }
        await _load(place);
      case _Nowhere():
        _place = null;
        _page = null;
        _status = NearbyStatus.firstVisit;
        _changed();
      case _Failed(:final error):
        // What shows beats an error, unless the endpoint has gone.
        if (_page != null && !_missing(error)) {
          return _setOffline(_unreachable(error));
        }
        _page = null;
        _fail(error);
    }
  }

  /// The chosen city; else the device's, when allowed; else the profile's
  /// Location, which isn't saved: it is looked up again each time. Never
  /// asks for permission.
  Future<_Lookup> _findPlace(int generation) async {
    if (_choice.mode == NearbyMode.chosen) {
      if (_choice.place case final p?) return _Found(p);
    }
    final access = await _access();
    if (access == LocationAccess.granted) {
      final saved = _choice.mode == NearbyMode.current ? _choice.place : null;
      if (_fresh(_choice.locatedAt)) {
        if (saved != null) return _Found(saved);
      } else {
        final fix = await _location.currentCoarse();
        if (generation != _generation || _disposed) return const _Nowhere();
        final answer = fix == null
            ? null
            : await _nearby.nearestPlace(lat: fix.lat, lng: fix.lng);
        if (generation != _generation || _disposed) return const _Nowhere();
        switch (answer) {
          case Ok(value: final city?):
            await _save(
              NearbyChoice(miles: miles, place: city, locatedAt: _now()),
            );
            return _Found(city);
          case Error(:final error):
            // The last city stands until the server can be asked again.
            if (saved != null && !_missing(error)) return _Found(saved);
            return _Failed(error);
          case Ok() || null:
            await _save(
              NearbyChoice(miles: miles, place: saved, locatedAt: _now()),
            );
            if (saved != null) return _Found(saved);
        }
      }
    }
    return _fromProfile();
  }

  Future<_Lookup> _fromProfile() async {
    final profiles = _profiles;
    if (profiles == null) return const _Nowhere();
    String text;
    try {
      final profile = await profiles
          .watchProfile(_uid!)
          .first
          .timeout(const Duration(seconds: 8));
      text = profile?.details.hometown ?? '';
    } on Object {
      return const _Nowhere();
    }
    switch (await _nearby.resolveText(text)) {
      case Ok(value: final place):
        return place == null ? const _Nowhere() : _Found(place);
      case Error(:final error):
        return _Failed(error);
    }
  }

  static bool _missing(Object error) =>
      error is ApiException && error.code == 'not_found';

  void _fail(Object error) {
    _error = error;
    _status = switch (error) {
      _ when _missing(error) => NearbyStatus.hidden,
      ApiException(code: 'unavailable') => NearbyStatus.offline,
      _ => NearbyStatus.error,
    };
    if (_status == NearbyStatus.hidden) _loadedAt = _now();
    _changed();
  }

  /// Reads what is around [place]. What shows is kept while the same place
  /// and distance are read again.
  Future<void> _load(Place place) async {
    final generation = ++_generation;
    final distance = miles;
    final same =
        _page != null && _place?.id == place.id && _page!.miles == distance;
    _place = place;
    if (!same) {
      _offline = false;
      _page = null;
      _status = NearbyStatus.loading;
    }
    _changed();
    final finishing = _finishing;
    _finishing = false;
    final result = await _nearby.nearby(
      place.id,
      distance,
      finishAccount: finishing,
    );
    if (_disposed || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        _page = value;
        _place = value.place;
        _error = null;
        _offline = false;
        _loadedAt = _now();
        _status = NearbyStatus.ready;
        _done.clear();
        _changed();
      case Error(:final error):
        if (error is ApiException && error.code == unknownPlaceCode) {
          return _forget(place);
        }
        // An old page beats an error, unless the endpoint has gone.
        if (same && !_missing(error)) {
          return _setOffline(_unreachable(error));
        }
        _page = null;
        _fail(error);
    }
  }

  /// The places already forgotten, so a server that keeps refusing one
  /// can't send this round in circles.
  final _unknown = <String>{};

  /// The server's list no longer has [place]: drops it from the device and
  /// falls back as if none had been chosen.
  Future<void> _forget(Place place) async {
    _page = null;
    _place = null;
    await _save(NearbyChoice(miles: miles));
    if (_disposed) return;
    if (!_unknown.add(place.id)) {
      _status = NearbyStatus.firstVisit;
      _changed();
      return;
    }
    _status = NearbyStatus.loading;
    _changed();
    // Not through [opened], which may be waiting on this very load.
    await _open();
  }

  /// Tries again after an error or when offline. Results that show stay: a
  /// read that fails leaves them, and never changes the status back.
  Future<void> retry() {
    if (_page == null) _status = NearbyStatus.loading;
    _loadedAt = null;
    _changed();
    return opened();
  }

  /// "Finish setting up": the only read that may take the person to the
  /// account step still missing.
  Future<void> finishAccount() {
    _finishing = true;
    return retry();
  }

  /// A city picked in "Choose a location": stays until changed.
  Future<void> choose(Place place, int distance) async {
    _generation++;
    await _save(
      NearbyChoice(mode: NearbyMode.chosen, place: place, miles: distance),
    );
    await _load(place);
  }

  /// A new distance around the same place.
  Future<void> setMiles(int distance) async {
    if (distance == miles) return;
    await _restore();
    await _save(
      NearbyChoice(
        mode: _choice.mode,
        place: _choice.place,
        miles: distance,
        locatedAt: _choice.locatedAt,
      ),
    );
    if (_place case final p?) await _load(p);
  }

  /// "Use my current location": the one way, after the first run, that the
  /// permission prompt shows. Keeps what was chosen unless a city is found.
  Future<LocateOutcome> useCurrentLocation(int distance) async {
    await _restore();
    // Asked by the user now: the app never needs to ask by itself.
    await _nearby.markLocationAsked();
    if (await _location.requestAccess() != LocationAccess.granted) {
      return LocateOutcome.off;
    }
    final generation = _generation;
    final fix = await _location.currentCoarse();
    final answer = fix == null
        ? null
        : await _nearby.nearestPlace(lat: fix.lat, lng: fix.lng);
    if (_disposed || generation != _generation) return LocateOutcome.failed;
    switch (answer) {
      case Ok(value: final city?):
        _generation++;
        await _save(
          NearbyChoice(miles: distance, place: city, locatedAt: _now()),
        );
        await _load(city);
        return LocateOutcome.found;
      case Ok():
        return LocateOutcome.noCity;
      case Error(:final error) when _missing(error):
        _serverMissing(error);
        return LocateOutcome.missing;
      case Error() || null:
        return LocateOutcome.failed;
    }
  }

  /// The system settings, to turn location on.
  Future<void> openLocationSettings() async {
    final access = await _access();
    await _location.openSettings(
      access == LocationAccess.serviceOff
          ? LocationAccess.serviceOff
          : LocationAccess.deniedForever,
    );
  }

  /// Joins an open community, or asks one that approves its members: the
  /// same calls, and the same refusals, as search results and its page.
  Future<Result<void>> join(TeamListing t) => _act(t.id, () async {
    final me = _auth.currentUser;
    if (me == null) return Result.error(Exception('Not signed in'));
    if (t.requiresApproval) {
      return _outcome(
        await _teams.requestToJoin(t.id, me),
        NearbyDone.requested,
      );
    }
    return _outcome(await _teams.joinGroup(t.id, me), NearbyDone.joined);
  });

  Future<Result<void>> followTeam(TeamListing t) => _act(t.id, () async {
    final uid = _auth.currentUser?.uid;
    if (uid == null) return Result.error(Exception('Not signed in'));
    return _outcome(
      await _follows.follow(uid, FollowTarget.team(t.id, t.name)),
      NearbyDone.following,
    );
  });

  Future<Result<void>> followAthlete(NearbyAthlete a) => _act(a.uid, () async {
    return switch (await _follows.followPerson(a.uid)) {
      Ok(:final value) => Result.ok(
        value == FollowRelation.requested
            ? NearbyDone.requested
            : NearbyDone.following,
      ),
      Error(:final error) => Result.error(error),
    };
  });

  static Result<NearbyDone> _outcome(Result<Object?> r, NearbyDone done) =>
      switch (r) {
        Ok() => Result.ok(done),
        Error(:final error) => Result.error(error),
      };

  Future<Result<void>> _act(
    String id,
    Future<Result<NearbyDone>> Function() send,
  ) async {
    if (doneFor(id) != null || !_busy.add(id)) return const Result.ok(null);
    _changed();
    final result = await send();
    _busy.remove(id);
    if (result case Ok(:final value)) _done[id] = value;
    _changed();
    return switch (result) {
      Ok() => const Result.ok(null),
      Error(:final error) => Result.error(error),
    };
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

sealed class _Lookup {
  const _Lookup();
}

class _Found extends _Lookup {
  const _Found(this.place);
  final Place place;
}

class _Nowhere extends _Lookup {
  const _Nowhere();
}

class _Failed extends _Lookup {
  const _Failed(this.error);
  final Object error;
}
