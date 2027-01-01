import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../domain/models/workout.dart';
import '../../core/themes/theme.dart';
import '../../posts/widgets/post_widgets.dart' show workoutIcon;

/// "Type of workout": a drop-down of [activities] with their icons, the
/// current one ticked.
class WorkoutTypeDropdown extends StatelessWidget {
  const WorkoutTypeDropdown({
    super.key,
    required this.selected,
    required this.onSelected,
    this.activities = WorkoutActivity.values,
  });

  final WorkoutActivity selected;
  final ValueChanged<WorkoutActivity> onSelected;
  final List<WorkoutActivity> activities;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final style = AppText.bodyStrong.copyWith(color: c.ink);
    // The current one is always there, whatever the list offers.
    final offered = [
      ...activities,
      if (!activities.contains(selected)) selected,
    ];
    Widget row(WorkoutActivity a, {required bool menu}) => ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 48),
      child: Row(
        children: [
          Icon(workoutIcon(a), size: 20, color: c.accent),
          const SizedBox(width: 12),
          Expanded(child: Text(a.label, style: style)),
          if (menu && a == selected)
            Icon(Icons.check, size: 20, color: c.accent),
        ],
      ),
    );
    return WorkoutField(
      label: 'Type of workout',
      child: InputDecorator(
        decoration: const InputDecoration(
          contentPadding: EdgeInsets.symmetric(horizontal: 14),
        ),
        child: DropdownButtonHideUnderline(
          child: DropdownButton<WorkoutActivity>(
            value: selected,
            isExpanded: true,
            itemHeight: null,
            icon: Icon(Icons.keyboard_arrow_down, color: c.muted),
            dropdownColor: c.card,
            borderRadius: BorderRadius.circular(controlRadius),
            items: [
              for (final a in offered)
                DropdownMenuItem(
                  value: a,
                  child: Semantics(
                    selected: a == selected,
                    child: row(a, menu: true),
                  ),
                ),
            ],
            selectedItemBuilder: (_) => [
              for (final a in offered) row(a, menu: false),
            ],
            onChanged: (a) {
              if (a != null) onSelected(a);
            },
          ),
        ),
      ),
    );
  }
}

/// Effort, 1 to 10, in one line: the label, a slider and the value, which
/// clears it when tapped. Not set until someone moves the slider.
class EffortRow extends StatelessWidget {
  const EffortRow({super.key, required this.effort, required this.onChanged});

  final int? effort;
  final ValueChanged<int?> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final style = Theme.of(context).textTheme.bodyMedium;
    final value = effort;
    final up = math.min(10, (value ?? 5) + 1);
    final down = math.max(1, (value ?? 5) - 1);
    String said(int? v) => v == null ? 'Not set' : '$v out of 10';
    // Room for "Not set" at this text size; fixed, so the slider doesn't
    // change length under the finger.
    final valueWidth = math.max(
      52.0,
      MediaQuery.textScalerOf(context).scale(12) / 12 * 56,
    );
    return Row(
      children: [
        // The slider says it.
        ExcludeSemantics(
          child: Text('Effort', style: style?.copyWith(color: c.muted)),
        ),
        Expanded(
          child: SliderTheme(
            data: SliderTheme.of(context).copyWith(
              trackHeight: 3,
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 14),
              // Grey until set, so an untouched slider doesn't read as 5.
              activeTrackColor: value == null ? c.border : null,
              thumbColor: value == null ? c.muted : null,
            ),
            // Said here: the slider's own words would add its bubble's number.
            child: Semantics(
              container: true,
              slider: true,
              label: 'Effort',
              value: said(value),
              increasedValue: said(up),
              decreasedValue: said(down),
              onIncrease: () => onChanged(up),
              onDecrease: () => onChanged(down),
              excludeSemantics: true,
              child: SizedBox(
                height: 48,
                child: Slider(
                  value: (value ?? 5).toDouble(),
                  min: 1,
                  max: 10,
                  divisions: 9,
                  label: '${value ?? 5}',
                  onChanged: (v) => onChanged(v.round()),
                ),
              ),
            ),
          ),
        ),
        SizedBox(
          width: valueWidth,
          child: value == null
              ? Text(
                  'Not set',
                  textAlign: TextAlign.end,
                  style: Theme.of(
                    context,
                  ).textTheme.bodySmall?.copyWith(color: c.muted),
                )
              : Tooltip(
                  message: 'Clear effort',
                  child: InkWell(
                    borderRadius: BorderRadius.circular(6),
                    onTap: () => onChanged(null),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 48),
                      child: Align(
                        alignment: AlignmentDirectional.centerEnd,
                        heightFactor: 1,
                        child: Text(
                          '$value/10',
                          style: style?.copyWith(fontWeight: FontWeight.w600),
                        ),
                      ),
                    ),
                  ),
                ),
        ),
      ],
    );
  }
}

/// The distance box's decoration. The unit is always in view: a
/// `suffixText` only shows once the box is focused or filled.
InputDecoration distanceDecoration(
  BuildContext context,
  String unit, {
  bool? isDense,
}) => InputDecoration(
  isDense: isDense,
  hintText: 'e.g. 3.1',
  suffixIcon: Padding(
    padding: const EdgeInsetsDirectional.only(start: 4, end: 12),
    child: Text(
      unit,
      style: Theme.of(
        context,
      ).textTheme.bodyLarge?.copyWith(color: AppColors.of(context).muted),
    ),
  ),
  suffixIconConstraints: const BoxConstraints(),
);

/// A workout box with what it's for written above it, always shown: a
/// label inside a short box on a phone is cut off or gone once typed in.
class WorkoutField extends StatelessWidget {
  const WorkoutField({
    super.key,
    required this.label,
    required this.child,
    this.besideLabel,
  });

  final String label;
  final Widget child;

  /// The label of the equally wide field beside this one: room is kept for
  /// it too, so both boxes start level when one label wraps.
  final String? besideLabel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final style = Theme.of(context).textTheme.labelMedium?.copyWith(
      color: c.muted,
      fontWeight: FontWeight.w600,
    );
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: 4),
            child: Stack(
              alignment: AlignmentDirectional.bottomStart,
              children: [
                if (besideLabel case final other?)
                  Visibility(
                    visible: false,
                    maintainSize: true,
                    maintainAnimation: true,
                    maintainState: true,
                    // Not a Text: it is only room, never a second label.
                    child: RichText(
                      text: TextSpan(
                        text: other,
                        style: DefaultTextStyle.of(context).style.merge(style),
                      ),
                      textScaler: MediaQuery.textScalerOf(context),
                    ),
                  ),
                Text(label, style: style),
              ],
            ),
          ),
          child,
        ],
      ),
    );
  }
}
