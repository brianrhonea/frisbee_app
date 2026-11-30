import 'package:flutter/material.dart';

import '../../core/ui/hylite_lockup.dart';

/// The top of the sign-in and sign-up screens: the intro's finished frame
/// (dark radial background, the H, the white wordmark and the tagline).
/// Static, and always dark whatever the theme. It shrinks to fit the space
/// the form leaves, so it can't overflow on a small phone, a landscape
/// screen or a large text size.
class HyliteHero extends StatelessWidget {
  const HyliteHero({super.key});

  @override
  Widget build(BuildContext context) => const HyliteBackdrop(
    child: SafeArea(
      bottom: false,
      child: Padding(padding: EdgeInsets.all(16), child: HyliteLockup()),
    ),
  );
}
