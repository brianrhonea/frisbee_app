import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/ui/hylite_lockup.dart';

/// Plays the Hylite intro over the app on every cold start, for everyone.
///
/// The app ([child]) is built underneath from the first frame, so sign-in
/// state, the account gate, the update check and deep links start and behave
/// exactly as they would without the intro; the intro only covers the screen.
/// It goes away when both its animation is done and the app knows where to
/// go ([isReady], re-checked whenever [ready] notifies). If the app still
/// doesn't know [maxWait] after the start, the intro goes anyway and the
/// app's own loading screen takes over.
///
/// It plays once for the life of this widget's state: rebuilding the app
/// doesn't replay it. Tapping skips the animation. When the system asks for
/// less motion it shows the finished frame for [reducedMotionHold] instead.
class HyliteIntroGate extends StatefulWidget {
  const HyliteIntroGate({
    super.key,
    required this.ready,
    required this.isReady,
    required this.child,
    this.maxWait = const Duration(seconds: 6),
    this.reducedMotionHold = const Duration(milliseconds: 500),
  });

  /// Notifies when [isReady] may have changed (the auth repository).
  final Listenable ready;

  /// Whether the app knows which screen to show first.
  final bool Function() isReady;

  final Widget child;
  final Duration maxWait;
  final Duration reducedMotionHold;

  /// The intro's overlay, for tests.
  static const overlayKey = ValueKey('hylite-intro');

  @override
  State<HyliteIntroGate> createState() => _HyliteIntroGateState();
}

class _HyliteIntroGateState extends State<HyliteIntroGate>
    with SingleTickerProviderStateMixin {
  static const _fadeOut = Duration(milliseconds: 180);

  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: hyliteIntroMillis),
  );
  Timer? _holdTimer;
  Timer? _giveUpTimer;
  bool _started = false;
  bool _reduceMotion = false;

  /// The animation (or the reduced-motion hold) is over.
  bool _played = false;

  /// The intro is fading out.
  bool _leaving = false;

  /// The intro is gone.
  bool _gone = false;

  @override
  void initState() {
    super.initState();
    widget.ready.addListener(_maybeLeave);
  }

  @override
  void didUpdateWidget(HyliteIntroGate old) {
    super.didUpdateWidget(old);
    if (old.ready != widget.ready) {
      old.ready.removeListener(_maybeLeave);
      widget.ready.addListener(_maybeLeave);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _reduceMotion =
        MediaQuery.disableAnimationsOf(context) ||
        MediaQuery.accessibleNavigationOf(context);
    // If the app still doesn't know where to go, don't hold it forever.
    _giveUpTimer = Timer(widget.maxWait, _leave);
    if (_reduceMotion) {
      _controller.value = 1;
      _holdTimer = Timer(widget.reducedMotionHold, _finishPlaying);
    } else {
      _controller.forward().whenComplete(_finishPlaying);
    }
  }

  void _finishPlaying() {
    if (!mounted || _played) return;
    _played = true;
    _holdTimer?.cancel();
    _maybeLeave();
  }

  void _maybeLeave() {
    if (_played && widget.isReady()) _leave();
  }

  void _leave() {
    if (!mounted || _leaving) return;
    _giveUpTimer?.cancel();
    setState(() => _leaving = true);
    if (_reduceMotion) setState(() => _gone = true);
  }

  void _skip() {
    if (_played) return;
    _controller.stop();
    _controller.value = 1;
    _finishPlaying();
  }

  @override
  void dispose() {
    widget.ready.removeListener(_maybeLeave);
    _holdTimer?.cancel();
    _giveUpTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final showing = !_gone;
    return Stack(
      fit: StackFit.expand,
      children: [
        ExcludeSemantics(
          excluding: showing,
          child: ExcludeFocus(excluding: showing, child: widget.child),
        ),
        if (!_gone)
          AnimatedOpacity(
            opacity: _leaving ? 0 : 1,
            duration: _fadeOut,
            onEnd: () {
              if (_leaving && mounted) setState(() => _gone = true);
            },
            child: IgnorePointer(
              ignoring: _leaving,
              child: Semantics(
                container: true,
                button: !_played,
                hint: _played ? null : 'Tap to skip',
                onTap: _played ? null : _skip,
                child: GestureDetector(
                  key: HyliteIntroGate.overlayKey,
                  behavior: HitTestBehavior.opaque,
                  onTap: _skip,
                  child: HyliteBackdrop(
                    child: HyliteLockup(animation: _controller),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
