import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/utils/result.dart';

/// Someone in a follow list, on synthetic data.
FollowPerson listPerson(
  String uid,
  String name, {
  String? username,
  bool isPrivate = false,
  FollowRelation relation = FollowRelation.none,
}) => FollowPerson(
  uid: uid,
  name: name,
  username: username ?? name.toLowerCase().replaceAll(' ', ''),
  isPrivate: isPrivate,
  relation: relation,
);

Result<FollowListPage> listPage({
  List<FollowPerson> mutual = const [],
  int? mutualCount,
  List<FollowPerson> people = const [],
  String? next,
}) => Result.ok(
  FollowListPage(
    mutual: mutual,
    mutualCount: mutualCount ?? mutual.length,
    people: people,
    next: next,
  ),
);

const _following = FollowRelation.following;

/// The mock-ups' followers: three you follow, four you don't.
Result<FollowListPage> followersPage() => listPage(
  mutual: [
    listPerson('so', 'Sam Ortiz', relation: _following),
    listPerson('jp', 'Jo Park', relation: _following),
    listPerson('ak', 'Alex Kim', relation: _following),
  ],
  mutualCount: 8,
  people: [
    listPerson('rc', 'Riley Chen', username: 'rileyc'),
    listPerson(
      'dn',
      'Dev Nair',
      isPrivate: true,
      relation: FollowRelation.requested,
    ),
    listPerson('lb', 'Lena Brandt', username: 'lenab'),
    listPerson('tw', 'Theo Wells'),
  ],
);

Result<FollowListPage> followingPage() => listPage(
  mutual: [
    listPerson('so', 'Sam Ortiz', relation: _following),
    listPerson('cm', 'Cam Moss', relation: _following),
  ],
  mutualCount: 12,
  people: [
    listPerson('lb', 'Lena Brandt', username: 'lenab'),
    listPerson('hv', 'Hugo Vance', username: 'hugov', isPrivate: true),
    listPerson('tw', 'Theo Wells'),
  ],
);

Result<FollowListPage> ownFollowersPage() => listPage(
  mutual: [
    listPerson('so', 'Sam Ortiz', relation: _following),
    listPerson('jp', 'Jo Park', relation: _following),
  ],
  mutualCount: 31,
  people: [
    listPerson('rc', 'Riley Chen', username: 'rileyc'),
    listPerson('hv', 'Hugo Vance', username: 'hugov', isPrivate: true),
    listPerson('lb', 'Lena Brandt', username: 'lenab'),
  ],
);

FollowedBy followedBy(List<String> names, {int? count, int? posts}) =>
    FollowedBy(
      people: [for (final n in names) listPerson(n, n, username: n)],
      count: count ?? names.length,
      posts: posts,
    );
