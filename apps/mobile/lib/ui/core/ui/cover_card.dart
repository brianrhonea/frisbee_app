import 'package:flutter/material.dart';

import '../themes/theme.dart';
import 'cover_strip.dart';
import 'list_row.dart';

/// A search or list result with a cover strip across its top (COV-1).
///
/// The name, avatar, subtitle and action sit on the card surface, never on
/// the artwork. The whole card is one tap target (a [ListRow], at least 56
/// tall); a [trailing] action such as Join keeps its own target. Text grows
/// with the text scale, so the row wraps rather than overflows.
///
/// [showCover] false draws a plain card with no strip: use it where the data
/// doesn't carry the cover fields.
///
/// Website counterpart: `CoverCard` (apps/web).
class CoverCard extends StatelessWidget {
  const CoverCard({
    super.key,
    required this.docId,
    required this.title,
    this.headerUrl,
    this.coverPreset,
    this.showCover = true,
    this.subtitle,
    this.leading,
    this.trailing,
    this.subtitleMaxLines = 2,
    this.onTap,
  });

  /// The doc id the default design is picked from.
  final String docId;
  final String? headerUrl;
  final String? coverPreset;
  final bool showCover;

  final String title;
  final String? subtitle;
  final Widget? leading;
  final Widget? trailing;
  final int subtitleMaxLines;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final tokens = PostCardTokens.of(context);
    final radius = BorderRadius.circular(AppRadius.postCard);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: radius,
        border: Border.all(color: c.border),
        boxShadow: tokens.shadow,
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (showCover)
              CoverStrip(
                docId: docId,
                headerUrl: headerUrl,
                coverPreset: coverPreset,
              ),
            ListRow(
              leading: leading,
              title: title,
              subtitle: subtitle,
              subtitleMaxLines: subtitleMaxLines,
              trailing: trailing,
              onTap: onTap,
            ),
          ],
        ),
      ),
    );
  }
}
