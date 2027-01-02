import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../domain/models/workout.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/status_views.dart';
import '../view_models/exercises_viewmodel.dart';
import 'exercise_list.dart';

/// The Exercises page: the lines, and the add box held above the keyboard.
/// Changes apply as they're made, so back and × do the same as Done.
class ExercisesScreen extends StatefulWidget {
  const ExercisesScreen({super.key, required this.viewModel});

  /// The composer's own, so nothing here is lost with the page.
  final ExercisesViewModel viewModel;

  @override
  State<ExercisesScreen> createState() => _ExercisesScreenState();
}

class _ExercisesScreenState extends State<ExercisesScreen> {
  ExercisesViewModel get vm => widget.viewModel;

  late final _name = TextEditingController(text: vm.name);
  late final _sets = TextEditingController(text: vm.sets);
  late final _reps = TextEditingController(text: vm.reps);
  late final _weight = TextEditingController(text: vm.weight);
  final _nameFocus = FocusNode();
  final _setsFocus = FocusNode();
  final _repsFocus = FocusNode();
  final _weightFocus = FocusNode();
  final _scroll = ScrollController();

  /// Keeps the box, and its focus, as the page changes around it.
  final _bottomKey = GlobalKey();

  /// Too little room for the box under the list: they scroll as one.
  bool _together = false;

  /// The newest line, to bring into view when all scrolls as one.
  final _lastLineKey = GlobalKey();

