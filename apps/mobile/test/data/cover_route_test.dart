import 'dart:convert';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/team/team_repository_firebase.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/attachment_storage.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test(
    'the API save is PUT /v1/teams/<id>/cover with only coverPreset',
    () async {
      final sent = <http.Request>[];
      final repo = TeamRepositoryFirebase(
        attachments: AttachmentStorage(),
        firestore: FakeFirebaseFirestore(),
        api: ApiClient(
          baseUrl: Uri.parse('https://api.test'),
          auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'u1')),
          client: MockClient((req) async {
            sent.add(req);
            return http.Response(
              jsonEncode({'coverPreset': 'park'}),
              200,
              headers: {'content-type': 'application/json'},
            );
          }),
        ),
      );
      final team = Team.fromMap('t9', {'name': 'Haze', 'city': 'Reno'});
      expect(await repo.setCoverPreset(team, 'park'), isA<Ok<void>>());
      expect(sent.single.method, 'PUT');
      expect(sent.single.url.path, '/v1/teams/t9/cover');
      expect(jsonDecode(sent.single.body), {'coverPreset': 'park'});
    },
  );

  test(
    'without the API, only coverPreset is written to team and listing',
    () async {
      final db = FakeFirebaseFirestore();
      await db.collection('teams').doc('t9').set({
        'name': 'Haze',
        'city': 'Reno',
      });
      await db.collection('teamDirectory').doc('t9').set({
        'name': 'Haze',
        'city': 'Reno',
      });
      final repo = TeamRepositoryFirebase(
        attachments: AttachmentStorage(),
        firestore: db,
      );
      final team = Team.fromMap('t9', {'name': 'Haze', 'city': 'Reno'});
      expect(await repo.setCoverPreset(team, 'park'), isA<Ok<void>>());
      for (final c in ['teams', 'teamDirectory']) {
        final d = (await db.collection(c).doc('t9').get()).data()!;
        expect(d['coverPreset'], 'park', reason: c);
        expect(d['name'], 'Haze', reason: c);
      }
    },
  );
}
