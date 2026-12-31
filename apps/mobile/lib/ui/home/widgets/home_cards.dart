import 'dart:math' show max;
import 'package:flutter/material.dart';

import '../../../domain/models/team.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/scoreboard.dart';
import '../view_models/home_viewmodel.dart';

/// The user's teams and groups in a row under the composer, with New /
/// Join at the end (the website's team strip).
class TeamStrip extends StatelessWidget {
  const TeamStrip({
    super.key,
    required this.teams,
    required this.onOpen,
    required this.onNewOrJoin,
  });

  /// In the order shown.
  final List<Team> teams;
  final ValueChanged<Team> onOpen;
  final VoidCallback onNewOrJoin;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    Widget tile({
      required Widget badge,
      required String label,
      required VoidCallback onTap,
      bool dashed = false,
    }) => Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Material(
        color: dashed ? Colors.transparent : c.card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(cardRadius),
          side: BorderSide(color: c.border),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(cardRadius),
          onTap: onTap,
          child: SizedBox(
            width: 84,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(4, 10, 4, 8),
              child: Column(
                children: [
                  badge,
                  const SizedBox(height: 6),
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: c.ink,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    // Grows with the text scale, so the label never overflows.
    final grow = (MediaQuery.textScalerOf(context).scale(12) - 12) * 1.3;
    return SizedBox(
      height: 92 + grow,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          for (final t in teams)
            tile(
              badge: TeamBadge(size: 40, community: t.isCommunity),
              label: t.name,
              onTap: () => onOpen(t),
            ),
          tile(
            badge: CircleAvatar(
              radius: 20,
              backgroundColor: c.accentSoft,
              child: Icon(Icons.add, color: c.accent),
            ),
            label: teams.isEmpty ? 'Join a team' : 'New / Join',
            onTap: onNewOrJoin,
            dashed: true,
          ),
        ],
      ),
    );
  }
}

/// "Get started": the new-member checklist on an empty For you feed.
class GetStartedCard extends StatelessWidget {
  const GetStartedCard({super.key, required this.steps, required this.onStep});

  final List<(OnboardingStep, bool)> steps;
  final ValueChanged<OnboardingStep> onStep;

  static String _action(OnboardingStep s) => switch (s) {
    OnboardingStep.username => 'Pick one',
    OnboardingStep.join => 'Join or create',
    OnboardingStep.find => 'Find',
    OnboardingStep.follow => 'Find people',
  };

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final done = steps.where((s) => s.$2).length;
    return SectionCard(
      title: 'Get started',
      action: Text(
        '$done of ${steps.length} done',
        style: TextStyle(fontSize: 12, color: c.muted),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Your feed fills up with news from your teams and the people '
            'you follow.',
            style: TextStyle(fontSize: 12.5, color: c.muted),
          ),
          const SizedBox(height: 6),
          for (final (step, isDone) in steps)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: _StepRow(
                label: step.label,
                action: _action(step),
                done: isDone,
                onTap: () => onStep(step),
              ),
            ),
        ],
      ),
    );
  }
}

/// One "Get started" step: a check, its label and, until it is done, its
/// action. At large text sizes the action drops under the label instead of
/// squeezing it.
class _StepRow extends StatelessWidget {
  const _StepRow({
    required this.label,
    required this.action,
    required this.done,
    required this.onTap,
  });

  final String label;
  final String action;
  final bool done;
  final VoidCallback onTap;

  /// Text scale above which the action goes under the label.
  static const stackAt = 1.3;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final stacked = MediaQuery.textScalerOf(context).scale(1) > stackAt;
    final button = TextButton(onPressed: onTap, child: Text(action));
    final text = Text(
      label,
      style: TextStyle(
        fontSize: 13.5,
        fontWeight: done ? FontWeight.w500 : FontWeight.w600,
        color: done ? c.muted : c.ink,
        decoration: done ? TextDecoration.lineThrough : null,
      ),
    );
    return Row(
      children: [
        Icon(
          done ? Icons.check_circle : Icons.radio_button_unchecked,
          size: 22,
          color: done ? c.positive : c.muted,
          semanticLabel: done ? 'Done' : null,
        ),
        const SizedBox(width: 10),
        if (stacked)
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [text, if (!done) button],
            ),
          )
        else ...[
          Expanded(child: text),
          if (!done) button,
        ],
      ],
    );
  }
}

/// "Needs you": people asking to join groups the user approves members
/// for (the website's card of the same name). Amber, since each is the
/// user's to do: a header on the page, then a small card per group (side
/// by side, scrolling, when there are several).
class NeedsYouCard extends StatelessWidget {
  const NeedsYouCard({super.key, required this.items, required this.onOpen});

  final List<PendingRequests> items;
  final ValueChanged<Team> onOpen;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    Widget card(PendingRequests r) => Material(
      color: c.card,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(cardRadius),
        side: BorderSide(color: c.border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(cardRadius),
        onTap: () => onOpen(r.team),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        TeamDot(color: c.highlight),
                        const SizedBox(width: 6),
                        Flexible(
                          child: Eyebrow(
                            'Join requests',
                            color: c.highlightInk,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      r.team.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        color: c.ink,
                      ),
                    ),
                    Text(
                      r.count == 1
                          ? '1 person is asking to join'
                          : '${r.count} people are asking to join',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12, color: c.muted),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: c.muted),
            ],
          ),
        ),
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(
          'Needs you',
          leading: TeamDot(color: c.highlight, size: 9),
        ),
        if (items.length == 1)
          card(items.single)
        else
          SizedBox(
            // 82 at normal text; grows with the text size so the cards
            // don't clip at 200%.
            height: 82 * max(1.0, MediaQuery.textScalerOf(context).scale(1)),
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: items.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) =>
                  SizedBox(width: 240, child: card(items[i])),
            ),
          ),
      ],
    );
  }
}

/// A post the feed suggests (not from anyone or anything the user follows):
/// "Suggested · Popular in the community" above its card.
class SuggestedPost extends StatelessWidget {
  const SuggestedPost({super.key, required this.child});

  final Widget child;

  static const label = 'Suggested';
  static const reason = 'Popular in the community';

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpace.xs,
            AppSpace.xs,
            AppSpace.xs,
            AppSpace.sm,
          ),
          child: Semantics(
            key: const Key('suggested-label'),
            label: '$label. $reason.',
            excludeSemantics: true,
            child: Row(
              children: [
                Icon(Icons.trending_up, size: 16, color: c.muted),
                const SizedBox(width: AppSpace.xs + 2),
                Flexible(
                  child: Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(
                          text: label,
                          style: AppText.label.copyWith(color: c.ink2),
                        ),
                        TextSpan(
                          text: ' · $reason',
                          style: AppText.caption.copyWith(color: c.muted),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        child,
      ],
    );
  }
}
