// The workout form (docs/specifications/contracts/workout-form.md): the
// type drop-down, the exercise lines, and the Exercises page with its add
// box.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/domain/models/workout.dart';
import 'package:frisbee_app/domain/models/workout_route.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/tap_outside_unfocus.dart';
import 'package:frisbee_app/ui/posts/view_models/inline_composer_viewmodel.dart';
import 'package:frisbee_app/ui/posts/view_models/post_composer_viewmodel.dart';
import 'package:frisbee_app/ui/posts/widgets/inline_composer.dart';
import 'package:frisbee_app/ui/posts/widgets/post_composer.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart';
import 'package:frisbee_app/ui/workouts/common_exercises.dart';
import 'package:frisbee_app/ui/workouts/view_models/exercises_viewmodel.dart';
import 'package:frisbee_app/ui/workouts/widgets/exercise_list.dart';
import 'package:frisbee_app/ui/workouts/widgets/exercises_screen.dart';
import 'package:frisbee_app/ui/workouts/widgets/route_widgets.dart';
import 'package:frisbee_app/ui/workouts/widgets/workout_fields.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

const squat = WorkoutExercise(
  name: 'Back squat',
  sets: 3,
  reps: 5,
  weight: '185 lb',
);
const deadlift = WorkoutExercise(
  name: 'Romanian deadlift',
  sets: 3,
  reps: 8,
  weight: '135 lb',
);
const jump = WorkoutExercise(name: 'Box jump', sets: 4, reps: 6);

List<String> names(ExercisesViewModel vm) => [
  for (final e in vm.exercises) e.name,
];

/// Types one exercise into the box and presses Add.
ExerciseSubmit add(
  ExercisesViewModel vm,
  String name, [
  String sets = '',
  String reps = '',
  String weight = '',
]) {
  vm
    ..setName(name)
    ..setSets(sets)
    ..setReps(reps)
    ..setWeight(weight);
  return vm.submit();
}

Finder box(String label) => find.widgetWithText(TextField, label);
final nameBox = find.byWidgetPredicate(
  (w) =>
      w is TextField &&
      (w.decoration?.labelText == 'First exercise' ||
          w.decoration?.labelText == 'Next exercise'),
);
final addButton = find.widgetWithText(FilledButton, 'Add');
final doneButton = find.widgetWithText(FilledButton, 'Done');

String textOf(WidgetTester tester, Finder field) =>
    tester.widget<TextField>(field).controller!.text;

bool focused(WidgetTester tester, Finder field) =>
    tester.widget<TextField>(field).focusNode!.hasFocus;

/// [home] in the app, with the app-wide tap-outside-closes-keyboard.
Widget app(Widget home, {bool dark = false, TargetPlatform? platform}) {
  final theme = dark ? AppTheme.dark : AppTheme.light;
  return MaterialApp(
    debugShowCheckedModeBanner: false,
    theme: platform == null ? theme : theme.copyWith(platform: platform),
    builder: (_, child) => TapOutsideUnfocus(child: child!),
    home: home,
  );
}

void phone(WidgetTester tester, {double width = 360, double height = 640}) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

void keyboard(WidgetTester tester, {double height = 300, double top = 24}) {
  tester.view.viewInsets = FakeViewPadding(bottom: height);
  tester.view.viewPadding = FakeViewPadding(top: top, bottom: 20);
  // With the keyboard up, the home indicator's space is behind it.
  tester.view.padding = FakeViewPadding(top: top);
}

