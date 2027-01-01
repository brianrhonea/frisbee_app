import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/tap_outside_unfocus.dart';
import '../view_models/exercises_viewmodel.dart';
import 'exercise_list.dart';
import 'exercises_screen.dart';

/// Opens the Exercises page over the composer, on line [edit] if given.
Future<void> openExercises(
  BuildContext context,
  ExercisesViewModel viewModel, {
  int? edit,
}) async {
  // So closing the page doesn't bring the composer's keyboard back up.
  dropKeyboard();
  unawaited(viewModel.loadRecent());
  if (edit != null) viewModel.edit(edit);
  await Navigator.of(context, rootNavigator: true).push(
    MaterialPageRoute<void>(
      fullscreenDialog: true,
      builder: (_) => ExercisesScreen(viewModel: viewModel),
    ),
  );
  // A line only opened, not changed, isn't still being changed.
  if (!viewModel.hasPending && viewModel.editing != null) viewModel.cancel();
}

/// "Exercises" in a composer: the lines, then "Add exercises".
class ExercisesSection extends StatefulWidget {
  const ExercisesSection({super.key, required this.viewModel});

  final ExercisesViewModel viewModel;

  @override
  State<ExercisesSection> createState() => _ExercisesSectionState();
}

class _ExercisesSectionState extends State<ExercisesSection> {
  ExercisesViewModel get viewModel => widget.viewModel;

  final _addFocus = FocusNode(debugLabel: 'Add exercises');

  @override
  void dispose() {
    _addFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: viewModel,
    builder: (context, _) {
      final c = AppColors.of(context);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 2, top: 4, bottom: 4),
            child: Text(
              'Exercises',
              style: Theme.of(context).textTheme.labelMedium?.copyWith(
                color: c.muted,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          ExerciseList(
            emptied: _addFocus,
            exercises: viewModel.exercises,
            onTap: (i) => openExercises(context, viewModel, edit: i),
            onRemove: (i) =>
                announce(context, '${viewModel.remove(i)} removed'),
            footer: MergeSemantics(
              child: Semantics(
                button: true,
                child: InkWell(
                  focusNode: _addFocus,
                  onTap: () => openExercises(context, viewModel),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 52),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.add, size: 20, color: c.accent),
                          const SizedBox(width: 12),
                          Flexible(
                            child: Text(
                              'Add exercises',
                              style: AppText.label.copyWith(color: c.accent),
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
        ],
      );
    },
  );
}
