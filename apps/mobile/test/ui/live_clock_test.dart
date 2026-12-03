// The live gate depends on the clock: Discover and the event page look again
// every minute, so LIVE appears at the first game's time without a rebuild
// (the website's useNow does the same). A fake clock moves time; the
// widget-test timer drives the ticks.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/ranking/ranking_repository.dart';
import 'package:frisbee_app/domain/models/ranking.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/ui/explore/view_models/explore_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';

class _NoRankings implements RankingRepository {
  @override
  Stream<List<DivisionRanking>> watchRankings() => Stream.value(const []);

  @override
  Stream<List<TournamentResult>> watchRecentResults() => Stream.value(const []);

  @override
  Stream<PlayerRanking> watchPlayerRankings() =>
      Stream.value(const PlayerRanking());
}

void main() {
  final first = DateTime(2027, 1, 16, 8);

  HostedTournament live() => HostedTournament(
    id: 'a',
    hostId: 'h',
    hostName: 'Austin Ultimate',
    name: 'Early Open',
    location: 'Austin',
    startsOn: DateTime(2027, 1, 16),
    status: HostedStatus.live,
    firstGameAt: first,
  );

  testWidgets('Discover: live appears at the first game time', (tester) async {
    var now = first.subtract(const Duration(minutes: 3));
    final repo = FakeHostedTournamentRepository()..tournaments['a'] = live();
    final vm = ExploreViewModel(
      tournamentRepository: repo,
      rankingRepository: _NoRankings(),
      authRepository: FakeAuthRepository(user: testUser),
      now: () => now,
    );
    var redraws = 0;
    void onChange() => redraws++;
    vm.addListener(onChange);
    await tester.pump();
    final t = vm.upcoming.single;
    expect(vm.isLive(t), isFalse);

    // Two minutes on: still before the first game, no change to draw.
    now = first.subtract(const Duration(minutes: 1));
    final before = redraws;
    await tester.pump(const Duration(minutes: 1));
    expect(vm.isLive(t), isFalse);
    expect(redraws, before);

    // At the first game's time the next tick redraws, and it is live.
    now = first;
    await tester.pump(const Duration(minutes: 1));
    expect(vm.isLive(t), isTrue);
    expect(redraws, greaterThan(before));

    // No listener, no timer (a stopped page leaves nothing running).
    vm.removeListener(onChange);
    vm.dispose();
  });

  testWidgets('the event page: live appears at the first game time', (
    tester,
  ) async {
    var now = first.subtract(const Duration(minutes: 3));
    final repo = FakeHostedTournamentRepository()..tournaments['a'] = live();
    final vm = HostedTournamentViewModel(
      tournamentId: 'a',
      tournamentRepository: repo,
      teamRepository: FakeTeamRepository(),
      authRepository: FakeAuthRepository(
        user: AppUser(uid: 'u', email: 'u@x.com', displayName: 'u'),
      ),
      now: () => now,
    );
    var redraws = 0;
    void onChange() => redraws++;
    vm.addListener(onChange);
    await tester.pump();
    expect(vm.isLiveNow, isFalse);

    now = first.subtract(const Duration(minutes: 1));
    await tester.pump(const Duration(minutes: 1));
    final before = redraws;
    expect(vm.isLiveNow, isFalse);

    now = first;
    await tester.pump(const Duration(minutes: 1));
    expect(vm.isLiveNow, isTrue);
    expect(redraws, greaterThan(before));

    vm.removeListener(onChange);
    vm.dispose();
  });
}
