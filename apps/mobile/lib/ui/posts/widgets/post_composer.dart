import 'package:flutter/material.dart';
import 'add_photos_button.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/route_privacy/route_privacy_repository.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/user_post.dart';
import '../../../domain/models/workout.dart';
import '../../../domain/models/workout_route.dart';
import '../../../utils/result.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/overlay_panel.dart';
import '../../core/ui/status_views.dart';
import '../../core/ui/view_model_host.dart';
import '../../teams/widgets/team_post_widgets.dart';
import '../../workouts/view_models/exercises_viewmodel.dart';
import '../../workouts/widgets/exercises_section.dart';
import '../../workouts/widgets/route_widgets.dart';
import '../../workouts/widgets/workout_fields.dart';
import '../view_models/post_composer_viewmodel.dart';
import 'post_widgets.dart';
import 'post_route.dart';
import '../../core/ui/app_segmented_button.dart';
import '../../core/themes/theme.dart';

/// Opens the composer over the current page: a dialog on wide screens, a
/// bottom sheet on phones. Writes a new post (or, with [workout], starts on
/// the Workout tab, or shares a [recorded] GPS workout), or edits [postId].
/// Completes with the saved post's id, or null if the user closed it.
Future<String?> showPostComposer(
  BuildContext context, {
  String? postId,
  bool workout = false,
  Workout? recorded,
}) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  Widget composer({bool fit = false}) => ViewModelHost(
    create: (c) => PostComposerViewModel(
      postId: postId,
      startWithWorkout: workout || recorded != null,
      recorded: recorded,
      userPostRepository: c.read(),
      followRepository: c.read(),
      authRepository: c.read(),
      filePicker: c.read(),
      routePrivacy: c.read<RoutePrivacyRepository?>(),
    ),
    builder: (_, vm) => PostComposer(viewModel: vm, fitContent: fit),
  );
  final id = await showOverlayPanel<String>(
    context,
    builder: (_, fit) => composer(fit: fit),
  );
  if (id != null) {
    messenger?.showSnackBar(
      SnackBar(content: Text(postId == null ? 'Posted' : 'Post saved')),
    );
  }
  return id;
}

/// Writes a post or shares a workout. Shown by [showPostComposer]; closing
/// it with unsaved changes asks first.
class PostComposer extends StatefulWidget {
  const PostComposer({
    super.key,
    required this.viewModel,
    this.fitContent = false,
  });

  final PostComposerViewModel viewModel;

  /// In a dialog: only as tall as the form, rather than filling a page.
  final bool fitContent;

  @override
  State<PostComposer> createState() => _PostComposerState();
}

class _PostComposerState extends State<PostComposer> {
  PostComposerViewModel get vm => widget.viewModel;

  final _formKey = GlobalKey<FormState>();
  final _body = TextEditingController();
  final _minutes = TextEditingController();
  final _distance = TextEditingController();
  late final _exercises = ExercisesViewModel(recent: vm.recentExercises);
  // Links from before the link field went (editing an older post): kept,
  // and can be removed. New ones go in the text.
  final _links = <String>[];
  final _kept = <ChatAttachment>[];
  final _added = <NewAttachment>[];
  late bool _workout = vm.startWithWorkout;
  late WorkoutActivity _activity = vm.recorded?.activity ?? WorkoutActivity.run;

  /// A recorded workout's route, time and distance, which can't be edited.
  late final WorkoutRoute? _route = vm.recorded?.route;
  late final int? _seconds = vm.recorded?.durationSeconds;
  late final double? _routeKm = vm.recorded?.distanceKm;

  /// Cut the ends of a new route so it doesn't show where the user lives.
  bool _hideEnds = true;
  late final DistanceUnit _unit = distanceUnitOf(context);
  int? _effort;
  String? _tagKey;
  String? _tagName;
  bool _picking = false;
  bool _filled = false;

  /// Whether the user has changed anything since the composer opened. A
  /// recorded workout counts, so closing asks before dropping it.
  late bool _changed = vm.recorded != null;

  /// Applies a change the user made.
  void _edit(VoidCallback fn) {
    _changed = true;
    setState(fn);
  }

  /// Closes the composer, first asking to discard any changes.
  Future<void> _close() async {
    final nav = Navigator.of(context);
    if ((_changed || _exercises.changed) &&
        !await confirmDialog(
          context,
          title: vm.isNew ? 'Discard this post?' : 'Discard your changes?',
          message: "What you've written won't be saved.",
          confirmLabel: 'Discard',
          destructive: true,
        )) {
      return;
    }
    if (mounted) nav.pop();
  }

