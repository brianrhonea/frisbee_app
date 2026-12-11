import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/reaction_button.dart';
import 'package:frisbee_app/ui/core/ui/reaction_picker.dart';
import 'package:frisbee_app/ui/core/ui/reaction_summary_row.dart';
import 'package:frisbee_app/ui/posts/view_models/reactions_controller.dart';

import '../testing/reaction_fakes.dart';

void main() {
  late FakeReactionBackend backend;
  late ReactionsController controller;
  late ValueNotifier<ReactionSummary> live;
  late List<String> haptics;
  var summaryTaps = 0;

  const target = ReactionTarget.post('p1');

  setUp(() {
    backend = FakeReactionBackend();
    controller = ReactionsController(backend: backend);
    live = ValueNotifier(ReactionSummary.empty);
    haptics = [];
    summaryTaps = 0;
    // The post's live counts follow what the API saves.
    backend.onCounts = (key, counts) => live.value = summarizeReactions(counts);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
          if (call.method == 'HapticFeedback.vibrate' &&
              call.arguments != null) {
            haptics.add('${call.arguments}');
          }
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
    controller.dispose();
    live.dispose();
  });

  Future<void> pump(
    WidgetTester tester, {
    ThemeData? theme,
    double scale = 1,
    double width = 400,
    bool compact = false,
    bool enabled = true,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: theme ?? AppTheme.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(scale),
            size: Size(width, 800),
          ),
          child: child!,
        ),
        home: Scaffold(
          body: Align(
            alignment: Alignment.topLeft,
            child: SizedBox(
              width: width,
              child: ValueListenableBuilder(
                valueListenable: live,
                builder: (context, summary, _) => ListenableBuilder(
                  listenable: controller,
                  builder: (context, _) => Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ReactionSummaryRow(
                        summary: controller.summary(target, summary),
                        onTap: () => summaryTaps++,
                      ),
                      ReactionButton(
                        controller: controller,
                        target: target,
                        live: summary,
                        compact: compact,
                        enabled: enabled,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump();
  }

  Finder button() => find.byType(ReactionButton);

  group('the button', () {
    testWidgets('a tap gives a 👍 and a second takes it back', (tester) async {
      await pump(tester);
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
      expect(find.text('Like'), findsOneWidget);
      expect(find.byKey(const Key('reaction-summary')), findsNothing);

      await tester.tap(find.byType(TextButton));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [(target.key, ReactionType.like)]);
      expect(find.text('👍'), findsWidgets);
      expect(find.byIcon(Icons.thumb_up_outlined), findsNothing);
      expect(find.text('1'), findsOneWidget, reason: 'the summary row');

      await tester.tap(find.byType(TextButton));
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.last, (target.key, null));
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
      expect(find.byKey(const Key('reaction-summary')), findsNothing);
    });

    testWidgets('shows a reaction the user already has, once loaded', (
      tester,
    ) async {
      backend.mine[target.key] = ReactionType.fire;
      backend.counts[target.key] = {ReactionType.fire: 2};
      live.value = summarizeReactions({'fire': 2});
      await pump(tester);
      await tester.pump();
      expect(find.text('Fire'), findsOneWidget);
      expect(find.text('🔥'), findsWidgets);
      expect(backend.stateRequests, [target.key]);
    });

    testWidgets('a long press opens the picker with a haptic tick; a pick '
        'sets that reaction', (tester) async {
      await pump(tester);
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      expect(haptics, ['HapticFeedbackType.mediumImpact']);
      expect(find.byKey(const Key('reaction-picker')), findsOneWidget);
      for (final t in ReactionType.values) {
        expect(find.byKey(Key('reaction-${t.wire}')), findsOneWidget);
      }

      await tester.tap(find.byKey(const Key('reaction-fire')));
      await tester.pumpAndSettle();
      expect(haptics.last, 'HapticFeedbackType.selectionClick');
      expect(find.byKey(const Key('reaction-picker')), findsNothing);
      expect(backend.setCalls, [(target.key, ReactionType.fire)]);
      expect(find.text('Fire'), findsOneWidget);
    });

    testWidgets('picking the reaction you have takes it back', (tester) async {
      backend.mine[target.key] = ReactionType.love;
      backend.counts[target.key] = {ReactionType.love: 1};
      live.value = summarizeReactions({'love': 1});
      await pump(tester);
      await tester.pump();
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('reaction-love')));
      await tester.pumpAndSettle();
      expect(backend.setCalls, [(target.key, null)]);
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
    });

    testWidgets('dismissing the picker changes nothing', (tester) async {
      await pump(tester);
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(390, 500));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reaction-picker')), findsNothing);
      expect(backend.setCalls, isEmpty);
    });

    testWidgets('a failed save shows a snack bar and puts it back', (
      tester,
    ) async {
      backend.failSet = Exception('No network.');
      await pump(tester);
      await tester.tap(find.byType(TextButton));
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(find.textContaining("Couldn't save your reaction"), findsOne);
      expect(find.textContaining('No network.'), findsOne);
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
      expect(find.byKey(const Key('reaction-summary')), findsNothing);
    });

    testWidgets('compact shows the icon only', (tester) async {
      await pump(tester, compact: true);
      expect(find.text('Like'), findsNothing);
      expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
    });

    testWidgets('disabled does nothing', (tester) async {
      await pump(tester, enabled: false);
      await tester.tap(find.byType(TextButton));
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      expect(backend.setCalls, isEmpty);
      expect(backend.stateRequests, isEmpty);
      expect(find.byKey(const Key('reaction-picker')), findsNothing);
    });

    testWidgets('is a 48 dp target', (tester) async {
      await pump(tester);
      final size = tester.getSize(find.byType(TextButton));
      expect(size.height, greaterThanOrEqualTo(48));
      expect(size.width, greaterThanOrEqualTo(48));
    });
  });

  group('screen readers', () {
    void perform(SemanticsNode n, SemanticsAction a, [Object? args]) =>
        n.owner!.performAction(n.id, a, args);

    Map<String, int> actions(SemanticsData d) => {
      for (final id in d.customSemanticsActionIds ?? <int>[])
        CustomSemanticsAction.getAction(id)!.label!: id,
    };

    testWidgets('a button with no reaction offers every reaction', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      final node = tester.getSemantics(button());
      final data = node.getSemanticsData();
      expect(data.label, contains('Like'));
      expect(data.label, contains('touch and hold'));
      final labels = actions(data).keys.toList();
      expect(labels, [
        for (final t in ReactionType.values) 'React: ${t.label}',
      ]);
      expect(labels, isNot(contains('Remove reaction')));
      handle.dispose();
    });

    testWidgets('the custom actions react and remove', (tester) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      var node = tester.getSemantics(button());
      perform(
        node,
        SemanticsAction.customAction,
        actions(node.getSemanticsData())['React: Fire'],
      );
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [(target.key, ReactionType.fire)]);

      node = tester.getSemantics(button());
      final data = node.getSemanticsData();
      expect(data.label, 'Reaction: Fire. Double tap to remove.');
      expect(actions(data).keys, contains('Remove reaction'));
      perform(
        node,
        SemanticsAction.customAction,
        actions(data)['Remove reaction'],
      );
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls.last, (target.key, null));
      expect(
        tester.getSemantics(button()).getSemanticsData().label,
        contains('Like'),
      );
      handle.dispose();
    });

    testWidgets('a double tap toggles and a long press opens the picker', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pump(tester);
      perform(tester.getSemantics(button()), SemanticsAction.tap);
      await tester.pump();
      await tester.pump();
      expect(backend.setCalls, [(target.key, ReactionType.like)]);
      perform(tester.getSemantics(button()), SemanticsAction.longPress);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reaction-picker')), findsOneWidget);
      handle.dispose();
    });

    testWidgets('the picker reads each reaction by name', (tester) async {
      final handle = tester.ensureSemantics();
      backend.mine[target.key] = ReactionType.clap;
      backend.counts[target.key] = {ReactionType.clap: 1};
      live.value = summarizeReactions({'clap': 1});
      await pump(tester);
      await tester.pump();
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      final wow = tester
          .getSemantics(find.byKey(const Key('reaction-wow')))
          .getSemanticsData();
      expect(wow.label, 'Wow');
      expect(wow.hasAction(SemanticsAction.tap), isTrue);
      expect(
        tester
            .getSemantics(find.byKey(const Key('reaction-clap')))
            .getSemanticsData()
            .label,
        'Clap, your reaction. Double tap to remove.',
      );
      handle.dispose();
    });
  });

  group('the summary', () {
    testWidgets('shows the top reactions and the total, and opens on tap', (
      tester,
    ) async {
      live.value = summarizeReactions({
        'like': 5,
        'fire': 3,
        'love': 1,
        'wow': 1,
      });
      await pump(tester);
      expect(find.text('👍'), findsOneWidget);
      expect(find.text('🔥'), findsOneWidget);
      expect(find.text('❤️'), findsOneWidget);
      expect(find.text('😮'), findsNothing, reason: 'the top three only');
      expect(find.text('10'), findsOneWidget);
      await tester.tap(find.byKey(const Key('reaction-summary')));
      expect(summaryTaps, 1);
      expect(
        tester.getSize(find.byKey(const Key('reaction-summary'))).height,
        greaterThanOrEqualTo(48),
      );
    });

    testWidgets('is read as a sentence', (tester) async {
      final handle = tester.ensureSemantics();
      live.value = summarizeReactions({'like': 1});
      await pump(tester);
      expect(
        tester
            .getSemantics(find.byKey(const Key('reaction-summary')))
            .getSemanticsData()
            .label,
        '1 reaction: Like. Double tap to see who reacted.',
      );
      expect(
        ReactionSummaryRow.describe(
          summarizeReactions({'like': 2, 'fire': 1, 'love': 1}),
        ),
        '4 reactions: Like, Love and Fire',
      );
      handle.dispose();
    });

    testWidgets('is nothing without reactions', (tester) async {
      await pump(tester);
      expect(find.byType(ReactionSummaryRow), findsOneWidget);
      expect(find.byKey(const Key('reaction-summary')), findsNothing);
    });

    testWidgets('without a handler it is not a button', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: ReactionSummaryRow(summary: summarizeReactions({'like': 2})),
          ),
        ),
      );
      expect(find.text('2'), findsOneWidget);
    });
  });

  group('large text and themes', () {
    testWidgets('text at 200% on a narrow screen does not overflow', (
      tester,
    ) async {
      live.value = summarizeReactions({'like': 12, 'fire': 3});
      await pump(tester, scale: 2, width: 320);
      expect(tester.takeException(), isNull);
      await tester.longPress(find.byType(TextButton));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      // The picker keeps its 48 dp boxes.
      expect(
        tester.getSize(find.byKey(const Key('reaction-fire'))),
        const Size(48, 48),
      );
      final picker = tester.getRect(find.byKey(const Key('reaction-picker')));
      expect(picker.left, greaterThanOrEqualTo(0));
      expect(picker.right, lessThanOrEqualTo(320));
    });

    for (final (name, theme) in [
      ('light', AppTheme.light),
      ('dark', AppTheme.dark),
    ]) {
      testWidgets('builds in the $name theme with token colors', (
        tester,
      ) async {
        backend.mine[target.key] = ReactionType.fire;
        backend.counts[target.key] = {ReactionType.fire: 1};
        live.value = summarizeReactions({'fire': 1});
        await pump(tester, theme: theme);
        await tester.pump();
        final c = theme.extension<AppColors>()!;
        final style = tester
            .widget<TextButton>(find.byType(TextButton))
            .style!
            .foregroundColor!
            .resolve({});
        expect(style, c.highlightInk, reason: 'Fire is the highlight ink');
        await tester.longPress(find.byType(TextButton));
        await tester.pumpAndSettle();
        final material = tester.widget<Material>(
          find.byKey(const Key('reaction-picker')),
        );
        expect(material.color, c.card);
        expect(tester.takeException(), isNull);
      });
    }
  });

  testWidgets('the picker alone: one tap picks', (tester) async {
    ReactionType? picked;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: Center(
            child: ReactionPicker(
              selected: ReactionType.love,
              onPick: (t) => picked = t,
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.byKey(const Key('reaction-haha')));
    expect(picked, ReactionType.haha);
  });

  testWidgets('a button not awaiting a late answer does not fail after the '
      'card is gone', (tester) async {
    final gate = backend.gates[target.key] = Completer<void>();
    await pump(tester);
    await tester.tap(find.byType(TextButton));
    await tester.pump();
    await tester.pumpWidget(const SizedBox());
    gate.complete();
    await tester.pump();
    expect(tester.takeException(), isNull);
  });

  testWidgets('leaving the screen right after a tap still saves it', (
    tester,
  ) async {
    final own = ReactionsController(backend: backend);
    final gate = backend.gates[target.key] = Completer<void>();
    var shown = true;
    late StateSetter set;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: StatefulBuilder(
          builder: (context, setState) {
            set = setState;
            return Scaffold(
              body: shown
                  ? ReactionButton(
                      target: target,
                      controller: own,
                      live: ReactionSummary.empty,
                    )
                  : const SizedBox(),
            );
          },
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.byType(ReactionButton));
    await tester.pump();
    // Leave: the screen's view model (here, the controller) is disposed.
    set(() => shown = false);
    await tester.pump();
    own.dispose();
    gate.complete();
    await tester.pump();
    await tester.pump();
    expect(backend.setCalls, [(target.key, ReactionType.like)]);
    expect(backend.mine[target.key], ReactionType.like);
  });
}
