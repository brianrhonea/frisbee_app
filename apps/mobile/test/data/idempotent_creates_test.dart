import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/calendar/calendar_repository_api.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository_firebase.dart';
import 'package:frisbee_app/data/repositories/meeting/meeting_repository_firebase.dart';
import 'package:frisbee_app/data/repositories/team/team_repository_firebase.dart';
import 'package:frisbee_app/data/repositories/team_post/team_post_repository_firebase.dart';
import 'package:frisbee_app/data/services/attachment_storage.dart';
import 'package:frisbee_app/data/services/meeting_token_service.dart';
import 'package:frisbee_app/data/services/pending_ids.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/calendar.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/meeting.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/api_fakes.dart';

/// Id-based duplicate prevention in the repositories: the same id again (a
/// retry, a double tap, a replay) is the same create; never a second one.
void main() {
  const me = AppUser(uid: 'u1', displayName: 'Me');

  group('ActionId', () {
    test('is minted once, 20 letters and digits, until reset', () {
      final a = ActionId();
      expect(a.value, a.value);
      expect(a.value, matches(RegExp(r'^[A-Za-z0-9]{20}$')));
      final first = a.value;
      a.reset();
      expect(a.value, isNot(first));
    });
  });

  group('direct Firestore creates', () {
    late FakeFirebaseFirestore db;

    setUp(() => db = FakeFirebaseFirestore());

    test('a meeting written twice under one id is one meeting', () async {
      final repo = MeetingRepositoryFirebase(
        tokens: MeetingTokenService(projectId: 'p'),
        firestore: db,
      );
      final meeting = TeamMeeting(
        id: '',
        title: 'Film',
        startsAt: DateTime(2030, 1, 1, 19),
      );
      final a = await repo.saveMeeting('t1', meeting, 'u1', id: 'mtg1');
      final b = await repo.saveMeeting('t1', meeting, 'u1', id: 'mtg1');
      expect((a as Ok<String>).value, 'mtg1');
      expect((b as Ok<String>).value, 'mtg1');
      expect(
        (await db.collection('teams/t1/meetings').get()).docs,
        hasLength(1),
      );
    });

    test('a meeting message sent twice under one id is one message', () async {
      final repo = MeetingRepositoryFirebase(
        tokens: MeetingTokenService(projectId: 'p'),
        firestore: db,
      );
      for (var i = 0; i < 2; i++) {
        final r = await repo.sendMessage(
          't1',
          'm1',
          author: me,
          text: 'hi',
          id: 'msg1',
        );
        expect(r, isA<Ok>());
      }
      final docs =
          (await db.collection('teams/t1/meetings/m1/messages').get()).docs;
      expect(docs.map((d) => d.id), ['msg1']);
    });

    test('a chat room and folder keep the id they were given', () async {
      final repo = ChatRepositoryFirebase(
        firestore: db,
        attachments: AttachmentStorage(),
      );
      const room = ChatRoom(id: '', name: 'Games');
      final a = await repo.saveRoom('t1', room, 'u1', id: 'room1');
      final b = await repo.saveRoom('t1', room, 'u1', id: 'room1');
      expect((a as Ok<String>).value, 'room1');
      expect((b as Ok<String>).value, 'room1');
      final rooms = (await db.collection('teams/t1/chats').get()).docs;
      expect(rooms.where((d) => d.id == 'room1'), hasLength(1));
    });
  });

  group('API creates', () {
    late FakeApi api;
    late FakeFirebaseFirestore db;

    setUp(() {
      api = FakeApi();
      db = FakeFirebaseFirestore();
    });

    test('a calendar sends a 20-character client id, never the uid', () async {
      final id = ActionId().value;
      api.on(
        'POST /v1/me/calendars',
        reply({
          'id': id,
          'name': 'Club',
          'color': 'blue',
          'owner': {'uid': 'u1', 'name': 'Me'},
          'role': 'owner',
        }, 201),
      );
      final repo = CalendarRepositoryApi(api: api.client());
      final r = await repo.create('Club', CalendarColor.blue, id: id);
      expect(r, isA<Ok>());
      final sent = api.bodyOf('POST /v1/me/calendars');
      expect(sent['id'], matches(RegExp(r'^[A-Za-z0-9]{20}$')));
      expect(sent['id'], isNot('u1'));
    });

    test(
      'a 409 on a calendar replay returns the calendar already made',
      () async {
        api.on(
          'POST /v1/me/calendars',
          apiError(409, 'already_exists', 'Already there.'),
        );
        api.on(
          'GET /v1/me/calendars',
          reply({
            'calendars': [
              {
                'id': 'cal12345678901234567',
                'name': 'Club',
                'color': 'blue',
                'owner': {'uid': 'u1', 'name': 'Me'},
                'role': 'owner',
              },
            ],
          }),
        );
        final repo = CalendarRepositoryApi(api: api.client());
        final r = await repo.create(
          'Club',
          CalendarColor.blue,
          id: 'cal12345678901234567',
        );
        expect(r, isA<Ok<CalendarInfo>>());
      },
    );

    test('a 409 on a team-post comment with an id counts as sent', () async {
      api.on(
        'POST /v1/teams/t1/posts/p1/comments',
        apiError(409, 'already_exists', 'Already there.'),
      );
      final repo = TeamPostRepositoryFirebase(
        attachments: AttachmentStorage(),
        firestore: db,
        api: api.client(),
      );
      expect(await repo.addComment('t1', 'p1', 'hi', id: 'c1'), isA<Ok>());
      // Without an id there is nothing it could be a replay of.
      expect(await repo.addComment('t1', 'p1', 'hi'), isA<Error>());
      expect(api.to('POST /v1/teams/t1/posts/p1/comments').first.body, {
        'body': 'hi',
        'id': 'c1',
      });
    });

    test('a 409 on a team create is never a success', () async {
      api.on(
        'POST /v1/teams',
        apiError(409, 'already_exists', 'There\'s already a team.'),
      );
      final repo = TeamRepositoryFirebase(
        attachments: AttachmentStorage(),
        firestore: db,
        api: api.client(),
      );
      final r = await repo.createTeam(
        const NewTeam(
          name: 'Haze',
          division: Division.open,
          level: CompetitionLevel.club,
        ),
        me,
        id: 'team1',
      );
      expect(r, isA<Error<String>>());
      expect(api.bodyOf('POST /v1/teams')['id'], 'team1');
    });

    test('a team create replay (201, same id) is one team', () async {
      api.on('POST /v1/teams', reply({'id': 'team1'}, 201));
      final repo = TeamRepositoryFirebase(
        attachments: AttachmentStorage(),
        firestore: db,
        api: api.client(),
      );
      const team = NewTeam(
        name: 'Haze',
        division: Division.open,
        level: CompetitionLevel.club,
      );
      final a = await repo.createTeam(team, me, id: 'team1');
      final b = await repo.createTeam(team, me, id: 'team1');
      expect((a as Ok<String>).value, 'team1');
      expect((b as Ok<String>).value, 'team1');
    });
  });
}
