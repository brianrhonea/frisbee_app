import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../domain/models/cover_presets.dart';
import '../themes/theme.dart';
import 'balanced_text.dart';
import 'cover_art.dart';

/// A cover photo with the profile picture or team logo ([avatar]) sitting
/// on its lower edge, then the [title] and optional [subtitle] and
/// [actions] beneath (C5). Without a [coverUrl] (or while it loads or
/// fails) the cover is a quiet token-coloured band, so the layout never
/// jumps.
///
/// The cover is decoration: only the title block is read aloud. Text
/// below the cover grows with the text scale; the cover keeps its height.
///
/// Website counterpart: `CoverHeader` (apps/web).
class CoverHeader extends StatelessWidget {
  const CoverHeader({
    super.key,
    required this.title,
    required this.avatar,
    this.subtitle,
    this.coverUrl,
    this.cover,
    this.actions = const [],
    this.coverHeight,
    this.avatarSize = 72,
    this.avatarOverlap,
    this.avatarGap = AppSpace.md,
    this.roundAvatar = true,
    this.watermark,
    this.menu,
    this.trailing,
    this.trailingWidth = 0,
    this.coverAction,
    this.avatarBadge,
    this.body,
  });

  /// Tallest a cover gets, in logical pixels.
  static const maxCoverHeight = 220.0;

  /// A card on the title row's right (e.g. [CompactStats]), [trailingWidth]
  /// wide at normal text size. It never shrinks: when the title would be
  /// left too narrow, or text is large, it drops below the title.
  final Widget? trailing;
  final double trailingWidth;

  /// A button over the cover's bottom right corner (editing: Change cover).
  final Widget? coverAction;

  /// A badge over the avatar's bottom right (editing: the camera).
  final Widget? avatarBadge;

  /// Replaces the title block and actions (editing: the inline fields).
  final Widget? body;

  /// How far the avatar sits over the cover's lower edge; half of
  /// [avatarSize] when null.
  final double? avatarOverlap;

  /// Space between the avatar's bottom and the title row.
  final double avatarGap;

  /// A [CoverMenuButton] drawn over the cover's top right corner.
  final Widget? menu;

  final String title;
  final String? subtitle;

  /// The picture or logo, drawn at [avatarSize]: e.g. `Avatar(size: 72)`.
  final Widget avatar;
  final String? coverUrl;

  /// What the cover draws (see effectiveCover): a photo, or a ready-made
  /// design (a [CoverArt]). Wins over [coverUrl]; null keeps [coverUrl] or
  /// the plain band.
  final EffectiveCover? cover;

  /// Buttons at the right of the title block, e.g. Follow or Message.
  final List<Widget> actions;

  /// Fixed cover height; by default 3:1 of the cover's width, at most
  /// [maxCoverHeight] (a wider cover keeps that height and trims the photo
  /// top and bottom).
  final double? coverHeight;
  final double avatarSize;

  /// A round picture (people, teams) or a rounded square (e.g. an event's
  /// date badge).
  final bool roundAvatar;

