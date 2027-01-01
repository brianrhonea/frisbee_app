import 'package:flutter/material.dart';

import '../../../domain/models/cover_presets.dart';
import '../themes/theme.dart';
import 'cover_art.dart';

/// The wide cover picture across the top of a [CoverCard] (COV-1).
///
/// * Height is about width / 5.5, clamped to [minHeight]..[maxHeight].
/// * Source order: an uploaded [headerUrl], then [coverPreset], then the
///   default design for [docId] (see `effectiveCover`). An unknown but
///   well-formed design id draws on the neutral field colour.
/// * The fallback colour (the design's, or accent-soft for a photo) is
///   painted first, so loading, error and offline keep the same height.
/// * Decoration only: excluded from semantics.
///
/// Draw it only where the data carries the cover fields; never guess a
/// default on a surface that lacks them (the caller decides, see
/// [CoverCard.showCover]). Website counterpart: `CoverStrip` (apps/web).
class CoverStrip extends StatelessWidget {
  const CoverStrip({
    super.key,
    required this.docId,
    this.headerUrl,
    this.coverPreset,
    this.height,
  });

  final String docId;
  final String? headerUrl;
  final String? coverPreset;

  /// A fixed height for a taller cover (the Teams tab's TeamCard); null is
  /// the thin strip, [heightFor] its width.
  final double? height;

  static const minHeight = 56.0;
  static const maxHeight = 72.0;

  /// The strip's height for a card [width] wide.
  static double heightFor(double width) =>
      (width / 5.5).clamp(minHeight, maxHeight);

  @override
  Widget build(BuildContext context) {
    final cover = effectiveCover(
      headerUrl: headerUrl,
      coverPreset: coverPreset,
      docId: docId,
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.hasBoundedWidth
            ? constraints.maxWidth
            : MediaQuery.sizeOf(context).width;
        final dpr = MediaQuery.devicePixelRatioOf(context);
        return ExcludeSemantics(
          child: SizedBox(
            height: height ?? heightFor(width),
            width: double.infinity,
            child: switch (cover) {
              CoverDesign() => CoverArt(design: cover, thumb: true),
              CoverPhoto(:final url) => _Photo(
                url: url,
                decodeWidth: (width * dpr).round(),
              ),
            },
          ),
        );
      },
    );
  }
}

class _Photo extends StatelessWidget {
  const _Photo({required this.url, required this.decodeWidth});

  final String url;
  final int decodeWidth;

  @override
  Widget build(BuildContext context) {
    final fallback = ColoredBox(color: AppColors.of(context).accentSoft);
    return Stack(
      fit: StackFit.expand,
      children: [
        fallback,
        Image.network(
          url,
          fit: BoxFit.cover,
          // Decode no wider than the tile needs.
          cacheWidth: decodeWidth > 0 ? decodeWidth : null,
          errorBuilder: (_, _, _) => fallback,
        ),
      ],
    );
  }
}
