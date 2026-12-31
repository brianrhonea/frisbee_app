import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import 'dashboard_section.dart';

enum ChecklistState { done, current, todo }

/// One row of a [ChecklistCard].
class ChecklistItem {
  const ChecklistItem(this.text, this.state, {this.detail});

  final String text;
  final ChecklistState state;

  /// A line under the text ("4 of 7 players", the captains' names).
  final String? detail;
}

/// "Run your event": rows that are done (check), the one to do now (filled
/// dot, bold) or still to come (empty circle). Each state has its own icon
/// and a spoken prefix, so it never rests on colour.
class ChecklistCard extends StatelessWidget {
  const ChecklistCard({
    super.key,
    this.title = 'Run your event',
    required this.items,
    this.action,
  });

  final String title;
  final List<ChecklistItem> items;

  /// The card's one action (a button), under the rows.
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return DashboardSection(
      title: title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final item in items)
            Semantics(
              container: true,
              label:
                  '${switch (item.state) {
                    ChecklistState.done => 'Done',
                    ChecklistState.current => 'Next',
                    ChecklistState.todo => 'To do',
                  }}: ${item.text}${item.detail == null ? '' : ', ${item.detail}'}',
              excludeSemantics: true,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: switch (item.state) {
                        ChecklistState.done => Icon(
                          Icons.check_circle,
                          size: 20,
                          color: c.positive,
                        ),
                        ChecklistState.current => Icon(
                          Icons.radio_button_checked,
                          size: 20,
                          color: c.highlightInk,
                        ),
                        ChecklistState.todo => Icon(
                          Icons.radio_button_unchecked,
                          size: 20,
                          color: c.muted,
                        ),
                      },
                    ),
                    const SizedBox(width: AppSpace.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            item.text,
                            style: item.state == ChecklistState.current
                                ? AppText.bodyStrong.copyWith(color: c.ink)
                                : AppText.body.copyWith(
                                    color: item.state == ChecklistState.todo
                                        ? c.ink2
                                        : c.ink,
                                  ),
                          ),
                          if (item.detail != null)
                            Text(
                              item.detail!,
                              style: AppText.secondary.copyWith(color: c.muted),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (action != null) ...[const SizedBox(height: AppSpace.sm), action!],
        ],
      ),
    );
  }
}
