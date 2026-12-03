import 'package:flutter/material.dart';
import 'package:frisbee_app/ui/core/ui/status_pill.dart';

/// "Registration open · closes Dec 11": a soft accent pill.
class RegistrationPill extends StatelessWidget {
  const RegistrationPill(this.label, {super.key});

  final String label;

  @override
  Widget build(BuildContext context) =>
      StatusPill(label, tone: PillTone.accent);
}

/// "Live · Day 1 of 2": the live tokens with a dot. The dot is decoration;
/// the word "Live" is in the label.
class LiveStatusPill extends StatelessWidget {
  const LiveStatusPill(this.label, {super.key});

  final String label;

  @override
  Widget build(BuildContext context) =>
      StatusPill(label, tone: PillTone.live, dot: true);
}

/// "You're hosting": shown on the tournament page to its organisers.
class HostBadge extends StatelessWidget {
  const HostBadge({super.key, this.label = "You're hosting"});

  final String label;

  @override
  Widget build(BuildContext context) =>
      StatusPill(label, tone: PillTone.accent, icon: Icons.shield_outlined);
}
