import 'package:flutter/material.dart';

export 'hylite_mark.dart';

const appName = 'Hylite';

/// Matches `version:` in pubspec.yaml (checked by test/version_test.dart).
/// The log of versions is in docs/CHANGELOG.md.
const appVersion = '0.0.100';

/// The build number, the `+N` in pubspec.yaml (checked by
/// test/version_test.dart). `meta/flags.minBuild` is compared with this.
const appBuild = 100;

/// The app icon: the white H on indigo. Drawn, with every platform's
/// launcher icon, by tool/brand/hylite_logo.py.
const logoAsset = 'assets/brand/hylite_logo.png';

/// "HYLITE" in wide black italic, transparent: white for dark backgrounds,
/// ink for light ones (750 x 132).
const wordmarkWhiteAsset = 'assets/brand/hylite_wordmark_white.png';
const wordmarkInkAsset = 'assets/brand/hylite_wordmark_ink.png';
const wordmarkAspect = 750 / 132;

class AppLogo extends StatelessWidget {
  const AppLogo({super.key, this.size = 32, this.asset = logoAsset});

  final double size;
  final String asset;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(size * 0.22),
    child: Image.asset(
      asset,
      width: size,
      height: size,
      fit: BoxFit.cover,
      filterQuality: FilterQuality.medium,
      semanticLabel: appName,
    ),
  );
}

/// The logo followed by the name as an image, in the page's ink (white on
/// dark, ink on light; or whichever suits [color], the colour of what it
/// sits on, when given). [size] is the logo's size and, as before, sets the
/// wordmark's height.
class AppWordmark extends StatelessWidget {
  const AppWordmark({super.key, this.size = 28, this.color, this.logo = true});

  final double size;

  /// The text colour this sits beside (e.g. the sidebar's); decides between
  /// the white and ink wordmark. Default: by theme brightness.
  final Color? color;

  /// Whether the logo comes before the name; off in the phone's top bar,
  /// which shows just the name, as the website does.
  final bool logo;

  @override
  Widget build(BuildContext context) {
    final onDark = color != null
        ? color!.computeLuminance() > 0.5
        : Theme.of(context).brightness == Brightness.dark;
    final height = size * 0.8;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (logo) ...[AppLogo(size: size), SizedBox(width: size * 0.32)],
        // A label that merges into whatever tappable holds the wordmark (a
        // bare Image's label sits on a node of its own).
        Flexible(
          child: Semantics(
            label: appName,
            child: Image.asset(
              onDark ? wordmarkWhiteAsset : wordmarkInkAsset,
              height: height,
              width: height * wordmarkAspect,
              fit: BoxFit.contain,
              alignment: Alignment.centerLeft,
              filterQuality: FilterQuality.medium,
              excludeFromSemantics: true,
            ),
          ),
        ),
      ],
    );
  }
}
