import 'dart:math' as math;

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
/// remove button. Tapping a line changes it. After a removal the focus
/// goes to the next line, else the previous, else [emptied]; while a box is
/// being typed in it stays there, and the keyboard with it.
class ExerciseList extends StatefulWidget {
  const ExerciseList({
    super.key,
    required this.exercises,
    required this.onTap,
    required this.onRemove,
    this.marked,
    this.footer,
    this.emptied,
    this.lastKey,
  });

  final List<WorkoutExercise> exercises;
  final ValueChanged<int> onTap;
  final ValueChanged<int> onRemove;

  /// The line being changed.
  final int? marked;

  /// A last row, under the lines.
  final Widget? footer;

  /// Takes the focus once the last line is removed.
  final FocusNode? emptied;

  /// Put on the newest line, so the page can scroll to it.
  final GlobalKey? lastKey;

  @override
  State<ExerciseList> createState() => _ExerciseListState();
}

class _ExerciseListState extends State<ExerciseList> {
  final _lines = <FocusNode>[];

  @override
  void dispose() {
    for (final node in _lines) {
      node.dispose();
    }
    super.dispose();
  }

  void _remove(int i) {
    widget.onRemove(i);
    // Once the list is rebuilt without it.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // Moving the focus off a text box would close the keyboard; and
      // putting it on one would open it.
      final typing =
          FocusManager.instance.primaryFocus?.context
              ?.findAncestorWidgetOfExactType<EditableText>() !=
          null;
      if (typing) return;
      final left = widget.exercises.length;
      final next = left == 0 ? widget.emptied : _lines[math.min(i, left - 1)];
      next?.requestFocus();
    });
    // The page drops this list with its last line.
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    while (_lines.length < widget.exercises.length) {
      _lines.add(FocusNode(debugLabel: 'exercise line'));
    }
    final rows = [
      for (final (i, e) in widget.exercises.indexed)
        if (widget.lastKey != null && i == widget.exercises.length - 1)
          KeyedSubtree(key: widget.lastKey, child: _line(context, i, e))
        else
          _line(context, i, e),
      ?widget.footer,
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
    final isMarked = i == widget.marked;
    // Over the line, so that marking it moves nothing.
    return DecoratedBox(
      position: DecorationPosition.foreground,
      decoration: BoxDecoration(
        border: isMarked ? Border.all(color: c.accent, width: 2) : null,
        borderRadius: BorderRadius.circular(controlRadius),
      ),
      child: Ink(
        color: isMarked ? c.accentSoft : null,
        child: Row(
          children: [
            Expanded(
              child: MergeSemantics(
                child: Semantics(
                  button: true,
                  selected: isMarked,
                  child: InkWell(
                    focusNode: _lines[i],
                    onTap: () => widget.onTap(i),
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
              onPressed: () => _remove(i),
              icon: const Icon(Icons.close),
            ),
          ],
        ),
      ),
    );
  }
}
