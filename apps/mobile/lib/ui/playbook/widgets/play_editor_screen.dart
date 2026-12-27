import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../domain/models/play.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/status_views.dart';
import 'field_painter.dart';
import '../view_models/play_editor_viewmodel.dart';
import 'play_canvas.dart';
import 'playbook_parts.dart';

class PlayEditorScreen extends StatefulWidget {
  const PlayEditorScreen({super.key, required this.viewModel});

  final PlayEditorViewModel viewModel;

  @override
  State<PlayEditorScreen> createState() => _PlayEditorScreenState();
}

class _PlayEditorScreenState extends State<PlayEditorScreen>
    with SingleTickerProviderStateMixin {
  PlayEditorViewModel get vm => widget.viewModel;

  static const _stepDuration = Duration(milliseconds: 1400);

  // Playback is view state: the controller's value maps onto the play's
  // timeline (0 = setup, 1 = end of the last step).
  late final AnimationController _anim;

  /// True while showing a playback frame instead of the selected step.
  bool _timeline = false;

  double _speed = 1;

  double get _t => _anim.value * vm.stepCount;

  @override
  void initState() {
    super.initState();
    // Created here, not lazily: a first use in dispose() would look up
    // TickerMode on a deactivated element.
    _anim = AnimationController(vsync: this);
    vm.save.addListener(_onSave);
  }

  @override
  void dispose() {
    vm.save.removeListener(_onSave);
    _anim.dispose();
    super.dispose();
  }

  void _togglePlay() {
    final n = vm.stepCount;
    if (n == 0) return;
    if (_anim.isAnimating) {
      _anim.stop();
      setState(() {});
      return;
    }
    // Resume a paused frame, otherwise play from the selected step.
    var from = _timeline
        ? _t
        : (vm.step == 0 || vm.step == n ? 0.0 : vm.step - 1.0);
    if (from >= n) from = 0;
    _anim
      ..duration = _stepDuration * (n / _speed)
      ..value = from / n;
    setState(() => _timeline = true);
    _anim.forward().whenCompleteOrCancel(() {
      if (!mounted || _anim.value < 1) return;
      vm.selectStep(n);
      setState(() => _timeline = false);
    });
  }

  void _scrub(double t) {
    _anim.stop();
    _anim.value = t / vm.stepCount;
    setState(() => _timeline = true);
  }

  void _setSpeed(double speed) {
    final playing = _anim.isAnimating;
    _anim.stop();
    setState(() => _speed = speed);
    if (playing) _togglePlay();
  }

  /// Leaves playback and shows [step] for editing.
  void _showStep(int step) {
    _anim.stop();
    setState(() => _timeline = false);
    vm.selectStep(step);
  }

  void _addStep() {
    _anim.stop();
    setState(() => _timeline = false);
    vm.addStep();
  }

  void _onSave() {
    final cmd = vm.save;
    switch (cmd.result) {
      case Ok<String>(:final value):
        cmd.clearResult();
        showSnackBar(context, 'Play saved');
        // Swap /plays/new for the real id so refresh/back work as expected.
        if (vm.playId == null) {
          context.replace(Routes.play(vm.teamId, value));
        }
      case Error<String>():
        showErrorSnackBar(context, cmd.result);
        cmd.clearResult();
      case null:
        break;
    }
  }

  /// Shows the details dialog; true when it was confirmed.
  Future<bool> _editDetails({bool forSave = false}) async =>
      await showDialog<bool>(
        context: context,
        animationStyle: AppMotion.dialogStyle(context),
        builder: (_) => _PlayDetailsDialog(viewModel: vm, forSave: forSave),
      ) ??
      false;

  /// Admins only. A new play or blank field is named first.
  Future<void> _saveTapped() async {
    if (!vm.canSave) return;
    if (vm.play.isNew && !await _editDetails(forSave: true)) return;
    if (mounted) vm.save.execute();
  }

  Future<bool> _confirmDiscard() => vm.canSave
      ? confirmDialog(
          context,
          title: 'Discard changes?',
          message: 'You have unsaved changes to this play.',
          confirmLabel: 'Discard',
          destructive: true,
        )
      : confirmDialog(
          context,
          title: 'Discard sketch?',
          message: 'What you drew here won\'t be kept.',
          confirmLabel: 'Discard',
        );

  void _leave() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(Routes.teamPlaybook(vm.teamId));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([vm, vm.load, vm.save]),
      builder: (context, _) {
        if (vm.load.running) {
          return Scaffold(appBar: AppBar(), body: const LoadingState());
        }
        if (vm.load.error) {
          return Scaffold(
            appBar: AppBar(),
            body: ErrorState(error: vm.load.result, onRetry: vm.load.execute),
          );
        }
        final saver = vm.canSave;
        return PopScope(
          canPop: !vm.hasUnsaved,
          onPopInvokedWithResult: (didPop, _) async {
            if (didPop) return;
            if (await _confirmDiscard() && context.mounted) _leave();
          },
          child: Shortcuts(
            shortcuts: const {
              SingleActivator(LogicalKeyboardKey.keyZ, control: true):
                  _UndoIntent(),
              SingleActivator(LogicalKeyboardKey.keyZ, meta: true):
                  _UndoIntent(),
              SingleActivator(LogicalKeyboardKey.keyY, control: true):
                  _RedoIntent(),
              SingleActivator(LogicalKeyboardKey.keyZ, meta: true, shift: true):
                  _RedoIntent(),
              SingleActivator(LogicalKeyboardKey.delete): _DeleteIntent(),
              SingleActivator(LogicalKeyboardKey.backspace): _DeleteIntent(),
            },
            child: Actions(
              actions: {
                _UndoIntent: _DiagramAction<_UndoIntent>(vm.undo),
                _RedoIntent: _DiagramAction<_RedoIntent>(vm.redo),
                _DeleteIntent: _DiagramAction<_DeleteIntent>(vm.deleteSelected),
              },
              child: Focus(
                autofocus: true,
                child: Scaffold(
                  appBar: AppBar(
                    title: GestureDetector(
                      onTap: saver ? _editDetails : null,
                      child: _PlayTitle(play: vm.play),
                    ),
                    actions: [
                      IconButton(
                        tooltip: saver ? 'Details' : 'Notes',
                        icon: const Icon(Icons.notes),
                        onPressed: saver
                            ? _editDetails
                            : () => showDialog<void>(
                                context: context,
                                animationStyle: AppMotion.dialogStyle(context),
                                builder: (_) => _NotesDialog(play: vm.play),
                              ),
                      ),
                      IconButton(
                        tooltip: 'Undo',
                        icon: const Icon(Icons.undo),
                        onPressed: vm.canUndo ? vm.undo : null,
                      ),
                      IconButton(
                        tooltip: 'Redo',
                        icon: const Icon(Icons.redo),
                        onPressed: vm.canRedo ? vm.redo : null,
                      ),
                      if (saver)
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                              ),
                              minimumSize: const Size(0, 36),
                              tapTargetSize: MaterialTapTargetSize.padded,
                            ),
                            onPressed: vm.save.running || !vm.dirty
                                ? null
                                : _saveTapped,
                            icon: vm.save.running
                                ? const SizedBox.square(
                                    dimension: 16,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  )
                                // Text only, like the mockup, so the
                                // play's name keeps more of the bar.
                                : null,
                            label: const Text('Save'),
                          ),
                        ),
                    ],
                  ),
                  body: SafeArea(
                    child: Column(
                      children: [
                        if (!_timeline) _Toolbar(viewModel: vm),
                        if (!_timeline) _NoteLine(viewModel: vm),
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                            child: _timeline
                                ? AnimatedBuilder(
                                    animation: _anim,
                                    builder: (context, _) => PlayDiagram(
                                      play: vm.frameAt(_t),
                                      trails: vm.trailsFor(
                                        _t.floor().clamp(0, vm.stepCount - 1),
                                      ),
                                    ),
                                  )
                                : PlayCanvas(viewModel: vm),
                          ),
                        ),
                        AnimatedBuilder(
                          animation: _anim,
                          builder: (context, _) => _Timeline(
                            viewModel: vm,
                            editable: true,
                            playing: _anim.isAnimating,
                            time: _timeline ? _t : null,
                            speed: _speed,
                            onPlay: _togglePlay,
                            onScrub: _scrub,
                            onSpeed: _setSpeed,
                            onStep: _showStep,
                            onAddStep: _addStep,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _UndoIntent extends Intent {
  const _UndoIntent();
}

class _RedoIntent extends Intent {
  const _RedoIntent();
}

class _DeleteIntent extends Intent {
  const _DeleteIntent();
}

/// Diagram shortcut that stands aside while a text field has focus, so
/// typing a step caption doesn't delete players or undo the diagram.
class _DiagramAction<T extends Intent> extends Action<T> {
  _DiagramAction(this._callback);

  final VoidCallback _callback;

  @override
  bool isEnabled(T intent) =>
      FocusManager.instance.primaryFocus?.context?.widget is! EditableText;

  @override
  Object? invoke(T intent) {
    _callback();
    return null;
  }
}

/// The play's name over its category and number of steps.
class _PlayTitle extends StatelessWidget {
  const _PlayTitle({required this.play});

  final Play play;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final n = play.steps.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          play.name.isEmpty ? 'Untitled play' : play.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.2,
            color: c.ink,
          ),
        ),
        Text(
          [
            play.category.label,
            if (n > 0) n == 1 ? '1 step' : '$n steps',
          ].join(' · '),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 12, color: c.muted),
        ),
      ],
    );
  }
}