  /// Opt-in designed default band (profiles): without a cover photo, an
  /// accent wash into the field colour, a faint diagonal stripe and these
  /// letters (the initials, at most two) drawn large and faint. Null keeps
  /// the plain band. Decoration only: never read aloud.
  final String? watermark;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final overlap = avatarOverlap ?? avatarSize / 2;
    final url = switch (cover) {
      CoverPhoto(:final url) => url,
      CoverDesign() => null,
      null => coverUrl,
    };
    final design = cover is CoverDesign ? cover as CoverDesign : null;
    final mark = watermark?.trim();
    final band = mark == null || mark.isEmpty
        ? ColoredBox(color: c.accentSoft)
        : DefaultCoverBand(
            watermark: mark.length > 2 ? mark.substring(0, 2) : mark,
          );
    final wrapActions = MediaQuery.textScalerOf(context).scale(14) > 14 * 1.3;
    final titleBlock = Semantics(
      header: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          BalancedText(title, style: AppText.heading3.copyWith(color: c.ink)),
          if (subtitle != null) ...[
            const SizedBox(height: 2),
            Text(subtitle!, style: AppText.secondary.copyWith(color: c.muted)),
          ],
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // The avatar overlaps the cover's lower edge by [overlap]. The stack
        // is as tall as the cover plus the part that hangs below it, so the
        // whole avatar (and its badge) can be tapped.
        Stack(
          clipBehavior: Clip.none,
          fit: StackFit.passthrough,
          children: [
            Padding(
              padding: EdgeInsets.only(bottom: avatarSize - overlap),
              child: ExcludeSemantics(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  child: LayoutBuilder(
                    builder: (context, box) => Container(
                      height:
                          coverHeight ??
                          (box.maxWidth.isFinite
                              ? (box.maxWidth / 3).clamp(0.0, maxCoverHeight)
                              : 120.0),
                      foregroundDecoration: BoxDecoration(
                        border: Border.all(color: c.border),
                        borderRadius: BorderRadius.circular(AppRadius.card),
                      ),
                      child: design != null
                          ? CoverArt(design: design)
                          : url == null || url.isEmpty
                          ? band
                          : Image.network(
                              url,
                              fit: BoxFit.cover,
                              loadingBuilder: (_, child, progress) =>
                                  progress == null ? child : band,
                              errorBuilder: (_, _, _) => band,
                            ),
                    ),
                  ),
                ),
              ),
            ),
            if (menu case final m?) Positioned(top: 0, right: 0, child: m),
            if (coverAction case final a?)
              Positioned(
                right: AppSpace.md,
                bottom: avatarSize - overlap + AppSpace.md,
                child: a,
              ),
            Positioned(
              left: AppSpace.lg,
              bottom: 0,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      shape: roundAvatar ? BoxShape.circle : BoxShape.rectangle,
                      borderRadius: roundAvatar
                          ? null
                          : BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: c.background, width: 4),
                    ),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        shape: roundAvatar
                            ? BoxShape.circle
                            : BoxShape.rectangle,
                        borderRadius: roundAvatar
                            ? null
                            : BorderRadius.circular(AppRadius.card),
                        border: Border.all(color: c.border),
                      ),
                      position: DecorationPosition.foreground,
                      child: roundAvatar
                          ? ClipOval(child: avatar)
                          : ClipRRect(
                              borderRadius: BorderRadius.circular(
                                AppRadius.card,
                              ),
                              child: avatar,
                            ),
                    ),
                  ),
                  if (avatarBadge case final b?)
                    Positioned(right: 0, bottom: 0, child: b),
                ],
              ),
            ),
          ],
        ),
        SizedBox(height: avatarGap),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
          child:
              body ??
              LayoutBuilder(
                builder: (context, box) {
                  final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
                  final card = trailing;
                  // The title needs room for its longest word beside the card,
                  // else the card drops below it.
                  final minTitle = math.max(
                    _longestWord(context, title, AppText.heading3),
                    _longestWord(context, subtitle, AppText.secondary),
                  );
                  final cardFits =
                      card == null ||
                      box.maxWidth -
                              trailingWidth * (scale < 1 ? 1 : scale) -
                              AppSpace.md >=
                          math.max(minTitle, 72) + 4;
                  final stackActions = wrapActions && actions.isNotEmpty;
                  final stacked = stackActions || !cardFits;
                  final actionsRow = Wrap(
                    spacing: AppSpace.sm,
                    runSpacing: AppSpace.sm,
                    children: actions,
                  );
                  if (stacked) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (!stackActions && actions.isNotEmpty)
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(child: titleBlock),
                              const SizedBox(width: AppSpace.md),
                              actionsRow,
                            ],
                          )
                        else
                          titleBlock,
                        if (card != null) ...[
                          const SizedBox(height: AppSpace.md),
                          // Never wider than the row, even at 200% text.
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: card,
                          ),
                        ],
                        if (stackActions) ...[
                          const SizedBox(height: AppSpace.md),
                          actionsRow,
                        ],
                      ],
                    );
                  }
                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: titleBlock),
                      if (card != null) ...[
                        const SizedBox(width: AppSpace.md),
                        card,
                      ],
                      if (actions.isNotEmpty) ...[
                        const SizedBox(width: AppSpace.md),
                        actionsRow,
                      ],
                    ],
                  );
                },
              ),
        ),
      ],
    );
  }
}

/// Width of the longest word of [text] in [style] at the user's text size:
/// the least a wrapping title can be squeezed to.
double _longestWord(BuildContext context, String? text, TextStyle style) {
  if (text == null || text.trim().isEmpty) return 0;
  final scaler = MediaQuery.textScalerOf(context);
  var widest = 0.0;
  for (final word in text.trim().split(RegExp(r'\s+'))) {
    final painter = TextPainter(
      text: TextSpan(text: word, style: style),
      textDirection: TextDirection.ltr,
      textScaler: scaler,
    )..layout();
    widest = math.max(widest, painter.width);
    painter.dispose();
  }
  return widest;
}

/// The designed default band behind a profile without a header photo, from
/// colour tokens only: the accent mixed ~30% into the card colour fading to
/// the field colour at 135 degrees, a faint diagonal stripe (accent ~9%),
/// and the [watermark] letters as a large Barlow Condensed mark (accent
/// ~16%) at the lower right. Excluded from semantics.
///
/// Website counterpart: `.ui-cover-default` (apps/web ui.css).
class DefaultCoverBand extends StatelessWidget {
  const DefaultCoverBand({super.key, required this.watermark});

  final String watermark;

  static const _fontSize = 100.0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return ExcludeSemantics(
      child: Stack(
        fit: StackFit.expand,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color.lerp(c.card, c.accent, 0.3)!, c.field],
              ),
            ),
          ),
          CustomPaint(
            painter: _StripePainter(c.accent.withValues(alpha: 0.09)),
          ),
          Positioned(
            right: AppSpace.lg,
            bottom: -_fontSize * 0.18,
            child: Text(
              watermark,
              maxLines: 1,
              softWrap: false,
              textScaler: TextScaler.noScaling,
              style: TextStyle(
                fontFamily: scoreFont,
                fontWeight: FontWeight.w800,
                fontSize: _fontSize,
                height: 1,
                letterSpacing: 2,
                color: c.accent.withValues(alpha: 0.16),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 2 px stripes every 18 px, running up and to the right (perpendicular to
/// a 135 degree gradient).
class _StripePainter extends CustomPainter {
  const _StripePainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2;
    const step = 18 * 1.4142;
    for (var k = 0.0; k < size.width + size.height; k += step) {
      canvas.drawLine(
        Offset(k, 0),
        Offset(k - size.height, size.height),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_StripePainter old) => old.color != color;
}
