// Followers and following lists and "Followed by"
// (docs/specifications/contracts/follow-lists.md; the types at the end of
// packages/shared/src/follows.ts).

/// Which of a player's two lists.
enum FollowListKind { followers, following }

/// What the signed-in member is to someone in a list.
enum FollowRelation { self, following, requested, none }

/// Shortest and longest search, after trimming.
const followListSearchMin = 2;
const followListSearchMax = 50;

/// The most people one search answers with.
const followListSearchLimit = 50;

/// Someone in a follow list: their card only, even when they're private.
class FollowPerson {
  const FollowPerson({
    required this.uid,
    required this.name,
    this.username,
    this.photoUrl,
    this.isPrivate = false,
    this.relation = FollowRelation.none,
  });

  final String uid;
  final String name;
  final String? username;
  final String? photoUrl;
  final bool isPrivate;
  final FollowRelation relation;

  FollowPerson copyWith({FollowRelation? relation}) => FollowPerson(
    uid: uid,
    name: name,
    username: username,
    photoUrl: photoUrl,
    isPrivate: isPrivate,
    relation: relation ?? this.relation,
  );

  /// Null for anything without a uid; other fields of the wrong kind are
  /// left out rather than thrown on.
  static FollowPerson? tryParse(Object? json) {
    if (json is! Map) return null;
    final uid = json['uid'];
    if (uid is! String || uid.isEmpty) return null;
    String? text(Object? v) => v is String && v.isNotEmpty ? v : null;
    return FollowPerson(
      uid: uid,
      name: text(json['name']) ?? 'Player',
      username: text(json['username']),
      photoUrl: text(json['photoUrl']),
      isPrivate: json['private'] == true,
      relation:
          FollowRelation.values.asNameMap()[json['relation']] ??
          FollowRelation.none,
    );
  }

  static List<FollowPerson> listOf(Object? json) => [
    if (json is List)
      for (final j in json) ?tryParse(j),
  ];
}

/// One page of a follower or following list.
class FollowListPage {
  const FollowListPage({
    this.mutual = const [],
    this.mutualCount = 0,
    this.people = const [],
    this.next,
  });

  /// First page only: the ones the member also follows.
  final List<FollowPerson> mutual;
  final int mutualCount;

  /// Everyone else (with a search: everyone who matches).
  final List<FollowPerson> people;

  /// The cursor for the next page, or null at the end.
  final String? next;

  factory FollowListPage.fromMap(Map<String, Object?> map) {
    final mutual = FollowPerson.listOf(map['mutual']);
    final count = map['mutualCount'];
    final next = map['next'];
    return FollowListPage(
      mutual: mutual,
      mutualCount: count is num ? count.toInt() : mutual.length,
      people: FollowPerson.listOf(map['people']),
      next: next is String && next.isNotEmpty ? next : null,
    );
  }
}

/// People the member follows who follow a player.
class FollowedBy {
  const FollowedBy({this.people = const [], this.count = 0, this.posts});

  /// At most 3.
  final List<FollowPerson> people;

  /// All of them, including [people].
  final int count;

  /// How many posts a private profile has (the API stops at 50); null on a
  /// public one, and from an older server.
  final int? posts;

  bool get isEmpty => people.isEmpty;

  factory FollowedBy.fromMap(Map<String, Object?> map) {
    final people = FollowPerson.listOf(map['people']).take(3).toList();
    final count = map['count'];
    final n = count is num ? count.toInt() : 0;
    return FollowedBy(
      people: people,
      count: n < people.length ? people.length : n,
      posts: switch (map['posts']) {
        final num p when p >= 0 => p.toInt(),
        _ => null,
      },
    );
  }
}