class _Toolbar extends StatelessWidget {
  const _Toolbar({required this.viewModel});

  final PlayEditorViewModel viewModel;

  static const _tools = [
    (EditorTool.select, Icons.near_me_outlined, 'Select', 'Select / move'),
    (EditorTool.pen, Icons.edit_outlined, 'Pen', 'Draw freehand'),
    (EditorTool.offense, Icons.circle, 'Offense', 'Offense player'),
    (EditorTool.defense, Icons.circle, 'Defense', 'Defense player'),
    (EditorTool.disc, Icons.album_outlined, 'Disc', 'Disc'),
    (EditorTool.cone, Icons.change_history, 'Cone', 'Cone'),
    (EditorTool.cut, Icons.trending_up, 'Cut', 'Draw cut'),
    (EditorTool.throw_, Icons.more_horiz, 'Throw', 'Draw throw'),
    (EditorTool.erase, Icons.auto_fix_normal_outlined, 'Erase', 'Erase'),
  ];

  /// The field's own colours, so the buttons match what they place.
  Color? _iconColor(EditorTool t, DrawingColor pen, bool dark) => switch (t) {
    // The pen shows its colour (white would vanish).
    EditorTool.pen => switch (pen) {
      DrawingColor.white => null,
      DrawingColor.ink => _navy(dark),
      final other => penColor(other),
    },
    EditorTool.offense => FieldColors.offense,
    EditorTool.defense => _navy(dark),
    EditorTool.cone => FieldColors.cone,
    _ => null,
  };

