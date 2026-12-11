import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/ui/posts/view_models/reactions_controller.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/reaction_fakes.dart';

void main() {
  late FakeReactionBackend backend;
  late ReactionsController c;

  const a = ReactionTarget.post('a');
  const b = ReactionTarget.post('b');
  ReactionSummary counts(Map<ReactionType, int> m) => summarizeReactions(m);
  final none = ReactionSummary.empty;

  setUp(() {
    backend = FakeReactionBackend();
    c = ReactionsController(backend: backend);
  });
  tearDown(() => c.dispose());

  test(
    'a tap shows the reaction and the count at once, then saves it',
    () async {
      final gate = backend.gates[a.key] = Completer<void>();
      final done = c.toggle(a, live: counts({ReactionType.like: 2}));
      await pumpEventQueue();
      // Out, not answered yet.
      expect(c.myReaction(a), ReactionType.like);
      expect(c.summary(a, counts({ReactionType.like: 2})).counts, {
        ReactionType.like: 3,
      });
      expect(backend.setCalls, [(a.key, ReactionType.like)]);
      gate.complete();
      expect(await done, isA<Ok<void>>());
      expect(c.myReaction(a), ReactionType.like);
    },
  );

  test('a tap on a reaction takes it back; a pick changes it', () async {
    backend.mine[a.key] = ReactionType.fire;
    backend.counts[a.key] = {ReactionType.fire: 1};
    final live = counts({ReactionType.fire: 1});
    await c.toggle(a, live: live);
    expect(c.myReaction(a), isNull);
    expect(backend.setCalls.last, (a.key, null));

    await c.react(a, ReactionType.love, live: none);
    expect(c.myReaction(a), ReactionType.love);
    await c.react(a, ReactionType.wow, live: none);
    expect(c.myReaction(a), ReactionType.wow);
    expect(backend.counts[a.key], {ReactionType.wow: 1});
    expect(backend.setCalls.map((e) => e.$2), [
      null,
      ReactionType.love,
      ReactionType.wow,
    ]);
  });

  test('choosing the reaction you have sends nothing', () async {
    backend.mine[a.key] = ReactionType.fire;
    await c.react(a, ReactionType.fire, live: none);
    expect(backend.setCalls, isEmpty);
  });

  test('a tap waits for your reaction to load, so a 🔥 is removed, '
      'not swapped for a 👍', () async {
    backend.mine[a.key] = ReactionType.fire;
    backend.counts[a.key] = {ReactionType.fire: 1};
    // No ensureState first: the tap loads it.
    await c.toggle(a, live: counts({ReactionType.fire: 1}));
    expect(backend.setCalls, [(a.key, null)]);
    expect(c.myReaction(a), isNull);
  });

  group('counts', () {
    test(
      'the answer before the snapshot: not counted twice, no flicker',
      () async {
        final live0 = counts({ReactionType.like: 2});
        backend.counts[a.key] = {ReactionType.like: 2};
        await c.toggle(a, live: live0);
        // The API's answer is shown while the live document hasn't moved.
        expect(c.summary(a, live0).counts, {ReactionType.like: 3});
        expect(c.summary(a, live0).total, 3);
        // The snapshot arrives with the same change: shown as is.
        final live1 = counts({ReactionType.like: 3});
        expect(c.summary(a, live1), live1);
        // And stays the live one afterwards, even if it goes back (others).
        final live2 = counts({ReactionType.like: 2});
        expect(c.summary(a, live2), live2);
      },
    );

    test('the snapshot before the answer: the change shows once', () async {
      final gate = backend.gates[a.key] = Completer<void>();
      final live0 = counts({ReactionType.like: 2});
      backend.counts[a.key] = {ReactionType.like: 2};
      final done = c.toggle(a, live: live0);
      await pumpEventQueue();
      expect(c.summary(a, live0).total, 3, reason: 'optimistic');
      // The live document already has it, before the API answers.
      final live1 = counts({ReactionType.like: 3});
      expect(c.summary(a, live1).total, 3, reason: 'not 4');
      gate.complete();
      await done;
      expect(c.summary(a, live1).total, 3);
    });

    test('a second change builds on what is shown', () async {
      final live0 = counts({ReactionType.like: 1});
      backend.counts[a.key] = {ReactionType.like: 1};
      await c.toggle(a, live: live0); // 👍 → 2 (answer), live not yet moved
      await c.react(a, ReactionType.fire, live: live0);
      expect(c.summary(a, live0).counts, {
        ReactionType.like: 1,
        ReactionType.fire: 1,
      });
    });

    test('other people\'s reactions arriving are shown', () {
      final live = counts({ReactionType.like: 2});
      expect(c.summary(a, live), live);
    });
  });

  group('failures', () {
    test('a failed save puts back the reaction and the counts', () async {
      backend.failSet = Exception('offline');
      final live = counts({ReactionType.like: 2});
      final r = await c.toggle(a, live: live);
      expect(r, isA<Error<void>>());
      expect(c.myReaction(a), isNull);
      expect(c.summary(a, live), live);
    });

    test('a failed removal puts the reaction back', () async {
      backend.mine[a.key] = ReactionType.love;
      backend.counts[a.key] = {ReactionType.love: 1};
      c.ensureState(a);
      await pumpEventQueue();
      backend.failSet = Exception('offline');
      final live = counts({ReactionType.love: 1});
      final r = await c.toggle(a, live: live);
      expect(r, isA<Error<void>>());
      expect(c.myReaction(a), ReactionType.love);
      expect(c.summary(a, live), live);
    });

    test('a failure on one post leaves another\'s reaction alone', () async {
      await c.toggle(a, live: none);
      backend.failSet = Exception('offline');
      final r = await c.toggle(b, live: none);
      backend.failSet = null;
      expect(r, isA<Error<void>>());
      expect(c.myReaction(a), ReactionType.like);
      expect(c.myReaction(b), isNull);
    });
  });

  group('several at once', () {
    test('a tap on another post is never dropped', () async {
      final ga = backend.gates[a.key] = Completer<void>();
      final gb = backend.gates[b.key] = Completer<void>();
      final fa = c.react(a, ReactionType.fire, live: none);
      final fb = c.react(b, ReactionType.clap, live: none);
      await pumpEventQueue();
      // Both are out together.
      expect(backend.setCalls, [
        (a.key, ReactionType.fire),
        (b.key, ReactionType.clap),
      ]);
      expect(c.myReaction(a), ReactionType.fire);
      expect(c.myReaction(b), ReactionType.clap);
      gb.complete();
      ga.complete();
      expect(await fa, isA<Ok<void>>());
      expect(await fb, isA<Ok<void>>());
      expect(backend.mine, {
        a.key: ReactionType.fire,
        b.key: ReactionType.clap,
      });
    });

    test('taps on one post while it saves fold into the last one', () async {
      final gate = backend.gates[a.key] = Completer<void>();
      final f1 = c.toggle(a, live: none); // 👍
      await pumpEventQueue();
      final f2 = c.react(a, ReactionType.fire, live: none);
      final f3 = c.react(a, ReactionType.wow, live: none);
      await pumpEventQueue();
      expect(c.myReaction(a), ReactionType.wow);
      backend.gates.remove(a.key);
      gate.complete();
      await Future.wait([f1, f2, f3]);
      // The first went out, then only the last wanted.
      expect(backend.setCalls.map((e) => e.$2), [
        ReactionType.like,
        ReactionType.wow,
      ]);
      expect(backend.mine[a.key], ReactionType.wow);
      expect(c.myReaction(a), ReactionType.wow);
    });

    test('a tap and its undo while saving send only the first', () async {
      final gate = backend.gates[a.key] = Completer<void>();
      final f1 = c.toggle(a, live: none);
      await pumpEventQueue();
      final f2 = c.toggle(a, live: none); // back to none
      final f3 = c.toggle(a, live: none); // 👍 again
      await pumpEventQueue();
      backend.gates.remove(a.key);
      gate.complete();
      await Future.wait([f1, f2, f3]);
      expect(backend.setCalls, [(a.key, ReactionType.like)]);
      expect(c.myReaction(a), ReactionType.like);
    });
  });

  group('state', () {
    test('is loaded once per item, from the API', () async {
      backend.mine[a.key] = ReactionType.haha;
      c.ensureState(a);
      c.ensureState(a);
      c.ensureState(b);
      await pumpEventQueue();
      expect(backend.stateRequests, [a.key, b.key]);
      expect(c.isKnown(a), isTrue);
      expect(c.myReaction(a), ReactionType.haha);
      expect(c.myReaction(b), isNull);
      c.ensureState(a);
      await pumpEventQueue();
      expect(backend.stateRequests, hasLength(2));
    });

    test('a failed load isn\'t retried until invalidate', () async {
      backend.failState = Exception('offline');
      c.ensureState(a);
      await pumpEventQueue();
      c.ensureState(a);
      await pumpEventQueue();
      expect(backend.stateRequests, hasLength(1));
      expect(c.isKnown(a), isFalse);
      backend.failState = null;
      backend.mine[a.key] = ReactionType.love;
      c.invalidate();
      c.ensureState(a);
      await pumpEventQueue();
      expect(c.myReaction(a), ReactionType.love);
    });

    test('invalidate loads again', () async {
      c.ensureState(a);
      await pumpEventQueue();
      backend.mine[a.key] = ReactionType.wow;
      c.invalidate();
      c.ensureState(a);
      await pumpEventQueue();
      expect(c.myReaction(a), ReactionType.wow);
    });

    test('a tap after a failed load still works', () async {
      backend.failState = Exception('offline');
      c.ensureState(a);
      await pumpEventQueue();
      backend.failState = null;
      final r = await c.toggle(a, live: none);
      expect(r, isA<Ok<void>>());
      expect(c.myReaction(a), ReactionType.like);
    });

    test('comments: one request per post, the rest are null', () async {
      backend.commentMine['user/p'] = {'c1': ReactionType.love};
      const c1 = ReactionTarget.comment('p', 'c1');
      const c2 = ReactionTarget.comment('p', 'c2');
      c
        ..ensureState(c1)
        ..ensureState(c2);
      await pumpEventQueue();
      expect(backend.commentRequests, ['user/p']);
      expect(c.myReaction(c1), ReactionType.love);
      expect(c.myReaction(c2), isNull);
      expect(c.isKnown(c2), isTrue);
      expect(backend.stateRequests, isEmpty);
    });

    test('comments: a failed load is retried after invalidate', () async {
      backend.failComments = Exception('offline');
      const c1 = ReactionTarget.comment('p', 'c1');
      c.ensureState(c1);
      await pumpEventQueue();
      expect(c.isKnown(c1), isFalse);
      backend.failComments = null;
      backend.commentMine['user/p'] = {'c1': ReactionType.clap};
      c.invalidate();
      c.ensureState(c1);
      await pumpEventQueue();
      expect(c.myReaction(c1), ReactionType.clap);
    });

    test('a team comment reacts through its own route', () async {
      const t = ReactionTarget.teamComment('t', 'p', 'c');
      await c.toggle(t, live: none);
      expect(backend.commentRequests, ['team/t/p']);
      expect(backend.setCalls, [(t.key, ReactionType.like)]);
    });
  });

  group('leaving the screen or the app', () {
    test('a tap still reaches the server after the controller is disposed, '
        'and so does the follow-up behind the request in flight', () async {
      final own = ReactionsController(backend: backend);
      backend.mine[a.key] = ReactionType.fire;
      backend.counts[a.key] = {ReactionType.fire: 1};
      await own.toggle(a, live: none); // loads, then removes: DELETE
      backend.setCalls.clear();
      final gate = backend.gates[a.key] = Completer<void>();
      final first = own.react(a, ReactionType.love, live: none);
      await pumpEventQueue();
      // A second tap queues behind the request in flight, then the screen
      // goes.
      final second = own.toggle(a, live: none);
      await pumpEventQueue();
      own.dispose();
      expect(backend.setCalls, [(a.key, ReactionType.love)]);
      gate.complete();
      await Future.wait([first, second]);
      expect(backend.setCalls, [(a.key, ReactionType.love), (a.key, null)]);
      expect(backend.mine.containsKey(a.key), isFalse);
    });

    test('a tap made while the reaction loads is sent after dispose', () async {
      final slow = _SlowStateBackend();
      final own = ReactionsController(backend: slow);
      final done = own.toggle(a, live: none);
      await pumpEventQueue();
      own.dispose();
      slow.release.complete();
      await done;
      expect(slow.setCalls, [(a.key, ReactionType.like)]);
    });

    test(
      'backgrounding collapses queued taps into one request, sent as '
      'soon as the one in flight answers (PUT then DELETE, no more)',
      () async {
        final gate = backend.gates[a.key] = Completer<void>();
        final put = c.react(a, ReactionType.fire, live: none);
        await pumpEventQueue();
        // Fire, take it back, fire again, take it back: while the PUT is out.
        final more = [
          c.toggle(a, live: none),
          c.react(a, ReactionType.fire, live: none),
          c.toggle(a, live: none),
        ];
        await pumpEventQueue();
        expect(backend.setCalls, [(a.key, ReactionType.fire)]);
        backend.gates.remove(a.key);
        gate.complete();
        await Future.wait([put, ...more]);
        expect(backend.setCalls, [(a.key, ReactionType.fire), (a.key, null)]);
        expect(c.myReaction(a), isNull);
      },
    );

    test(
      'a request that fails after dispose does not notify or throw',
      () async {
        final own = ReactionsController(backend: backend);
        final gate = backend.gates[a.key] = Completer<void>();
        final done = own.toggle(a, live: none);
        await pumpEventQueue();
        own.dispose();
        backend.failSet = Exception('offline');
        gate.complete();
        expect(await done, isA<Error<void>>());
      },
    );
  });
}

/// A backend whose first answer to "what is mine" waits for [release].
class _SlowStateBackend extends FakeReactionBackend {
  final release = Completer<void>();

  @override
  Future<Result<ReactionState?>> state(ReactionTarget item) async {
    await release.future;
    return super.state(item);
  }
}
