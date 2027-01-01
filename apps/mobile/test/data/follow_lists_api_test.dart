import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository_firebase.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/api_fakes.dart';

/// The follower and following lists through the API
/// (contracts/follow-lists.md): each route, its query and how answers and
/// errors come back.
void main() {
  late FakeApi api;
  late FollowRepositoryFirebase repo;

  setUp(() {
    api = FakeApi();
    repo = FollowRepositoryFirebase(
      firestore: FakeFirebaseFirestore(),
      api: api.client(),
    );
  });

  T ok<T>(Result<T> r) => (r as Ok<T>).value;
  String codeOf(Result<Object?> r) =>
      ((r as Error<Object?>).error as ApiException).code;

  Map<String, Object?> person(String uid, [String relation = 'none']) => {
    'uid': uid,
    'name': 'Name $uid',
    'username': 'user$uid',
    'photoUrl': null,
    'private': false,
    'relation': relation,
  };

  test('followers: GET, and the page it answers', () async {
    api.on(
      'GET /v1/players/p1/followers',
      reply({
        'mutual': [person('a', 'following')],
        'mutualCount': 8,
        'people': [
          {...person('b', 'requested'), 'private': true, 'username': null},
        ],
        'next': 'b',
      }),
    );
    final page = ok(await repo.followList('p1', FollowListKind.followers));
    expect(api.sent.single.method, 'GET');
    expect(api.sent.single.path, '/v1/players/p1/followers');
    expect(page.mutualCount, 8);
    expect(page.mutual.single.relation, FollowRelation.following);
    expect(page.people.single.relation, FollowRelation.requested);
    expect(page.people.single.isPrivate, isTrue);
    expect(page.people.single.username, isNull);
    expect(page.next, 'b');
  });

  test('following with a cursor or a search sends them in the query', () async {
    await repo.followList('p1', FollowListKind.following, after: 'z9');
    await repo.followList('p1', FollowListKind.following, query: 'jo & a');
    expect(api.sent[0].path, '/v1/players/p1/following?after=z9');
    expect(api.sent[1].path, '/v1/players/p1/following?q=jo+%26+a');
  });

  test('private and unknown players come back as their error codes', () async {
    api.on(
      'GET /v1/players/p1/followers',
      apiError(403, 'permission_denied', 'This profile is private.'),
    );
    api.on(
      'GET /v1/players/p2/followers',
      apiError(404, 'not_found', 'No such player.'),
    );
    expect(
      codeOf(await repo.followList('p1', FollowListKind.followers)),
      'permission_denied',
    );
    expect(
      codeOf(await repo.followList('p2', FollowListKind.followers)),
      'not_found',
    );
  });

  test('rubbish in an answer is left out, not thrown on', () async {
    api.on(
      'GET /v1/players/p1/followers',
      reply({
        'mutual': 'no',
        'mutualCount': 'many',
        'people': [
          1,
          {'uid': 5},
          {'uid': 'x', 'name': 3, 'relation': 'enemy'},
        ],
        'next': 7,
      }),
    );
    final page = ok(await repo.followList('p1', FollowListKind.followers));
    expect(page.mutual, isEmpty);
    expect(page.mutualCount, 0);
    expect(page.people.single.name, 'Player');
    expect(page.people.single.relation, FollowRelation.none);
    expect(page.next, isNull);
  });

  test('followed-by: up to three people and the count', () async {
    api.on(
      'GET /v1/players/p1/followed-by',
      reply({
        'people': [person('a'), person('b'), person('c'), person('d')],
        'count': 8,
      }),
    );
    final by = ok(await repo.followedBy('p1'));
    expect(by.people.map((p) => p.uid), ['a', 'b', 'c']);
    expect(by.count, 8);
  });

  test('an older server answers 404 for followed-by: an error', () async {
    api.on(
      'GET /v1/players/p1/followed-by',
      apiError(404, 'not_found', 'Not found.'),
    );
    expect(codeOf(await repo.followedBy('p1')), 'not_found');
  });

  test('following from a list: PUT /v1/follows, and what it became', () async {
    api.on('PUT /v1/follows', [
      reply({'key': 'user_a', 'status': 'following'}),
      reply({'key': 'user_b', 'status': 'requested'}),
    ]);
    expect(ok(await repo.followPerson('a')), FollowRelation.following);
    expect(ok(await repo.followPerson('b')), FollowRelation.requested);
    expect(api.sent.first.body, {
      'type': 'user',
      'targetId': 'a',
      'notify': false,
    });
  });

  test("followed-by's posts: a count, or null when missing or not one", () {
    int? posts(Object? v) => FollowedBy.fromMap({'posts': v}).posts;
    expect(posts(50), 50);
    expect(posts(0), 0);
    expect([posts(null), posts('3'), posts(-1)], everyElement(isNull));
  });

  test('removing a follower: DELETE /v1/me/followers/:uid', () async {
    expect(await repo.removeFollower('a'), isA<Ok<void>>());
    expect(api.sent.single.method, 'DELETE');
    expect(api.sent.single.path, '/v1/me/followers/a');
  });

  test('offline is unavailable', () async {
    api.offline = true;
    expect(
      codeOf(await repo.followList('p1', FollowListKind.followers)),
      'unavailable',
    );
  });
}