  /// Navy needs a light ring to show on a dark card.
  static Color _navy(bool dark) => dark
      ? Color.lerp(FieldColors.defense, Colors.white, 0.45)!
      : FieldColors.defense;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    if (!vm.editingSetup) return _StepToolbar(viewModel: vm);
    // Under 600 dp the colours get their own row: in the one scrolling row
    // they sat past the right edge.
    final narrow = _PenColors.isNarrow(context);
    final row = SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      child: Row(
        children: [
          for (final (tool, icon, label, tooltip) in _tools) ...[
            ToolTile(
              icon: icon,
              label: label,
              tooltip: tooltip,
              selected: vm.tool == tool,
              iconColor: _iconColor(tool, vm.color, dark),
              onPressed: () => vm.setTool(tool),
            ),
            // Right after the Pen so the colours are on screen from 600 dp
            // up (at the end of the row they ran past the edge at 600).
            if (tool == EditorTool.pen && !narrow) _PenColors(viewModel: vm),
          ],
          SizedBox(
            height: 36,
            child: VerticalDivider(width: 16, color: c.border2),
          ),
          ToolTile(
            icon: Icons.delete_outline,
            label: 'Delete',
            tooltip: 'Delete selected',
            onPressed: vm.selectedId == null ? null : vm.deleteSelected,
          ),
          ToolTile(
            icon: Icons.layers_clear_outlined,
            label: 'Clear',
            tooltip: 'Clear field',
            onPressed: vm.hasDiagram ? vm.clearDiagram : null,
          ),
        ],
      ),
    );
    if (!narrow) return PlaybookBar(child: row);
    return PlaybookBar(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          row,
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 0, 10, 6),
            child: Align(
              alignment: Alignment.centerLeft,
              child: _PenColors(viewModel: vm),
            ),
          ),
        ],
      ),
    );
  }
}

