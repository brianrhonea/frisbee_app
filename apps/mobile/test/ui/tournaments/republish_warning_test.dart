// FMT1 follow-up: hosts are warned before re-publishing a division whose
// games are already published. Synthetic data only.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/tournament_engine/format_switch.dart';
import 'package:frisbee_app/domain/tournament_engine/generator.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';

import 'dashboard/page_kit.dart';

const _lost =
    'Scores already entered are lost: every game is regenerated from the '
    'current seeds.';
const _plain = 'Every game is regenerated from the current seeds.';
const _sixteen =
    'This division will switch to the new format for 16 teams: four pools of '
    '4, crossovers into the quarterfinals, and a game for every place.';

TournamentSettings _settings(int pools) => TournamentSettings(
  startsAt: DateTime(2027, 1, 16, 8),
  format: TournamentFormat.poolsPlacement,
  poolCount: pools,
);

List<GroupGame> _games(int teams, int pools) => scheduleFor([
  for (var i = 0; i < teams; i++) 't$i',
], _settings(pools)).games;

void main() {
  group('format description (domain)', () {
    test('only 6/1, 10/2 and 16/4 pool play have a new format', () {
      expect(
        newFormatDescription(_settings(1), 6),
        'one pool of 6, then semifinals, a final and placement games.',
      );
      expect(
        newFormatDescription(_settings(2), 10),
        'two pools of 5 and four crossovers; pool winners enter at the '
        'semifinals.',
      );
      expect(
        newFormatDescription(_settings(4), 16),
        'four pools of 4, crossovers into the quarterfinals, and a game for '
        'every place.',
      );
      expect(newFormatDescription(_settings(2), 8), isNull);
      expect(newFormatDescription(_settings(3), 12), isNull);
      expect(newFormatDescription(_settings(2), 6), isNull);
      expect(newFormatDescription(_settings(1), 1), isNull);
      expect(
        newFormatDescription(
          TournamentSettings(
            startsAt: DateTime(2027),
            format: TournamentFormat.singleElim,
            poolCount: 4,
          ),
          16,
        ),
        isNull,
      );
    });

    test('a division already on the new shape is not told to switch', () {
      expect(
        formatSwitchSentence(
          _settings(4),
          16,
          published: _games(16, 4),
          fresh: _games(16, 4),
        ),
        isNull,
      );
      expect(
        formatSwitchSentence(
          _settings(4),
          16,
          published: _games(8, 2),
          fresh: _games(16, 4),
        ),
        _sixteen,
      );
      expect(formatSwitchSentence(_settings(4), 16), _sixteen);
    });
  });

  group('the host regenerating a published division', () {
    late PageKit kit;
    setUp(() => kit = PageKit());

    Future<HostedTournamentViewModel> host(
      WidgetTester tester, {
      required int teams,
      required int pools,
      required List<GroupGame> published,
    }) async {
      kit.event();
      final w = kit.repo.divisions[PageKit.id]!['w']!;
      kit.repo.divisions[PageKit.id]!['w'] = w.copyWith(
        seeds: [for (var i = 0; i < teams; i++) 't$i'],
        settings: _settings(pools),
      );
      if (published.isNotEmpty) kit.games('w', published);
      return kit.showPage(tester, 'director', initialTab: 'schedule');
    }

    Future<void> openConfirm(WidgetTester tester) async {
      final button = find.text('Regenerate schedule');
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
    }

    testWidgets('16 teams in 4 pools: the format sentence is shown', (
      tester,
    ) async {
      await host(tester, teams: 16, pools: 4, published: _games(8, 2));
      await openConfirm(tester);
      expect(find.text('Regenerate the schedule?'), findsOneWidget);
      expect(find.text('$_plain $_sixteen'), findsOneWidget);
    });

    testWidgets('scores played: the lost-scores wording leads', (tester) async {
      // Pool games are played; bracket games still wait on them.
      final done = [
        for (final g in _games(8, 2))
          g.stage == GameStage.pool
              ? g.copyWith(
                  status: GameStatus.done,
                  scoreA: () => 13,
                  scoreB: () => 9,
                )
              : g,
      ];
      await host(tester, teams: 16, pools: 4, published: done);
      await openConfirm(tester);
      expect(find.text('$_lost $_sixteen'), findsOneWidget);
    });

    testWidgets('8 teams in 2 pools: no format sentence', (tester) async {
      await host(tester, teams: 8, pools: 2, published: _games(8, 2));
      await openConfirm(tester);
      expect(find.text(_plain), findsOneWidget);
      expect(find.textContaining('new format'), findsNothing);
    });

    testWidgets('already on the new shape: no format sentence', (tester) async {
      await host(tester, teams: 16, pools: 4, published: _games(16, 4));
      await openConfirm(tester);
      expect(find.text(_plain), findsOneWidget);
      expect(find.textContaining('new format'), findsNothing);
    });

    testWidgets('not published yet: publishing does not ask', (tester) async {
      await host(tester, teams: 16, pools: 4, published: const []);
      expect(find.text('Regenerate schedule'), findsNothing);
      final publish = find.text('Publish schedule');
      await tester.ensureVisible(publish);
      await tester.tap(publish);
      await tester.pumpAndSettle();
      expect(find.text('Regenerate the schedule?'), findsNothing);
      expect(kit.repo.log, contains('publish w'));
    });

    testWidgets('Cancel leaves the published games untouched', (tester) async {
      final before = _games(8, 2);
      await host(tester, teams: 16, pools: 4, published: before);
      await openConfirm(tester);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Regenerate the schedule?'), findsNothing);
      expect(kit.repo.log, isNot(contains('publish w')));
      expect(kit.repo.games['${PageKit.id}/w'], before);
    });

    testWidgets('Regenerate replaces the games', (tester) async {
      await host(tester, teams: 16, pools: 4, published: _games(8, 2));
      await openConfirm(tester);
      await tester.tap(find.widgetWithText(FilledButton, 'Regenerate'));
      await tester.pumpAndSettle();
      expect(kit.repo.log, contains('publish w'));
      expect(kit.repo.games['${PageKit.id}/w']!.length, _games(16, 4).length);
    });
  });
}
