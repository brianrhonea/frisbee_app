import 'package:flutter/foundation.dart';

import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../domain/models/user_post.dart';
import '../../../domain/models/workout.dart';
import '../../../utils/result.dart';
import '../common_exercises.dart';

/// What [ExercisesViewModel.submit] did: [ok] is false when the add box has
/// a problem ([ExercisesViewModel.error]); [added] names a new line.
typedef ExerciseSubmit = ({bool ok, String? added});

/// A workout's exercises and the add box that writes them. A composer owns
/// one for as long as its draft, so the list, and anything half typed,
/// outlasts the Exercises page.
class ExercisesViewModel extends ChangeNotifier {
  ExercisesViewModel({Future<List<String>> Function()? recent})
    : _recentSource = recent;

  static const nameMissing = 'Name the exercise.';
  static const setsOutOfRange = 'Sets go from 1 to 100.';
  static const repsOutOfRange = 'Reps go from 1 to 1,000.';
  static const maxSuggestions = 6;

  /// How many of the person's own posts recent names are read from.
  static const recentPosts = 20;

  final Future<List<String>> Function()? _recentSource;
  var _items = <WorkoutExercise>[];
  var _recent = const <String>[];
  var _recentAsked = false;
  var _disposed = false;

  List<WorkoutExercise> get exercises => List.unmodifiable(_items);

  /// The line in the add box being changed, if any.
  int? get editing => _editing;
  int? _editing;

  /// What's typed in the add box.
  String get name => _name;
  String get sets => _sets;
  String get reps => _reps;
  String get weight => _weight;
  var _name = '', _sets = '', _reps = '', _weight = '';

  String? get error => _error;
  String? _error;

  /// Whether the user has added, removed, changed or typed anything.
  bool get changed => _changed;
  var _changed = false;

  bool get isFull => _items.length >= Workout.maxExercises;

  /// At the limit the box is only there to change a line.
  bool get showsBox => !isFull || _editing != null;

  /// The exercises of a post being edited: not a change by the user.
  void load(List<WorkoutExercise> exercises) {
    _items = [...exercises];
    _clearBox();
    notifyListeners();
  }

  void setName(String v) {
    if (v == _name) return;
    _name = v;
    _suggesting = true;
    _typed();
  }

  void setSets(String v) {
    if (v == _sets) return;
    _sets = v;
    _typed();
  }

  void setReps(String v) {
    if (v == _reps) return;
    _reps = v;
    _typed();
  }

  void setWeight(String v) {
    if (v == _weight) return;
    _weight = v;
    _typed();
  }

  void _typed() {
    _changed = true;
    _error = null;
    notifyListeners();
  }

  /// Whether the box holds something not yet in the list.
  bool get hasPending {
    if (_editing case final i?) {
      final e = _items[i];
      return _name != e.name ||
          _sets != '${e.sets ?? ''}' ||
          _reps != '${e.reps ?? ''}' ||
          _weight != e.weight;
    }
    return [_name, _sets, _reps, _weight].any((t) => t.trim().isNotEmpty);
  }

  /// Add (or Save): puts the box in the list, if it's right.
  ExerciseSubmit submit() {
    const refused = (ok: false, added: null);
    final name = _name.trim();
    if (name.isEmpty) return _refuse(nameMissing, refused);
    int? number(String text) =>
        text.trim().isEmpty ? null : int.tryParse(text.trim()) ?? -1;
    final sets = number(_sets);
    final reps = number(_reps);
    if (sets != null && (sets < 1 || sets > 100)) {
      return _refuse(setsOutOfRange, refused);
    }
    if (reps != null && (reps < 1 || reps > 1000)) {
      return _refuse(repsOutOfRange, refused);
    }
    final exercise = WorkoutExercise(
      name: name,
      sets: sets,
      reps: reps,
      weight: _weight.trim(),
    );
    final i = _editing;
    if (i == null && isFull) return refused;
    if (i == null) {
      _items.add(exercise);
    } else {
      _items[i] = exercise;
    }
    _changed = true;
    _clearBox();
    notifyListeners();
    return (ok: true, added: i == null ? name : null);
  }

  ExerciseSubmit _refuse(String why, ExerciseSubmit result) {
    _error = why;
    notifyListeners();
    return result;
  }

