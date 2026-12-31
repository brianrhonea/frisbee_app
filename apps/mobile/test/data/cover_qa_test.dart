import 'dart:convert';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/team/team_repository_firebase.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/attachment_storage.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

// Independent QA of the cover design picker (app): what a cover change sends
// to PUT /v1/teams/:id/cover for a team, a pickup community and a school or
// club (the body carries the design and nothing else), and id edge cases that must
// match the website. Synthetic data, no network.
void main() {
  late List<({String method, String path, Object? body})> sent;
  late FakeFirebaseFirestore db;
  var status = 200;

  TeamRepositoryFirebase repo() => TeamRepositoryFirebase(
    attachments: AttachmentStorage(),
    firestore: db,
    api: ApiClient(
      baseUrl: Uri.parse('https://api.test'),
      auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'u1')),
      client: MockClient((req) async {
        sent.add((
          method: req.method,
          path: req.url.path,
          body: req.body.isEmpty ? null : jsonDecode(req.body),
        ));
        return http.Response(
          jsonEncode(status == 200 ? <String, Object?>{} : {'error': 'no'}),
          status,
          headers: {'content-type': 'application/json'},
        );
      }),
    ),
  );

  setUp(() {
    sent = [];
    status = 200;
    db = FakeFirebaseFirestore();
  });

  group('setCoverPreset sends only the design to the cover-only route', () {
    Map<String, Object?> only() {
      expect(sent, hasLength(1));
      expect(sent.single.method, 'PUT');
      return (sent.single.body as Map).cast<String, Object?>();
    }

    test('a team with odd names: the name is never resent', () async {
      final team = Team.fromMap('t1', {
        'name': '  Haze & Co. «A»',
        'division': 'women',
        'level': 'youth',
        'city': 'São Paulo',
        'ownerId': 'u1',
        'members': {'u1': 'owner'},
        'memberIds': ['u1'],
        'description': 'ignored for a team',
      });
      final r = await repo().setCoverPreset(team, 'solid-teal');
      expect(r, isA<Ok<void>>());
      expect(sent.single.path, '/v1/teams/t1/cover');
      expect(only(), {'coverPreset': 'solid-teal'});
    });

    test(
      'a team with no level or division stored sends nothing else',
      () async {
        final team = Team.fromMap('t2', {'name': 'Old', 'city': 'X'});
        await repo().setCoverPreset(team, 'park');
        expect(sent.single.path, '/v1/teams/t2/cover');
        expect(only(), {'coverPreset': 'park'});
      },
    );

    test('a pickup community: no group fields resent', () async {
      final group = Team.fromMap('g1', {
        'name': 'Sunday Pickup',
        'kind': 'community',
        'city': 'Reno',
        'description': 'Come play',
        'requiresApproval': true,
      });
      await repo().setCoverPreset(group, 'grad-ocean');
      expect(sent.single.path, '/v1/teams/g1/cover');
      expect(only(), {'coverPreset': 'grad-ocean'});
    });

    test('a school or club: Remove sends null', () async {
      final org = Team.fromMap('org1', {
        'name': "St. Mary's",
        'division': 'mixed',
        'level': 'youth',
        'kind': 'organization',
      });
      await repo().setCoverPreset(org, null);
      expect(sent.single.path, '/v1/teams/org1/cover');
      final body = only();
      expect(body.keys, ['coverPreset']);
      expect(body['coverPreset'], isNull, reason: 'Remove sends null');
    });

    test('a refused save comes back as an error, not an exception', () async {
      status = 403;
      final team = Team.fromMap('t1', {'name': 'Haze'});
      final r = await repo().setCoverPreset(team, 'park');
      expect(r, isA<Error<void>>());
    });
  });

  group('ids the website treats the same way', () {
    test('a trailing newline, a path and a number are not design ids', () {
      expect(isWellFormedCoverId('beach\n'), isFalse);
      expect(isWellFormedCoverId('beach/../x'), isFalse);
      expect(isWellFormedCoverId(7), isFalse);
      final c = effectiveCover(coverPreset: 'beach\n', docId: 'd1');
      expect(c, isA<CoverDesign>());
      expect((c as CoverDesign).id, 'golden-hour');
      expect(c.known, isTrue);
    });

    test(
      'a 40-character id is a newer design, a 41-character one is ignored',
      () {
        final ok = 'x' * 40;
        final bad = 'x' * 41;
        expect(
          (effectiveCover(coverPreset: ok, docId: 'd1') as CoverDesign).known,
          isFalse,
        );
        expect(
          (effectiveCover(coverPreset: bad, docId: 'd1') as CoverDesign).id,
          'golden-hour',
        );
      },
    );

    test('the default is never one the picker cannot show', () {
      for (final id in ['', 'a', 'uid_123', '日本語チーム', 'x' * 200]) {
        expect(isCoverPresetId(defaultCoverPreset(id)), isTrue, reason: id);
      }
    });
  });
}
