import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/cover_presets.dart';
import '../themes/theme.dart';

/// The Firebase Storage bucket the ready-made cover designs are hosted in
/// (`covers/v1/<id>.webp`). Provided once at the app's root from the
/// Firebase options; without one (tests, a build with no Storage) designs
/// draw their fallback colour only.
class CoverBucket {
  const CoverBucket(this.name);

  final String name;

  /// The bucket above [context], or null when none is provided.
  static CoverBucket? maybeOf(BuildContext context) {
    try {
      return Provider.of<CoverBucket?>(context, listen: false);
    } on ProviderNotFoundException {
      return null;
    }
  }
}

/// A ready-made cover design: its picture from Storage (the 1500x500 full
/// size, or the 600x200 [thumb] for small cards and the picker), over the
/// design's fallback colour, which is all that shows while it loads, when
/// the device is offline or the picture is missing. A design this app doesn't
/// list (a newer one) is drawn from Storage over a neutral field colour.
///
/// Decoration only: excluded from semantics. Website counterpart: the
/// cover picture in `CoverHeader` (apps/web).
class CoverArt extends StatelessWidget {
  const CoverArt({
    super.key,
    required this.design,
    this.thumb = false,
    this.fit = BoxFit.cover,
  });

  final CoverDesign design;

  /// The small 600x200 picture, for cards and the picker.
  final bool thumb;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final fallback = ColoredBox(color: design.preset?.fallback ?? c.field);
    final bucket = CoverBucket.maybeOf(context)?.name ?? '';
    return ExcludeSemantics(
      child: bucket.isEmpty
          ? SizedBox.expand(child: fallback)
          : Image.network(
              coverPresetUrl(bucket, design.id, thumb: thumb),
              fit: fit,
              width: double.infinity,
              height: double.infinity,
              loadingBuilder: (_, child, progress) =>
                  progress == null ? child : SizedBox.expand(child: fallback),
              errorBuilder: (_, _, _) => SizedBox.expand(child: fallback),
            ),
    );
  }
}