/// The four pen colours; picking one also picks the pen.
class _PenColors extends StatelessWidget {
  const _PenColors({required this.viewModel});

  final PlayEditorViewModel viewModel;

  /// Phone widths, where the colours do not fit in the tool row.
  static bool isNarrow(BuildContext context) =>
      MediaQuery.sizeOf(context).width < 600;

  static const _colors = [
    (DrawingColor.white, 'White pen'),
    (DrawingColor.ink, 'Navy pen'),
    (DrawingColor.turf, 'Turf pen'),
    (DrawingColor.amber, 'Amber pen'),
  ];

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final (color, label) in _colors)
          ColorDot(
            color: penColor(color),
            label: label,
            selected: vm.tool == EditorTool.pen && vm.color == color,
            onPressed: () => vm.setColor(color),
          ),
      ],
    );
  }
}

/// A line under the toolbar for what the user should know: the field is
/// full, or that only team admins can save.
class _NoteLine extends StatelessWidget {
  const _NoteLine({required this.viewModel});

  final PlayEditorViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final note = vm.strokesFull
        ? 'The field is full of lines: erase one to draw another.'
        : vm.piecesFull && vm.editingSetup
        ? "That's the most pieces a play holds."
        : vm.arrowsFull && vm.editingSetup
        ? "That's the most arrows a play holds: delete one to draw another."
        : !vm.canSave
        ? "Sketch away. Only the team's admins can save plays, so nothing here is kept."
        : null;
    if (note == null) return const SizedBox.shrink();
    final c = AppColors.of(context);
    return PlaybookBar(
      top: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
        child: Align(
          alignment: Alignment.centerLeft,
          child: Text(note, style: TextStyle(fontSize: 12, color: c.muted)),
        ),
      ),
    );
  }
}

/// Tools while recording a step: drag to move, draw, erase.
class _StepToolbar extends StatelessWidget {
  const _StepToolbar({required this.viewModel});

