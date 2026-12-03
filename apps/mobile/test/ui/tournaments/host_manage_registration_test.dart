// H1: the organizers' Manage tab while registration is on. Web counterpart:
// the TournamentPage Manage tab (registration view). Organizers only; no
// fees.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';
import 'package:frisbee_app/ui/tournaments/view_models/event_guide.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/needs_you_row.dart';
import 'package:frisbee_app/ui/tournaments/widgets/dashboard/dashboard_pills.dart';
import 'package:frisbee_app/ui/tournaments/widgets/host_manage_registration.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_overview.dart';

import '../../ui_harness/harness.dart';
import 'dashboard/page_kit.dart';

void main() {
  late PageKit kit;
  final registrationNow = DateTime(2026, 12, 5, 12);

  setUp(() => kit = PageKit(now: registrationNow));

  /// Club Women 7 of 12 with one application, Club Mixed full (4 of 4) with
  /// an application and two on the waitlist.
  void registration({
    HostedStatus status = HostedStatus.registration,
    bool spotFee = false,
  }) {
    kit.event(
      status: status,
      firstGameAt: DateTime(2027, 1, 16, 8),
      women: 7,
      mixed: 4,
      mixedMax: 4,
      spotFee: spotFee,
    );
    kit.entry(
      'kestrel',
      'Kestrel',
      'w',
      roster: 16,
      updatedAt: registrationNow.subtract(const Duration(hours: 2)),
    );
    kit.entry(
      'harbor',
      'Harbor',
      'm',
      roster: 12,
      updatedAt: registrationNow.subtract(const Duration(days: 1)),
    );
    kit.entry('wait1', 'Waiter 1', 'm', status: EntryStatus.waitlisted);
    kit.entry('wait2', 'Waiter 2', 'm', status: EntryStatus.waitlisted);
  }

  Future<HostedTournamentViewModel> manage(
    WidgetTester tester, {
    String uid = 'director',
  }) => kit.showPage(tester, uid);

  group('who gets Manage', () {
    testWidgets('an organizer opens on it, first of the tabs', (tester) async {
      registration();
      await manage(tester);
      expect(find.byType(HostManageRegistration), findsOneWidget);
      final tabs = tester
          .widgetList<Tab>(find.byType(Tab))
          .map((t) => t.text)
          .toList();
      expect(tabs.first, 'Manage');
      expect(tabs, contains('Overview'));
      expect(find.byType(HostBadge), findsOneWidget);
      expect(find.text("You're hosting"), findsOneWidget);
    });

    testWidgets('a viewer never sees it', (tester) async {
      registration();
      await manage(tester, uid: 'viewer');
      expect(find.byType(HostManageRegistration), findsNothing);
      expect(find.widgetWithText(Tab, 'Manage'), findsNothing);
      expect(find.byType(HostedTournamentOverview), findsOneWidget);
    });

    testWidgets('a team admin entering the event never sees it', (
      tester,
    ) async {
      registration();
      kit.teams.teams['mine'] = kit.team('mine', 'cap');
      await manage(tester, uid: 'cap');
      expect(find.byType(HostManageRegistration), findsNothing);
      expect(find.widgetWithText(Tab, 'Manage'), findsNothing);
      expect(find.text('Needs you · 2 applications'), findsNothing);
    });

    testWidgets('a final event has no Manage tab', (tester) async {
      registration(status: HostedStatus.finished);
      await manage(tester);
      expect(find.widgetWithText(Tab, 'Manage'), findsNothing);
    });

    testWidgets('a live event before its first game is still registration', (
      tester,
    ) async {
      kit = PageKit(now: DateTime(2027, 1, 16, 7));
      registration(status: HostedStatus.live);
      await manage(tester);
      expect(find.byType(HostManageRegistration), findsOneWidget);
    });

    testWidgets('the form tabs still open after it', (tester) async {
      registration();
      await manage(tester);
      await tester.tap(find.widgetWithText(Tab, 'Overview'));
      await tester.pumpAndSettle();
      expect(find.byType(HostManageRegistration), findsNothing);
    });
  });

  group('the header', () {
    testWidgets('the stage bar says where the event is', (tester) async {
      registration();
      await manage(tester);
      expect(
        find.text('Step 2 of 5 · Registration · next: Seeding'),
        findsOneWidget,
      );
      expect(
        find.text('Registration open · closes Fri, Dec 11'),
        findsOneWidget,
      );
    });

    testWidgets('a draft is at step 1', (tester) async {
      registration(status: HostedStatus.draft);
      await manage(tester);
      expect(
        find.text('Step 1 of 5 · Draft · next: Registration'),
        findsOneWidget,
      );
    });
  });

  group('the actions', () {
    testWidgets('Close registration asks first, then closes it', (
      tester,
    ) async {
      registration();
      await manage(tester);
      await tester.tap(find.byKey(const Key('manage-status')));
      await tester.pumpAndSettle();
      expect(find.text('Close registration?'), findsOneWidget);
      expect(
        find.text('Teams can no longer apply until you reopen it.'),
        findsOneWidget,
      );
      // Cancel leaves it open.
      await tester.tap(find.widgetWithText(AppButton, 'Cancel'));
      await tester.pumpAndSettle();
      expect(
        kit.repo.tournaments[PageKit.id]!.status,
        HostedStatus.registration,
      );
      await tester.tap(find.byKey(const Key('manage-status')));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(AppButton, 'Close registration'),
        ),
      );
      await tester.pumpAndSettle();
      expect(kit.repo.tournaments[PageKit.id]!.status, HostedStatus.seeding);
      // Now it offers to reopen.
      expect(find.text('Reopen registration'), findsOneWidget);
      await tester.tap(find.byKey(const Key('manage-status')));
      await tester.pumpAndSettle();
      expect(
        kit.repo.tournaments[PageKit.id]!.status,
        HostedStatus.registration,
      );
    });

    testWidgets('a draft offers to publish and open registration', (
      tester,
    ) async {
      registration(status: HostedStatus.draft);
      await manage(tester);
      await tester.tap(find.text('Publish and open registration').first);
      await tester.pumpAndSettle();
      expect(
        kit.repo.tournaments[PageKit.id]!.status,
        HostedStatus.registration,
      );
    });

    testWidgets('Invite teams, Post an update and Format & divisions', (
      tester,
    ) async {
      registration();
      await manage(tester);
      expect(find.text('Invite teams'), findsOneWidget);
      expect(find.text('Post an update'), findsOneWidget);
      expect(find.text('Format & divisions'), findsOneWidget);
      await tester.tap(find.byKey(const Key('manage-format')));
      await tester.pumpAndSettle();
      expect(kit.visited, ['/tournaments/e1/edit']);
    });

    testWidgets('Invite teams opens the invite dialog', (tester) async {
      registration();
      await manage(tester);
      await tester.tap(find.byKey(const Key('manage-invite')));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
    });

    testWidgets('Post an update opens the update dialog and posts it', (
      tester,
    ) async {
      registration();
      final vm = await manage(tester);
      await tester.tap(find.byKey(const Key('manage-post')));
      await tester.pumpAndSettle();
      expect(find.text('Post an update'), findsWidgets);
      await tester.enterText(find.byType(TextField).first, 'Fields set');
      await tester.tap(find.widgetWithText(FilledButton, 'Post'));
      await tester.pumpAndSettle();
      expect(vm.postNews.completed || vm.postNews.running, isTrue);
    });

    testWidgets('a seeding event has no Close registration', (tester) async {
      registration(status: HostedStatus.seeding);
      await manage(tester);
      expect(find.text('Close registration'), findsNothing);
      expect(find.text('Reopen registration'), findsOneWidget);
      expect(find.text('Invite teams'), findsOneWidget);
    });
  });

  group('the counts', () {
    testWidgets('accepted of capacity, to review, waitlist, rosters ready', (
      tester,
    ) async {
      registration();
      await manage(tester);
      final counts = find.byKey(const Key('manage-counts'));
      // 7 + 4 accepted of 12 + 4; two applications; two waiting; the
      // accepted teams all have 8 players.
      expect(
        find.descendant(of: counts, matching: find.text('ACCEPTED')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: counts, matching: find.text('11')),
        findsNWidgets(2),
      );
      expect(
        find.descendant(of: counts, matching: find.text('of 16')),
        findsOneWidget,
      );
      expect(find.text('TO REVIEW'), findsOneWidget);
      expect(find.text('Waiting on you'), findsOneWidget);
      expect(find.text('WAITLIST'), findsOneWidget);
      expect(find.text('ROSTERS READY'), findsOneWidget);
      expect(find.text('of 11'), findsOneWidget);
    });
  });

  group('Needs you', () {
    testWidgets('lists the applications with what each needs', (tester) async {
      registration();
      await manage(tester);
      expect(find.text('Needs you · 2 applications'), findsOneWidget);
      expect(find.text('Kestrel'), findsOneWidget);
      expect(
        find.text('Club Women · roster 16 · applied 2 hours ago'),
        findsOneWidget,
      );
      expect(find.text('Harbor'), findsOneWidget);
      expect(
        find.text('Club Mixed · roster 12 · applied Yesterday'),
        findsOneWidget,
      );
    });

    testWidgets('one application reads in the singular', (tester) async {
      registration();
      kit.repo.entries[PageKit.id]!.remove('harbor');
      await manage(tester);
      expect(find.text('Needs you · 1 application'), findsOneWidget);
    });

    testWidgets('Accept accepts the team', (tester) async {
      registration();
      await manage(tester);
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('needs-kestrel')),
          matching: find.text('Accept'),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        kit.repo.entries[PageKit.id]!['kestrel']!.status,
        EntryStatus.accepted,
      );
      expect(find.byKey(const ValueKey('needs-kestrel')), findsNothing);
    });

    testWidgets('Waitlist and Decline', (tester) async {
      registration();
      await manage(tester);
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('needs-kestrel')),
          matching: find.text('Waitlist'),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        kit.repo.entries[PageKit.id]!['kestrel']!.status,
        EntryStatus.waitlisted,
      );
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('needs-harbor')),
          matching: find.text('Decline'),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        kit.repo.entries[PageKit.id]!['harbor']!.status,
        EntryStatus.declined,
      );
    });

    testWidgets('a full division has no Accept, and says why', (tester) async {
      registration();
      await manage(tester);
      final harbor = find.byKey(const ValueKey('needs-harbor'));
      expect(
        find.descendant(of: harbor, matching: find.text('Accept')),
        findsNothing,
      );
      expect(
        find.descendant(of: harbor, matching: find.text('Waitlist')),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: harbor,
          matching: find.text('Club Mixed is full (4 of 4).'),
        ),
        findsOneWidget,
      );
      // The other division still can.
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('needs-kestrel')),
          matching: find.text('Accept'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('shows three, then See N more goes to Teams', (tester) async {
      registration();
      for (var i = 0; i < 3; i++) {
        kit.entry('extra$i', 'Extra $i', 'w');
      }
      await manage(tester);
      expect(find.byType(NeedsYouRow), findsNWidgets(3));
      expect(find.text('Needs you · 5 applications'), findsOneWidget);
      await tester.tap(find.text('See 2 more'));
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      expect(tabs.index, 1 + 1); // Manage, Overview, Teams
    });

    testWidgets('is left out with nothing waiting', (tester) async {
      registration();
      kit.repo.entries[PageKit.id]!
        ..remove('kestrel')
        ..remove('harbor');
      await manage(tester);
      expect(find.byType(NeedsYouRow), findsNothing);
      expect(find.textContaining('Needs you'), findsNothing);
    });

    testWidgets('a row doesn\'t apply twice while a decision is pending', (
      tester,
    ) async {
      registration();
      final vm = await manage(tester);
      expect(vm.decide.running, isFalse);
      final accept = find.descendant(
        of: find.byKey(const ValueKey('needs-kestrel')),
        matching: find.widgetWithText(AppButton, 'Accept'),
      );
      await tester.tap(accept);
      await tester.tap(accept, warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(
        kit.repo.entries[PageKit.id]!['kestrel']!.status,
        EntryStatus.accepted,
      );
    });
  });

  group('Divisions, activity and the checklist', () {
    testWidgets('divisions are text rows with their spots', (tester) async {
      registration();
      await manage(tester);
      expect(find.text('7/12 · 1 applied'), findsOneWidget);
      expect(find.text('Full · 2 waitlist'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
    });

    testWidgets('recent activity lists the latest, newest first', (
      tester,
    ) async {
      registration();
      await manage(tester);
      expect(find.text('Recent activity'), findsOneWidget);
      expect(find.text('Kestrel applied to Club Women'), findsOneWidget);
      expect(find.text('Harbor applied to Club Mixed'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Kestrel applied to Club Women')).dy,
        lessThan(
          tester.getTopLeft(find.text('Harbor applied to Club Mixed')).dy,
        ),
      );
    });

    testWidgets('activity words: roster named (singular too) and accepted '
        'invite', (tester) async {
      registration();
      kit.repo.entries[PageKit.id]!['solo'] = TournamentEntry(
        teamId: 'solo',
        teamName: 'Solo',
        divisionId: 'w',
        status: EntryStatus.accepted,
        roster: const ['p0'],
        rosterSetAt: registrationNow.subtract(const Duration(minutes: 5)),
      );
      kit.repo.entries[PageKit.id]!['duo'] = TournamentEntry(
        teamId: 'duo',
        teamName: 'Duo',
        divisionId: 'w',
        status: EntryStatus.accepted,
        roster: const ['p0', 'p1'],
        rosterSetAt: registrationNow.subtract(const Duration(minutes: 6)),
      );
      kit.repo.entries[PageKit.id]!['inv'] = TournamentEntry(
        teamId: 'inv',
        teamName: 'Invitee',
        divisionId: 'w',
        status: EntryStatus.accepted,
        replyBy: DateTime(2026, 12, 20),
        updatedAt: registrationNow.subtract(const Duration(minutes: 7)),
      );
      await manage(tester);
      expect(find.text('Solo named their roster (1 player)'), findsOneWidget);
      expect(find.text('Duo named their roster (2 players)'), findsOneWidget);
      expect(find.text('Invitee accepted your invite'), findsOneWidget);
    });

    testWidgets('the empty activity text', (tester) async {
      registration();
      kit.repo.entries[PageKit.id]!.removeWhere((_, e) => e.updatedAt != null);
      await manage(tester);
      expect(
        find.text(
          'New applications and roster changes show here as they come in.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('mixed events (players plus team spots) have no Rosters '
        'ready tile', (tester) async {
      registration();
      final t = kit.repo.tournaments[PageKit.id]!;
      kit.repo.tournaments[PageKit.id] = HostedTournament(
        id: t.id,
        hostId: t.hostId,
        hostName: t.hostName,
        name: t.name,
        startsOn: t.startsOn,
        endsOn: t.endsOn,
        location: t.location,
        status: t.status,
        entryType: TournamentEntryType.players,
        teamEntry: true,
        entryDeadline: t.entryDeadline,
        firstGameAt: t.firstGameAt,
        divisions: t.divisions,
      );
      await manage(tester);
      expect(find.text('ACCEPTED'), findsOneWidget);
      expect(find.text('ROSTERS READY'), findsNothing);
    });

    testWidgets('recent activity says so when there is none', (tester) async {
      registration();
      kit.repo.entries[PageKit.id]!.removeWhere((_, e) => e.updatedAt != null);
      await manage(tester);
      expect(find.byKey(const Key('activity-empty')), findsOneWidget);
    });

    testWidgets('Run your event shows the steps and the next buttons', (
      tester,
    ) async {
      registration();
      await manage(tester);
      expect(find.byKey(const Key('manage-checklist')), findsOneWidget);
      expect(find.text('Run your event'), findsOneWidget);
      expect(find.text('Registration is open'), findsOneWidget);
      // The current step's own Review button (Close registration is the
      // action above, not repeated).
      expect(find.text('Review 2'), findsOneWidget);
      await tester.tap(find.widgetWithText(AppButton, 'Review 2'));
      await tester.pumpAndSettle();
      final tabs = DefaultTabController.of(
        tester.element(find.byType(TabBarView)),
      );
      expect(tabs.index, 2);
    });

    testWidgets('the chats with captains are there', (tester) async {
      registration();
      await manage(tester);
      expect(find.text('Talk with captains'), findsOneWidget);
      await tester.tap(find.byKey(const Key('captains-channel')));
      await tester.pumpAndSettle();
      expect(kit.chats.opened, ['captains']);
    });
  });

  group('Share registration', () {
    testWidgets('copies the link', (tester) async {
      registration();
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copied = (call.arguments as Map)['text'] as String;
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );
      await manage(tester);
      expect(find.text('Share registration'), findsOneWidget);
      await tester.tap(find.byKey(const Key('manage-copy-link')));
      await tester.pumpAndSettle();
      expect(find.text('Link copied'), findsOneWidget);
      expect(copied, contains('e1'));
    });

    testWidgets('a draft has no public link yet', (tester) async {
      registration(status: HostedStatus.draft);
      await manage(tester);
      expect(find.text('Share registration'), findsNothing);
    });
  });

  group('no fees', () {
    testWidgets('with a fee set, Manage shows no money', (tester) async {
      registration(spotFee: true);
      await manage(tester);
      final view = find.byType(HostManageRegistration);
      for (final needle in [r'$', 'fee', 'Fee', 'unpaid', 'paid']) {
        expect(
          find.descendant(of: view, matching: find.textContaining(needle)),
          findsNothing,
          reason: needle,
        );
      }
    });
  });

  group('the view card by card', () {
    Widget view(HostedTournamentViewModel vm) => SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: HostManageRegistration(
        viewModel: vm,
        guide: EventGuide.of(vm, null),
        onGuideAction: (_) {},
        onInvite: () {},
        onPostUpdate: () {},
        onEditFormat: () {},
        onReviewTeams: () {},
      ),
    );

    testWidgets('fits at text scale 2.0 without overflow', (tester) async {
      registration();
      final vm = await kit.vmFor(tester, 'director');
      await expectNoOverflowWithLargeText(tester, view(vm), height: 4000);
    });

    testWidgets('meets accessibility guidelines', (tester) async {
      registration();
      final vm = await kit.vmFor(tester, 'director');
      for (final theme in GoldenTheme.values) {
        await pumpInApp(tester, view(vm), theme: theme, height: 3000);
        await expectAccessible(tester);
      }
    });
  });

  testWidgets('golden: Manage, registration, 360, light and dark', (
    tester,
  ) async {
    registration();
    final vm = await kit.vmFor(tester, 'director');
    await expectGoldens(
      tester,
      SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: HostManageRegistration(
          viewModel: vm,
          guide: EventGuide.of(vm, null),
          onGuideAction: (_) {},
          onInvite: () {},
          onPostUpdate: () {},
          onEditFormat: () {},
          onReviewTeams: () {},
        ),
      ),
      'manage_registration',
      height: 1600,
    );
  }, skip: goldenSkip != null);
}
