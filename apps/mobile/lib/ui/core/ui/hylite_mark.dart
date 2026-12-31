import 'package:flutter/material.dart';

/// The owner's bladed italic H, as one polygon in a 190 x 122 box. The same
/// path is drawn by tool/brand/hylite_logo.py (the icons) and on the
/// website (components/HyliteMark.tsx); keep them in step.
const hylitePoints = <Offset>[
  Offset(0, 120),
  Offset(52, 28),
  Offset(94, 12),
  Offset(72, 49),
  Offset(145, 46),
  Offset(130, 40),
  Offset(148, 10),
  Offset(190, 0),
  Offset(132, 103),
  Offset(88, 122),
  Offset(112, 78),
  Offset(35, 78),
  Offset(55, 86),
  Offset(42, 106),
];

/// The H's bounds, in path units.
const hyliteWidth = 190.0;
const hyliteHeight = 122.0;

/// The H on a dark background: periwinkle, darker at the bottom left.
const hyliteOnDark = [Color(0xFF7F76F2), Color(0xFFA9A3FF)];

/// The brand indigo, for the H on a light background.
const hyliteIndigo = Color(0xFF3928C8);

/// The H's path, in path units.
Path hylitePath() => Path()..addPolygon(hylitePoints, true);

/// Where the intro's cut runs through the H's crossbar: x at the top
/// (y = 0) and at the bottom (y = 122), in path units.
const _cutTop = 112.0;
const _cutBottom = 98.0;

/// How far the two halves overlap, so no seam shows when they lock.
const _overlap = 2.0;

double _cutX(double y) => _cutTop + (_cutBottom - _cutTop) * y / hyliteHeight;

const _yTop = -10.0;
const _yBottom = hyliteHeight + 10;

/// The left half of the H: everything left of the cut, plus half the overlap.
Path hyliteLeftHalf() => Path.combine(
  PathOperation.intersect,
  hylitePath(),
  Path()..addPolygon([
    const Offset(-10, _yTop),
    Offset(_cutX(_yTop) + _overlap / 2, _yTop),
    Offset(_cutX(_yBottom) + _overlap / 2, _yBottom),
    const Offset(-10, _yBottom),
  ], true),
);

/// The right half of the H: everything right of the cut, plus half the
/// overlap.
Path hyliteRightHalf() => Path.combine(
  PathOperation.intersect,
  hylitePath(),
  Path()..addPolygon([
    Offset(_cutX(_yTop) - _overlap / 2, _yTop),
    const Offset(hyliteWidth + 10, _yTop),
    const Offset(hyliteWidth + 10, _yBottom),
    Offset(_cutX(_yBottom) - _overlap / 2, _yBottom),
  ], true),
);

/// The Hylite H, [width] wide: a solid [color], or a [gradient] (two
/// colours, from the bottom left to the top right). With neither it is
/// indigo on a light theme and the periwinkle gradient on a dark one.
///
/// [split] (null = whole) is for the intro: 0 has the two halves flown out
/// (the left one to the bottom left, the right one to the top right) and 1
/// has them locked together.
class HyliteMark extends StatelessWidget {
  const HyliteMark({
    super.key,
    this.width = 96,
    this.color,
    this.gradient,
    this.split,
  });

  final double width;
  final Color? color;
  final List<Color>? gradient;
  final double? split;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final solid = color ?? (gradient == null && !dark ? hyliteIndigo : null);
    return ExcludeSemantics(
      child: CustomPaint(
        size: Size(width, width * hyliteHeight / hyliteWidth),
        painter: _HyliteMarkPainter(
          color: solid,
          gradient: solid != null ? null : (gradient ?? hyliteOnDark),
          split: split,
        ),
      ),
    );
  }
}

class _HyliteMarkPainter extends CustomPainter {
  _HyliteMarkPainter({this.color, this.gradient, this.split});

  final Color? color;
  final List<Color>? gradient;
  final double? split;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / hyliteWidth);
    final paint = Paint()..isAntiAlias = true;
    if (color != null) {
      paint.color = color!;
    } else {
      paint.shader = LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: gradient!,
      ).createShader(const Rect.fromLTWH(0, 0, hyliteWidth, hyliteHeight));
    }
    final s = split;
    if (s == null || s >= 1) {
      canvas.drawPath(hylitePath(), paint);
    } else {
      final p = s.clamp(0.0, 1.0);
      final away = (1 - p) * hyliteWidth * 1.1;
      // Fades in as it flies, so it doesn't pop into being.
      canvas.saveLayer(
        null,
        Paint()..color = Color.fromRGBO(0, 0, 0, (p * 3).clamp(0.0, 1.0)),
      );
      canvas.save();
      canvas.translate(-away, away * 0.7);
      canvas.drawPath(hyliteLeftHalf(), paint);
      canvas.restore();
      canvas.save();
      canvas.translate(away, -away * 0.7);
      canvas.drawPath(hyliteRightHalf(), paint);
      canvas.restore();
      canvas.restore();
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_HyliteMarkPainter old) =>
      old.color != color || old.gradient != gradient || old.split != split;
}
