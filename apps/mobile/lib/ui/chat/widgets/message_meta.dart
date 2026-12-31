import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/themes/theme.dart';
import '../view_models/message_thread_viewmodel.dart';

/// How opaque the grey of the time and ticks is inside the user's own
/// (accent) bubble.
const onAccentMetaAlpha = 0.8;

/// What a message's words are written in.
const messageTextSize = 15.0;

/// The time and ticks: a third smaller than the message.
const messageMetaSize = messageTextSize * 2 / 3;

/// The time under a message, or beside the name over it.
TextStyle messageMetaStyle(Color color) =>
    AppText.caption.copyWith(fontSize: messageMetaSize, color: color);

/// The ticks and clock beside that time: a little taller than its
/// figures, so their thin strokes still read.
const _markSize = messageMetaSize * 1.2;

/// A message's tiny time and, on the user's own, where it has got to: a
/// clock while it goes, one tick sent, two delivered, two blue read.
class MessageMeta extends StatelessWidget {
  const MessageMeta({
    super.key,
    required this.time,
    required this.state,
    this.onAccent = false,
  });

  /// Null shows no time.
  final DateTime? time;

  /// Null (or failed, which has its own mark) shows no ticks.
  final DeliveryState? state;

  /// Inside the accent-filled bubble, so drawn to suit.
  final bool onAccent;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final grey = onAccent
        ? c.onAccent.withValues(alpha: onAccentMetaAlpha)
        : c.muted;
    final blue = onAccent ? c.receiptReadOnAccent : c.receiptRead;
    final state = this.state;
    // Icons don't follow the text size by themselves.
    final size = MediaQuery.textScalerOf(context).scale(_markSize);
    final mark = switch (state) {
      null || DeliveryState.failed => null,
      // Waiting says so in words under the message.
      DeliveryState.waiting => Icon(Icons.schedule, size: size, color: grey),
      DeliveryState.sending => Semantics(
        label: 'Sending',
        child: Icon(Icons.schedule, size: size, color: grey),
      ),
      _ => _Ticks(state: state, size: size, grey: grey, blue: blue),
    };
    // At large text sizes the ticks may drop under the time. The space
    // is part of the mark, so the bubble's width allows for it.
    return Wrap(
      alignment: WrapAlignment.end,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (time case final time?)
          Text(DateFormat.jm().format(time), style: messageMetaStyle(grey)),
        if (mark != null)
          Padding(
            padding: EdgeInsetsDirectional.only(start: time == null ? 0 : 3),
            child: mark,
          ),
      ],
    );
  }
}

/// One tick or two; the second slides in and both fade to blue.
class _Ticks extends StatelessWidget {
  const _Ticks({
    required this.state,
    required this.size,
    required this.grey,
    required this.blue,
  });

  final DeliveryState state;

  /// One tick's size, at the user's text size.
  final double size;
  final Color grey;
  final Color blue;

  @override
  Widget build(BuildContext context) {
    final duration = AppMotion.of(context, AppMotion.base);
    // How far the second tick sits from the first.
    final offset = size / 3;
    final two = state == DeliveryState.delivered || state == DeliveryState.read;
    return Semantics(
      // The state never rests on colour alone.
      label: switch (state) {
        DeliveryState.read => 'Read',
        DeliveryState.delivered => 'Delivered',
        _ => 'Sent',
      },
      child: ExcludeSemantics(
        child: TweenAnimationBuilder<double>(
          tween: Tween(end: two ? 1 : 0),
          duration: duration,
          curve: AppMotion.easing,
          builder: (context, second, _) => TweenAnimationBuilder<Color?>(
            tween: ColorTween(end: state == DeliveryState.read ? blue : grey),
            duration: duration,
            builder: (context, color, _) => SizedBox(
              width: size + offset * second,
              height: size,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned(
                    left: 0,
                    child: Icon(Icons.check, size: size, color: color),
                  ),
                  if (second > 0)
                    Positioned(
                      left: offset * second,
                      child: Opacity(
                        opacity: second.clamp(0, 1),
                        child: Icon(Icons.check, size: size, color: color),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
