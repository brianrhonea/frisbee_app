import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/themes/theme.dart';

/// One showcase line: [accent] is the word drawn in the accent colour.
class ShowcaseLine {
  const ShowcaseLine(this.pre, this.accent, this.post);

  final String pre;
  final String accent;
  final String post;

  String get text => '$pre$accent$post';
}

/// What Hylite does, in four lines, in the order they rotate. The website's
/// sign-in showcase uses the same four lines.
const authShowcaseLines = <ShowcaseLine>[
  ShowcaseLine('The ultimate ', 'community', ', all in one place.'),
  ShowcaseLine('Chat, plays and stats. Your whole ', 'team', ' in one app.'),
  ShowcaseLine('Every game, practice and ', 'event', ' on one schedule.'),
  ShowcaseLine('Find ', 'pickup', ' and other teams near you.'),
];

/// How long each line stays (and its bar takes to fill).
const authShowcaseDuration = Duration(milliseconds: 3200);

/// How long the next line takes to rise and fade in.
const authShowcaseTransition = Duration(milliseconds: 500);

/// Whether the showcase rotates by itself. Tests turn this off (see
/// `test/flutter_test_config.dart`) so a running animation doesn't stop
/// `pumpAndSettle`; the showcase's own tests turn it on.
@visibleForTesting
bool authShowcaseAutoPlay = true;

/// Big rotating lines about what you can do in Hylite, with thin "story"
/// bars under them, for the top of Sign in step 1.
///
/// The current bar fills over [authShowcaseDuration]; then the next line
/// rises and fades in, and it loops. A tap on a bar jumps to that line; a
/// tap on the text goes to the next one. Rotation pauses while [paused] (the
/// field has focus), while the keyboard is open and while the app isn't
/// resumed. With reduced motion there is no rotation and no animation: the
/// bars up to and including the current one show full.
///
/// Screen readers hear one label with all four lines, not the rotation.
class AuthShowcase extends StatefulWidget {
  const AuthShowcase({super.key, this.paused = false});

  final bool paused;

  @override
  State<AuthShowcase> createState() => _AuthShowcaseState();
}

class _AuthShowcaseState extends State<AuthShowcase>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late final AnimationController _fill = AnimationController(
    vsync: this,
    duration: authShowcaseDuration,
  );
  int _index = 0;
  bool _resumed = true;
  bool _keyboard = false;
  bool _reduced = false;

  static const _lineCount = 4;

  @override
  void initState() {
    super.initState();
    assert(authShowcaseLines.length == _lineCount);
    WidgetsBinding.instance.addObserver(this);
    final state = WidgetsBinding.instance.lifecycleState;
    _resumed = state == null || state == AppLifecycleState.resumed;
    _fill.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        _go((_index + 1) % _lineCount);
      }
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = MediaQuery.disableAnimationsOf(context);
    _keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    _sync();
  }

  @override
  void didUpdateWidget(AuthShowcase old) {
    super.didUpdateWidget(old);
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _resumed = state == AppLifecycleState.resumed;
    _sync();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _fill.dispose();
    super.dispose();
  }

  bool get _shouldRun =>
      authShowcaseAutoPlay &&
      !_reduced &&
      !widget.paused &&
      !_keyboard &&
      _resumed;

  /// Starts or stops the fill to match [_shouldRun]; progress is kept while
  /// paused.
  void _sync() {
    if (_shouldRun) {
      if (!_fill.isAnimating) _fill.forward();
    } else if (_fill.isAnimating) {
      _fill.stop();
    }
  }

  void _go(int index) {
    setState(() => _index = index);
    _fill.value = 0;
    if (_shouldRun) _fill.forward();
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final width = MediaQuery.sizeOf(context).width;
    final compact = width >= 600;
    // The lines are display type: they grow with the text size, but only
    // to 130%, and shrink to fit their reserved box beyond that.
    final scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    final base = compact ? 26.0 : 30.0;
    // Room for three lines of the largest size: changing line never moves
    // the form.
    final reserved = scaler.scale(base) * 1.08 * 3;
    final line = authShowcaseLines[_index];
    // While the keyboard is up the room is needed for the form.
    final hidden = _keyboard && !compact;

    final text = Text.rich(
      _span(line, c, compact ? 22.0 : 26.0, base),
      textScaler: scaler,
    );

    return Visibility(
      visible: !hidden,
      maintainState: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            container: true,
            // One label with every line; the rotation isn't announced.
            label: authShowcaseLines.map((l) => l.text).join(' '),
            liveRegion: false,
            child: ExcludeSemantics(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => _go((_index + 1) % _lineCount),
                child: SizedBox(
                  height: reserved,
                  child: ClipRect(
                    child: AnimatedSwitcher(
                      duration: _reduced
                          ? Duration.zero
                          : authShowcaseTransition,
                      layoutBuilder: (current, previous) => Stack(
                        alignment: Alignment.bottomLeft,
                        fit: StackFit.expand,
                        children: [...previous, ?current],
                      ),
                      transitionBuilder: (child, animation) => FadeTransition(
                        opacity: animation,
                        child: SlideTransition(
                          position: Tween(
                            begin: const Offset(0, 0.12),
                            end: Offset.zero,
                          ).animate(animation),
                          child: child,
                        ),
                      ),
                      child: LayoutBuilder(
                        key: ValueKey(_index),
                        builder: (context, box) => FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.bottomLeft,
                          child: SizedBox(width: box.maxWidth, child: text),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              for (var i = 0; i < _lineCount; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                Expanded(child: _bar(i, c)),
              ],
            ],
          ),
        ],
      ),
    );
  }

  /// The line's text: [long] size if it is over 40 characters, else [base].
  TextSpan _span(ShowcaseLine line, AppColors c, double long, double base) {
    final size = line.text.length > 40 ? long : base;
    final style = TextStyle(
      fontFamily: AppText.heading3.fontFamily,
      fontWeight: FontWeight.w700,
      fontSize: size,
      height: 1.08,
      letterSpacing: -0.02 * size,
      color: c.ink,
    );
    return TextSpan(
      style: style,
      children: [
        TextSpan(text: line.pre),
        TextSpan(
          text: line.accent,
          style: TextStyle(color: c.accent),
        ),
        TextSpan(text: line.post),
      ],
    );
  }

  Widget _bar(int i, AppColors c) {
    return Semantics(
      button: true,
      selected: i == _index,
      label: 'Show line ${i + 1} of $_lineCount',
      onTap: () => _go(i),
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => _go(i),
        child: SizedBox(
          height: 48,
          child: Center(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(2),
              child: SizedBox(
                height: 4,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    ColoredBox(color: c.border),
                    if (i < _index)
                      ColoredBox(color: c.accent)
                    else if (i == _index)
                      AnimatedBuilder(
                        animation: _fill,
                        builder: (context, _) => FractionallySizedBox(
                          alignment: Alignment.centerLeft,
                          widthFactor: _fillFor(),
                          child: ColoredBox(color: c.accent),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// The current bar: full with reduced motion (or with rotation off),
  /// otherwise as far as the timer has got.
  double _fillFor() =>
      (_reduced || !authShowcaseAutoPlay) ? 1.0 : math.min(1.0, _fill.value);
}
