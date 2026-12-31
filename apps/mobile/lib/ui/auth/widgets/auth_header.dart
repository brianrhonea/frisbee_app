import 'package:flutter/material.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/brand.dart';

/// The one line under the lockup on the auth screens.
const authDescription =
    'Your ultimate teams, schedule and community in one place.';

/// The small centred lockup at the top of every auth screen: the solid H
/// (indigo on light, the periwinkle on dark), the HYLITE wordmark under it
/// (ink on light, white on dark) and, unless [compact], one muted line about
/// what Hylite is. The H and the wordmark are artwork and ignore the text
/// scale; the line scales like any text.
class AuthHeader extends StatelessWidget {
  const AuthHeader({super.key, this.compact = false});

  /// Leave out the description line (sign-in's second step).
  final bool compact;

  static const markWidth = 44.0;
  static const wordmarkHeight = 24.0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Semantics(
      container: true,
      label: compact ? appName : '$appName. $authDescription',
      child: ExcludeSemantics(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            HyliteMark(
              width: markWidth,
              color: dark ? hyliteOnDark.last : hyliteIndigo,
            ),
            const SizedBox(height: 10),
            Image.asset(
              dark ? wordmarkWhiteAsset : wordmarkInkAsset,
              height: wordmarkHeight,
              width: wordmarkHeight * wordmarkAspect,
              fit: BoxFit.contain,
              filterQuality: FilterQuality.medium,
              excludeFromSemantics: true,
            ),
            if (!compact) ...[
              const SizedBox(height: 12),
              Text(
                authDescription,
                textAlign: TextAlign.center,
                style: AppText.secondary.copyWith(color: c.muted),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
