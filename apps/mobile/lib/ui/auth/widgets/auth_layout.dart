import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';

import '../../core/themes/theme.dart';
import '../../core/ui/balanced_text.dart';
import '../../core/ui/hylite_lockup.dart';
import 'hylite_hero.dart';

/// Sign-in and sign-up: the Hylite hero on top and the form below it. On
/// phones the hero is on top and the form in a sheet below; on wide screens
/// they sit side by side.
class AuthLayout extends StatelessWidget {
  const AuthLayout({
    super.key,
    required this.title,
    this.subtitle,
    required this.child,
  });

  final String title;
  final String? subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      // Light status bar icons over the dark hero.
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: hyliteBackground,
        body: LayoutBuilder(
          builder: (context, box) =>
              box.maxWidth >= 840 ? _wide(context, box) : _narrow(context, box),
        ),
      ),
    );
  }

  Widget _formBody(BuildContext context) {
    final c = AppColors.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        BalancedText(title, style: AppText.heading3.copyWith(color: c.ink)),
        if (subtitle case final s?) ...[
          const SizedBox(height: 4),
          Text(s, style: AppText.secondary.copyWith(color: c.muted)),
        ],
        const SizedBox(height: 20),
        child,
      ],
    );
  }

  /// Phones: the hero takes whatever height the form leaves, down to
  /// [_minHeroHeight], so the whole form fits without scrolling. Only a
  /// very short screen (or the keyboard) makes it scroll.
  Widget _narrow(BuildContext context, BoxConstraints box) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: box.maxHeight),
        child: IntrinsicHeight(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: _MinIntrinsicHeight(
                  height: _minHeroHeight,
                  child: const HyliteHero(),
                ),
              ),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: theme.scaffoldBackgroundColor,
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(28),
                  ),
                ),
                child: SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 440),
                        child: _formBody(context),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  static const _minHeroHeight = 200.0;

  Widget _wide(BuildContext context, BoxConstraints box) {
    final theme = Theme.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(child: const HyliteHero()),
        SizedBox(
          width: math.min(520, box.maxWidth * 0.45),
          child: ColoredBox(
            color: theme.scaffoldBackgroundColor,
            child: SafeArea(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(40),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 400),
                    child: _formBody(context),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Reports [height] as its intrinsic height without asking [child], which
/// lays itself out from its size (a LayoutBuilder can't answer intrinsic
/// queries). Lets [IntrinsicHeight] give the hero at least [height].
class _MinIntrinsicHeight extends SingleChildRenderObjectWidget {
  const _MinIntrinsicHeight({required this.height, super.child});

  final double height;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderMinIntrinsicHeight(height);

  @override
  void updateRenderObject(
    BuildContext context,
    _RenderMinIntrinsicHeight renderObject,
  ) => renderObject.height = height;
}

class _RenderMinIntrinsicHeight extends RenderProxyBox {
  _RenderMinIntrinsicHeight(this._height);

  double _height;
  set height(double value) {
    if (value == _height) return;
    _height = value;
    markNeedsLayout();
  }

  @override
  double computeMinIntrinsicWidth(double height) => 0;

  @override
  double computeMaxIntrinsicWidth(double height) => 0;

  @override
  double computeMinIntrinsicHeight(double width) => _height;

  @override
  double computeMaxIntrinsicHeight(double width) => _height;
}
