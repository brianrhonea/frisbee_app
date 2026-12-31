import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/balanced_text.dart';
import 'auth_header.dart';

/// The frame of every auth screen (sign in, sign up, verify email, choose a
/// username, agree to the terms, account check, adults only): the small
/// Hylite lockup on top, then the [title], the optional [subtitle], the
/// [child], and an optional [footer] that sits at the bottom of the screen
/// (or just below the form when the screen is short). The background is the
/// theme's, light or dark. The page scrolls, so a small phone, a landscape
/// screen, the keyboard or large text never overflows.
class AuthLayout extends StatelessWidget {
  const AuthLayout({
    super.key,
    required this.title,
    this.subtitle,
    required this.child,
    this.footer,
    this.compactHeader = false,
    this.anchorBottom = false,
    this.showcase,
  });

  final String title;
  final String? subtitle;
  final Widget child;

  /// Pinned to the bottom of the screen: links such as "Create an account".
  final Widget? footer;

  /// Leave the one-line description out of the lockup.
  final bool compactHeader;

  /// On phones (under 600 wide) with a [footer]: the lockup sits in the upper
  /// part and everything else is anchored above the footer, so thumbs reach
  /// it. The space between flexes and collapses on short screens or with the
  /// keyboard open (the page scrolls instead). Wider screens ignore this.
  final bool anchorBottom;

  /// Optional rotating lines between the lockup and the title.
  final Widget? showcase;

  static const _padding = EdgeInsets.fromLTRB(24, 16, 24, 16);

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: c.background,
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: _padding,
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: 440,
                    minHeight: (box.maxHeight - _padding.vertical).clamp(
                      0.0,
                      double.infinity,
                    ),
                  ),
                  // A footer needs the height settled so it can sit at the
                  // bottom; without one the page just sizes to its content
                  // (IntrinsicHeight misjudges list tiles).
                  child: footer == null
                      ? _body(context, c)
                      : IntrinsicHeight(child: _body(context, c)),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context, AppColors c) {
    final anchored =
        anchorBottom &&
        footer != null &&
        MediaQuery.sizeOf(context).width < 600;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (anchored) const Spacer(),
        AuthHeader(compact: compactHeader),
        if (anchored) const Spacer(flex: 2),
        if (showcase case final sc?) ...[
          SizedBox(height: anchored ? 8 : 20),
          sc,
        ],
        const SizedBox(height: 20),
        BalancedText(title, style: AppText.heading3.copyWith(color: c.ink)),
        if (subtitle case final s?) ...[
          const SizedBox(height: 4),
          Text(s, style: AppText.secondary.copyWith(color: c.muted)),
        ],
        const SizedBox(height: 20),
        child,
        if (footer case final f?) ...[
          if (!anchored) const Spacer(),
          const SizedBox(height: 16),
          f,
        ],
      ],
    );
  }
}
