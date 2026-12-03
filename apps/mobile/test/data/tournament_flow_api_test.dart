import 'dart:convert';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/hosted_tournament/hosted_tournament_repository_firebase.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/feature_flags.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// The respond flow and the run sheet's writes: the paths and bodies the
/// API takes (entryRequestSchema, entryRosterRequestSchema,
/// seedsRequestSchema, publishAllRequestSchema), and the Firestore path
/// while `use_api_tournaments` is off.
void main() {
  late FakeFirebaseFirestore db;
  late List<Map<String, Object?>> sent;
  late http.Response Function() answer;

  HostedTournamentRepositoryFirebase repo({
    bool api = true,
    bool flag = true,
  }) => HostedTournamentRepositoryFirebase(
    firestore: db,
    flags: FeatureFlags.fixed({'use_api_tournaments': flag}),
    api: api
        ? ApiClient(
            baseUrl: Uri.parse('https://api.test'),
            auth: MockFirebaseAuth(
              signedIn: true,
              mockUser: MockUser(uid: 'cap'),
            ),
            client: MockClient((req) async {
              sent.add({
                'method': req.method,
                'path': req.url.path,
                if (req.body.isNotEmpty) 'body': jsonDecode(req.body),
              });
              return answer();
            }),
          )
        : null,
  );

  setUp(() {
    db = FakeFirebaseFirestore();
    sent = [];
    answer = () => http.Response('', 204);
  });

  test(
    'respond, roster, decline, seeds and publish all call the API',
    () async {
      final r = repo();
      answer = () => http.Response(jsonEncode({'status': 'waitlisted'}), 200);
      final status = await r.respond(
        'x',
        't1',
        divisionId: 'd1',
        captainIds: ['cap'],
      );
      expect((status as Ok<EntryStatus>).value, EntryStatus.waitlisted);
      answer = () => http.Response('', 204);
      expect(await r.saveRoster('x', 't1', ['p1', 'p2']), isA<Ok<void>>());
      expect(await r.declineInvite('x', 't1'), isA<Ok<void>>());
      expect(await r.saveSeeds('x', 'd1', ['a', 'b']), isA<Ok<void>>());
      expect(
        await r.saveSeeds('x', 'd1', ['a', 'b'], confirm: true),
        isA<Ok<void>>(),
      );
      const game = GroupGame(
        id: 'g1',
        order: 0,
        stage: GameStage.pool,
        round: 1,
        label: 'Round 1',
        teamA: 'a',
        teamB: 'b',
      );
      expect(
        await r.publishAll('x', {
          'd1': [game],
        }),
        isA<Ok<void>>(),
      );
      expect(sent.map((s) => '${s['method']} ${s['path']}'), [
        'PUT /v1/tournaments/x/entries/t1',
        'PUT /v1/tournaments/x/entries/t1/roster',
        'PUT /v1/tournaments/x/entries/t1/status',
        'PUT /v1/tournaments/x/divisions/d1/seeds',
        'PUT /v1/tournaments/x/divisions/d1/seeds',
        'PUT /v1/tournaments/x/schedule',
      ]);
      expect(sent[0]['body'], {
        'divisionId': 'd1',
        'captainIds': ['cap'],
      });
      expect(sent[1]['body'], {
        'playerIds': ['p1', 'p2'],
      });
      expect(sent[2]['body'], {'status': 'withdrawn', 'reason': 'declined'});
      expect(sent[3]['body'], {
        'seeds': ['a', 'b'],
      });
      expect(sent[4]['body'], {
        'seeds': ['a', 'b'],
        'confirm': true,
      });
      final divisions = (sent[5]['body'] as Map)['divisions'] as List;
      expect(divisions.single['divisionId'], 'd1');
      expect((divisions.single['games'] as List).single['id'], 'g1');
    },
  );

  test(
    'with the flag off, seeds, answers and declines write Firestore',
    () async {
      final r = repo(flag: false);
      await db.doc('tournaments/x/divisions/d1').set({
        'seeds': ['b', 'a'],
        'seedsConfirmedAt': DateTime(2026, 11, 20),
      });
      await db.doc('tournaments/x/entries/t1').set({
        'teamName': 'Northside',
        'divisionId': 'd1',
        'status': 'invited',
        'captainIds': <String>[],
      });
      expect(await r.saveSeeds('x', 'd1', ['a', 'b']), isA<Ok<void>>());
      final d = (await db.doc('tournaments/x/divisions/d1').get()).data()!;
      expect(d['seeds'], ['a', 'b']);
      expect(d['seedsConfirmedAt'], isNull);

      final status = await r.respond(
        'x',
        't1',
        divisionId: 'd1',
        captainIds: ['cap'],
      );
      expect((status as Ok<EntryStatus>).value, EntryStatus.applied);
      expect(
        (await db.doc('tournaments/x/entries/t1').get()).data()!['status'],
        'applied',
      );

      expect(await r.declineInvite('x', 't1'), isA<Ok<void>>());
      final e = (await db.doc('tournaments/x/entries/t1').get()).data()!;
      expect(e['status'], 'withdrawn');
      expect(e['reason'], 'declined');
      expect(sent, isEmpty);
    },
  );

  group('event create and edit', () {
    HostedTournament event({String id = ''}) {
      final base = HostedTournament(
        id: id,
        hostId: 'sq',
        hostName: 'Squad',
        name: 'Spring Fling',
        startsOn: DateTime.utc(2027, 5, 1, 15),
        endsOn: DateTime.utc(2027, 5, 2, 15),
        location: 'City Park',
      );
      return base.copyWith(format: EventFormat.usual(base));
    }

    test(
      'create POSTs the website\'s request, with the id and enterHost',
      () async {
        final r = repo();
        answer = () => http.Response(
          jsonEncode({'id': 'new1', 'hostEntered': false}),
          201,
        );
        expect(r.savesEventsWithApi, isTrue);
        final saved = await r.saveEvent(
          event(),
          id: 'new1',
          divisions: [Division.women, Division.mixed],
          enterHost: true,
        );
        final v = (saved as Ok<({String id, bool? hostEntered})>).value;
        expect(v.id, 'new1');
        expect(v.hostEntered, isFalse);
        final call = sent.single;
        expect(call['method'], 'POST');
        expect(call['path'], '/v1/tournaments');
        final body = call['body'] as Map;
        expect(body['hostId'], 'sq');
        expect(body['kind'], 'tournament');
        expect(body['entryType'], 'teams');
        expect(body['enterHost'], isTrue);
        expect(body['id'], 'new1');
        // Mixed before Women, in the shared order; dates as ISO strings.
        expect(body['divisions'], ['mixed', 'women']);
        expect(body['startsOn'], '2027-05-01T15:00:00.000Z');
        expect(body['name'], 'Spring Fling');
        expect((body['format'] as Map)['level'], isA<String>());
        expect(
          ((body['format'] as Map)['settings'] as Map)['startsAt'],
          isA<String>(),
        );
        expect(body.containsKey('status'), isFalse);
        expect(body.containsKey('hostName'), isFalse);
      },
    );

    test('a replayed create is a success', () async {
      final r = repo();
      answer = () => http.Response(
        jsonEncode({
          'error': {'code': 'already_exists', 'message': 'Already there.'},
        }),
        409,
      );
      final saved = await r.saveEvent(
        event(),
        id: 'new1',
        divisions: [Division.mixed],
      );
      expect((saved as Ok<({String id, bool? hostEntered})>).value.id, 'new1');
    });

    test('an edit PATCHes the event; a 412 comes back as an error', () async {
      final r = repo();
      final saved = await r.saveEvent(
        event(id: 'x'),
        divisions: [Division.mixed],
      );
      expect((saved as Ok<({String id, bool? hostEntered})>).value.id, 'x');
      expect(sent.single['method'], 'PATCH');
      expect(sent.single['path'], '/v1/tournaments/x');
      expect((sent.single['body'] as Map).containsKey('hostId'), isFalse);
      answer = () => http.Response(
        jsonEncode({
          'error': {
            'code': 'failed_precondition',
            'message': "Teams have entered Mixed; its level can't change.",
          },
        }),
        412,
      );
      final bad = await r.saveEvent(
        event(id: 'x'),
        divisions: [Division.mixed],
      );
      expect(bad, isA<Error>());
      expect('${(bad as Error).error}', contains("its level can't change"));
    });

    test('the flag off: events are saved by direct writes', () {
      expect(repo(api: false, flag: false).savesEventsWithApi, isFalse);
      expect(repo(flag: false).savesEventsWithApi, isFalse);
    });
  });

  test('the host invites a team through POST .../invite', () async {
    final r = repo();
    expect(await r.inviteTeam('x', 't9', 'd1'), isA<Ok<void>>());
    expect(sent, [
      {
        'method': 'POST',
        'path': '/v1/tournaments/x/entries/t9/invite',
        'body': {'divisionId': 'd1'},
      },
    ]);
  });

  test('with the API off, an invite is written directly', () async {
    final r = repo(api: false, flag: false);
    expect(
      await r.inviteTeam('x', 't9', 'd1', teamName: 'Nine'),
      isA<Ok<void>>(),
    );
    final e = (await db.doc('tournaments/x/entries/t9').get()).data()!;
    expect(e['status'], 'invited');
    expect(e['divisionId'], 'd1');
    expect(e['teamName'], 'Nine');
    expect(sent, isEmpty);
  });

  group('the host team enters the division it fits', () {
    Future<void> open(Map<String, (String, String)> divs) async {
      for (final d in divs.entries) {
        await db.doc('tournaments/x/divisions/${d.key}').set({
          'division': d.value.$1,
          'level': d.value.$2,
          'seeds': <String>[],
        });
      }
    }

    test('division and level, not the first division', () async {
      await open({
        'd1': ('mixed', 'club'),
        'd2': ('women', 'club'),
        'd3': ('women', 'college'),
      });
      final r = repo(api: false, flag: false);
      final result = await r.enterHostTeam(
        'x',
        teamId: 't2',
        teamName: 'Sirens',
        division: Division.women,
        level: CompetitionLevel.college,
        kind: HostedKind.tournament,
        captainId: 'cap',
      );
      expect(result, isA<Ok<void>>());
      final e = (await db.doc('tournaments/x/entries/t2').get()).data()!;
      expect(e['divisionId'], 'd3');
      expect(e['status'], 'accepted');
      expect(
        (await db.doc('tournaments/x/divisions/d3').get()).data()!['seeds'],
        ['t2'],
      );
    });

    test('nothing fits: the team is not entered, not put in the first '
        'division', () async {
      await open({'d1': ('mixed', 'club'), 'd2': ('open', 'club')});
      final r = repo(api: false, flag: false);
      final result = await r.enterHostTeam(
        'x',
        teamId: 't2',
        teamName: 'Sirens',
        division: Division.women,
        level: CompetitionLevel.college,
        kind: HostedKind.tournament,
        captainId: 'cap',
      );
      expect(result, isA<Ok<void>>());
      expect((await db.doc('tournaments/x/entries/t2').get()).exists, isFalse);
      expect(
        (await db.doc('tournaments/x/divisions/d1').get()).data()!['seeds'],
        isEmpty,
      );
    });
  });
}