void main() {
  late FakeUserPostRepository posts;

  setUp(() => posts = FakeUserPostRepository());

  ExercisesViewModel editor([
    List<WorkoutExercise> exercises = const [],
    Future<List<String>> Function()? recent,
  ]) {
    final vm = ExercisesViewModel(recent: recent)..load(exercises);
    addTearDown(vm.dispose);
    return vm;
  }

  group('the common list', () {
    test("is the contract's, in order", () {
      final contract = File(
        '../../docs/specifications/contracts/workout-form.md',
      ).readAsStringSync().replaceAll('\r', '');
      final section = contract.split('## Common exercises').last;
      final listed = section
          .substring(section.indexOf('\n'))
          .replaceAll('\n', ' ')
          .split(',')
          .map((n) => n.trim())
          .where((n) => n.isNotEmpty)
          .toList();
      expect(commonExercises, listed);
    });
  });

  group('ExercisesViewModel', () {
    test('Add puts it last and clears the box; nothing is copied', () {
      final vm = editor();
      expect(
        add(vm, '  Back squat ', '3', '5', ' 185 lb ').added,
        'Back squat',
      );
      expect(vm.exercises.single, squat);
      expect([vm.name, vm.sets, vm.reps, vm.weight], ['', '', '', '']);
      // The same name again takes no numbers from before.
      add(vm, 'Back squat');
      expect(vm.exercises.last, const WorkoutExercise(name: 'Back squat'));
      expect(names(vm), ['Back squat', 'Back squat']);
    });

    test('only the name is needed, and sets and reps have limits', () {
      final vm = editor();
      for (final blank in ['', '   ']) {
        expect(add(vm, blank, '3').ok, isFalse);
        expect(vm.error, 'Name the exercise.');
      }
      for (final sets in ['0', '101', '99999999999999999999']) {
        expect(add(vm, 'Dip', sets).ok, isFalse);
        expect(vm.error, 'Sets go from 1 to 100.');
      }
      for (final reps in ['0', '1001']) {
        expect(add(vm, 'Dip', '', reps).ok, isFalse);
        expect(vm.error, 'Reps go from 1 to 1,000.');
      }
      expect(vm.exercises, isEmpty);
      expect(vm.reps, '1001', reason: 'refused, not cleared');
      vm.setReps('10');
      expect(vm.error, isNull, reason: 'typing clears the message');
      expect(add(vm, 'Dip', '1', '1').ok, isTrue);
      expect(add(vm, 'Dip', '100', '1000').ok, isTrue);
      expect(vm.exercises.every((e) => e.isValid), isTrue);
    });

    test('a line loads, saves in place, or is left alone by Cancel', () {
      final vm = editor([squat, deadlift, jump]);
      vm.edit(1);
      expect(
        [vm.editing, vm.name, vm.sets, vm.reps, vm.weight],
        [1, 'Romanian deadlift', '3', '8', '135 lb'],
      );
      expect(vm.hasPending, isFalse, reason: 'opened, not changed');
      vm.setReps('10');
      expect(vm.hasPending, isTrue);
      vm.cancel();
      expect(vm.editing, isNull);
      expect(vm.name, isEmpty);
      expect(vm.exercises, [squat, deadlift, jump]);

      vm
        ..edit(1)
        ..setName('Deadlift')
        ..setWeight('');
      final saved = vm.submit();
      expect(saved, (ok: true, added: null));
      expect(names(vm), ['Back squat', 'Deadlift', 'Box jump']);
      expect(vm.exercises[1].weight, isEmpty);
      expect(vm.editing, isNull);
    });

    test('tapping another line keeps what was typed first', () {
      final vm = editor([squat, deadlift]);
      vm.setName('Dip');
      expect(vm.edit(0).added, 'Dip');
      expect(names(vm), ['Back squat', 'Romanian deadlift', 'Dip']);
      vm.setSets('5');
      vm.edit(1);
      expect(vm.exercises.first.sets, 5);
      expect(vm.editing, 1);

      // What can't be kept stays in the box.
      vm.setName('');
      expect(vm.edit(0).ok, isFalse);
      expect(vm.editing, 1);
      expect(vm.error, 'Name the exercise.');
    });

    test('removing the line being changed, or one above it', () {
      final vm = editor([squat, deadlift, jump]);
      vm.edit(2);
      expect(vm.remove(0), 'Back squat');
      expect(vm.editing, 1);
      expect(vm.name, 'Box jump');
      vm.setReps('9');
      vm.submit();
      expect(vm.exercises.last.reps, 9);

      vm.edit(0);
      vm.remove(0);
      expect(vm.editing, isNull);
      expect(vm.name, isEmpty);
      expect(names(vm), ['Box jump']);
    });

    test('20 is the most; a line can still be changed', () {
      final vm = editor([
        for (var i = 1; i <= 19; i++) WorkoutExercise(name: 'E$i'),
      ]);
      expect(vm.showsBox, isTrue);
      add(vm, 'E20');
      expect(vm.isFull, isTrue);
      expect(vm.showsBox, isFalse);
      expect(add(vm, 'E21').ok, isFalse);
      expect(vm.exercises, hasLength(20));
      vm.cancel();
      vm.edit(0);
      expect(vm.showsBox, isTrue);
      vm.setName('First');
      expect(vm.submit().ok, isTrue);
      expect(vm.exercises.first.name, 'First');
      vm.remove(19);
      expect(vm.showsBox, isTrue);
    });

    test('Done or Post takes what is in the box', () {
      final vm = editor();
      expect(vm.commitPending(), (ok: true, added: null));
      vm.setSets('3');
      expect(vm.commitPending().ok, isFalse);
      expect(vm.error, 'Name the exercise.');
      vm.setName('Plank');
      expect(vm.commitPending(), (ok: true, added: 'Plank'));
      expect(vm.exercises.single.sets, 3);
    });

    test('only what the user does counts as a change', () {
      final vm = editor([squat]);
      expect(vm.changed, isFalse);
      vm.edit(0);
      vm.cancel();
      expect(vm.changed, isFalse);
      vm.remove(0);
      expect(vm.changed, isTrue);
    });

    test('suggestions: from one letter, at the start of any word', () {
      final vm = editor();
      expect(vm.suggestions, isEmpty);
      vm.setName('bOx');
      expect(vm.suggestions, ['Box jump', 'Box squat', 'Box step-up']);
      vm.setName('squat');
      expect(vm.suggestions, [
        'Back squat',
        'Front squat',
        'Goblet squat',
        'Bulgarian split squat',
        'Split squat',
        'Box squat',
      ]);
      vm.setName('up');
      expect(vm.suggestions, [
        'Step-up',
        'Push-up',
        'Pull-up',
        'Chin-up',
        'Box step-up',
      ], reason: 'a hyphen starts a word too');
      vm.setName('quat');
      expect(vm.suggestions, isEmpty, reason: 'not mid-word');
      vm.setName('split sq');
      expect(vm.suggestions, ['Bulgarian split squat', 'Split squat']);
      vm.setName('b');
      expect(vm.suggestions, hasLength(6));
      vm.setName('My own thing');
      expect(vm.suggestions, isEmpty);
    });

    test('suggestions: own first, none already in, none once picked', () async {
      final vm = editor([
        const WorkoutExercise(name: 'box SQUAT'),
      ], () async => ['Box dips', 'box jump']);
      await vm.loadRecent();
      vm.setName('box');
      expect(vm.suggestions, ['Box dips', 'box jump', 'Box step-up']);
      vm.pick('Box dips');
      expect(vm.name, 'Box dips');
      expect(vm.suggestions, isEmpty);
      expect(vm.sets, isEmpty);
      vm.cancel();
      vm.edit(0);
      expect(vm.suggestions, isEmpty, reason: 'loaded, not typed');
    });

    test('recent exercises are read once; a failure leaves them out', () async {
      var reads = 0;
      final vm = editor(const [], () async {
        reads++;
        throw Exception('offline');
      });
      await vm.loadRecent();
      await vm.loadRecent();
      expect(reads, 1);
      vm.setName('box');
      expect(vm.suggestions, ['Box jump', 'Box squat', 'Box step-up']);
    });

    test("recent names come from the user's own newest posts", () async {
      UserPost post(String id, String author, int day, List<String> names) =>
          UserPost(
            id: id,
            authorId: author,
            isPrivate: true,
            createdAt: DateTime(2026, 12, day),
            workout: Workout(
              durationMinutes: 30,
              exercises: [for (final n in names) WorkoutExercise(name: n)],
            ),
          );
      posts.posts.addAll([
        post('old', testUser.uid, 1, ['Sled push', 'Dip']),
        post('new', testUser.uid, 2, ['Dip ', 'Tire flip']),
        post('theirs', 'someone', 3, ['Their secret lift']),
        UserPost(
          id: 'words',
          authorId: testUser.uid,
          createdAt: DateTime(2026, 12, 4),
        ),
      ]);
      expect(await recentExerciseNames(posts, testUser.uid), [
        'Dip',
        'Tire flip',
        'Sled push',
      ]);
      expect(await recentExerciseNames(posts, null), isEmpty);
      expect(await recentExerciseNames(_FailingReads(), testUser.uid), isEmpty);
    });

    test('recent names come from the 20 newest posts only', () async {
      posts.posts.addAll([
        for (var i = 1; i <= 21; i++)
          UserPost(
            id: 'p$i',
            authorId: testUser.uid,
            createdAt: DateTime(2026, 11, i),
            workout: Workout(
              durationMinutes: 10,
              exercises: [WorkoutExercise(name: 'Lift $i')],
            ),
          ),
      ]);
      final recent = await recentExerciseNames(posts, testUser.uid);
      expect(recent, hasLength(20));
      expect(recent.first, 'Lift 21');
      expect(recent, isNot(contains('Lift 1')));
    });

    test('a line shows only the parts that are set', () {
      expect(squat.summary, '3 × 5 · 185 lb');
      expect(jump.summary, '4 × 6');
      expect(const WorkoutExercise(name: 'a', sets: 3).summary, '3 sets');
      expect(const WorkoutExercise(name: 'a', reps: 8).summary, '8 reps');
      expect(const WorkoutExercise(name: 'a', sets: 1).summary, '1 set');
      expect(const WorkoutExercise(name: 'a', reps: 1).summary, '1 rep');
      expect(
        const WorkoutExercise(name: 'a', reps: 1, weight: '20 kg').summary,
        '1 rep · 20 kg',
      );
      expect(const WorkoutExercise(name: 'a', weight: 'BW').summary, 'BW');
      expect(const WorkoutExercise(name: 'a').summary, '');
    });
  });

  /// A page with a button that opens the Exercises page over it.
  Future<void> open(
    WidgetTester tester,
    ExercisesViewModel vm, {
    TargetPlatform? platform,
    bool dark = false,
    double textScale = 1,
  }) async {
    await tester.pumpWidget(
      MediaQuery.withClampedTextScaling(
        minScaleFactor: textScale,
        maxScaleFactor: textScale,
        child: app(
          Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => ExercisesScreen(viewModel: vm),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
          platform: platform,
          dark: dark,
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
  }

  group('Exercises page', () {
    testWidgets('next moves along the boxes and adds, keyboard open', (
      tester,
    ) async {
      phone(tester);
      final vm = editor();
      await open(tester, vm);
      expect(find.text('First exercise'), findsOneWidget);
      expect(focused(tester, nameBox), isTrue);

      Future<void> next() async {
        await tester.testTextInput.receiveAction(TextInputAction.next);
        await tester.pump();
      }

      await tester.enterText(nameBox, 'Back squat');
      await next();
      expect(focused(tester, box('Sets')), isTrue);
      await tester.enterText(box('Sets'), '3');
      await next();
      expect(focused(tester, box('Reps')), isTrue);
      await tester.enterText(box('Reps'), '5');
      await next();
      expect(focused(tester, box('Weight')), isTrue);
      await tester.enterText(box('Weight'), '185 lb');
      await next();
      await tester.pumpAndSettle();

      expect(vm.exercises.single, squat);
      expect(find.text('Next exercise'), findsOneWidget);
      expect(find.text('3 × 5 · 185 lb'), findsOneWidget);
      expect(find.text('1 of 20. Tap one to change it.'), findsOneWidget);
      expect(textOf(tester, nameBox), isEmpty);
      expect(focused(tester, nameBox), isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(
        tester.takeAnnouncements().map((a) => a.message),
        contains('Back squat added'),
      );
    });

    testWidgets('Add, suggestions, lines and × keep the keyboard', (
      tester,
    ) async {
      phone(tester);
      final vm = editor();
      await open(tester, vm);

      await tester.enterText(nameBox, 'box');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Box jump'));
      await tester.pumpAndSettle();
      expect(textOf(tester, nameBox), 'Box jump');
      expect(focused(tester, box('Sets')), isTrue);
      expect(find.byType(ActionChip), findsNothing);
      expect(tester.testTextInput.isVisible, isTrue);

      await tester.tap(addButton);
      await tester.pumpAndSettle();
      expect(names(vm), ['Box jump']);
      expect(focused(tester, nameBox), isTrue);
      expect(tester.testTextInput.isVisible, isTrue);

      await tester.tap(find.text('Box jump'));
      await tester.pumpAndSettle();
      expect(vm.editing, 0);
      expect(find.widgetWithText(FilledButton, 'Save'), findsOneWidget);
      expect(tester.testTextInput.isVisible, isTrue);

      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(addButton, findsOneWidget);
      expect(textOf(tester, nameBox), isEmpty);

      await tester.tap(find.byTooltip('Remove Box jump'));
      await tester.pumpAndSettle();
      expect(vm.exercises, isEmpty);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(
        tester.takeAnnouncements().map((a) => a.message),
        contains('Box jump removed'),
      );
    });

    testWidgets('a line does not load over typing that cannot be kept', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([squat]);
      await open(tester, vm);
      await tester.enterText(box('Sets'), '3');
      await tester.tap(find.text('Back squat'));
      await tester.pumpAndSettle();
      expect(vm.editing, isNull);
      expect(find.text('Name the exercise.'), findsOneWidget);
      expect(textOf(tester, box('Sets')), '3');
      expect(textOf(tester, nameBox), isEmpty);
    });

    testWidgets('Remove while typing keeps the box and the keyboard', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([squat, deadlift]);
      await open(tester, vm);
      await tester.enterText(nameBox, 'Lu');
      await tester.tap(find.byTooltip('Remove Back squat'));
      await tester.pumpAndSettle();
      expect(focused(tester, nameBox), isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(textOf(tester, nameBox), 'Lu');
    });

    testWidgets('Remove with no keyboard moves to the next line, else the '
        'one before', (tester) async {
      phone(tester);
      final vm = editor([squat, deadlift, jump]);
      await open(tester, vm);
      FocusManager.instance.primaryFocus!.unfocus();
      await tester.pumpAndSettle();

      bool onLine(String name) => Focus.of(
        tester.element(find.text(name)),
        scopeOk: true,
      ).hasPrimaryFocus;

      await tester.tap(find.byTooltip('Remove Romanian deadlift'));
      await tester.pumpAndSettle();
      expect(onLine('Box jump'), isTrue);
      expect(tester.testTextInput.isVisible, isFalse);

      await tester.tap(find.byTooltip('Remove Box jump'));
      await tester.pumpAndSettle();
      expect(onLine('Back squat'), isTrue);

      // The last one: no keyboard out of nowhere.
      await tester.tap(find.byTooltip('Remove Back squat'));
      await tester.pumpAndSettle();
      expect(tester.testTextInput.isVisible, isFalse);
      expect(tester.takeException(), isNull);
    });

    testWidgets('at 20 a tapped line brings the box back to Save it', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([
        for (var i = 1; i <= 20; i++) WorkoutExercise(name: 'E$i'),
      ]);
      await open(tester, vm);
      expect(find.byType(TextField), findsNothing);
      await tester.tap(find.text('E2'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(FilledButton, 'Save'), findsOneWidget);
      expect(textOf(tester, nameBox), 'E2');
      expect(focused(tester, nameBox), isTrue);
    });

    testWidgets('at 20 removing one does not open the keyboard', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([
        for (var i = 1; i <= 20; i++) WorkoutExercise(name: 'E$i'),
      ]);
      await open(tester, vm);
      await tester.tap(find.byTooltip('Remove E1'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNWidgets(4));
      expect(tester.testTextInput.isVisible, isFalse);
    });

    bool marked(WidgetTester tester, Finder field) {
      final decoration = tester.widget<TextField>(field).decoration!;
      final error = Theme.of(tester.element(field)).colorScheme.error;
      return [
        decoration.enabledBorder,
        decoration.focusedBorder,
      ].every((b) => b?.borderSide.color == error);
    }

    for (final (label, bad, message) in [
      ('Sets', '101', 'Sets go from 1 to 100.'),
      ('Reps', '1001', 'Reps go from 1 to 1,000.'),
    ]) {
      testWidgets('a $label error marks and focuses its own box', (
        tester,
      ) async {
        phone(tester);
        final vm = editor([squat]);
        await open(tester, vm);
        await tester.enterText(nameBox, 'Dip');
        await tester.enterText(box(label), bad);
        Future<void> refused(Future<void> Function() press) async {
          await tester.tap(nameBox);
          await tester.pump();
          await press();
          await tester.pumpAndSettle();
          expect(find.text(message), findsOneWidget);
          expect(focused(tester, box(label)), isTrue);
          expect(marked(tester, box(label)), isTrue);
          expect(
            marked(tester, box(label == 'Sets' ? 'Reps' : 'Sets')),
            isFalse,
          );
        }

        await refused(() => tester.tap(addButton));
        await refused(() => tester.tap(doneButton));
        await refused(() => tester.tap(find.text('Back squat')));
        await tester.enterText(box(label), '5');
        await tester.pump();
        expect(marked(tester, box(label)), isFalse);
      });
    }

    testWidgets('the line being changed has a 2 px accent border', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([squat, deadlift]);
      await open(tester, vm);
      List<Border> borders() => [
        for (final d in tester.widgetList<DecoratedBox>(
          find.descendant(
            of: find.byType(ExerciseList),
            matching: find.byType(DecoratedBox),
          ),
        ))
          if (d.position == DecorationPosition.foreground)
            if ((d.decoration as BoxDecoration).border case final Border b) b,
      ];
      final line = find.descendant(
        of: find.byType(ExerciseList),
        matching: find.text('Back squat'),
      );
      final at = tester.getTopLeft(line);
      expect(borders(), isEmpty);
      await tester.tap(line);
      await tester.pumpAndSettle();
      expect(borders().single.top.width, 2);
      expect(
        borders().single.top.color,
        AppColors.of(tester.element(find.byType(ExerciseList))).accent,
      );
      expect(tester.getTopLeft(line), at, reason: 'unmoved');
    });

    testWidgets('says how many suggestions there are', (tester) async {
      phone(tester);
      await open(tester, editor());
      List<String> said() => [
        for (final a in tester.takeAnnouncements()) a.message,
      ];
      Future<void> type(String text) async {
        await tester.enterText(nameBox, text);
        await tester.pumpAndSettle();
      }

      said();
      await type('box j');
      expect(said(), ['1 suggestion']);
      await type('box ju');
      expect(said(), isEmpty, reason: 'the same count');
      await type('box');
      expect(said(), ['3 suggestions']);
      await type('zzz');
      expect(said(), ['No suggestions']);
      await type('12');
      expect(said(), isEmpty, reason: 'no letter yet');
      await type('box');
      said();
      await tester.tap(find.text('Box jump'));
      await tester.pumpAndSettle();
      expect(said(), isEmpty, reason: 'picked');
    });

    testWidgets('Add says what is wrong, next to the box', (tester) async {
      phone(tester);
      final vm = editor();
      await open(tester, vm);
      await tester.tap(addButton);
      await tester.pump();
      expect(find.text('Name the exercise.'), findsOneWidget);
      await tester.enterText(nameBox, 'Dip');
      await tester.enterText(box('Sets'), '101');
      await tester.tap(addButton);
      await tester.pump();
      expect(find.text('Sets go from 1 to 100.'), findsOneWidget);
      expect(textOf(tester, box('Sets')), '101');
      expect(vm.exercises, isEmpty);
    });

    for (final way in ['Done', '×', 'back']) {
      testWidgets('$way adds what is typed, or stops without a name', (
        tester,
      ) async {
        phone(tester);
        final vm = editor();
        await open(tester, vm);
        Future<void> leave() async {
          switch (way) {
            case 'Done':
              await tester.tap(doneButton);
            case '×':
              await tester.tap(find.byTooltip('Close'));
            default:
              await tester.binding.handlePopRoute();
          }
          await tester.pumpAndSettle();
        }

        await tester.enterText(box('Sets'), '3');
        await tester.pump();
        await leave();
        expect(find.byType(ExercisesScreen), findsOneWidget);
        expect(find.text('Name the exercise.'), findsOneWidget);
        expect(focused(tester, nameBox), isTrue);

        await tester.enterText(nameBox, 'Lunge');
        await tester.pump();
        await leave();
        expect(find.byType(ExercisesScreen), findsNothing);
        expect(vm.exercises.single.name, 'Lunge');
        expect(vm.exercises.single.sets, 3);
      });
    }

    testWidgets('at 20 the box goes, and comes back when one is removed', (
      tester,
    ) async {
      phone(tester);
      final vm = editor([
        for (var i = 1; i <= 19; i++) WorkoutExercise(name: 'E$i'),
      ]);
      await open(tester, vm);
      await tester.enterText(nameBox, 'Twentieth');
      await tester.tap(addButton);
      await tester.pumpAndSettle();
      expect(find.text("That's the most you can add (20)."), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      // The newest line is in view.
      final added = tester.getRect(find.text('Twentieth'));
      expect(added.bottom, lessThan(640));
      expect(added.top, greaterThan(0));

      await tester.tap(find.byTooltip('Remove Twentieth'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNWidgets(4));
    });

    testWidgets('the newest line scrolls into view', (tester) async {
      phone(tester);
      final vm = editor([
        for (var i = 1; i <= 12; i++) WorkoutExercise(name: 'E$i'),
      ]);
      await open(tester, vm);
      keyboard(tester);
      await tester.pumpAndSettle();
      await tester.enterText(nameBox, 'Newest one');
      await tester.tap(addButton);
      await tester.pumpAndSettle();
      final line = tester.getRect(find.text('Newest one'));
      final field = tester.getRect(nameBox);
      expect(line.bottom, lessThan(field.top));
      expect(line.top, greaterThan(kToolbarHeight));
    });

    testWidgets("iPhone's number keys have no next, so there's a button", (
      tester,
    ) async {
      phone(tester);
      final vm = editor();
      await open(tester, vm, platform: TargetPlatform.iOS);
      expect(find.text('Next'), findsNothing);
      await tester.tap(box('Sets'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(focused(tester, box('Reps')), isTrue);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      expect(focused(tester, box('Weight')), isTrue);
      expect(find.text('Next'), findsNothing);
      expect(tester.testTextInput.isVisible, isTrue);
    });

    testWidgets('number boxes take digits on a number keyboard', (
      tester,
    ) async {
      phone(tester);
      await open(tester, editor());
      for (final label in ['Sets', 'Reps']) {
        expect(
          tester.widget<TextField>(box(label)).keyboardType,
          TextInputType.number,
        );
        await tester.enterText(box(label), '1a2');
        expect(textOf(tester, box(label)), '12');
      }
    });

    for (final dark in [false, true]) {
      testWidgets(
        'meets accessibility guidelines, ${dark ? 'dark' : 'light'}',
        (tester) async {
          phone(tester);
          final vm = editor([squat, deadlift]);
          await open(tester, vm, dark: dark);
          await tester.tap(find.text('Back squat'));
          await tester.pumpAndSettle();
          await expectAccessible(tester);
          await tester.tap(find.text('Cancel'));
          await tester.enterText(nameBox, 'box');
          await tester.pumpAndSettle();
          await expectAccessible(tester);
        },
      );
    }
  });

  group('the full composer', () {
    // 420 wide: with the test font, the Photos row needs more than a small
    // phone has (it fits with the app's).
    PostComposerViewModel composer({String? id, Workout? recorded}) {
      final vm = PostComposerViewModel(
        postId: id,
        recorded: recorded,
        startWithWorkout: true,
        userPostRepository: posts,
        followRepository: FakeFollowRepository(),
        authRepository: FakeAuthRepository(user: testUser),
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      return vm;
    }

    Future<void> pump(
      WidgetTester tester,
      PostComposerViewModel vm, {
      bool dark = false,
    }) async {
      await tester.pumpWidget(app(PostComposer(viewModel: vm), dark: dark));
      await tester.pumpAndSettle();
    }

    void existing({Workout? workout}) => posts.posts.add(
      UserPost(
        id: 'w1',
        authorId: testUser.uid,
        createdAt: DateTime(2026, 12, 30),
        workout:
            workout ??
            const Workout(
              activity: WorkoutActivity.gym,
              durationMinutes: 45,
              exercises: [squat, deadlift, jump],
            ),
      ),
    );

    testWidgets('the type is a drop-down of every type, current ticked', (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      await pump(tester, composer());
      expect(find.text('Type of workout'), findsOneWidget);
      expect(find.byType(ChoiceChip), findsNothing);
      await tester.tap(find.byType(DropdownButton<WorkoutActivity>));
      await tester.pumpAndSettle();
      for (final a in WorkoutActivity.values) {
        expect(find.text(a.label), findsWidgets);
      }
      expect(
        find.byWidgetPredicate(
          (w) => w is Icon && w.icon == Icons.check && w.size == 20,
        ),
        findsOneWidget,
      );
      await expectAccessible(tester);
      await tester.tap(find.text('Mobility').last);
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<DropdownButton<WorkoutActivity>>(
              find.byType(DropdownButton<WorkoutActivity>),
            )
            .value,
        WorkoutActivity.mobility,
      );
    });

    const route = WorkoutRoute(
      path: [RoutePoint(40, -105), RoutePoint(40.01, -105)],
    );

    for (final (name, workout) in [
      (
        'a typed workout',
        const Workout(
          activity: WorkoutActivity.gym,
          durationMinutes: 45,
          effort: 7,
          exercises: [squat, deadlift, jump],
        ),
      ),
      (
        'a recorded one',
        Workout.recorded(
          activity: WorkoutActivity.run,
          moving: const Duration(minutes: 20),
          meters: 3000,
          route: route,
        ),
      ),
      (
        'a recorded one with its route left out',
        const Workout(
          activity: WorkoutActivity.run,
          durationMinutes: 21,
          durationSeconds: 1201,
          distanceKm: 3,
        ),
      ),
    ]) {
      testWidgets('editing $name shows it read-only and keeps it', (
        tester,
      ) async {
        // The map's credit line needs this much in the test font.
        phone(tester, width: 700, height: 900);
        existing(workout: workout);
        await pump(tester, composer(id: 'w1'));
        expect(
          find.text("A workout can't be changed after it's posted."),
          findsOneWidget,
        );
        expect(
          tester.widget<WorkoutSummary>(find.byType(WorkoutSummary)).workout,
          same(workout),
        );
        expect(
          find.byType(RouteMap),
          workout.route == null ? findsNothing : findsOneWidget,
        );
        expect(find.byType(DropdownButton<WorkoutActivity>), findsNothing);
        expect(find.byType(EffortRow), findsNothing);
        expect(find.text('Add exercises'), findsNothing);
        expect(find.byType(SwitchListTile), findsNothing);
        // The words alone can be typed in, and may stay empty.
        expect(find.byType(TextFormField), findsOneWidget);
        await tester.tap(find.widgetWithText(FilledButton, 'Save'));
        await tester.pumpAndSettle();
        expect(find.text('Write something or add a photo'), findsNothing);
        expect(posts.posts.single.workout, same(workout));
      });
    }

    testWidgets('editing a workout post still changes the words', (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      existing();
      final before = posts.posts.single.workout;
      await pump(tester, composer(id: 'w1'));
      await tester.enterText(find.byType(TextFormField), 'Heavy day');
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();
      expect(posts.posts.single.body, 'Heavy day');
      expect(posts.posts.single.workout, same(before));
    });

    testWidgets("an older workout out of today's limits can still be edited", (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      existing(workout: const Workout(durationMinutes: 0));
      await pump(tester, composer(id: 'w1'));
      await tester.enterText(find.byType(TextFormField), 'Fixed the words');
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();
      expect(posts.posts.single.body, 'Fixed the words');
    });

    for (final dark in [false, true]) {
      testWidgets(
        'an edited workout meets accessibility, ${dark ? 'dark' : 'light'}',
        (tester) async {
          phone(tester, width: 420, height: 900);
          existing();
          await pump(tester, composer(id: 'w1'), dark: dark);
          await expectAccessible(tester);
        },
      );
    }

    test('the fake, as the repository, keeps the workout on an edit', () async {
      existing();
      final before = posts.posts.single;
      await posts.savePost(
        UserPostDraft(
          post: before.copyWith(
            body: 'Words',
            workout: () => const Workout(durationMinutes: 1),
          ),
        ),
        testUser,
      );
      expect(posts.posts.single.body, 'Words');
      expect(posts.posts.single.workout, same(before.workout));
    });

    Future<void> addOne(WidgetTester tester, String name) async {
      await tester.tap(find.text('Add exercises'));
      await tester.pumpAndSettle();
      await tester.enterText(nameBox, name);
      await tester.tap(doneButton);
      await tester.pumpAndSettle();
    }

    testWidgets('a line opens the page with it, and is changed there', (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      await pump(tester, composer());
      await tester.enterText(find.widgetWithText(TextField, 'e.g. 45'), '45');
      await addOne(tester, 'Back squat');
      await addOne(tester, 'Box jump');

      await tester.tap(find.text('Back squat'));
      await tester.pumpAndSettle();
      expect(find.byType(ExercisesScreen), findsOneWidget);
      expect(textOf(tester, nameBox), 'Back squat');
      await tester.enterText(box('Reps'), '10');
      await tester.tap(doneButton);
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Remove Box jump'));
      await tester.pumpAndSettle();
      expect(
        tester.takeAnnouncements().map((a) => a.message),
        contains('Box jump removed'),
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Post'));
      await tester.pumpAndSettle();
      expect(posts.posts.single.workout!.exercises, [
        const WorkoutExercise(name: 'Back squat', reps: 10),
      ]);
    });

    testWidgets('removing the last line leaves the focus on Add exercises', (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      await pump(tester, composer());
      await addOne(tester, 'Back squat');
      await tester.tap(find.byTooltip('Remove Back squat'));
      await tester.pumpAndSettle();
      expect(
        Focus.of(
          tester.element(find.text('Add exercises')),
          scopeOk: true,
        ).hasPrimaryFocus,
        isTrue,
      );
    });

    test('a line only looked at is not a change', () {
      final vm = editor([squat, deadlift]);
      vm.edit(0);
      vm.commitPending();
      expect(vm.changed, isFalse);
    });

    testWidgets('an exercise added counts as a change to discard', (
      tester,
    ) async {
      phone(tester, width: 420, height: 900);
      await pump(tester, composer());
      await addOne(tester, 'Dip');
      expect(find.text('Dip'), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.text('Discard this post?'), findsOneWidget);
    });

    testWidgets("suggests the person's recent ones, read once", (tester) async {
      phone(tester, width: 420, height: 900);
      existing(
        workout: const Workout(
          durationMinutes: 20,
          exercises: [WorkoutExercise(name: 'Sled push')],
        ),
      );
      await pump(tester, composer());
      expect(posts.fetches, 0, reason: 'not until the page is opened');
      await tester.tap(find.text('Add exercises'));
      await tester.pumpAndSettle();
      await tester.enterText(nameBox, 'sl');
      await tester.pumpAndSettle();
      expect(find.text('Sled push'), findsOneWidget);
      await tester.enterText(nameBox, '');
      await tester.tap(doneButton);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add exercises'));
      await tester.pumpAndSettle();
      expect(posts.fetches, 1);
    });

    testWidgets('a recorded workout offers only GPS types, no exercises', (
      tester,
    ) async {
      // The map's credit line needs this much in the test font.
      phone(tester, width: 700, height: 900);
      await pump(
        tester,
        composer(
          recorded: Workout.recorded(
            activity: WorkoutActivity.run,
            moving: const Duration(minutes: 20),
            meters: 3000,
            route: route,
          ),
        ),
      );
      expect(find.text('Add exercises'), findsNothing);
      final menu = tester.widget<DropdownButton<WorkoutActivity>>(
        find.byType(DropdownButton<WorkoutActivity>),
      );
      expect(menu.items!.map((i) => i.value), WorkoutActivity.tracked);
    });
  });

  group("Home's composer", () {
    InlineComposerViewModel inline() {
      final vm = InlineComposerViewModel(
        authRepository: FakeAuthRepository(user: testUser),
        userPostRepository: posts,
        teamPostRepository: FakeTeamPostRepository(),
        followRepository: FakeFollowRepository(),
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      return vm;
    }

    Widget home(InlineComposerViewModel vm, {Key? key, bool dark = false}) =>
        app(
          Scaffold(
            body: ListView(
              padding: const EdgeInsets.all(16),
              children: [InlineComposer(key: key, viewModel: vm, name: 'Alex')],
            ),
          ),
          dark: dark,
        );

    testWidgets('the same drop-down and page; the draft survives a rebuild', (
      tester,
    ) async {
      phone(tester, height: 900);
      final vm = inline()
        ..toggleWorkout()
        ..setMinutes('45')
        ..setBody('Leg day');
      await tester.pumpWidget(home(vm, key: const ValueKey(1)));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButton<WorkoutActivity>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Gym').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add exercises'));
      await tester.pumpAndSettle();
      await tester.enterText(nameBox, 'Back squat');
      await tester.tap(addButton);
      await tester.pumpAndSettle();
      await tester.enterText(nameBox, 'Lung');

      // The composer under the page is rebuilt from nothing.
      await tester.pumpWidget(home(vm, key: const ValueKey(2)));
      await tester.pumpAndSettle();
      expect(textOf(tester, nameBox), 'Lung');
      await tester.enterText(nameBox, 'Lunge');
      await tester.tap(doneButton);
      await tester.pumpAndSettle();

      expect(find.text('Back squat'), findsOneWidget);
      expect(find.text('Lunge'), findsOneWidget);
      expect(find.text('Leg day'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Send'));
      await tester.pumpAndSettle();
      final saved = posts.posts.single;
      expect(saved.body, 'Leg day');
      expect(saved.workout!.activity, WorkoutActivity.gym);
      expect(saved.workout!.durationMinutes, 45);
      expect(saved.workout!.exercises.map((e) => e.name), [
        'Back squat',
        'Lunge',
      ]);
      expect(tester.takeException(), isNull);
    });

    test(
      'Send adds what is left in the box, or stops without a name',
      () async {
        final vm = inline()
          ..toggleWorkout()
          ..setMinutes('30');
        vm.workout!.exercises.setReps('8');
        await vm.post.execute();
        expect(vm.post.result.toString(), contains('Name the exercise.'));
        expect(posts.posts, isEmpty);
        vm.workout!.exercises.setName('Dip');
        await vm.post.execute();
        expect(posts.posts.single.workout!.exercises.single.reps, 8);
      },
    );

    test('a removed workout takes its exercises with it', () {
      final vm = inline()..toggleWorkout();
      add(vm.workout!.exercises, 'Dip');
      vm
        ..toggleWorkout()
        ..toggleWorkout();
      expect(vm.workout!.exercises.exercises, isEmpty);
    });

    for (final dark in [false, true]) {
      testWidgets(
        'the form meets accessibility guidelines, ${dark ? 'dark' : 'light'}',
        (tester) async {
          phone(tester, height: 900);
          final vm = inline()..toggleWorkout();
          vm.workout!.exercises.load(const [squat, deadlift]);
          await tester.pumpWidget(home(vm, dark: dark));
          await tester.pumpAndSettle();
          final handle = tester.ensureSemantics();
          // The card's own compact tools are 40 px (from before); these
          // are the workout form's targets.
          for (final target in [
            find.byType(DropdownButton<WorkoutActivity>),
            find.ancestor(
              of: find.byTooltip('Remove Back squat'),
              matching: find.byType(IconButton),
            ),
            find.widgetWithText(InkWell, 'Back squat'),
            find.widgetWithText(InkWell, 'Add exercises'),
          ]) {
            expect(
              tester.getSize(target.first).height,
              greaterThan(43.9),
              reason: '$target',
            );
          }
          await expectLater(tester, meetsGuideline(textContrastGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          handle.dispose();
        },
      );
    }
  });

  // Last, with the goldens: these load the app's fonts for the rest of the
  // file, which makes contrast checks unreliable.
  group('with real fonts', () {
    testWidgets('the box sits above the keyboard on a small phone', (
      tester,
    ) async {
      await loadAppFonts(tester);
      phone(tester);
      final vm = editor([squat, deadlift]);
      await open(tester, vm);
      keyboard(tester);
      await tester.enterText(nameBox, 'b');
      await tester.pumpAndSettle();
      for (final f in [nameBox, box('Sets'), box('Weight'), addButton]) {
        final r = tester.getRect(f);
        expect(r.bottom, lessThanOrEqualTo(640 - 300), reason: '$f');
        expect(r.top, greaterThan(24 + kToolbarHeight), reason: '$f');
      }
      expect(find.byType(ActionChip), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    testWidgets('at 200% text every box can be reached above the keyboard', (
      tester,
    ) async {
      await loadAppFonts(tester);
      phone(tester);
      final vm = editor([squat, deadlift]);
      await open(tester, vm, textScale: 2);
      keyboard(tester);
      await tester.pumpAndSettle();
      // Really at 200%: the four boxes are on two rows.
      expect(MediaQuery.textScalerOf(tester.element(nameBox)).scale(14), 28);
      expect(
        tester.getRect(box('Weight')).top,
        greaterThan(tester.getRect(box('Sets')).bottom),
      );
      await tester.enterText(nameBox, 'b');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(tester.getRect(nameBox).bottom, lessThanOrEqualTo(340));
      for (final f in [box('Sets'), box('Reps'), box('Weight'), addButton]) {
        await tester.ensureVisible(f);
        await tester.pumpAndSettle();
        expect(tester.getRect(f).bottom, lessThanOrEqualTo(340), reason: '$f');
      }
      await tester.tap(addButton);
      await tester.pumpAndSettle();
      expect(names(vm), ['Back squat', 'Romanian deadlift', 'b']);
      expect(tester.takeException(), isNull);
    });

    testWidgets('at 200% text with the keyboard up the list is usable', (
      tester,
    ) async {
      await loadAppFonts(tester);
      phone(tester);
      final vm = editor([squat, deadlift]);
      await open(tester, vm, textScale: 2);
      expect(focused(tester, nameBox), isTrue);
      // The keyboard comes up once the page is there.
      keyboard(tester);
      await tester.pumpAndSettle();
      expect(focused(tester, nameBox), isTrue);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(tester.getRect(nameBox).bottom, lessThanOrEqualTo(340));

      for (final name in ['Back squat', 'Romanian deadlift']) {
        final line = find.widgetWithText(InkWell, name);
        await tester.ensureVisible(line);
        await tester.pumpAndSettle();
        final view = tester.getRect(
          find.ancestor(of: line, matching: find.byType(Scrollable)).first,
        );
        final r = tester.getRect(line);
        expect(r.height, lessThanOrEqualTo(view.height), reason: name);
        expect(r.top, greaterThanOrEqualTo(view.top), reason: name);
        expect(r.bottom, lessThanOrEqualTo(340), reason: name);
      }
      await tester.ensureVisible(find.widgetWithText(InkWell, 'Back squat'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(InkWell, 'Back squat'));
      await tester.pumpAndSettle();
      expect(textOf(tester, nameBox), 'Back squat');
      expect(focused(tester, nameBox), isTrue);

      // A line added here leaves the box where it can be typed in.
      await tester.ensureVisible(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      for (final name in ['Lunge', 'Dip']) {
        await tester.enterText(nameBox, name);
        await tester.pumpAndSettle();
        await tester.ensureVisible(addButton);
        await tester.pumpAndSettle();
        expect(tester.getRect(addButton).bottom, lessThanOrEqualTo(340));
        await tester.tap(addButton);
        await tester.pumpAndSettle();
        expect(names(vm).last, name);
        expect(focused(tester, nameBox), isTrue, reason: name);
        final r = tester.getRect(nameBox);
        expect(r.bottom, lessThanOrEqualTo(340), reason: name);
        expect(r.top, greaterThanOrEqualTo(24 + kToolbarHeight), reason: name);
      }
      await tester.ensureVisible(find.widgetWithText(InkWell, 'Back squat'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(InkWell, 'Back squat'));
      await tester.pumpAndSettle();

      // And back again, with nothing lost.
      tester.view.resetViewInsets();
      await tester.pumpAndSettle();
      expect(focused(tester, nameBox), isTrue);
      expect(textOf(tester, nameBox), 'Back squat');
      expect(tester.takeException(), isNull);
    });

    // Short phones with a tall keyboard: the list keeps two rows' height,
    // and a line just added can be seen.
    // Top 0: a taller page, where the list was squeezed to a sliver.
    for (final (width, height, inset, scale, top) in [
      (320.0, 568.0, 300.0, 1.0, 0.0),
      (320.0, 568.0, 300.0, 1.15, 0.0),
      (320.0, 568.0, 300.0, 1.3, 0.0),
      (320.0, 568.0, 300.0, 1.0, 24.0),
      (320.0, 568.0, 300.0, 1.15, 24.0),
      (320.0, 568.0, 300.0, 1.3, 24.0),
      (360.0, 640.0, 340.0, 1.0, 24.0),
      (360.0, 640.0, 340.0, 1.1, 24.0),
      (360.0, 640.0, 340.0, 1.2, 24.0),
      (360.0, 640.0, 340.0, 1.1, 0.0),
      (360.0, 640.0, 300.0, 1.0, 24.0),
      (375.0, 667.0, 336.0, 1.0, 20.0),
      (390.0, 844.0, 336.0, 1.0, 47.0),
    ]) {
      testWidgets('${width.toInt()}x${height.toInt()}, keyboard '
          '${inset.toInt()}, text ${scale}x, top ${top.toInt()}: two rows of '
          'list, and the added line is seen', (tester) async {
        await loadAppFonts(tester);
        phone(tester, width: width, height: height);
        final vm = editor([squat, deadlift, squat, deadlift]);
        await open(tester, vm, textScale: scale);
        keyboard(tester, height: inset, top: top);
        await tester.pumpAndSettle();

        Rect view() => tester.getRect(
          find
              .ancestor(
                of: find.widgetWithText(InkWell, 'Back squat').first,
                matching: find.byType(Scrollable),
              )
              .first,
        );
        expect(view().height, greaterThanOrEqualTo(2 * 52));

        for (final name in ['Lunge', 'Dip']) {
          await tester.enterText(nameBox, name);
          await tester.pumpAndSettle();
          await tester.ensureVisible(addButton);
          await tester.pumpAndSettle();
          await tester.tap(addButton);
          await tester.pumpAndSettle();
          final line = tester.getRect(find.widgetWithText(InkWell, name));
          expect(line.top, greaterThanOrEqualTo(view().top - 0.5));
          expect(line.bottom, lessThanOrEqualTo(view().bottom + 0.5));
          expect(line.bottom, lessThanOrEqualTo(height - inset));
          // And the next one can be typed straight away.
          expect(focused(tester, nameBox), isTrue);
          final box = tester.getRect(nameBox);
          expect(box.bottom, lessThanOrEqualTo(height - inset + 0.5));
          expect(box.top, greaterThanOrEqualTo(top + kToolbarHeight - 0.5));
        }
        expect(tester.takeException(), isNull);
      });
    }

    /// The text is really on screen: not in a see-through box.
    bool shown(WidgetTester tester, Finder text) {
      expect(text, findsOneWidget);
      var visible = true;
      tester.element(text).visitAncestorElements((e) {
        final w = e.widget;
        if (w is Opacity && w.opacity == 0) visible = false;
        if (w is AnimatedOpacity && w.opacity == 0) visible = false;
        return true;
      });
      return visible;
    }

    PostComposerViewModel fresh() {
      final vm = PostComposerViewModel(
        startWithWorkout: true,
        userPostRepository: posts,
        followRepository: FakeFollowRepository(),
        authRepository: FakeAuthRepository(user: testUser),
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      return vm;
    }

    InlineComposerViewModel inlined() {
      final vm = InlineComposerViewModel(
        userPostRepository: posts,
        followRepository: FakeFollowRepository(),
        authRepository: FakeAuthRepository(user: testUser),
        filePicker: FakeFilePickerService(),
        teamPostRepository: FakeTeamPostRepository(),
      )..toggleWorkout();
      addTearDown(vm.dispose);
      return vm;
    }

    for (final inline in [false, true]) {
      final where = inline ? "Home's box" : 'the composer';

      Future<void> pumpForm(WidgetTester tester, double scale) async {
        await loadAppFonts(tester);
        phone(tester, height: 1600);
        await tester.pumpWidget(
          MediaQuery.withClampedTextScaling(
            minScaleFactor: scale,
            maxScaleFactor: scale,
            child: app(
              inline
                  ? Scaffold(
                      body: ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          InlineComposer(viewModel: inlined(), name: 'Alex'),
                        ],
                      ),
                    )
                  : PostComposer(viewModel: fresh()),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      Finder field(String hint) => find.widgetWithText(TextField, hint);

      testWidgets('$where: labels wrap at 200% and the boxes stay level', (
        tester,
      ) async {
        await pumpForm(tester, 2);
        for (final label in ['Minutes', 'Distance (optional)']) {
          final text = tester.renderObject<RenderParagraph>(find.text(label));
          expect(text.didExceedMaxLines, isFalse, reason: label);
          expect(text.maxLines, isNull, reason: label);
        }
        expect(
          tester.getTopLeft(field('e.g. 45')).dy,
          tester.getTopLeft(field('e.g. 3.1')).dy,
        );
        if (!inline) {
          // A message under one box leaves both where they were.
          await tester.tap(find.widgetWithText(FilledButton, 'Post'));
          await tester.pumpAndSettle();
          expect(find.text('How long, in minutes'), findsOneWidget);
          expect(
            tester.getTopLeft(field('e.g. 45')).dy,
            tester.getTopLeft(field('e.g. 3.1')).dy,
          );
        }
        expect(tester.takeException(), isNull);
      });

      testWidgets('$where: the distance unit shows in an empty box', (
        tester,
      ) async {
        await pumpForm(tester, 1);
        expect(shown(tester, find.text('mi')), isTrue);
      });
    }

    for (final scale in [1.0, 2.0]) {
      testWidgets('the effort row, text ${scale}x', (tester) async {
        await loadAppFonts(tester);
        phone(tester);
        final handle = tester.ensureSemantics();
        int? effort;
        await tester.pumpWidget(
          MediaQuery.withClampedTextScaling(
            minScaleFactor: scale,
            maxScaleFactor: scale,
            child: app(
              Scaffold(
                body: Center(
                  child: StatefulBuilder(
                    builder: (_, set) => EffortRow(
                      effort: effort,
                      onChanged: (v) => set(() => effort = v),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final notSet = tester.renderObject<RenderParagraph>(
          find.text('Not set'),
        );
        expect(
          notSet.size.height,
          lessThan(2 * 12 * scale),
          reason: 'on one line',
        );
        expect(tester.getSize(find.byType(Slider)).height, 48);
        final width = tester.getSize(find.byType(Slider)).width;
        expect(
          tester.getSemantics(find.byType(Slider)),
          isSemantics(
            label: 'Effort',
            value: 'Not set',
            isSlider: true,
            hasIncreaseAction: true,
            hasDecreaseAction: true,
          ),
        );
        expect(find.bySemanticsLabel(RegExp('Effort')), findsOneWidget);
        await tester.tap(find.byType(Slider));
        await tester.pumpAndSettle();
        expect(effort, isNotNull);
        expect(tester.getSize(find.byType(Slider)).width, width);
        final clear = tester.getSize(
          find.widgetWithText(InkWell, '$effort/10'),
        );
        expect(clear.height, greaterThanOrEqualTo(48));
        expect(clear.width, greaterThanOrEqualTo(48));
        expect(tester.takeException(), isNull);
        handle.dispose();
      });
    }

    testWidgets('on the narrowest phone the number boxes keep their names', (
      tester,
    ) async {
      await loadAppFonts(tester);
      phone(tester, width: 320);
      await open(tester, editor());
      for (final label in ['Sets', 'Reps', 'Weight']) {
        expect(tester.getSize(box(label)).width, greaterThan(56));
        // Whole, not "Re…".
        final text = tester.renderObject<RenderParagraph>(
          find.descendant(of: box(label), matching: find.text(label)),
        );
        expect(text.didExceedMaxLines, isFalse, reason: label);
      }
      expect(tester.takeException(), isNull);
    });
  });

  group('goldens', () {
    for (final theme in GoldenTheme.values) {
      testWidgets('form, page and drop-down, ${theme.name}', (tester) async {
        await loadAppFonts(tester);
        EditableText.debugDeterministicCursor = true;
        addTearDown(() => EditableText.debugDeterministicCursor = false);
        phone(tester, height: 720);
        posts.posts.add(
          const UserPost(
            id: 'w1',
            authorId: 'u1',
            workout: Workout(
              activity: WorkoutActivity.gym,
              durationMinutes: 45,
              exercises: [squat, deadlift, jump],
            ),
          ),
        );
        // A new post; the one above is where suggestions come from.
        final vm = PostComposerViewModel(
          startWithWorkout: true,
          userPostRepository: posts,
          followRepository: FakeFollowRepository(),
          authRepository: FakeAuthRepository(user: testUser),
          filePicker: FakeFilePickerService(),
        );
        addTearDown(vm.dispose);
        await tester.pumpWidget(
          app(PostComposer(viewModel: vm), dark: theme == GoldenTheme.dark),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byType(DropdownButton<WorkoutActivity>));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Gym').last);
        await tester.pumpAndSettle();
        await tester.enterText(find.widgetWithText(TextField, 'e.g. 45'), '45');
        await tester.tap(find.text('Add exercises'));
        await tester.pumpAndSettle();
        for (final e in const [squat, deadlift, jump]) {
          await tester.enterText(nameBox, e.name);
          await tester.enterText(box('Sets'), '${e.sets ?? ''}');
          await tester.enterText(box('Reps'), '${e.reps ?? ''}');
          await tester.enterText(box('Weight'), e.weight);
          await tester.tap(addButton);
          await tester.pumpAndSettle();
        }
        await tester.tap(doneButton);
        await tester.pumpAndSettle();
        FocusManager.instance.primaryFocus?.unfocus();
        tester
            .state<ScrollableState>(find.byType(Scrollable).first)
            .position
            .jumpTo(0);
        await tester.pumpAndSettle();
        Future<void> shot(String name) => expectLater(
          find.byType(MaterialApp),
          matchesGoldenFile('goldens/$name.${theme.name}.360.png'),
        );
        await shot('workout_form');

        await tester.tap(find.byType(DropdownButton<WorkoutActivity>));
        await tester.pumpAndSettle();
        await shot('workout_type_open');
        await tester.tap(find.text('Gym').last);
        await tester.pumpAndSettle();

        await tester.tap(find.text('Add exercises'));
        await tester.pumpAndSettle();
        await tester.enterText(nameBox, 'Box');
        await tester.pumpAndSettle();
        await shot('workout_exercises_page');
      }, skip: goldenSkip != null);
    }
  });
}

class _FailingReads extends FakeUserPostRepository {
  @override
  Future<Result<List<UserPost>>> fetchPostsBefore(
    filter,
    values, {
    required DateTime before,
    int limit = 20,
    Set<String> includePrivate = const {},
  }) async => Result.error(Exception('offline'));
}
