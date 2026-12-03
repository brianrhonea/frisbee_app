import 'package:flutter/material.dart';

import '../../../domain/tournament_dashboard.dart';
import '../../core/themes/theme.dart';
import 'dashboard/primary_action_bar.dart';

/// The one action under the event info, on every tab of the tournament
/// page: the F1 [PrimaryActionBar] driven by [primaryAction] (see
/// tournament_dashboard.dart). Viewers and organizers get what a viewer in
/// their position gets. No fees are shown here.
///
/// Apply, reserve, sign up and respond each open the page's existing flow
/// (the respond screen, the reserve dialog, the signup dialog), passed in.
class EventPrimaryAction extends StatelessWidget {
  const EventPrimaryAction({
    super.key,
    required this.action,
    required this.onApply,
    required this.onReserve,
    required this.onSignUp,
    required this.onRespond,
    this.rosterNote,
    this.loadingKind,
  });

  final PrimaryAction action;
  final VoidCallback onApply;
  final VoidCallback onReserve;
  final VoidCallback onSignUp;

  /// Opens the respond screen for the invited team.
  final void Function(String teamId) onRespond;

  /// "Teams need at least 7 players on their roster to register." under
  /// Apply.
  final String? rosterNote;

  /// The action whose flow is running (its button shows a spinner).
  final PrimaryActionKind? loadingKind;

  /// The bar's kind for [a].
  static PrimaryActionKind kindOf(PrimaryAction a) => switch (a) {
    PrimaryApply() => PrimaryActionKind.apply,
    PrimaryNotEligible() => PrimaryActionKind.notEligible,
    PrimaryReserve() => PrimaryActionKind.reserve,
    PrimarySignUp() => PrimaryActionKind.signUp,
    PrimaryRespond() => PrimaryActionKind.respond,
    // Signed out can't happen in the app (it needs an account).
    PrimaryLogIn() || PrimaryNone() => PrimaryActionKind.none,
  };

  static PrimaryActionKind _kindOfOther(OtherAction o) => switch (o) {
    OtherAction.apply => PrimaryActionKind.apply,
    OtherAction.reserve => PrimaryActionKind.reserve,
    OtherAction.signUp => PrimaryActionKind.signUp,
  };

  VoidCallback _run(OtherAction o) => switch (o) {
    OtherAction.apply => onApply,
    OtherAction.reserve => onReserve,
    OtherAction.signUp => onSignUp,
  };

  @override
  Widget build(BuildContext context) {
    final a = action;
    final kind = kindOf(a);
    final others = a.others;
    // Nothing to do (closed, entered, signed up, invite only, ...): the page
    // says so where it always did.
    if (kind == PrimaryActionKind.none && others.isEmpty) {
      return const SizedBox.shrink();
    }
    final primary = switch (a) {
      PrimaryApply() => onApply,
      PrimaryReserve() => onReserve,
      PrimarySignUp() => onSignUp,
      PrimaryRespond(:final teamId) => () => onRespond(teamId),
      _ => null,
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpace.lg,
        AppSpace.md,
        AppSpace.lg,
        AppSpace.xs,
      ),
      child: PrimaryActionBar(
        key: const Key('event-primary-action'),
        kind: kind,
        onPressed: primary,
        reasons: a is PrimaryNotEligible ? a.reasons : const [],
        loading: loadingKind != null && loadingKind == kind,
        secondaryLabel: others.isEmpty
            ? null
            : _kindOfOther(others.first).label,
        onSecondary: others.isEmpty ? null : _run(others.first),
        moreSecondaries: [
          for (final o in others.skip(1))
            (label: _kindOfOther(o).label, onPressed: _run(o)),
        ],
        caption: a is PrimaryApply ? rosterNote : null,
      ),
    );
  }
}
