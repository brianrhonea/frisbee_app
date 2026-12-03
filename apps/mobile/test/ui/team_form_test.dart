import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/personal_details.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/teams/widgets/team_form.dart';

void main() {
  Future<List<NewTeam>> pump(WidgetTester tester, {NewTeam? initial}) async {
    final submitted = <NewTeam>[];
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: SingleChildScrollView(
            child: TeamForm(
              initial: initial,
              submitLabel: initial == null ? 'Create team' : 'Save',
              onSubmit: submitted.add,
            ),
          ),
        ),
      ),
    );
    return submitted;
  }

  testWidgets('creating a team confirms the division, which is for good', (
    tester,
  ) async {
    final submitted = await pump(tester);
    expect(
      find.text("Division and level can't be changed later."),
      findsOneWidget,
    );
    await tester.enterText(find.byType(TextFormField).first, 'Texas BQQ');
    await tester.tap(find.text('Create team'));
    await tester.pumpAndSettle();
    expect(find.text('Is Mixed the right division?'), findsOneWidget);
    expect(
      find.textContaining(
        "You won't be able to change the division or the level (Club)",
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(submitted, isEmpty, reason: 'back to the form to fix it');

    await tester.tap(find.text('Create team'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Create in Mixed'));
    await tester.pumpAndSettle();
    expect(submitted.single.division, Division.mixed);
    expect(submitted.single.name, 'Texas BQQ');
  });

  testWidgets("an existing team's division is locked", (tester) async {
    final submitted = await pump(
      tester,
      initial: const NewTeam(
        name: 'Texas BQQ',
        division: Division.open,
        level: CompetitionLevel.club,
      ),
    );
    expect(
      find.text('To change the division, contact support.'),
      findsOneWidget,
    );
    expect(find.byType(DropdownButton<Division>), findsNothing);
    expect(find.byKey(const Key('team-division-locked')), findsOneWidget);
    expect(find.text('Open'), findsOneWidget);
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    // No division question when editing.
    expect(find.textContaining('right division'), findsNothing);
    expect(submitted.single.division, Division.open);
  });

  testWidgets("an existing team's level is locked", (tester) async {
    final submitted = await pump(
      tester,
      initial: const NewTeam(
        name: 'Texas BQQ',
        division: Division.open,
        level: CompetitionLevel.college,
      ),
    );
    expect(find.text('To change the level, contact support.'), findsOneWidget);
    expect(find.byType(DropdownButton<CompetitionLevel>), findsNothing);
    expect(find.byKey(const Key('team-level-locked')), findsOneWidget);
    expect(find.text('College'), findsOneWidget);
    // No club age notice when editing, even for a club team.
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(submitted.single.level, CompetitionLevel.college);
  });

  testWidgets('an existing club team gets no club-switch notice', (
    tester,
  ) async {
    await pump(
      tester,
      initial: const NewTeam(
        name: 'Texas BQQ',
        division: Division.open,
        level: CompetitionLevel.club,
      ),
    );
    expect(find.textContaining(clubTooYoungMessage), findsNothing);
    expect(find.textContaining('Switching an existing team'), findsNothing);
  });
}