  final PlayEditorViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final selected = vm.selectedId;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final narrow = _PenColors.isNarrow(context);
    return PlaybookBar(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              children: [
                ToolTile(
                  icon: Icons.open_with,
                  label: 'Move',
                  tooltip: 'Record movement',
                  selected: vm.tool == EditorTool.select,
                  onPressed: () => vm.setTool(EditorTool.select),
                ),
                ToolTile(
                  icon: Icons.edit_outlined,
                  label: 'Pen',
                  tooltip: 'Draw freehand',
                  selected: vm.tool == EditorTool.pen,
                  iconColor: switch (vm.color) {
                    DrawingColor.white => null,
                    DrawingColor.ink => _Toolbar._navy(dark),
                    final other => penColor(other),
                  },
                  onPressed: () => vm.setTool(EditorTool.pen),
                ),
                ToolTile(
                  icon: Icons.auto_fix_normal_outlined,
                  label: 'Erase',
                  tooltip: 'Erase movement or lines',
                  selected: vm.tool == EditorTool.erase,
                  onPressed: () => vm.setTool(EditorTool.erase),
                ),
                SizedBox(
                  height: 36,
                  child: VerticalDivider(width: 16, color: c.border2),
                ),
                if (!narrow) _PenColors(viewModel: vm),
                if (vm.movesInStep(selected))
                  Padding(
                    padding: const EdgeInsets.only(left: 4),
                    child: TextButton.icon(
                      onPressed: () => vm.clearMovement(selected!),
                      icon: const Icon(Icons.restart_alt),
                      label: const Text('Reset move'),
                    ),
                  ),
              ],
            ),
          ),
          if (narrow)
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 0, 10, 4),
              child: Align(
                alignment: Alignment.centerLeft,
                child: _PenColors(viewModel: vm),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text(
              switch (vm.tool) {
                EditorTool.erase =>
                  'Tap a player to remove their movement in this step, or a '
                      'line to erase it.',
                EditorTool.pen =>
                  'Draw on the field. Lines stay for every step.',
                _ => 'Drag players to record cuts. Drag the disc to throw.',
              },
              style: TextStyle(fontSize: 12, height: 1.35, color: c.muted),
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}

/// One step's tile in the timeline: "Setup" or the step's number.
class _StepTile extends StatelessWidget {
  const _StepTile({
    required this.index,
    required this.selected,
    required this.done,
    required this.onTap,
  });

  final int index;
  final bool selected;

  /// Already played (shown soft turf), for the viewer's progress.
  final bool done;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final setup = index == 0;
    final (Color bg, Color fg, BorderSide side) = selected
        ? (c.accent, c.onAccent, BorderSide.none)
        : done
        ? (c.accentSoft, c.accentInk, BorderSide.none)
        : (c.card, c.ink2, BorderSide(color: c.border2));
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: Semantics(
        button: true,
        selected: selected,
        label: setup ? 'Setup' : 'Step $index',
        onTap: onTap,
        excludeSemantics: true,
        child: Material(
          color: bg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
            side: side,
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: SizedBox(
              height: 40,
              width: setup ? 62 : 44,
              child: Center(
                child: Text(
                  setup ? 'Setup' : '$index',
                  style: TextStyle(
                    fontSize: setup ? 12 : 15,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w700,
                    color: fg,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Step tiles, playback controls and the current step's caption.
class _Timeline extends StatelessWidget {
  const _Timeline({
    required this.viewModel,
    required this.editable,
    required this.playing,
    required this.time,
    required this.speed,
    required this.onPlay,
    required this.onScrub,
    required this.onSpeed,
    required this.onStep,
    required this.onAddStep,
  });

  final PlayEditorViewModel viewModel;
  final bool editable;
  final bool playing;

  /// Playback position, or null when a step is selected for editing.
  final double? time;
  final double speed;
  final VoidCallback onPlay;
  final ValueChanged<double> onScrub;
  final ValueChanged<double> onSpeed;
  final ValueChanged<int> onStep;
  final VoidCallback onAddStep;

  static const _speeds = [0.5, 1.0, 2.0];

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final n = vm.stepCount;
    final t = time;
    // Step being played, or the selected one.
    final active = t == null ? vm.step : (t == 0 ? 0 : t.ceil().clamp(1, n));
    final captionStep = t == null
        ? vm.step
        : (n == 0 ? 0 : t.floor().clamp(0, n - 1) + 1);
    final caption = t == null
        ? vm.stepNote
        : (n == 0 ? '' : vm.play.steps[t.floor().clamp(0, n - 1)].note);
    final label = TextStyle(
      fontSize: 13,
      fontWeight: FontWeight.w700,
      color: c.ink2,
    );
    return PlaybookBar(
      top: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                IconButton.filled(
                  tooltip: playing ? 'Pause' : 'Play',
                  onPressed: n == 0 ? null : onPlay,
                  iconSize: 26,
                  style: IconButton.styleFrom(
                    backgroundColor: c.accent,
                    foregroundColor: c.onAccent,
                    disabledBackgroundColor: c.field,
                    disabledForegroundColor: c.muted,
                    minimumSize: const Size(48, 48),
                  ),
                  icon: Icon(playing ? Icons.pause : Icons.play_arrow),
                ),
                const SizedBox(width: 8),
                PopupMenuButton<double>(
                  tooltip: 'Playback speed',
                  initialValue: speed,
                  onSelected: onSpeed,
                  itemBuilder: (_) => [
                    for (final s in _speeds)
                      PopupMenuItem(value: s, child: Text('${_fmt(s)}×')),
                  ],
                  child: Container(
                    height: 40,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: c.card,
                      border: Border.all(color: c.border2),
                      borderRadius: BorderRadius.circular(controlRadius),
                    ),
                    child: Text(
                      '${_fmt(speed)}×',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: c.ink,
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: n == 0
                      ? Padding(
                          padding: const EdgeInsets.only(left: 12),
                          child: Text(
                            editable
                                ? 'Add a step to animate this play.'
                                : 'This play has no animation.',
                            style: TextStyle(fontSize: 12, color: c.muted),
                          ),
                        )
                      : Slider(
                          value: (t ?? vm.step.toDouble()).clamp(0, n * 1.0),
                          max: n.toDouble(),
                          activeColor: c.accent,
                          inactiveColor: c.border2,
                          onChanged: onScrub,
                        ),
                ),
                if (n > 0)
                  Text(
                    '$active / $n',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: c.muted,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (var i = 0; i <= n; i++)
                    _StepTile(
                      index: i,
                      selected: active == i,
                      done: !editable && i < active,
                      onTap: () => onStep(i),
                    ),
                  if (editable && n < PlayEditorViewModel.maxSteps)
                    OutlinedButton.icon(
                      onPressed: onAddStep,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: c.accent,
                        backgroundColor: Colors.transparent,
                        side: BorderSide(color: c.accent),
                        minimumSize: const Size(0, 40),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                        textStyle: const TextStyle(
                          fontFamily: appFont,
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      icon: const Icon(Icons.add, size: 18),
                      label: const Text('Add step'),
                    ),
                ],
              ),
            ),
            if (editable && t == null && vm.step > 0) ...[
              const SizedBox(height: 10),
              Text('Step ${vm.step} note', style: label),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: _StepNoteField(
                      key: ValueKey('note-${vm.play.steps[vm.step - 1].id}'),
                      initial: vm.stepNote,
                      onChanged: vm.setStepNote,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Delete step',
                    color: c.muted,
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => vm.deleteStep(vm.step),
                  ),
                ],
              ),
            ] else if (caption.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(top: 10),
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
                decoration: BoxDecoration(
                  color: c.background,
                  border: Border.all(color: c.border),
                  borderRadius: BorderRadius.circular(cardRadius),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'STEP $captionStep NOTE',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                        color: c.muted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      caption,
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.45,
                        color: c.ink2,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  static String _fmt(double s) =>
      s == s.roundToDouble() ? '${s.toInt()}' : '$s';
}

class _StepNoteField extends StatefulWidget {
  const _StepNoteField({
    super.key,
    required this.initial,
    required this.onChanged,
  });

  final String initial;
  final ValueChanged<String> onChanged;

  @override
  State<_StepNoteField> createState() => _StepNoteFieldState();
}

class _StepNoteFieldState extends State<_StepNoteField> {
  late final _controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
    controller: _controller,
    maxLength: 200,
    onChanged: widget.onChanged,
    decoration: const InputDecoration(
      isDense: true,
      counterText: '',
      hintText: 'Describe this step, e.g. "Break-side swing"',
    ),
  );
}

class _PlayDetailsDialog extends StatefulWidget {
  const _PlayDetailsDialog({required this.viewModel, this.forSave = false});

  final PlayEditorViewModel viewModel;

  /// Naming a new play or blank field to save it: a name is required.
  final bool forSave;

  @override
  State<_PlayDetailsDialog> createState() => _PlayDetailsDialogState();
}

class _PlayDetailsDialogState extends State<_PlayDetailsDialog> {
  late final _name = TextEditingController(
    text: widget.forSave && widget.viewModel.play.name == 'New play'
        ? ''
        : widget.viewModel.play.name,
  );
  late final _notes = TextEditingController(text: widget.viewModel.play.notes);
  late PlayCategory _category = widget.viewModel.play.category;

  @override
  void dispose() {
    _name.dispose();
    _notes.dispose();
    super.dispose();
  }

  void _apply() {
    widget.viewModel
      ..setName(_name.text.trim())
      ..setCategory(_category)
      ..setNotes(_notes.text);
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.forSave ? 'Save play' : 'Play details'),
    content: SizedBox(
      width: 420,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _name,
              autofocus: true,
              maxLength: Play.maxName,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<PlayCategory>(
              initialValue: _category,
              decoration: const InputDecoration(labelText: 'Category'),
              items: [
                for (final c in PlayCategory.values)
                  DropdownMenuItem(value: c, child: Text(c.label)),
              ],
              onChanged: (v) => setState(() => _category = v!),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notes,
              minLines: 3,
              maxLines: 8,
              maxLength: Play.maxNotes,
              decoration: const InputDecoration(
                labelText: 'Notes',
                alignLabelWithHint: true,
              ),
            ),
          ],
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context, false),
        child: const Text('Cancel'),
      ),
      ListenableBuilder(
        listenable: _name,
        builder: (context, _) => FilledButton(
          onPressed: widget.forSave && _name.text.trim().isEmpty
              ? null
              : _apply,
          child: Text(widget.forSave ? 'Save' : 'Done'),
        ),
      ),
    ],
  );
}

class _NotesDialog extends StatelessWidget {
  const _NotesDialog({required this.play});

  final Play play;

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(play.name),
    content: Text(play.notes.isEmpty ? 'No notes.' : play.notes),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Close'),
      ),
    ],
  );
}
