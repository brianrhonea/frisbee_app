import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/app_button.dart';

/// Which primary action the tournament page offers under the event info.
enum PrimaryActionKind {
  apply('Apply with a team'),
  notEligible('Not able to register for this event'),
  reserve('Reserve a spot'),
  signUp('Sign up to play'),
  respond('Respond to invite'),
  none('');

  const PrimaryActionKind(this.label);
  final String label;
}

/// The one primary action under the event info, on every tab. For
/// [PrimaryActionKind.notEligible] it shows a greyed, non-interactive block
/// with the [reasons]; for [PrimaryActionKind.none] only the [caption] (if
/// any). An optional secondary action sits below, and a [caption] such as
/// "20 of 36 team spots taken" under both.
class PrimaryActionBar extends StatelessWidget {
  const PrimaryActionBar({
    super.key,
    required this.kind,
    this.onPressed,
    this.reasons = const [],
    this.secondaryLabel,
    this.onSecondary,
    this.moreSecondaries = const [],
    this.caption,
    this.loading = false,
  });

  final PrimaryActionKind kind;

  /// Fires for the primary button. Null shows it disabled.
  final VoidCallback? onPressed;

  /// Why the user cannot register (only for [PrimaryActionKind.notEligible]).
  final List<String> reasons;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;

  /// Further secondary actions, below the first (an event can leave up to
  /// two other options open).
  final List<({String label, VoidCallback? onPressed})> moreSecondaries;
  final String? caption;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final children = <Widget>[];
    void gap() {
      if (children.isNotEmpty) {
        children.add(const SizedBox(height: AppSpace.sm));
      }
    }

    if (kind == PrimaryActionKind.notEligible) {
      children.add(_NotEligible(reasons: reasons));
    } else if (kind != PrimaryActionKind.none) {
      children.add(
        AppButton.primary(
          kind.label,
          onPressed: onPressed,
          loading: loading,
          expand: true,
        ),
      );
    }
    if (secondaryLabel != null) {
      gap();
      children.add(
        AppButton.secondary(
          secondaryLabel!,
          onPressed: onSecondary,
          expand: true,
        ),
      );
    }
    for (final s in moreSecondaries) {
      gap();
      children.add(
        AppButton.secondary(s.label, onPressed: s.onPressed, expand: true),
      );
    }
    if (caption != null && caption!.isNotEmpty) {
      gap();
      children.add(
        Text(
          caption!,
          textAlign: TextAlign.center,
          style: AppText.secondary.copyWith(color: c.muted),
        ),
      );
    }
    if (children.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    );
  }
}

class _NotEligible extends StatelessWidget {
  const _NotEligible({required this.reasons});

  final List<String> reasons;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final label = PrimaryActionKind.notEligible.label;
    return Semantics(
      container: true,
      label: [label, ...reasons].join('. '),
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpace.md),
        constraints: const BoxConstraints(minHeight: 48),
        decoration: BoxDecoration(
          color: c.field,
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Icon(Icons.block, size: 18, color: c.muted),
                ),
                const SizedBox(width: AppSpace.sm),
                Expanded(
                  child: Text(
                    label,
                    style: AppText.label.copyWith(color: c.ink2),
                  ),
                ),
              ],
            ),
            for (final r in reasons)
              Padding(
                padding: const EdgeInsets.only(
                  top: AppSpace.xs,
                  left: 18 + AppSpace.sm,
                ),
                child: Text(
                  r,
                  style: AppText.secondary.copyWith(color: c.ink2),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
