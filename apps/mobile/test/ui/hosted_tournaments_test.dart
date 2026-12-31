import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/payment/payment_repository.dart';
import 'package:frisbee_app/data/repositories/tournament_chat/tournament_chat_repository.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/roster_player.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/tournament_engine/progress.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_form_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournaments_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';
import 'package:frisbee_app/ui/tournaments/widgets/tournament_dialogs.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/hosted_tournament_fakes.dart';

void main() {
  late FakeTeamRepository teams;
  late FakeHostedTournamentRepository repo;
  late FakeTeamPostRepository posts;

  Team team(
    String id,
    String owner, {
    TeamKind kind = TeamKind.team,
    Map<String, TeamRole> more = const {},
  }) {
    final members = {owner: TeamRole.owner, ...more};
    return Team(
      id: id,
      name: 'Team $id',
      division: Division.mixed,
      level: CompetitionLevel.club,
      ownerId: owner,
      members: members,
      memberNames: {for (final m in members.keys) m: 'Name $m'},
      kind: kind,
    );
  }

  setUp(() {
    teams = FakeTeamRepository();
    repo = FakeHostedTournamentRepository();
    posts = FakeTeamPostRepository();
    // A group hosts; "director" runs it, "fan" is just a member.
    teams.teams['host'] = team(
      'host',
      'director',
      kind: TeamKind.community,
      more: {'fan': TeamRole.player},
    );
    // Four club teams; capN owns teamN.
    for (var i = 1; i <= 4; i++) {
      teams.teams['t$i'] = team('t$i', 'cap$i', more: {'p$i': TeamRole.player});
      // Enough to register (TournamentDivision.defaultMinRoster).
      teams.roster['t$i'] = [
        for (var n = 1; n <= TournamentDivision.defaultMinRoster; n++)
          RosterPlayer(id: 't$i-$n', name: 'Player $n'),
      ];
    }
  });

  FakeAuthRepository as(String uid) => FakeAuthRepository(
    user: AppUser(uid: uid, email: '$uid@x.com'),
  );

  Future<HostedTournamentViewModel> page(
    String uid,
    String id, {
    PaymentRepository? payments,
    TournamentChatRepository? chats,
    DateTime? at,
  }) async {
    final vm = HostedTournamentViewModel(
      tournamentId: id,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as(uid),
      postRepository: posts,
      paymentRepository: payments,
      chatRepository: chats,
      now: () => at ?? DateTime(2027, 4, 10),
    );
    await pumpEventQueue();
    return vm;
  }

  /// The director hosts a public tournament with one division and opens
  /// registration.
  Future<String> host({BidFee? fee}) async {
    final form = HostedTournamentFormViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
      now: () => DateTime(2027, 3, 1),
    );
    await pumpEventQueue();
    expect(form.canHost, isTrue);
    form.name = 'Spring Fling';
    form.location = 'City Park';
    if (fee != null) {
      form.setHasFee(true);
      form.feeAmount = '${fee.amountCents / 100}';
      form.setFeeDue(fee.dueAt);
    }
    // One Club Mixed division, opened by the form with the event's format.
    form.setFormat(form.format.copyWith(maxTeams: 4));
    await form.save.execute();
    final id = (form.save.result as Ok<String>).value;
    form.dispose();
    final vm = await page('director', id);
    expect(vm.isManager, isTrue);
    expect(vm.tournament!.status, HostedStatus.draft);
    await pumpEventQueue();
    expect(vm.divisions, hasLength(1));
    expect(vm.division!.label, 'Club Mixed');
    await vm.setStatus.execute(HostedStatus.registration);
    await pumpEventQueue();
    vm.dispose();
    return id;
  }

  test(
    'registration opens only within 60 days of the start; a draft can wait',
    () async {
      final form = HostedTournamentFormViewModel(
        hostId: 'host',
        tournamentRepository: repo,
        teamRepository: teams,
        authRepository: as('director'),
        now: () => DateTime.utc(2027, 3, 1),
      );
      await pumpEventQueue();
      // The usual start, a month out: it can open.
      expect(form.publishProblem, isNull);
      form.setDates(DateTime.utc(2027, 6, 5), DateTime.utc(2027, 6, 6));
      expect(
        form.publishProblem,
        'Registration opens 60 days before the event, on Apr 6, 2027. '
        'Keep it as a draft until then.',
      );
      expect(
        registrationWindowProblem(
          DateTime.utc(2027, 4, 30),
          DateTime.utc(2027, 3, 1),
        ),
        isNull,
      );
      form.dispose();
    },
  );

  test('only managers can host', () async {
    final form = HostedTournamentFormViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('fan'),
    );
    await pumpEventQueue();
    form.name = 'Mine';
    expect(form.canHost, isFalse);
    await form.save.execute();
    expect(form.save.error, isTrue);
    expect(repo.tournaments, isEmpty);
  });

  test('the form checks the bid fee and saves it in cents', () async {
    final id = await host(
      fee: BidFee(amountCents: 25050, dueAt: DateTime(2027, 4, 1)),
    );
    final t = repo.tournaments[id]!;
    expect(t.bidFee!.amountCents, 25050);
    expect(t.bidFee!.label, r'$250.50');
    expect(t.name, 'Spring Fling');
    expect(t.hostName, 'Team host');
  });

  test('teams apply; the host accepts up to the cap, then waitlists', () async {
    final id = await host();
    final vms = <HostedTournamentViewModel>[];
    for (var i = 1; i <= 4; i++) {
      final cap = await page('cap$i', id);
      vms.add(cap);
      expect(cap.canApply, isTrue);
      expect(cap.myAdminTeams.single.id, 't$i');
      await cap.apply.execute((
        teamId: 't$i',
        divisionId: cap.divisions.single.id,
        captainIds: ['cap$i', 'p$i'],
      ));
      expect(cap.apply.completed, isTrue, reason: '${cap.apply.result}');
    }
    // Players can't apply for their team.
    final player = await page('p1', id);
    expect(player.myAdminTeams, isEmpty);
    expect(player.canApply, isFalse);

    final dir = await page('director', id);
    expect(dir.entriesWith(EntryStatus.applied), hasLength(4));
    // Lower the cap to 3 to see the limit.
    await dir.saveDivision.execute(dir.division!.copyWith(maxTeams: 3));
    await pumpEventQueue();
    for (final e in [...dir.entriesWith(EntryStatus.applied)]) {
      await dir.decide.execute((entry: e, status: EntryStatus.accepted));
      await pumpEventQueue();
    }
    expect(dir.division!.seeds, hasLength(3));
    expect(dir.decide.error, isTrue); // the fourth didn't fit
    dir.decide.clearResult();
    final left = dir.entriesWith(EntryStatus.applied).single;
    await dir.decide.execute((entry: left, status: EntryStatus.waitlisted));
    await pumpEventQueue();
    expect(dir.entryOf(left.teamId)!.status, EntryStatus.waitlisted);
    // Captains came along for score reporting.
    expect(dir.division!.captains['t1'], ['cap1', 'p1']);

    // A team withdraws: out of the seeds.
    await vms.first.decide.execute((
      entry: vms.first.myEntries.single,
      status: EntryStatus.withdrawn,
    ));
    await pumpEventQueue();
    expect(dir.division!.seeds, isNot(contains('t1')));
    for (final v in [...vms, player, dir]) {
      v.dispose();
    }
  });

  test('invite only: the host invites, the team accepts', () async {
    final id = await host();
    repo.tournaments[id] = repo.tournaments[id]!.copyWith(
      visibility: TournamentVisibility.inviteOnly,
      // Ahead of "now" (2027-04-10), so the invite has time to answer.
      startsOn: DateTime(2027, 5, 1),
    );
    final dir = await page('director', id);
    final cap = await page('cap2', id);
    expect(cap.canApply, isFalse);
    await dir.invite.execute((
      team: TeamListing.of(teams.teams['t2']!),
      divisionId: dir.division!.id,
    ));
    await pumpEventQueue();
    final invite = cap.myEntries.single;
    expect(invite.status, EntryStatus.invited);
    await cap.apply.execute((
      teamId: 't2',
      divisionId: invite.divisionId,
      captainIds: ['cap2'],
    ));
    await pumpEventQueue();
    expect(dir.entryOf('t2')!.status, EntryStatus.applied);
    dir.dispose();
    cap.dispose();
  });

  test('an invite has a reply-by time; past it the team can\'t accept, '
      'and the host invites again', () async {
    final id = await host();
    repo.tournaments[id] = repo.tournaments[id]!.copyWith(
      visibility: TournamentVisibility.inviteOnly,
      startsOn: DateTime(2027, 5, 1),
      inviteReplyDays: () => 14,
    );
    final dir = await page('director', id);
    await dir.invite.execute((
      team: TeamListing.of(teams.teams['t2']!),
      divisionId: dir.division!.id,
    ));
    await pumpEventQueue();
    // Two weeks before it starts.
    expect(dir.entryOf('t2')!.replyBy, DateTime(2027, 4, 17));
    expect(dir.entryOf('t2')!.isExpired(dir.now()), isFalse);

    final late = await page('cap2', id, at: DateTime(2027, 4, 20));
    expect(late.myEntries.single.isExpired(late.now()), isTrue);
    await late.apply.execute((
      teamId: 't2',
      divisionId: dir.division!.id,
      captainIds: ['cap2'],
    ));
    expect(late.apply.error, isTrue);
    expect('${(late.apply.result as Error).error}', contains('expired'));
    expect(late.entryOf('t2')!.status, EntryStatus.invited);

    // Invited again: two days to answer, as it's past two weeks out.
    final dir2 = await page('director', id, at: DateTime(2027, 4, 20));
    await dir2.inviteAgain.execute(dir2.entryOf('t2')!);
    await pumpEventQueue();
    expect(dir2.entryOf('t2')!.replyBy, DateTime(2027, 4, 22));
    final again = await page('cap2', id, at: DateTime(2027, 4, 21));
    await again.apply.execute((
      teamId: 't2',
      divisionId: dir.division!.id,
      captainIds: ['cap2'],
    ));
    await pumpEventQueue();
    expect(again.entryOf('t2')!.status, EntryStatus.applied);
    for (final v in [dir, late, dir2, again]) {
      v.dispose();
    }
  });

  test('an organizer who also runs a team sees its entry', () async {
    final id = await host();
    teams.teams['own'] = team('own', 'director');
    teams.roster['own'] = [
      for (var n = 1; n <= TournamentDivision.defaultMinRoster; n++)
        RosterPlayer(id: 'own-$n', name: 'Player $n'),
    ];
    final dir = await page('director', id);
    expect(dir.isManager, isTrue);
    await dir.invite.execute((
      team: TeamListing.of(teams.teams['own']!),
      divisionId: dir.division!.id,
    ));
    await pumpEventQueue();
    expect(dir.myEntries.map((e) => (e.teamId, e.status)), [
      ('own', EntryStatus.invited),
    ]);
    dir.dispose();
  });

  test('the form keeps the reply-by choice, two weeks to start', () async {
    final form = HostedTournamentFormViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
      now: () => DateTime(2027, 3, 1),
    );
    await pumpEventQueue();
    expect(form.inviteReplyDays, HostedTournament.defaultInviteReplyDays);
    form.name = 'Reply Cup';
    form.setInviteReplyDays(21);
    await form.save.execute();
    final id = (form.save.result as Ok<String>).value;
    expect(repo.tournaments[id]!.inviteReplyDays, 21);
    form.dispose();
  });

  test('chats with the organizers: organizers and entered captains, '
      'once the tournament is out', () async {
    final id = await host();
    final chats = _FakeChats();
    final cap = await page('cap1', id, chats: chats);
    await cap.apply.execute((
      teamId: 't1',
      divisionId: cap.divisions.single.id,
      captainIds: ['cap1'],
    ));
    await pumpEventQueue();
    expect(cap.myChatEntries.map((e) => e.teamId), ['t1']);
    expect(cap.offersChats, isTrue);
    await cap.openChat.execute('t1');
    expect(cap.openChat.result, isA<Ok<String>>());
    expect(chats.opened, ['team $id t1']);
    await cap.openChat.execute(null);
    expect(chats.opened.last, 'captains $id');
    // Someone else's captain sees nothing; without the API, nobody does.
    final other = await page('cap2', id, chats: chats);
    expect(other.offersChats, isFalse);
    final dir = await page('director', id, chats: chats);
    expect(dir.offersChats, isTrue);
    final noApi = await page('director', id);
    expect(noApi.offersChats, isFalse);
    // Declined, the team's captains are out.
    await dir.decide.execute((
      entry: cap.myEntries.single,
      status: EntryStatus.declined,
    ));
    await pumpEventQueue();
    expect(cap.myChatEntries, isEmpty);
    expect(cap.offersChats, isFalse);
    for (final v in [cap, other, dir, noApi]) {
      v.dispose();
    }
  });

  test('bid fees: paid toggles, overdue and the unpaid count', () async {
    final id = await host(
      fee: BidFee(amountCents: 20000, dueAt: DateTime(2027, 4, 1)),
    );
    for (var i = 1; i <= 2; i++) {
      final cap = await page('cap$i', id);
      await cap.apply.execute((
        teamId: 't$i',
        divisionId: cap.divisions.single.id,
        captainIds: ['cap$i'],
      ));
      cap.dispose();
    }
    final dir = await page('director', id);
    for (final e in [...dir.entriesWith(EntryStatus.applied)]) {
      await dir.decide.execute((entry: e, status: EntryStatus.accepted));
      await pumpEventQueue();
    }
    expect(dir.unpaidCount, 2);
    expect(dir.isOverdue('t1'), isTrue); // due Apr 1, now Apr 10
    await dir.setPaid.execute((teamId: 't1', paid: true));
    await pumpEventQueue();
    expect(dir.isPaid('t1'), isTrue);
    expect(dir.isOverdue('t1'), isFalse);
    expect(dir.unpaidCount, 1);
    // A team's admin sees their own payment.
    final cap = await page('cap1', id);
    expect(cap.canSeePayments, isTrue);
    expect(cap.isPaid('t1'), isTrue);
    dir.dispose();
    cap.dispose();
  });

  test('with the API, marks and notes go through it (the payment history), '
      'shown at once and undone if it fails', () async {
    final id = await host(fee: const BidFee(amountCents: 20000));
    final cap = await page('cap1', id);
    await cap.apply.execute((
      teamId: 't1',
      divisionId: cap.divisions.single.id,
      captainIds: ['cap1'],
    ));
    cap.dispose();
    final api = _MarkingPayments();
    final dir = await page('director', id, payments: api);
    await dir.setPaid.execute((teamId: 't1', paid: true));
    expect(api.marks, ['t1 true ']);
    expect(dir.isPaid('t1'), isTrue);
    await dir.setPaymentNote.execute((teamId: 't1', note: 'Check #1042'));
    expect(api.marks.last, 't1 true Check #1042');
    expect(dir.paymentOf('t1')?.note, 'Check #1042');
    api.fail = true;
    await dir.setPaid.execute((teamId: 't1', paid: false));
    expect(dir.setPaid.error, isTrue);
    expect(dir.isPaid('t1'), isTrue);
    // A fee paid online is refunded through the API, never switched off.
    api.fail = false;
    await dir.refund.execute('t1');
    expect(api.refunds, ['$id t1']);
    dir.dispose();
  });

  test('both payment-note wordings count; the app writes none itself', () {
    expect(paidOnlineNote, 'Paid online through Hylite');
    expect(legacyPaidOnlineNote, 'Paid online through Stall 10');
    for (final n in [paidOnlineNote, legacyPaidOnlineNote]) {
      expect(isPaidOnlineNote(n), isTrue);
      expect(EntryPayment(teamId: 't', paid: true, note: n).paidOnline, isTrue);
      expect(EntryPayment(teamId: 't', note: n).paidOnline, isFalse);
    }
    for (final n in ['Cash', '', null, 'Paid online through Venmo']) {
      expect(isPaidOnlineNote(n), isFalse);
    }
    for (final n in ['Refunded through Hylite', 'Refunded through Stall 10']) {
      expect(isRefundedNote(n), isTrue);
    }
    expect(isRefundedNote('Refunded through Stripe'), isFalse);
    expect(isRefundedNote(null), isFalse);
  });

  test('a fee paid online through Hylite is told apart from a mark', () {
    const online = EntryPayment(teamId: 't1', paid: true, note: paidOnlineNote);
    const cash = EntryPayment(teamId: 't1', paid: true, note: 'Cash');
    expect(online.paidOnline, isTrue);
    expect(cash.paidOnline, isFalse);
    expect(
      const EntryPayment(teamId: 't1', note: paidOnlineNote).paidOnline,
      isFalse,
    );
  });

  test('seed, publish, report, confirm and finish with placements', () async {
    final id = await host();
    for (var i = 1; i <= 4; i++) {
      final cap = await page('cap$i', id);
      await cap.apply.execute((
        teamId: 't$i',
        divisionId: cap.divisions.single.id,
        captainIds: ['cap$i'],
      ));
      cap.dispose();
    }
    final dir = await page('director', id);
    for (final e in [...dir.entriesWith(EntryStatus.applied)]) {
      await dir.decide.execute((entry: e, status: EntryStatus.accepted));
      await pumpEventQueue();
    }
    // Seed t4 first, then the rest.
    await dir.saveSeeds.execute(['t4', 't1', 't2', 't3']);
    await pumpEventQueue();
    expect(dir.division!.seeds.first, 't4');
    // Four teams: a single round robin pool, then a placement bracket.
    await dir.saveDivision.execute(
      dir.division!.copyWith(
        settings: dir.division!.settings.copyWith(
          format: TournamentFormat.poolsPlacement,
          poolCount: 1,
        ),
      ),
    );
    await pumpEventQueue();
    expect(dir.preview().plan, isNotNull);
    await dir.publish.execute();
    await pumpEventQueue();
    expect(dir.publish.completed, isTrue, reason: '${dir.publish.result}');
    expect(dir.isPublished, isTrue);
    expect(dir.tournament!.status, HostedStatus.scheduled);

    // Captain t4 reports the first game t4 plays; the other confirms.
    final cap4 = await page('cap4', id);
    final first = cap4.myUpcoming.first;
    expect(cap4.actionFor(first), HostedGameAction.report);
    final t4IsA = first.teamA == 't4';
    await cap4.report.execute((
      gameId: first.id,
      scoreA: t4IsA ? 15 : 10,
      scoreB: t4IsA ? 10 : 15,
    ));
    await pumpEventQueue();
    final other = first.teamA == 't4' ? first.teamB! : first.teamA!;
    final otherCap = await page('cap${other.substring(1)}', id);
    final reported = otherCap.games.firstWhere((g) => g.id == first.id);
    expect(otherCap.actionFor(reported), HostedGameAction.confirm);
    await otherCap.confirm.execute(reported);
    await pumpEventQueue();
    expect(dir.games.firstWhere((g) => g.id == first.id).isDone, isTrue);
    expect(dir.tournament!.status, HostedStatus.live);

    // The director plays out the rest: better seed wins.
    final seeds = dir.division!.seeds;
    for (var guard = 0; guard < 50; guard++) {
      if (dir.canSeedBracket) {
        await dir.seedBracket.execute();
        await pumpEventQueue();
      }
      final g = gamesToPlay(dir.games).where((g) => g.hasTeams).firstOrNull;
      if (g == null) break;
      final aWins = seeds.indexOf(g.teamA!) < seeds.indexOf(g.teamB!);
      await dir.setFinalScore.execute((
        gameId: g.id,
        scoreA: aWins ? 15 : 9,
        scoreB: aWins ? 9 : 15,
      ));
      await pumpEventQueue();
    }
    expect(gamesToPlay(dir.games), isEmpty);
    expect(dir.placements, ['t4', 't1', 't2', 't3']);
    expect(dir.championId, 't4');
    // Saved on the division, and the tournament is final.
    expect(repo.divisions[id]!.values.single.placements, hasLength(4));
    expect(dir.tournament!.status, HostedStatus.finished);
    for (final v in [dir, cap4, otherCap]) {
      v.dispose();
    }
  });

  test('a list filters by status when it has more than one', () async {
    final id = await host();
    repo.tournaments['draft'] = repo.tournaments[id]!.copyWith(
      id: 'draft',
      status: HostedStatus.draft,
    );
    final managerList = HostedTournamentsViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
    );
    final fanList = HostedTournamentsViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('fan'),
    );
    await pumpEventQueue();
    final published = repo.tournaments[id]!.status;
    expect(managerList.filtersByStatus, isTrue);
    expect(managerList.statusCounts, {HostedStatus.draft: 1, published: 1});
    managerList.setStatusFilter(HostedStatus.draft);
    expect([for (final t in managerList.tournaments) t.id], ['draft']);
    managerList.setStatusFilter(null);
    expect(managerList.tournaments, hasLength(2));
    // Fans don't see the draft, so there's only one status: no filter.
    expect(fanList.filtersByStatus, isFalse);
    fanList.setStatusFilter(HostedStatus.draft);
    expect(fanList.tournaments, hasLength(1));
    managerList.dispose();
    fanList.dispose();
  });

  test('live gate: a live event is Live only from its first game', () async {
    final id = await host();
    final base = repo.tournaments[id]!.toMap();
    final first = DateTime(2026, 12, 12, 15);
    HostedTournament live({DateTime? firstGameAt, DateTime? startsOn}) =>
        HostedTournament.fromMap(id, {
          ...base,
          'status': 'live',
          'startsOn': startsOn ?? DateTime(2026, 12, 12),
          'firstGameAt': ?firstGameAt,
        });
    HostedTournamentsViewModel list(DateTime now) {
      final vm = HostedTournamentsViewModel(
        hostId: 'host',
        tournamentRepository: repo,
        teamRepository: teams,
        authRepository: as('fan'),
        now: () => now,
      );
      addTearDown(vm.dispose);
      return vm;
    }

    repo.tournaments[id] = live(firstGameAt: first);
    var vm = list(first.subtract(const Duration(milliseconds: 1)));
    await pumpEventQueue();
    expect(vm.statusOf(repo.tournaments[id]!), HostedStatus.scheduled);
    expect(vm.statusCounts, {HostedStatus.scheduled: 1});
    vm = list(first);
    await pumpEventQueue();
    expect(vm.statusOf(repo.tournaments[id]!), HostedStatus.live);
    expect(vm.statusCounts, {HostedStatus.live: 1});

    // An older event with no firstGameAt: its start date stands in.
    repo.tournaments[id] = live(startsOn: DateTime(2026, 12, 12));
    vm = list(DateTime(2026, 12, 11, 23, 59));
    await pumpEventQueue();
    expect(vm.statusOf(repo.tournaments[id]!), HostedStatus.scheduled);
    vm = list(DateTime(2026, 12, 12));
    await pumpEventQueue();
    expect(vm.statusOf(repo.tournaments[id]!), HostedStatus.live);
  });

  test("a host's list hides drafts from non-managers", () async {
    final id = await host();
    repo.tournaments['draft'] = repo.tournaments[id]!.copyWith(
      id: 'draft',
      status: HostedStatus.draft,
    );
    final managerList = HostedTournamentsViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
    );
    final fanList = HostedTournamentsViewModel(
      hostId: 'host',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('fan'),
    );
    await pumpEventQueue();
    expect(managerList.canHost, isTrue);
    expect(managerList.tournaments, hasLength(2));
    expect(fanList.canHost, isFalse);
    expect(fanList.tournaments.map((t) => t.id), [id]);
    managerList.dispose();
    fanList.dispose();
  });

  test("a team's members see the tournaments it plays in", () async {
    repo.entered['t1'] = [
      EnteredTournament(
        tournamentId: 'later',
        name: 'Later Open',
        status: EntryStatus.applied,
        startsOn: DateTime(2027, 6, 1),
      ),
      EnteredTournament(
        tournamentId: 'soon',
        name: 'Spring Classic',
        status: EntryStatus.accepted,
        startsOn: DateTime(2027, 5, 1),
      ),
      const EnteredTournament(
        tournamentId: 'gone',
        name: 'Withdrew',
        status: EntryStatus.withdrawn,
      ),
    ];
    HostedTournamentsViewModel list(String uid) => HostedTournamentsViewModel(
      hostId: 't1',
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as(uid),
    );
    final player = list('p1');
    final outsider = list('cap2');
    await pumpEventQueue();
    expect(player.playingIn.map((e) => e.tournamentId), ['soon', 'later']);
    expect(outsider.playingIn, isEmpty);
    player.dispose();
    outsider.dispose();
  });

  test('a team needs ${TournamentDivision.defaultMinRoster} players on its '
      'roster to register', () async {
    final id = await host();
    teams.roster['t1'] = teams.roster['t1']!.take(6).toList();
    final cap = await page('cap1', id);
    addTearDown(cap.dispose);
    final application = (
      teamId: 't1',
      divisionId: cap.divisions.single.id,
      captainIds: ['cap1'],
    );
    await cap.apply.execute(application);
    expect(
      (cap.apply.result as Error).error,
      isA<RosterTooSmallException>().having(
        (e) => e.toString(),
        'message',
        contains('at least 7 players'),
      ),
    );
    expect(repo.entries[id]?['t1'], isNull);
    teams.roster['t1'] = [
      ...teams.roster['t1']!,
      const RosterPlayer(id: 'new', name: 'Seventh'),
    ];
    await cap.apply.execute(application);
    expect(cap.apply.result, isA<Ok<void>>());
    expect(repo.entries[id]!['t1']!.status, EntryStatus.applied);
  });

  testWidgets('the page shows the overview and tabs', (tester) async {
    final id = await tester.runAsync(host);
    final vm = HostedTournamentViewModel(
      tournamentId: id!,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
      postRepository: posts,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HostedTournamentScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Spring Fling'), findsOneWidget);
    expect(find.text('Registration open'), findsOneWidget);
    expect(find.text('Club Mixed'), findsOneWidget);
    expect(find.text('Close registration'), findsOneWidget);
    await tester.tap(find.text('Teams'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Teams (0 of 4)'), findsOneWidget);
    await tester.tap(find.text('Schedule'));
    await tester.pumpAndSettle();
    expect(find.text('Publish schedule'), findsOneWidget);
    await tester.tap(find.text('News'));
    await tester.pumpAndSettle();
    expect(find.text('No news yet'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
  });

  testWidgets('the hosted tournament page fits at text scale 2.0', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final id = await tester.runAsync(host);
    final vm = HostedTournamentViewModel(
      tournamentId: id!,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
      postRepository: posts,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        builder: (context, child) => MediaQuery.withClampedTextScaling(
          minScaleFactor: 2,
          maxScaleFactor: 2,
          child: child!,
        ),
        home: HostedTournamentScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Spring Fling'), findsWidgets);
    expect(tester.takeException(), isNull);
    for (final tab in ['Teams', 'Schedule', 'News']) {
      await tester.tap(find.text(tab));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: '$tab tab overflowed');
    }
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
  });

  Future<void> open(WidgetTester tester, HostedTournamentViewModel vm) async {
    tester.view.physicalSize = const Size(900, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: HostedTournamentScreen(viewModel: vm),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets("a team that withdrew is gone from the host's list", (
    tester,
  ) async {
    final id = (await tester.runAsync(host))!;
    final division = repo.divisions[id]!.keys.single;
    await tester.runAsync(() async {
      for (final (team, status) in [
        ('t1', EntryStatus.withdrawn),
        ('t2', EntryStatus.declined),
        ('t3', EntryStatus.applied),
      ]) {
        await repo.saveEntry(
          id,
          TournamentEntry(
            teamId: team,
            teamName: 'Team $team',
            divisionId: division,
            status: status,
          ),
        );
      }
    });
    final vm = HostedTournamentViewModel(
      tournamentId: id,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('director'),
      postRepository: posts,
    );
    await open(tester, vm);
    await tester.tap(find.text('Teams'));
    await tester.pumpAndSettle();
    expect(find.text('Team t1'), findsNothing);
    expect(find.text('Declined'), findsWidgets);
    expect(find.text('Team t2'), findsOneWidget);
    expect(find.text('Team t3'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
  });

  testWidgets('withdrawing asks first, and says what it does', (tester) async {
    final id = (await tester.runAsync(host))!;
    final division = repo.divisions[id]!.keys.single;
    await tester.runAsync(
      () => repo.saveEntry(
        id,
        TournamentEntry(
          teamId: 't1',
          teamName: 'Team t1',
          divisionId: division,
          status: EntryStatus.accepted,
        ),
      ),
    );
    final vm = HostedTournamentViewModel(
      tournamentId: id,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: as('cap1'),
      postRepository: posts,
    );
    await open(tester, vm);
    await tester.ensureVisible(find.text('Withdraw'));
    await tester.tap(find.text('Withdraw'));
    await tester.pumpAndSettle();
    expect(find.text('Withdraw Team t1?'), findsOneWidget);
    expect(find.textContaining('off your schedule'), findsOneWidget);
    // Cancel keeps the team in.
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(repo.entries[id]!['t1']!.status, EntryStatus.accepted);
    await tester.tap(find.text('Withdraw'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Withdraw'));
    await tester.pumpAndSettle();
    expect(repo.entries[id]!['t1']!.status, EntryStatus.withdrawn);
    await tester.pumpWidget(const SizedBox());
    vm.dispose();
  });
  group('entry fit', () {
    /// A College Women team no Club Mixed division takes.
    void addSirens() {
      teams.teams['t5'] = Team(
        id: 't5',
        name: 'Sirens',
        division: Division.women,
        level: CompetitionLevel.college,
        ownerId: 'cap5',
        members: const {'cap5': TeamRole.owner},
        memberNames: const {'cap5': 'Name cap5'},
      );
    }

    test('applying with a team that fits no division is refused', () async {
      addSirens();
      final id = await host();
      final cap = await page('cap5', id);
      expect(cap.canApply, isTrue);
      expect(cap.cannotRegister, isTrue);
      final r = await page('cap2', id);
      expect(r.cannotRegister, isFalse);
      await cap.apply.execute((
        teamId: 't5',
        divisionId: cap.division!.id,
        captainIds: ['cap5'],
      ));
      expect(cap.apply.result, isA<Error<void>>());
      expect(
        '${(cap.apply.result as Error<void>).error}',
        contains('Club Mixed is for Mixed teams; Sirens plays Women.'),
      );
      expect(repo.entries[id], anyOf(isNull, isEmpty));
      cap.dispose();
      r.dispose();
    });

    test('invites go through inviteTeam, only for a team that fits', () async {
      addSirens();
      final id = await host();
      final dir = await page('director', id);
      final div = dir.division!.id;
      await dir.invite.execute((
        team: TeamListing.of(teams.teams['t5']!),
        divisionId: div,
      ));
      expect(dir.invite.result, isA<Error<void>>());
      expect(repo.invited, isEmpty);
      await dir.invite.execute((
        team: TeamListing.of(teams.teams['t2']!),
        divisionId: div,
      ));
      expect(repo.invited, [('t2', div)]);
      expect(repo.log, isNot(contains('entry t2 invited')));
      dir.dispose();
    });

    testWidgets('the event page greys the call to action when no team '
        'fits', (tester) async {
      tester.view.physicalSize = const Size(500, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      addSirens();
      final id = (await tester.runAsync(host))!;
      Future<void> show(String uid) async {
        final vm = (await tester.runAsync(() => page(uid, id)))!;
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light,
            home: HostedTournamentScreen(viewModel: vm),
          ),
        );
        await tester.pumpAndSettle();
      }

      await show('cap5');
      // The primary action under the event info (moved from the overview's
      // old 'not-able-to-register' button): a greyed block, not a button.
      expect(find.byKey(const Key('event-primary-action')), findsOneWidget);
      expect(find.text(notEligibleLabel), findsOneWidget);
      expect(
        find.text('Apply with a team'),
        findsNothing,
        reason: 'neither the page nor the guide offers it',
      );
      expect(
        find.descendant(
          of: find.byKey(const Key('event-primary-action')),
          matching: find.byType(ButtonStyleButton),
        ),
        findsNothing,
        reason: 'nothing to press',
      );
      expect(
        find.text('College Women · this event has Club Mixed'),
        findsOneWidget,
      );

      await show('cap2');
      expect(find.text(notEligibleLabel), findsNothing);
      // One Apply button on the page: the primary action, not the
      // overview's and not the guide's.
      expect(find.text('Apply with a team'), findsOneWidget);
    });

    testWidgets('several teams: each reason names its team', (tester) async {
      tester.view.physicalSize = const Size(500, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      addSirens();
      teams.teams['t6'] = Team(
        id: 't6',
        name: 'Gale',
        division: Division.open,
        level: CompetitionLevel.college,
        ownerId: 'cap5',
        members: const {'cap5': TeamRole.owner},
        memberNames: const {'cap5': 'Name cap5'},
      );
      final id = (await tester.runAsync(host))!;
      final vm = (await tester.runAsync(() => page('cap5', id)))!;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: HostedTournamentScreen(viewModel: vm),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Sirens: College Women · this event has Club Mixed'),
        findsOneWidget,
      );
      expect(
        find.text('Gale: College Open · this event has Club Mixed'),
        findsOneWidget,
      );
    });

    testWidgets('the invite dialog greys a team that does not fit', (
      tester,
    ) async {
      addSirens();
      teams.listings['t5'] = TeamListing.of(teams.teams['t5']!);
      teams.listings['t2'] = TeamListing.of(teams.teams['t2']!);
      final id = (await tester.runAsync(host))!;
      final dir = (await tester.runAsync(() => page('director', id)))!;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Builder(
            builder: (context) => TextButton(
              onPressed: () => showInviteDialog(
                context,
                viewModel: dir,
                divisions: dir.divisions,
              ),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Team');
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Sirens');
      await tester.pumpAndSettle();
      final bad = tester.widget<ListTile>(
        find.byKey(const ValueKey('invite-team-t5')),
      );
      expect(bad.enabled, isFalse);
      expect(
        find.byKey(const ValueKey('invite-team-t5-not-eligible')),
        findsOneWidget,
      );
      expect(find.text(notEligibleLabel), findsOneWidget);
      expect(
        find.text('Club Mixed is for Mixed teams; Sirens plays Women.'),
        findsOneWidget,
      );
      await tester.enterText(find.byType(TextField), 'Team t2');
      await tester.pumpAndSettle();
      final ok = tester.widget<ListTile>(
        find.byKey(const ValueKey('invite-team-t2')),
      );
      expect(ok.enabled, isTrue);
      dir.dispose();
    });

    test('the host team enters only a division it fits', () async {
      addSirens();
      HostedTournamentFormViewModel form() => HostedTournamentFormViewModel(
        hostId: 't5',
        tournamentRepository: repo,
        teamRepository: teams,
        authRepository: as('cap5'),
        now: () => DateTime(2027, 3, 1),
      );
      // Its own division and level: entered.
      final fits = form();
      await pumpEventQueue();
      expect(fits.canEnterHost, isTrue);
      expect(fits.hostDivision, Division.women);
      fits.name = 'Sirens Open';
      fits.location = 'City Park';
      await fits.save.execute();
      expect(
        fits.save.result,
        isA<Ok<String>>(),
        reason: '${fits.save.result}',
      );
      expect(repo.log, contains('enter host t5 women cap5'));
      fits.dispose();

      // Only divisions it doesn't fit are open: it isn't entered.
      repo.log.clear();
      final skips = form();
      await pumpEventQueue();
      skips.setOpen(Division.open, true);
      skips.setOpen(Division.women, false);
      expect(skips.hostDivision, isNull);
      expect(
        HostedTournamentFormViewModel.hostNotEnteredMessage,
        "Your team wasn't entered: no division fits it.",
      );
      skips.name = 'Open only';
      skips.location = 'City Park';
      await skips.save.execute();
      expect(skips.save.result, isA<Ok<String>>());
      expect(repo.log.where((l) => l.startsWith('enter host')), isEmpty);
      skips.dispose();
    });
  });
}

/// Records the host's marks, as the API would take them.
class _MarkingPayments implements PaymentRepository {
  final marks = <String>[];
  final refunds = <String>[];
  bool fail = false;

  @override
  bool get available => true;

  @override
  Future<Result<void>> refund(String tournamentId, String payerId) async {
    if (fail) return Result.error(Exception('offline'));
    refunds.add('$tournamentId $payerId');
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> mark(
    String tournamentId,
    String payerId, {
    required bool paid,
    required String note,
  }) async {
    if (fail) return Result.error(Exception('offline'));
    marks.add('$payerId $paid $note');
    return const Result.ok(null);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Records which chats were opened, as the API would answer.
class _FakeChats implements TournamentChatRepository {
  final opened = <String>[];

  @override
  bool get available => true;

  @override
  Future<Result<String>> openCaptains(String tournamentId) async {
    opened.add('captains $tournamentId');
    return const Result.ok('g-captains');
  }

  @override
  Future<Result<String>> openTeam(String tournamentId, String teamId) async {
    opened.add('team $tournamentId $teamId');
    return const Result.ok('g-team');
  }
}
