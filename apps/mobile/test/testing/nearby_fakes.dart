import 'dart:async';

import 'package:frisbee_app/data/repositories/nearby/nearby_repository.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/nearby.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';

const denver = Place(id: 'p-denver', label: 'Denver, CO');
const boulder = Place(id: 'p-boulder', label: 'Boulder, CO');
const alamosa = Place(id: 'p-alamosa', label: 'Alamosa, CO');

NearbyListing community(
  String id,
  String name, {
  bool approval = false,
  String place = 'Denver, CO',
  int? miles,
  TeamKind kind = TeamKind.community,
  bool requested = false,
}) => NearbyListing(
  requested: requested,
  listing: TeamListing(
    id: id,
    name: name,
    division: Division.mixed,
    level: CompetitionLevel.club,
    kind: kind,
    requiresApproval: approval,
  ),
  place: place,
  miles: miles,
);

NearbyListing team(
  String id,
  String name, {
  String place = 'Denver, CO',
  int? miles,
  Division division = Division.mixed,
  bool requested = false,
}) => NearbyListing(
  requested: requested,
  listing: TeamListing(
    id: id,
    name: name,
    division: division,
    level: CompetitionLevel.club,
  ),
  place: place,
  miles: miles,
);

const sam = NearbyAthlete(uid: 'a1', name: 'Sam Ortiz', place: 'Denver, CO');
const priya = NearbyAthlete(uid: 'a2', name: 'Priya Nair', place: 'Denver, CO');

/// The mockups' Denver.
NearbyPage denverPage({Place place = denver, int miles = 25}) => NearbyPage(
  place: place,
  miles: miles,
  communities: [
    community('c1', 'Denver Open Pickup'),
    community('c2', 'Mile High Pickup', approval: true),
    community(
      'c3',
      'Front Range Ultimate',
      approval: true,
      place: 'Boulder, CO',
      miles: 24,
      kind: TeamKind.organization,
    ),
  ],
  teams: [
    team('t1', 'Altitude'),
    team(
      't2',
      'Boulder Breakers',
      place: 'Boulder, CO',
      miles: 24,
      division: Division.open,
    ),
  ],
  athletes: const [sam, priya],
);

class FakeNearbyRepository implements NearbyRepository {
  @override
  bool available = true;

  /// What [searchPlaces] answers, by the query.
  final places = <String, List<PlaceMatch>>{};
  final searches = <String>[];
  Exception? searchError;

  /// What [nearestPlace] answers.
  Place? nearest = denver;
  Exception? nearestError;
  final positions = <({double lat, double lng})>[];

  /// The page for a place; by default Denver's, moved to the place asked.
  NearbyPage Function(String placeId, int miles)? pageFor;
  Exception? nearbyError;

  /// Errors for one place id only.
  final errorFor = <String, Exception>{};
  final loads = <(String, int)>[];

  /// While set for a place id, its load waits for it.
  final gates = <String, Completer<void>>{};

  /// What the profile text resolves to.
  final resolutions = <String, Place?>{};
  Exception? resolveError;
  final resolved = <String>[];

  final saved = <String, NearbyChoice>{};
  bool asked = false;

  final suggest = StreamController<bool>.broadcast();
  bool suggestOn = false;
  Exception? suggestError;
  Exception? suggestReadError;
  int suggestReads = 0;
  final suggestWrites = <bool>[];

  static const _places = {
    'p-denver': denver,
    'p-boulder': boulder,
    'p-alamosa': alamosa,
  };

  @override
  Future<Result<List<PlaceMatch>>> searchPlaces(String query) async {
    searches.add(query);
    if (searchError case final e?) return Result.error(e);
    return Result.ok(places[query] ?? const []);
  }

  @override
  Future<Result<Place?>> nearestPlace({
    required double lat,
    required double lng,
  }) async {
    positions.add((lat: lat, lng: lng));
    if (nearestError case final e?) return Result.error(e);
    return Result.ok(nearest);
  }

  @override
  Future<Result<NearbyPage>> nearby(
    String placeId,
    int miles, {
    bool finishAccount = false,
  }) async {
    loads.add((placeId, miles));
    await gates[placeId]?.future;
    if (errorFor[placeId] ?? nearbyError case final e?) return Result.error(e);
    return Result.ok(
      pageFor?.call(placeId, miles) ??
          denverPage(place: _places[placeId] ?? denver, miles: miles),
    );
  }

  @override
  Future<Result<Place?>> resolveText(String text) async {
    resolved.add(text);
    if (resolveError case final e?) return Result.error(e);
    return Result.ok(resolutions[text]);
  }

  @override
  Future<NearbyChoice> savedChoice(String uid) async =>
      saved[uid] ?? const NearbyChoice();

  @override
  Future<void> saveChoice(String uid, NearbyChoice choice) async =>
      saved[uid] = choice;

  @override
  Future<bool> locationAsked() async => asked;

  @override
  Future<void> markLocationAsked() async => asked = true;

  @override
  Stream<bool> watchSuggestNearby(String uid) async* {
    suggestReads++;
    if (suggestReadError case final e?) throw e;
    yield suggestOn;
    yield* suggest.stream;
  }

  @override
  Future<Result<void>> setSuggestNearby(bool on) async {
    suggestWrites.add(on);
    if (suggestError case final e?) return Result.error(e);
    suggestOn = on;
    suggest.add(on);
    return const Result.ok(null);
  }
}

/// The device's location, set by the test.
class FakeNearbyLocation implements LocationService {
  /// What [checkAccess] answers.
  LocationAccess access = LocationAccess.granted;

  /// What asking leads to.
  LocationAccess onRequest = LocationAccess.granted;

  /// Null is a reading that timed out.
  LocationFix? fix = LocationFix(
    lat: 39.739236,
    lng: -104.990251,
    accuracy: 1500,
    time: DateTime(2027),
  );

  int requests = 0;
  int checks = 0;
  int readings = 0;
  final opened = <LocationAccess>[];

  @override
  Future<LocationAccess> checkAccess() async {
    checks++;
    return access;
  }

  @override
  Future<LocationAccess> requestAccess() async {
    requests++;
    return access = onRequest;
  }

  @override
  Future<LocationFix?> currentCoarse({
    Duration timeLimit = const Duration(seconds: 10),
  }) async {
    readings++;
    return fix;
  }

  @override
  Stream<LocationFix> track() => throw StateError('Never tracked here');

  @override
  Future<void> openSettings(LocationAccess access) async => opened.add(access);
}