  int get _imageCount => _kept.length + _added.length;

  @override
  void initState() {
    super.initState();
    vm.addListener(_fill);
    vm.save.addListener(_onSave);
    _fill();
  }

  @override
  void dispose() {
    vm.removeListener(_fill);
    vm.save.removeListener(_onSave);
    for (final c in [_body, _minutes, _distance]) {
      c.dispose();
    }
    _exercises.dispose();
    super.dispose();
  }

  /// Copies the post being edited into the form, once it has loaded.
  void _fill() {
    if (_filled || !vm.loaded) return;
    _filled = true;
    final p = vm.initial;
    if (p == null) return;
    setState(() {
      _body.text = p.body;
      _links.addAll(p.links);
      _kept.addAll(p.images);
      _tagKey = p.tournamentKey;
      _tagName = p.tournamentName;
      // Shown read-only: the server refuses a change to a posted workout.
      _workout = p.workout != null;
    });
  }

  void _onSave() {
    final cmd = vm.save;
    switch (cmd.result) {
      case Ok(:final value):
        cmd.clearResult();
        Navigator.of(context).pop(value);
      case Error():
        showErrorSnackBar(context, cmd.result);
        cmd.clearResult();
      case null:
        break;
    }
  }

  Future<void> _addPhotos({bool camera = false}) async {
    setState(() => _picking = true);
    final result = await vm.pickImages(camera: camera);
    if (!mounted) return;
    setState(() => _picking = false);
    switch (result) {
      case Ok(:final value):
        final room = UserPost.maxImages - _imageCount;
        _edit(() => _added.addAll(value.take(room)));
        if (value.length > room) {
          showSnackBar(
            context,
            'Posts can have up to ${UserPost.maxImages} photos.',
          );
        }
      case Error():
        showErrorSnackBar(context, result);
    }
  }

  Workout get _workoutValue => switch (_route) {
    final route? => Workout(
      activity: _activity,
      durationMinutes: ((_seconds ?? 60) / 60).ceil(),
      durationSeconds: _seconds,
      distanceKm: _routeKm,
      effort: _effort,
      route: _sentRoute(route),
    ),
    null => _manualWorkout,
  };

  /// The route as it will be posted, and drawn in the preview: null when
  /// its ends are to be hidden and too little would be left.
  WorkoutRoute? _sentRoute(WorkoutRoute route) =>
      _hideEnds ? vm.hiddenRoute : route;

  /// Still working out what to hide, so there is nothing to post yet.
  bool get _hiding =>
      _hideEnds && vm.recorded?.route != null && !vm.routeHidden;

