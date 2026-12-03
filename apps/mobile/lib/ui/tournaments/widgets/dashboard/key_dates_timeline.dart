import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';

import 'dashboard_section.dart';

/// One milestone of a [KeyDatesTimeline].
class KeyDate {
  const KeyDate({
    required this.title,
    this.subtitle,
    this.done = false,
    this.next = false,
  });

  final String title;
  final String? subtitle;

  /// The next date still ahead: drawn highlighted ("Next" when spoken).
  final bool next;

  /// Past (filled dot with a check) or upcoming (empty ring).
  final bool done;
}

/// "Key dates": a vertical list of milestones with a dot each. Done and
/// upcoming differ by icon and by a spoken prefix, not only by colour.
class KeyDatesTimeline extends StatelessWidget {
  const KeyDatesTimeline({
    super.key,
    this.title = 'Key dates',
    required this.dates,
  });

  final String title;
  final List<KeyDate> dates;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return DashboardSection(
      title: title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < dates.length; i++)
            Semantics(
              container: true,
              label: [
                dates[i].done ? 'Done' : (dates[i].next ? 'Next' : 'Upcoming'),
                dates[i].title,
                if (dates[i].subtitle != null) dates[i].subtitle!,
              ].join(', '),
              excludeSemantics: true,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: dates[i].done
                          ? Container(
                              width: 16,
                              height: 16,
                              decoration: BoxDecoration(
                                color: c.accent,
                                shape: BoxShape.circle,
                              ),
                              child: Icon(
                                Icons.check,
                                size: 12,
                                color: c.onAccent,
                              ),
                            )
                          : Container(
                              width: 16,
                              height: 16,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: dates[i].next ? c.highlightSoft : null,
                                border: Border.all(
                                  color: dates[i].next
                                      ? c.highlightInk
                                      : c.border2,
                                  width: 2,
                                ),
                              ),
                            ),
                    ),
                    const SizedBox(width: AppSpace.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            dates[i].title,
                            style: AppText.bodyStrong.copyWith(color: c.ink),
                          ),
                          if (dates[i].subtitle != null)
                            Text(
                              dates[i].subtitle!,
                              style: AppText.secondary.copyWith(
                                color: dates[i].next ? c.highlightInk : c.muted,
                                fontWeight: dates[i].next
                                    ? FontWeight.w600
                                    : null,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
