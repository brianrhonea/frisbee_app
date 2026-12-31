import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../themes/theme.dart';
import 'brand.dart';

/// The brand's dark background, and the soft lift near the top of it.
const hyliteBackground = Color(0xFF0E0F14);
const hyliteBackgroundLift = Color(0xFF1C1E29);

/// The tagline's colour (the H's light periwinkle).
const hyliteTaglineColor = Color(0xFFA9A3FF);

const hyliteTagline = 'MADE TO STAND OUT';

/// How long the intro takes, in milliseconds.
const hyliteIntroMillis = 1400;

/// The dark brand background with its soft radial lift, behind the intro and
/// the sign-in hero. Always dark, whatever the theme.
class HyliteBackdrop extends StatelessWidget {
  const HyliteBackdrop({super.key, this.child});

  final Widget? child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(
      color: hyliteBackground,
      gradient: RadialGradient(
        center: Alignment(0, -0.45),
        radius: 0.9,
        colors: [hyliteBackgroundLift, hyliteBackground],
      ),
    ),
    child: child,
  );
}

/// The H, the wordmark and the tagline stacked, centred. With [animation]
/// (0 to 1 over [hyliteIntroMillis]) it plays the intro: the H's halves fly
/// in and lock with a flash and a pulse, then the wordmark reveals and the
/// tagline fades in. Without it, it is the finished frame.
///
/// It scales down to fit whatever space it is given, and ignores the text
/// scale (it is artwork, not copy).
class HyliteLockup extends StatelessWidget {
  const HyliteLockup({super.key, this.animation});

  final Animation<double>? animation;

  static const _w = 280.0;
  static const _markW = 132.0;
  static const _markH = _markW * hyliteHeight / hyliteWidth;
  static const _wordW = 210.0;
  static const _wordH = _wordW / wordmarkAspect;
  static const _taglineH = 14.0;
  static const _h = _markH + 24 + _wordH + 16 + _taglineH;

  /// Progress of the animation between [from] and [to] ms, eased.
  static double _seg(double ms, double from, double to, Curve curve) =>
      curve.transform(((ms - from) / (to - from)).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: '$appName. ${hyliteTagline.toLowerCase()}',
      child: ExcludeSemantics(
        child: MediaQuery.withNoTextScaling(
          child: Center(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: SizedBox(
                width: _w,
                height: _h,
                child: AnimatedBuilder(
                  animation: animation ?? kAlwaysCompleteAnimation,
                  builder: (context, _) {
                    final ms = (animation?.value ?? 1) * hyliteIntroMillis;
                    return _frame(ms);
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _frame(double ms) {
    final fly = _seg(ms, 120, 480, Curves.easeOutCubic);
    final flash = _seg(ms, 480, 880, Curves.linear);
    final pulseT = _seg(ms, 480, 720, Curves.linear);
    final pulse = 1 + 0.08 * math.sin(math.pi * pulseT);
    final word = _seg(ms, 660, 1010, Curves.easeOutCubic);
    final tag = _seg(ms, 1020, 1400, Curves.easeOut);
    final flashOpacity = ms >= 480 && flash < 1 ? (1 - flash) * 0.7 : 0.0;

    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        SizedBox(
          width: _markW,
          height: _markH,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              if (flashOpacity > 0)
                Positioned(
                  left: _markW / 2 - 150,
                  top: _markH / 2 - 150,
                  width: 300,
                  height: 300,
                  child: Opacity(
                    opacity: flashOpacity,
                    child: Transform.scale(
                      scale: 0.6 + 0.8 * flash,
                      child: const DecoratedBox(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            colors: [Color(0xFF7F76F2), Color(0x007F76F2)],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              Transform.scale(
                scale: pulse,
                child: HyliteMark(
                  width: _markW,
                  gradient: hyliteOnDark,
                  split: fly >= 1 ? null : fly,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        Opacity(
          opacity: word > 0 ? 1 : 0,
          child: Transform.translate(
            offset: Offset(-14 * (1 - word), 0),
            child: ClipRect(
              clipper: _Reveal(word),
              child: Image.asset(
                wordmarkWhiteAsset,
                width: _wordW,
                height: _wordH,
                filterQuality: FilterQuality.medium,
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),
        SizedBox(
          height: _taglineH,
          width: _w,
          child: Opacity(opacity: tag, child: _tagline(tag)),
        ),
      ],
    );
  }

  Widget _tagline(double t) {
    // The letters tighten from wide to 0.32em as the tagline arrives.
    const size = 11.0;
    final spacing = size * (0.9 - 0.58 * t);
    Widget line() => Container(
      width: 16,
      height: 2,
      color: hyliteTaglineColor.withValues(alpha: 0.7),
    );
    return FittedBox(
      fit: BoxFit.scaleDown,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          line(),
          const SizedBox(width: 10),
          Text(
            hyliteTagline,
            maxLines: 1,
            softWrap: false,
            style: TextStyle(
              fontFamily: scoreFont,
              fontWeight: FontWeight.w800,
              fontStyle: FontStyle.italic,
              fontSize: size,
              height: 1,
              letterSpacing: spacing,
              color: hyliteTaglineColor,
              decoration: TextDecoration.none,
            ),
          ),
          // The last letter's trailing space, so the lines sit evenly.
          SizedBox(width: math.max(0.0, 10 - spacing)),
          line(),
        ],
      ),
    );
  }
}

/// Shows the left [fraction] of the child.
class _Reveal extends CustomClipper<Rect> {
  const _Reveal(this.fraction);

  final double fraction;

  @override
  Rect getClip(Size size) =>
      Rect.fromLTWH(0, 0, size.width * fraction, size.height);

  @override
  bool shouldReclip(_Reveal old) => old.fraction != fraction;
}