  Workout get _manualWorkout => Workout(
    activity: _activity,
    durationMinutes: int.tryParse(_minutes.text.trim()) ?? 0,
    distanceKm: switch (double.tryParse(
      _distance.text.trim().replaceAll(',', '.'),
    )) {
      null => null,
      final d => d * _unit.meters / 1000,
    },
    effort: _effort,
    exercises: _exercises.exercises,
  );

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    if (_workout && _hiding) return;
    // Anything still in the add box goes in first.
    if (vm.isNew &&
        _workout &&
        _route == null &&
        !_exercises.commitPending().ok) {
      showSnackBar(context, _exercises.error!);
      return;
    }
    final post = (vm.initial ?? const UserPost(id: '')).copyWith(
      body: _body.text.trim(),
      links: List.of(_links),
      images: List.of(_kept),
      // An edit leaves the posted workout as it is.
      workout: vm.isNew ? () => _workout ? _workoutValue : null : null,
      tournamentKey: () => _tagKey,
      tournamentName: () => _tagKey == null ? null : _tagName,
    );
    vm.save.execute(UserPostDraft(post: post, newImages: List.of(_added)));
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([vm, vm.save]),
    builder: (context, _) {
      final title = vm.isNew
          ? (_workout ? 'Share a workout' : 'New post')
          : 'Edit post';
      final close = IconButton(
        tooltip: 'Close',
        onPressed: _close,
        icon: const Icon(Icons.close),
      );
      if (!vm.loaded) {
        return PanelFrame(
          fitContent: widget.fitContent,
          close: close,
          body: (_) => _status(const LoadingState()),
        );
      }
      if (vm.loadError != null || !vm.canEdit) {
        return PanelFrame(
          fitContent: widget.fitContent,
          close: close,
          body: (_) => _status(
            vm.loadError == null
                ? const EmptyState(
                    icon: Icons.edit_off_outlined,
                    title: "Can't edit this post",
                    message: "It's been deleted, or it isn't yours.",
                  )
                : ErrorState(error: vm.loadError),
          ),
        );
      }
      return PopScope<String>(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _close();
        },
        child: PanelFrame(
          fitContent: widget.fitContent,
          close: close,
          title: title,
          actions: [
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: FilledButton(
                onPressed: vm.save.running || (_workout && _hiding)
                    ? null
                    : _submit,
                child: Text(vm.isNew ? 'Post' : 'Save'),
              ),
            ),
          ],
          body: (fit) => Form(
            key: _formKey,
            onChanged: () => _changed = true,
            child: _scroll(
              fit,
              children: [
                if (vm.save.running) const LinearProgressIndicator(),
                if (vm.isNew && vm.recorded == null)
                  AppSegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(
                        value: false,
                        icon: Icon(Icons.edit_note),
                        label: Text('Post'),
                      ),
                      ButtonSegment(
                        value: true,
                        icon: Icon(Icons.fitness_center),
                        label: Text('Workout'),
                      ),
                    ],
                    selected: {_workout},
                    onSelectionChanged: (s) => _edit(() => _workout = s.first),
                  ),
                const SizedBox(height: 12),
                if (vm.initial case final posted? when posted.workout != null)
                  ..._postedWorkout(context, posted)
                else if (_workout)
                  ..._workoutFields(context),
                TextFormField(
                  controller: _body,
                  minLines: _workout ? 2 : 4,
                  maxLines: 10,
                  maxLength: UserPost.maxBody,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                    labelText: _workout ? 'Notes (optional)' : 'Post',
                    hintText: _workout
                        ? 'How did it go?'
                        : 'Share a highlight, a question, a result…',
                    alignLabelWithHint: true,
                  ),
                  validator: (v) =>
                      !_workout &&
                          (v == null || v.trim().isEmpty) &&
                          _imageCount == 0
                      ? 'Write something or add a photo'
                      : null,
                ),
                if (vm.tournaments.isNotEmpty || _tagKey != null) _tagField(),
                const SizedBox(height: 8),
                if (_links.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final l in _links)
                        InputChip(
                          label: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 360),
                            child: Text(l, overflow: TextOverflow.ellipsis),
                          ),
                          onDeleted: () => _edit(() => _links.remove(l)),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: 12),
                // Wraps where large text leaves no room beside the name.
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  children: [
                    Text(
                      'Photos',
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                    AddPhotosButton(
                      enabled: !_picking && _imageCount < UserPost.maxImages,
                      canUseCamera: vm.canUseCamera,
                      label: 'Photos ($_imageCount/${UserPost.maxImages})',
                      onUpload: _addPhotos,
                      onTakePhoto: () => _addPhotos(camera: true),
                    ),
                  ],
                ),
                if (_imageCount > 0)
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final i in _kept)
                        _Removable(
                          onRemove: () => _edit(() => _kept.remove(i)),
                          child: PostImage(
                            image: i,
                            loadImage: vm.imageData,
                            size: 96,
                          ),
                        ),
                      for (final a in _added)
                        _Removable(
                          onRemove: () => _edit(() => _added.remove(a)),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(10),
                            child: Image.memory(
                              a.bytes,
                              width: 96,
                              height: 96,
                              fit: BoxFit.cover,
                              semanticLabel: a.name,
                            ),
                          ),
                        ),
                    ],
                  ),
              ],
            ),
          ),
        ),
      );
    },
  );

  /// Loading and error views, given some height in the dialog.
  Widget _status(Widget child) => PanelFrame.status(widget.fitContent, child);

  /// The form's fields, scrolling once they outgrow the space.
  Widget _scroll(bool fit, {required List<Widget> children}) {
    final list = ListView(
      shrinkWrap: fit,
      padding: fit
          ? const EdgeInsets.all(20)
          : const EdgeInsets.fromLTRB(16, 12, 16, 32),
      children: children,
    );
    return fit ? list : ConstrainedContent(maxWidth: 640, child: list);
  }

  Widget _tagField() {
    final options = [
      for (final t in vm.tournaments) (t.key, t.name),
      if (_tagKey != null && !vm.tournaments.any((t) => t.key == _tagKey))
        (_tagKey!, _tagName ?? 'Tournament'),
    ];
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: DropdownButtonFormField<String?>(
        initialValue: _tagKey,
        decoration: const InputDecoration(
          labelText: 'At a tournament (optional)',
          helperText: "Its followers see the post too",
          prefixIcon: Icon(Icons.emoji_events_outlined),
        ),
        items: [
          const DropdownMenuItem<String?>(value: null, child: Text('None')),
          for (final (key, name) in options)
            DropdownMenuItem<String?>(
              value: key,
              child: Text(name, overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (v) => _edit(() {
          _tagKey = v;
          _tagName = options.where((o) => o.$1 == v).firstOrNull?.$2;
        }),
      ),
    );
  }

  /// The workout of a post being edited, as the post shows it.
  List<Widget> _postedWorkout(BuildContext context, UserPost post) => [
    PostRoute(
      post: post,
      builder: (_, workout, loading) =>
          WorkoutSummary(workout: workout, routeLoading: loading),
    ),
    const SizedBox(height: 8),
    Text(
      "A workout can't be changed after it's posted.",
      style: AppText.secondary.copyWith(color: AppColors.of(context).muted),
    ),
    const SizedBox(height: 12),
  ];

  /// A recorded workout's map and stats, which can't be edited.
  List<Widget> _routeFields(BuildContext context) {
    final theme = Theme.of(context);
    final route = _route!;
    final preview = _sentRoute(route);
    final meters = (_routeKm ?? 0) * 1000;
    final secs = (_seconds ?? 0).toDouble();
    final stats = [
      ('Distance', formatDistance(meters, _unit)),
      ('Time', formatClock(Duration(seconds: secs.round()))),
      if (_activity.showsSpeed)
        ('Speed', formatSpeed(secs, meters, _unit) ?? '–')
      else
        ('Pace', formatPace(secs, meters, _unit) ?? '–'),
    ];
    return [
      if (_hiding)
        const SizedBox(height: 180, child: LoadingState())
      else if (preview == null)
        Text(
          'Too much of this route is near your start or finish, so the map is '
          'left out.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        )
      else
        ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.control),
          child: SizedBox(
            height: 180,
            child: RouteMap(
              // A new map when the trim changes, so it re-frames the path.
              key: ObjectKey(preview),
              path: preview.path,
            ),
          ),
        ),
      const SizedBox(height: 10),
      Row(
        children: [
          for (final (label, value) in stats)
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  Text(value, style: theme.textTheme.titleMedium),
                ],
              ),
            ),
        ],
      ),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: _hideEnds,
        onChanged: (v) => _edit(() => _hideEnds = v),
        title: const Text('Hide your start and finish'),
        subtitle: Text(
          'Hides everything within about '
          '${_unit == DistanceUnit.mi ? '650 ft' : '200 m'} of your start '
          "and finish, so the map doesn't show where you live. Your stats "
          'stay the same.',
        ),
      ),
    ];
  }

  List<Widget> _workoutFields(BuildContext context) {
    return [
      WorkoutTypeDropdown(
        activities: _route == null
            ? WorkoutActivity.values
            : WorkoutActivity.tracked,
        selected: _activity,
        onSelected: (a) => _edit(() => _activity = a),
      ),
      const SizedBox(height: 12),
      if (_route != null)
        ..._routeFields(context)
      else
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: WorkoutField(
                label: 'Minutes',
                besideLabel: 'Distance (optional)',
                child: TextFormField(
                  controller: _minutes,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    hintText: 'e.g. 45',
                    suffixText: 'min',
                  ),
                  validator: (v) {
                    final n = int.tryParse(v?.trim() ?? '');
                    return n == null || n < 1 || n > Workout.maxMinutes
                        ? 'How long, in minutes'
                        : null;
                  },
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: WorkoutField(
                label: 'Distance (optional)',
                besideLabel: 'Minutes',
                child: TextFormField(
                  controller: _distance,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: distanceDecoration(context, _unit.label),
                  validator: (v) {
                    final t = v?.trim().replaceAll(',', '.') ?? '';
                    if (t.isEmpty) return null;
                    final d = double.tryParse(t);
                    return d == null ||
                            d <= 0 ||
                            d * _unit.meters > Workout.maxDistanceKm * 1000
                        ? 'Enter a distance in ${_unit.label}'
                        : null;
                  },
                ),
              ),
            ),
          ],
        ),
      const SizedBox(height: 16),
      EffortRow(effort: _effort, onChanged: (v) => _edit(() => _effort = v)),
      if (_route == null) ExercisesSection(viewModel: _exercises),
      const SizedBox(height: 12),
    ];
  }
}

class _Removable extends StatelessWidget {
  const _Removable({required this.child, required this.onRemove});

  final Widget child;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      child,
      Positioned(
        top: 2,
        right: 2,
        child: IconButton.filledTonal(
          visualDensity: VisualDensity.compact,
          tooltip: 'Remove photo',
          iconSize: 16,
          onPressed: onRemove,
          icon: const Icon(Icons.close),
        ),
      ),
    ],
  );
}
