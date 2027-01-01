import 'package:flutter/material.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/layout.dart' show SectionCard;

/// In place of a private profile's details, before and after asking to
/// follow.
class PrivateProfileNotice extends StatelessWidget {
  const PrivateProfileNotice({
    super.key,
    required this.name,
    this.requested = false,
  });

  final String name;

  /// The member has asked and is waiting.
  final bool requested;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final first = name.trim().split(RegExp(r'\s+')).first;
    return SectionCard(
      child: Padding(
        padding: const EdgeInsets.symmetric(
          vertical: AppSpace.lg,
          horizontal: AppSpace.sm,
        ),
        child: Column(
          children: [
            Icon(Icons.lock_outline, size: 40, color: c.muted),
            const SizedBox(height: AppSpace.md),
            Text(
              'This profile is private',
              textAlign: TextAlign.center,
              style: AppText.bodyStrong.copyWith(color: c.ink),
            ),
            const SizedBox(height: 6),
            Semantics(
              liveRegion: true,
              child: Text(
                requested
                    ? "Request sent. You'll see their posts, teams, stats "
                          'and lists once $first accepts.'
                    : 'Follow $first to see their posts, teams, stats, '
                          "followers and following. They'll get a request to "
                          'accept.',
                textAlign: TextAlign.center,
                style: AppText.secondary.copyWith(color: c.muted),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
