import 'dart:convert';

import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/reaction/reaction_backend_api.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late List<String> asked;
  late List<Object?> bodies;
  late Object? Function(http.Request) answer;
  late int status;

  ReactionBackendApi backend({bool api = true}) => ReactionBackendApi(
    batchWindow: const Duration(milliseconds: 10),
    api: api
        ? ApiClient(
            baseUrl: Uri.parse('https://api.test'),
            auth: MockFirebaseAuth(
              signedIn: true,
              mockUser: MockUser(uid: 'u1'),
            ),
            client: MockClient((req) async {
              asked.add('${req.method} ${req.url.path}?${req.url.query}');
              bodies.add(req.body.isEmpty ? null : jsonDecode(req.body));
              return http.Response(
                jsonEncode(
                  status == 200
                      ? answer(req)
                      : {
                          'error': {
                            'code': 'failed_precondition',
                            'message': 'No.',
                          },
                        },
                ),
                status,
                headers: {'content-type': 'application/json'},
              );
            }),
          )
        : null,
  );

  setUp(() {
    asked = [];
    bodies = [];
    status = 200;
    answer = (_) => <String, Object?>{};
  });

  group('state', () {
    test('asks made together are one request', () async {
      answer = (_) => {
        'a': {
          'myReaction': 'fire',
          'reactions': {
            'counts': {'fire': 1},
            'total': 1,
            'top': ['fire'],
          },
          'liked': false,
          'reposted': false,
          'canRepost': true,
          'likeCount': 1,
          'repostCount': 0,
        },
        'b': {
          'myReaction': null,
          'reactions': {'counts': <String, Object?>{}, 'total': 0, 'top': []},
          'liked': false,
        },
      };
      final b = backend();
      final results = await Future.wait([
        b.state(const ReactionTarget.post('a')),
        b.state(const ReactionTarget.post('b')),
        b.state(const ReactionTarget.post('gone')),
      ]);
      expect(asked, ['GET /v1/posts/state?ids=a,b,gone']);
      expect(
        (results[0] as Ok<ReactionState?>).value!.myReaction,
        ReactionType.fire,
      );
      expect((results[1] as Ok<ReactionState?>).value!.myReaction, isNull);
      expect(
        (results[2] as Ok<ReactionState?>).value,
        isNull,
        reason: 'a post that is gone is left out',
      );
    });

    test('the same post asked twice is one id, both answered', () async {
      answer = (_) => {
        'a': {'liked': true, 'likeCount': 2},
      };
      final b = backend();
      final both = await Future.wait([
        b.state(const ReactionTarget.post('a')),
        b.state(const ReactionTarget.post('a')),
      ]);
      expect(asked, ['GET /v1/posts/state?ids=a']);
      for (final r in both) {
        expect(
          (r as Ok<ReactionState?>).value!.myReaction,
          ReactionType.like,
          reason: 'an older API: liked is a 👍',
        );
      }
    });

    test('more than 50 go in several requests', () async {
      answer = (_) => <String, Object?>{};
      final b = backend();
      await Future.wait([
        for (var i = 0; i < 120; i++) b.state(ReactionTarget.post('p$i')),
      ]);
      expect(asked, hasLength(3));
      final sizes = [
        for (final q in asked) q.split('ids=').last.split(',').length,
      ];
      expect(sizes, [50, 50, 20]);
    });

    test('team posts go to their own route, by teamId/postId', () async {
      answer = (req) => {
        't1/p1': {
          'myReaction': 'clap',
          'reactions': {
            'counts': {'clap': 1},
            'total': 1,
            'top': ['clap'],
          },
        },
      };
      final b = backend();
      final r = await Future.wait([
        b.state(const ReactionTarget.teamPost('t1', 'p1')),
        b.state(const ReactionTarget.post('u1')),
      ]);
      expect(asked, hasLength(2));
      expect(
        asked,
        containsAll([
          'GET /v1/teams/posts/state?refs=t1%2Fp1',
          'GET /v1/posts/state?ids=u1',
        ]),
      );
      expect((r[0] as Ok<ReactionState?>).value!.myReaction, ReactionType.clap);
    });

    test('a failed request fails every ask in it', () async {
      status = 412;
      final b = backend();
      final r = await Future.wait([
        b.state(const ReactionTarget.post('a')),
        b.state(const ReactionTarget.post('b')),
      ]);
      expect(r.every((x) => x is Error<ReactionState?>), isTrue);
      expect(asked, hasLength(1));
    });

    test('a comment has no batched state', () async {
      final r = await backend().state(const ReactionTarget.comment('p', 'c'));
      expect(r, isA<Error<ReactionState?>>());
      expect(asked, isEmpty);
    });
  });

  group('reacting', () {
    test('PUT sets a reaction, DELETE removes it', () async {
      answer = (req) => req.method == 'PUT'
          ? {
              'reaction': 'fire',
              'counts': {'fire': 1},
              'total': 1,
              'top': ['fire'],
            }
          : {
              'reaction': null,
              'counts': <String, Object?>{},
              'total': 0,
              'top': [],
            };
      final b = backend();
      final set = await b.set(
        const ReactionTarget.post('p 1'),
        ReactionType.fire,
      );
      expect((set as Ok<ReactionResult>).value.reaction, ReactionType.fire);
      expect(set.value.reactions.total, 1);
      final gone = await b.set(const ReactionTarget.post('p 1'), null);
      expect((gone as Ok<ReactionResult>).value.reaction, isNull);
      expect(asked, [
        'PUT /v1/posts/p%201/reaction?',
        'DELETE /v1/posts/p%201/reaction?',
      ]);
      expect(bodies.first, {'type': 'fire'});
    });

    test('each kind of item has its route', () async {
      answer = (_) => {
        'reaction': 'like',
        'counts': {'like': 1},
      };
      final b = backend();
      for (final t in const <ReactionTarget>[
        ReactionTarget.teamPost('t', 'p'),
        ReactionTarget.comment('p', 'c'),
        ReactionTarget.teamComment('t', 'p', 'c'),
      ]) {
        await b.set(t, ReactionType.like);
      }
      expect(asked, [
        'PUT /v1/teams/t/posts/p/reaction?',
        'PUT /v1/posts/p/comments/c/reaction?',
        'PUT /v1/teams/t/posts/p/comments/c/reaction?',
      ]);
    });

    test('a refusal is an error with the API\'s words', () async {
      status = 412;
      final r = await backend().set(
        const ReactionTarget.post('p'),
        ReactionType.like,
      );
      expect(r, isA<Error<ReactionResult>>());
      expect((r as Error<ReactionResult>).error.toString(), 'No.');
    });

    test('a build without the API says so', () async {
      final r = await backend(
        api: false,
      ).set(const ReactionTarget.post('p'), ReactionType.like);
      expect(r, isA<Error<ReactionResult>>());
      final s = await backend(api: false).state(const ReactionTarget.post('p'));
      expect(s, isA<Error<ReactionState?>>());
    });
  });

  group('comments and reactors', () {
    test('my reactions on a post\'s comments', () async {
      answer = (_) => {'c1': 'love', 'c2': 'nope'};
      final b = backend();
      final r = await b.myCommentReactions(const ReactionTarget.post('p'));
      expect((r as Ok<Map<String, ReactionType>>).value, {
        'c1': ReactionType.love,
      });
      await b.myCommentReactions(const ReactionTarget.teamPost('t', 'p'));
      expect(asked, [
        'GET /v1/posts/p/comments/reactions/mine?',
        'GET /v1/teams/t/posts/p/comments/reactions/mine?',
      ]);
    });

    test('who reacted: a type and a page', () async {
      answer = (_) => {
        'reactors': [
          {'uid': 'a', 'name': 'Ann', 'type': 'fire'},
        ],
        'next': 'n2',
      };
      final b = backend();
      final all = await b.reactors(const ReactionTarget.post('p'));
      expect((all as Ok<ReactorPage>).value.next, 'n2');
      await b.reactors(
        const ReactionTarget.teamPost('t', 'p'),
        type: ReactionType.fire,
        after: 'n 2',
      );
      expect(asked, [
        'GET /v1/posts/p/reactions?',
        'GET /v1/teams/t/posts/p/reactions?type=fire&after=n%202',
      ]);
    });
  });
}
