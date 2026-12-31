import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/ui/follow/view_models/follow_list_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/follow_list_fakes.dart';
import '../testing/social_fakes.dart';

void main() {
  late FakeFollowRepository repo;

  setUp(() => repo = FakeFollowRepository());

  FollowListViewModel make([
    FollowListKind kind = FollowListKind.followers,
  ]) {
    final vm = FollowListViewModel(
      uid: 'p1',
      kind: kind,
      me: 'u1',
      followRepository: repo,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  Future<void> settle() => Future<void>.delayed(Duration.zero);

  Future<FollowListViewModel> started() async {
    final vm = make()..start();
    await settle();
    return vm;
  }

  List<String> ids(List<FollowPerson> l) => [for (final p in l) p.uid];

  test('loads once, the two groups and the count', () async {
    repo.onList = (_, _, _, _) async => followersPage();
    final vm = make();
    expect(vm.loading, isTrue);
    vm
      ..start()
      ..start();
    await settle();
    expect(repo.listCalls, hasLength(1));
    expect(vm.loading, isFalse);
    expect(ids(vm.mutual), ['so', 'jp', 'ak']);
    expect(ids(vm.people), ['rc', 'dn', 'lb', 'tw']);
    expect(vm.mutualCount, 8);
    expect(vm.followedWhenListed('so'), isTrue);
    expect(vm.followedWhenListed('rc'), isFalse);
  });

  test('more pages by next, one at a time, without repeats', () async {
    final second = Completer<Result<FollowListPage>>();
    repo.onList = (_, _, after, _) => after == null
        ? Future.value(
            listPage(
              mutual: [listPerson('m', 'M')],
              people: [listPerson('a', 'A'), listPerson('b', 'B')],
              next: 'b',
            ),
          )
        : second.future;
    final vm = await started();
    final first = vm.loadMore();
    await vm.loadMore();
    expect(repo.listCalls, hasLength(2));
    expect(repo.listCalls.last.after, 'b');
    second.complete(
      listPage(
        people: [
          listPerson('b', 'B'),
          listPerson('m', 'M'),
          listPerson('c', 'C'),
        ],
      ),
    );
    await first;
    expect(ids(vm.people), ['a', 'b', 'c']);
    expect(vm.next, isNull);
    await vm.loadMore();
    expect(repo.listCalls, hasLength(2));
  });

  test('a failed page keeps the rows and can be asked for again', () async {
    var fail = true;
    repo.onList = (_, _, after, _) async {
      if (after == null) {
        return listPage(people: [listPerson('a', 'A')], next: 'a');
      }
      return fail
          ? Result.error(const ApiException('unavailable', 'Offline.'))
          : listPage(people: [listPerson('b', 'B')]);
    };
    final vm = await started();
    await vm.loadMore();
    expect(vm.moreError, isNotNull);
    expect(ids(vm.people), ['a']);
    fail = false;
    await vm.loadMore();
    expect(vm.moreError, isNull);
    expect(ids(vm.people), ['a', 'b']);
  });

  testWidgets('search waits 400 ms after typing and needs 2 characters', (
    tester,
  ) async {
    final vm = make()..start();
    await tester.pump();
    vm.search('j');
    await tester.pump(const Duration(seconds: 1));
    expect(repo.listCalls, hasLength(1));
    vm.search('jo');
    await tester.pump(const Duration(milliseconds: 300));
    vm.search(' jop ');
    await tester.pump(const Duration(milliseconds: 399));
    expect(repo.listCalls, hasLength(1));
    await tester.pump(const Duration(milliseconds: 1));
    expect(repo.listCalls.last.query, 'jop');
    // Cleared: the whole list again.
    vm.search('');
    await tester.pump(FollowListViewModel.searchDelay);
    expect(repo.listCalls.last.query, isNull);
    vm.search('x' * 80);
    await tester.pump(FollowListViewModel.searchDelay);
    expect(repo.listCalls.last.query, hasLength(50));
  });

  testWidgets('a slow, older answer never replaces a newer one', (
    tester,
  ) async {
    final slow = Completer<Result<FollowListPage>>();
    repo.onList = (_, _, _, q) => q == null
        ? slow.future
        : Future.value(listPage(people: [listPerson('hit', 'Hit')]));
    final vm = make()..start();
    vm.search('hit');
    await tester.pump(FollowListViewModel.searchDelay);
    slow.complete(followersPage());
    await tester.pump();
    expect(ids(vm.people), ['hit']);
    expect(vm.mutual, isEmpty);
  });

  test('errors are told apart', () async {
    for (final (code, problem) in [
      ('permission_denied', FollowListProblem.private),
      ('not_found', FollowListProblem.notFound),
      ('unavailable', FollowListProblem.offline),
      ('internal', FollowListProblem.other),
    ]) {
      repo.onList = (_, _, _, _) async => Result.error(ApiException(code, 'x'));
      final vm = await started();
      expect(vm.problem, problem);
      expect(vm.loading, isFalse);
    }
  });

  test('retry after an error', () async {
    var fail = true;
    repo.onList = (_, _, _, _) async => fail
        ? Result.error(const ApiException('internal', 'x'))
        : followersPage();
    final vm = await started();
    fail = false;
    await vm.retry();
    expect(vm.problem, isNull);
    expect(vm.mutual, hasLength(3));
  });

  test('refresh keeps the rows when it fails, not when they are no longer '
      'allowed', () async {
    Exception? error;
    repo.onList = (_, _, _, _) async =>
        error == null ? followersPage() : Result.error(error!);
    final vm = await started();
    error = const ApiException('unavailable', 'x');
    expect(await vm.refresh(), error);
    expect(vm.mutual, hasLength(3));
    error = const ApiException('permission_denied', 'x');
    expect(await vm.refresh(), isNull);
    expect(vm.mutual, isEmpty);
    expect(vm.problem, FollowListProblem.private);
  });

  group('row buttons', () {
    late FollowListViewModel vm;
    setUp(() async {
      repo.onList = (_, _, _, _) async => followersPage();
      vm = await started();
    });

    FollowPerson row(String uid) =>
        [...vm.mutual, ...vm.people].singleWhere((p) => p.uid == uid);

    test('follow shows at once, and a private one is Requested', () async {
      repo
        ..actionGate = Completer()
        ..privateOwners.add('dn');
      final sent = vm.follow(row('rc'));
      expect(row('rc').relation, FollowRelation.following);
      expect(vm.busy('rc'), isTrue);
      repo.actionGate!.complete();
      expect(await sent, isA<Ok<void>>());
      expect(vm.busy('rc'), isFalse);
      final private = row('dn').copyWith(relation: FollowRelation.none);
      await vm.follow(private);
      expect(row('dn').relation, FollowRelation.requested);
    });

    test('a failure puts each button back', () async {
      repo
        ..actionGate = Completer()
        ..actionError = Exception('no');
      final sent = [
        vm.follow(row('rc')),
        vm.unfollow(row('so')),
        vm.cancelRequest(row('dn')),
      ];
      expect(row('so').relation, FollowRelation.none);
      expect(row('dn').relation, FollowRelation.none);
      repo.actionGate!.complete();
      for (final r in await Future.wait(sent)) {
        expect(r, isA<Error<void>>());
      }
      expect(row('rc').relation, FollowRelation.none);
      expect(row('so').relation, FollowRelation.following);
      expect(row('dn').relation, FollowRelation.requested);
    });

    test('unfollow uses the follow key', () async {
      await repo.follow('u1', const FollowTarget.user('so', 'Sam'));
      await vm.unfollow(row('so'));
      expect(repo.follows['u1'], isEmpty);
      expect(row('so').relation, FollowRelation.none);
    });

    test('a follow made elsewhere shows on the row', () async {
      await repo.follow('u1', const FollowTarget.user('lb', 'Lena'));
      await settle();
      expect(row('lb').relation, FollowRelation.following);
      await repo.unfollow('u1', 'user_lb');
      await settle();
      expect(row('lb').relation, FollowRelation.none);
    });

    test('remove takes the row out, and the group count with it', () async {
      await vm.removeFollower(row('jp'));
      expect(repo.removedFollowers, ['jp']);
      expect(ids(vm.mutual), ['so', 'ak']);
      expect(vm.mutualCount, 7);
    });

    test('a failed remove puts the row back where it was', () async {
      repo.actionError = Exception('no');
      expect(await vm.removeFollower(row('jp')), isA<Error<void>>());
      expect(await vm.removeFollower(row('lb')), isA<Error<void>>());
      expect(ids(vm.mutual), ['so', 'jp', 'ak']);
      expect(ids(vm.people), ['rc', 'dn', 'lb', 'tw']);
      expect(vm.mutualCount, 8);
    });
  });
}