  /// For Done and Post: whatever is in the box goes in the list first.
  ExerciseSubmit commitPending() {
    if (hasPending) return submit();
    if (_editing != null) cancel();
    return (ok: true, added: null);
  }

  /// Loads line [index] into the box, first keeping what was in it.
  ExerciseSubmit edit(int index) {
    if (index == _editing) return (ok: true, added: null);
    final kept = commitPending();
    if (!kept.ok) return kept;
    final e = _items[index];
    _editing = index;
    _name = e.name;
    _sets = '${e.sets ?? ''}';
    _reps = '${e.reps ?? ''}';
    _weight = e.weight;
    _error = null;
    _suggesting = false;
    notifyListeners();
    return kept;
  }

  /// Leaves the line being changed as it was.
  void cancel() {
    _clearBox();
    notifyListeners();
  }

  /// Takes line [index] out, returning its name.
  String remove(int index) {
    final removed = _items.removeAt(index);
    if (_editing case final i?) {
      if (i == index) {
        _clearBox();
      } else if (i > index) {
        _editing = i - 1;
      }
    }
    _changed = true;
    notifyListeners();
    return removed.name;
  }

  void _clearBox() {
    _editing = null;
    _name = _sets = _reps = _weight = '';
    _error = null;
    _suggesting = false;
  }

  // Suggestions ------------------------------------------------------------

  /// Off after picking one or loading a line, until the name is typed in.
  var _suggesting = false;

  /// Reads the person's recent exercises, once. A failure leaves them out.
  Future<void> loadRecent() async {
    final source = _recentSource;
    if (_recentAsked || source == null) return;
    _recentAsked = true;
    try {
      _recent = await source();
    } catch (_) {
      return;
    }
    notifyListeners();
  }

  /// Up to [maxSuggestions] names with a word starting as typed: the
  /// person's own first, then the common ones, none already in the workout.
  List<String> get suggestions {
    final typed = _name.trimLeft().toLowerCase();
    if (!_suggesting || typed.isEmpty) return const [];
    final seen = {for (final e in _items) e.name.trim().toLowerCase()};
    final found = <String>[];
    for (final n in [..._recent, ...commonExercises]) {
      if (found.length == maxSuggestions) break;
      if (wordMatch(n, typed) >= 0 && seen.add(n.trim().toLowerCase())) {
        found.add(n);
      }
    }
    return found;
  }

  /// Where a word of [name] (after a space or a hyphen) starts with
  /// [typed], ignoring case; -1 if none does.
  static int wordMatch(String name, String typed) {
    final text = name.toLowerCase();
    final query = typed.toLowerCase();
    for (var i = text.indexOf(query); i >= 0; i = text.indexOf(query, i + 1)) {
      if (i == 0 || text[i - 1] == ' ' || text[i - 1] == '-') return i;
    }
    return -1;
  }

  /// What a screen reader hears while a name is typed (as the website);
  /// null when there's nothing to suggest for.
  String? get suggestionCount {
    if (!_suggesting || !_letter.hasMatch(_name)) return null;
    return switch (suggestions.length) {
      0 => 'No suggestions',
      1 => '1 suggestion',
      final n => '$n suggestions',
    };
  }

  static final _letter = RegExp(r'\p{L}', unicode: true);

  void pick(String suggestion) {
    _name = suggestion;
    _suggesting = false;
    _typed();
  }

  // A page can outlast the composer that owned this.
  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

/// The exercise names on [uid]'s own newest posts, newest first; none if
/// they can't be read.
Future<List<String>> recentExerciseNames(
  UserPostRepository posts,
  String? uid,
) async {
  if (uid == null) return const [];
  final result = await posts.fetchPostsBefore(
    UserPostFilter.authors,
    [uid],
    // A day ahead, so a post stamped by a clock ahead of ours is in.
    before: DateTime.now().add(const Duration(days: 1)),
    limit: ExercisesViewModel.recentPosts,
    includePrivate: {uid},
  );
  if (result is! Ok<List<UserPost>>) return const [];
  final seen = <String>{};
  return [
    for (final post in result.value)
      for (final e in post.workout?.exercises ?? const <WorkoutExercise>[])
        if (e.name.trim().isNotEmpty && seen.add(e.name.trim().toLowerCase()))
          e.name.trim(),
  ];
}
