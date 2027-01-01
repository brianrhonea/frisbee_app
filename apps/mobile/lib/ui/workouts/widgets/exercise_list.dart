import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../../../domain/models/workout.dart';
import '../../core/themes/theme.dart';

/// Tells a screen reader what just happened.
void announce(BuildContext context, String message) {
  SemanticsService.sendAnnouncement(
    View.of(context),
    message,
    Directionality.of(context),
  );
}

/// A workout's exercises, one line each: name, "3 × 5 · 185 lb" and a
/// remove button. Tapping a line changes it.
class ExerciseList extends StatelessWidget {
  const ExerciseList({
    super.key,
    required this.exercises,
    required this.onTap,
    required this.onRemove,
    this.marked,
    this.footer,
  });

  final List<WorkoutExercise> exercises;
  final ValueChanged<int> onTap;
  final ValueChanged<int> onRemove;

  /// The line being changed.
  final int? marked;

  /// A last row, under the lines.
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final rows = [
      for (final (i, e) in exercises.indexed) _line(context, i, e),
      ?footer,
    ];
    return Material(
      color: c.card,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        side: BorderSide(color: c.border),
        borderRadius: BorderRadius.circular(controlRadius),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, row) in rows.indexed) ...[
            if (i > 0) Divider(height: 1, thickness: 1, color: c.border),
            row,
          ],
        ],
      ),
    );
  }

  Widget _line(BuildContext context, int i, WorkoutExercise e) {
    final c = AppColors.of(context);
    final isMarked = i == marked;
    return Ink(
      color: isMarked ? c.accentSoft : null,
      child: Row(
        children: [
          Expanded(
            child: MergeSemantics(
              child: Semantics(
                button: true,
                selected: isMarked,
                child: InkWell(
                  onTap: () => onTap(i),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 52),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        heightFactor: 1,
                        // The numbers drop under a name too long to share
                        // its line.
                        child: SizedBox(
                          width: double.infinity,
                          child: Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 8,
                            children: [
                              Text(
                                e.name,
                                style: AppText.label.copyWith(color: c.ink),
                              ),
                              if (e.summary.isNotEmpty)
                                Text(
                                  e.summary,
                                  style: AppText.secondary.copyWith(
                                    color: c.muted,
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          IconButton(
            tooltip: 'Remove ${e.name}',
            iconSize: 18,
            color: c.muted,
            onPressed: () => onRemove(i),
            icon: const Icon(Icons.close),
          ),
        ],
      ),
    );
  }
}