  /// The name takes the focus as the page opens, not when its box comes
  /// back after a removal at the limit: that would open the keyboard.
  var _opening = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _opening = false);
    _name.addListener(() {
      vm.setName(_name.text);
      _sayCount();
    });
    _sets.addListener(() => vm.setSets(_sets.text));
    _reps.addListener(() => vm.setReps(_reps.text));
    _weight.addListener(() => vm.setWeight(_weight.text));
    vm.addListener(_sync);
  }

  @override
  void dispose() {
    vm.removeListener(_sync);
    for (final c in [_name, _sets, _reps, _weight]) {
      c.dispose();
    }
    for (final f in [_nameFocus, _setsFocus, _repsFocus, _weightFocus]) {
      f.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  /// Copies what the view model changed (added, loaded, picked) into the
  /// boxes.
  void _sync() {
    for (final (c, v) in [
      (_name, vm.name),
      (_sets, vm.sets),
      (_reps, vm.reps),
      (_weight, vm.weight),
    ]) {
      if (c.text != v) {
        c.value = TextEditingValue(
          text: v,
          selection: TextSelection.collapsed(offset: v.length),
        );
      }
    }
  }

  /// The suggestion count last said.
  String? _said;

  /// Says how many suggestions there are, when that changes.
  void _sayCount() {
    final count = _nameFocus.hasFocus ? vm.suggestionCount : null;
    if (count == _said) return;
    _said = count;
    if (count != null) announce(context, count);
  }

  /// Puts the cursor in the box the message is about; false when there is
  /// none.
  bool _focusProblem() {
    final focus = switch (vm.error) {
      ExercisesViewModel.nameMissing => _nameFocus,
      ExercisesViewModel.setsOutOfRange => _setsFocus,
      ExercisesViewModel.repsOutOfRange => _repsFocus,
      _ => null,
    };
    focus?.requestFocus();
    return focus != null;
  }

  /// Says [name] was added and shows its line. Scrolled as one, the box is
  /// under the lines: after Add ([reveal]) the new line goes to the top, with
  /// the box following it.
  void _added(String? name, {bool reveal = false}) {
    if (name == null) return;
    announce(context, '$name added');
    // Otherwise the box, which has the focus, stays where it is.
    if (_together && !reveal) return;
    // The newest line, once it's laid out.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final time = AppMotion.of(context, AppMotion.base);
      if (_together) {
        final line = _lastLineKey.currentContext;
        if (line != null) {
          Scrollable.ensureVisible(
            line,
            duration: time,
            curve: AppMotion.easing,
          );
        }
        return;
      }
      final end = _scroll.position.maxScrollExtent;
      if (time == Duration.zero) {
        _scroll.jumpTo(end);
      } else {
        _scroll.animateTo(end, duration: time, curve: AppMotion.easing);
      }
    });
  }

  void _add() {
    final result = vm.submit();
    _added(result.added, reveal: true);
    // Back to the name for the next one, or to the box that needs fixing.
    if (result.ok) {
      _nameFocus.requestFocus();
    } else {
      _focusProblem();
    }
  }

  void _done() {
    final result = vm.commitPending();
    if (!result.ok) {
      _focusProblem();
      return;
    }
    if (result.added case final name?) announce(context, '$name added');
    Navigator.of(context).pop();
  }

  void _edit(int index) {
    final result = vm.edit(index);
    _added(result.added);
    // A line that couldn't be left keeps the cursor on what's wrong.
    if (result.ok || !_focusProblem()) _nameFocus.requestFocus();
  }

  void _pick(String suggestion) {
    vm.pick(suggestion);
    _setsFocus.requestFocus();
  }

  // Every tap here keeps the keyboard open.
  @override
  Widget build(BuildContext context) => TextFieldTapRegion(
    child: ListenableBuilder(
      listenable: vm,
      builder: (context, _) => PopScope(
        canPop: !vm.hasPending,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _done();
        },
        child: Scaffold(
          appBar: AppBar(
            leading: IconButton(
              tooltip: 'Close',
              onPressed: _done,
              icon: const Icon(Icons.close),
            ),
            title: const Text('Exercises'),
            actions: [
              Padding(
                padding: const EdgeInsets.only(right: 12),
                child: FilledButton(
                  onPressed: _done,
                  child: const Text('Done'),
                ),
              ),
            ],
          ),
          body: SafeArea(top: false, child: LayoutBuilder(builder: _body)),
        ),
      ),
    ),
  );

  /// Whether the four boxes need two rows at this width and text size.
  static bool _narrow(BuildContext context, double width) =>
      width < MediaQuery.textScalerOf(context).scale(16) * 20;

  /// The list over the box; where a short page and the keyboard would leave
  /// the list under two rows, one scroll with both.
  Widget _body(BuildContext context, BoxConstraints constraints) {
    // About the box, and two lines of the list under it; a box on
    // two rows is taller. Only the page and the text size decide, so typing
    // never switches over.
    _together =
        constraints.maxHeight <
        MediaQuery.textScalerOf(context).scale(16) * 12 +
            (_narrow(context, constraints.maxWidth - 24) ? 128 : 64);
    final items = vm.exercises;
    final bottom = KeyedSubtree(key: _bottomKey, child: _bottom(context));
    if (_together) {
      return SingleChildScrollView(
        controller: _scroll,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: constraints.maxHeight),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              if (items.isEmpty) const SizedBox.shrink() else _list(context),
              bottom,
            ],
          ),
        ),
      );
    }
    return Column(
      children: [
        Expanded(
          child: items.isEmpty
              ? const SizedBox.expand()
              : SingleChildScrollView(
                  controller: _scroll,
                  child: _list(context),
                ),
        ),
        // The box scrolls in itself if it is taller than the page.
        ConstrainedBox(
          constraints: BoxConstraints(maxHeight: constraints.maxHeight),
          child: bottom,
        ),
      ],
    );
  }

  Widget _list(BuildContext context) {
    final c = AppColors.of(context);
    final items = vm.exercises;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: ConstrainedContent(
        maxWidth: 640,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ExerciseList(
              exercises: items,
              lastKey: _lastLineKey,
              marked: vm.editing,
              onTap: _edit,
              onRemove: (i) => announce(context, '${vm.remove(i)} removed'),
            ),
            const SizedBox(height: 8),
            Text(
              '${items.length} of ${Workout.maxExercises}. '
              'Tap one to change it.',
              style: AppText.caption.copyWith(color: c.muted),
            ),
          ],
        ),
      ),
    );
  }

  Widget _bottom(BuildContext context) {
    final c = AppColors.of(context);
    return Material(
      color: c.card,
      shape: Border(top: BorderSide(color: c.border)),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: ConstrainedContent(
          maxWidth: 640,
          child: vm.showsBox
              ? _box(context)
              : Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    "That's the most you can add (${Workout.maxExercises}).",
                    textAlign: TextAlign.center,
                    style: AppText.secondary.copyWith(color: c.muted),
                  ),
                ),
        ),
      ),
    );
  }

  /// Over the name: suggestions while it's typed in, or on iPhone, whose
  /// number keys have none, a Next button for Sets and Reps.
  Widget _strip() => ListenableBuilder(
    listenable: Listenable.merge([_nameFocus, _setsFocus, _repsFocus]),
    builder: (context, _) {
      if (Theme.of(context).platform == TargetPlatform.iOS &&
          (_setsFocus.hasFocus || _repsFocus.hasFocus)) {
        return Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () => (_setsFocus.hasFocus ? _repsFocus : _weightFocus)
                .requestFocus(),
            child: const Text('Next'),
          ),
        );
      }
      final found = _nameFocus.hasFocus ? vm.suggestions : const <String>[];
      if (found.isEmpty) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(bottom: 4),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final name in found)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ActionChip(
                    label: _Suggestion(name: name, typed: vm.name.trimLeft()),
                    onPressed: () => _pick(name),
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );

  Widget _field({
    required TextEditingController controller,
    required FocusNode focus,
    required String label,
    required VoidCallback onNext,
    int? maxLength,
    bool number = false,
    bool autofocus = false,
    bool wrong = false,
    TextCapitalization capitals = TextCapitalization.none,
  }) => TextField(
    controller: controller,
    focusNode: focus,
    autofocus: autofocus,
    maxLength: maxLength,
    keyboardType: number ? TextInputType.number : null,
    inputFormatters: number ? [FilteringTextInputFormatter.digitsOnly] : null,
    textInputAction: TextInputAction.next,
    textCapitalization: capitals,
    // In place of the default, which closes the keyboard.
    onEditingComplete: onNext,
    decoration: InputDecoration(
      labelText: label,
      counterText: '',
      // Narrow, so "Reps" fits in a quarter of a small phone.
      contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 14),
      enabledBorder: wrong ? _wrongBorder(context) : null,
      focusedBorder: wrong ? _wrongBorder(context) : null,
    ),
  );

  /// The box a message is about. A border, not `errorText`: the four keep
  /// one height.
  InputBorder _wrongBorder(BuildContext context) => OutlineInputBorder(
    borderRadius: BorderRadius.circular(controlRadius),
    borderSide: BorderSide(
      color: Theme.of(context).colorScheme.error,
      width: 2,
    ),
  );

  Widget _box(BuildContext context) {
    final setsField = _field(
      controller: _sets,
      focus: _setsFocus,
      label: 'Sets',
      number: true,
      wrong: vm.error == ExercisesViewModel.setsOutOfRange,
      onNext: _repsFocus.requestFocus,
    );
    final repsField = _field(
      controller: _reps,
      focus: _repsFocus,
      label: 'Reps',
      number: true,
      wrong: vm.error == ExercisesViewModel.repsOutOfRange,
      onNext: _weightFocus.requestFocus,
    );
    final weightField = _field(
      controller: _weight,
      focus: _weightFocus,
      label: 'Weight',
      maxLength: WorkoutExercise.maxWeightLength,
      onNext: _add,
    );
    final add = FilledButton(
      style: FilledButton.styleFrom(
        minimumSize: const Size(56, 48),
        padding: const EdgeInsets.symmetric(horizontal: 12),
      ),
      onPressed: _add,
      child: Text(vm.editing == null ? 'Add' : 'Save'),
    );
    const gap = SizedBox(width: 8, height: 8);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _strip(),
        _field(
          controller: _name,
          focus: _nameFocus,
          label: vm.exercises.isEmpty ? 'First exercise' : 'Next exercise',
          maxLength: WorkoutExercise.maxNameLength,
          autofocus: _opening,
          capitals: TextCapitalization.sentences,
          onNext: _setsFocus.requestFocus,
        ),
        gap,
        LayoutBuilder(
          // Too narrow for the four, at this text size, to say what they are.
          builder: (context, box) => _narrow(context, box.maxWidth)
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(child: setsField),
                        gap,
                        Expanded(child: repsField),
                      ],
                    ),
                    gap,
                    Row(
                      children: [
                        Expanded(child: weightField),
                        gap,
                        add,
                      ],
                    ),
                  ],
                )
              : Row(
                  children: [
                    Expanded(flex: 2, child: setsField),
                    gap,
                    Expanded(flex: 2, child: repsField),
                    gap,
                    Expanded(flex: 3, child: weightField),
                    gap,
                    add,
                  ],
                ),
        ),
        if (vm.error != null || vm.editing != null)
          Row(
            children: [
              Expanded(
                child: vm.error == null
                    ? const SizedBox.shrink()
                    : Semantics(
                        liveRegion: true,
                        child: Padding(
                          padding: const EdgeInsets.only(top: 4, left: 2),
                          child: Text(
                            vm.error!,
                            style: AppText.secondary.copyWith(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      ),
              ),
              if (vm.editing != null)
                TextButton(onPressed: vm.cancel, child: const Text('Cancel')),
            ],
          ),
      ],
    );
  }
}

/// A suggestion's name, the typed part in bold.
class _Suggestion extends StatelessWidget {
  const _Suggestion({required this.name, required this.typed});

  final String name;
  final String typed;

  @override
  Widget build(BuildContext context) {
    final from = ExercisesViewModel.wordMatch(name, typed);
    if (from < 0) return Text(name);
    final to = from + typed.length;
    return Text.rich(
      TextSpan(
        style: const TextStyle(fontWeight: FontWeight.w500),
        children: [
          TextSpan(text: name.substring(0, from)),
          TextSpan(
            text: name.substring(from, to),
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
          TextSpan(text: name.substring(to)),
        ],
      ),
    );
  }
}
