import 'team.dart';

/// "Near you" on Discover (docs/specifications/contracts/near-you.md): the
/// shapes of packages/shared/src/nearby.ts. Everything is at city level.

/// The API's code (a 400) for a place its list no longer has.
const unknownPlaceCode = 'unknown_place';

/// The distances offered, in miles.
const nearbyMiles = [10, 25, 50, 100];
const defaultNearbyMiles = 25;

/// Shortest and longest text `GET /v1/places?q=` takes.
const placeQueryMin = 2;
const placeQueryMax = 60;

/// A city people can look around.
class Place {
  const Place({required this.id, required this.label});

  static Place? fromJson(Object? json) => switch (json) {
    {'id': final String id, 'label': final String label}
        when id.isNotEmpty && label.isNotEmpty =>
      Place(id: id, label: label),
    _ => null,
  };

  final String id;

  /// "Boulder, CO", or "Toronto, Canada" outside the United States.
  final String label;

  /// "Boulder", for "players in Boulder".
  String get city => label.split(',').first.trim();

  @override
  bool operator ==(Object other) =>
      other is Place && other.id == id && other.label == label;

  @override
  int get hashCode => Object.hash(id, label);
}

/// One answer of the place search.
class PlaceMatch {
  const PlaceMatch({required this.place, this.detail = ''});

  final Place place;

  /// "United States", or "ZIP code 80302" when that is what matched.
  final String detail;
}

/// A team or community near the place.
class NearbyListing {
  const NearbyListing({
    required this.listing,
    required this.place,
    this.miles,
    this.requested = false,
  });

  static NearbyListing? fromJson(Object? json) {
    if (json case {
      'listing': final Map<Object?, Object?> l,
      'place': final String place,
    }) {
      final id = l['id'];
      if (id is! String || id.isEmpty) return null;
      final miles = json['miles'];
      return NearbyListing(
        listing: _listing(id, l),
        place: place,
        miles: miles is num ? miles.round() : null,
        requested: json['requested'] == true,
      );
    }
    return null;
  }

  static TeamListing _listing(String id, Map<Object?, Object?> m) {
    String text(String key) => m[key] is String ? m[key] as String : '';
    final kind = TeamKind.values.asNameMap()[text('kind')] ?? TeamKind.team;
    return TeamListing(
      id: id,
      name: text('name'),
      division: Division.values.asNameMap()[text('division')] ?? Division.mixed,
      level:
          CompetitionLevel.values.asNameMap()[text('level')] ??
          CompetitionLevel.club,
      city: text('city'),
      kind: kind,
      description: text('description'),
      requiresApproval: m['requiresApproval'] == true,
      publicPage: m['publicPage'] != false,
      allowJoinRequests: m['allowJoinRequests'] == true,
      coverPreset: m['coverPreset'] is String
          ? m['coverPreset'] as String
          : null,
    );
  }

  final TeamListing listing;

  /// Where it is, for the card.
  final String place;

  /// Whole miles between the two cities; null in the same city.
  final int? miles;

  /// The member already asked to join: the card shows "Requested".
  final bool requested;

  /// "Denver, CO", or "Boulder, CO · 24 mi".
  String get placeLine => miles == null ? place : '$place · $miles mi';
}

/// An athlete who chose to be suggested. Never a distance.
class NearbyAthlete {
  const NearbyAthlete({
    required this.uid,
    required this.name,
    required this.place,
    this.username,
    this.photoUrl,
  });

  static NearbyAthlete? fromJson(Object? json) {
    if (json case {
      'uid': final String uid,
      'name': final String name,
    } when uid.isNotEmpty) {
      return NearbyAthlete(
        uid: uid,
        name: name,
        place: json['place'] is String ? json['place'] as String : '',
        username: json['username'] is String
            ? json['username'] as String
            : null,
        photoUrl: json['photoUrl'] is String
            ? json['photoUrl'] as String
            : null,
      );
    }
    return null;
  }

  final String uid;
  final String name;
  final String place;
  final String? username;
  final String? photoUrl;
}

/// What is around a place.
class NearbyPage {
  const NearbyPage({
    required this.place,
    required this.miles,
    this.communities = const [],
    this.teams = const [],
    this.athletes = const [],
    this.farther = const [],
  });

  /// Throws [FormatException] for an answer that isn't a page.
  factory NearbyPage.fromJson(Map<String, Object?> json) {
    final place = Place.fromJson(json['place']);
    final miles = json['miles'];
    if (place == null || miles is! num) {
      throw const FormatException('Not a nearby page');
    }
    List<T> list<T>(String key, T? Function(Object?) parse) => [
      for (final item in (json[key] as List?) ?? const []) ?parse(item),
    ];
    return NearbyPage(
      place: place,
      miles: miles.round(),
      communities: list('communities', NearbyListing.fromJson),
      teams: list('teams', NearbyListing.fromJson),
      athletes: list('athletes', NearbyAthlete.fromJson),
      farther: list('farther', NearbyListing.fromJson),
    );
  }

  final Place place;
  final int miles;

  /// Nearest first.
  final List<NearbyListing> communities;
  final List<NearbyListing> teams;
  final List<NearbyAthlete> athletes;

  /// Only when there are no communities and no teams.
  final List<NearbyListing> farther;

  /// Nothing to join or follow as a team or community within [miles].
  bool get nothingFound => communities.isEmpty && teams.isEmpty;
}

/// Where to look: around the device, or a city the user picked.
enum NearbyMode { current, chosen }

/// What the device keeps for one account: the mode, the city (never a
/// position) and the distance.
class NearbyChoice {
  const NearbyChoice({
    this.mode = NearbyMode.current,
    this.place,
    this.miles = defaultNearbyMiles,
    this.locatedAt,
  });

  factory NearbyChoice.fromJson(Object? json) {
    if (json is! Map) return const NearbyChoice();
    final miles = json['miles'];
    return NearbyChoice(
      mode: NearbyMode.values.asNameMap()[json['mode']] ?? NearbyMode.current,
      place: Place.fromJson(json['place']),
      miles: nearbyMiles.contains(miles) ? miles as int : defaultNearbyMiles,
      locatedAt: DateTime.tryParse('${json['locatedAt']}'),
    );
  }

  final NearbyMode mode;

  /// The chosen city, or the last one worked out from the device.
  final Place? place;
  final int miles;

  /// When the device's position was last read (current mode).
  final DateTime? locatedAt;

  Map<String, Object?> toJson() => {
    'mode': mode.name,
    if (place case final p?) 'place': {'id': p.id, 'label': p.label},
    'miles': miles,
    'locatedAt': ?locatedAt?.toUtc().toIso8601String(),
  };
}
