import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:intl/intl.dart';

import '../../core/themes/theme.dart';
import '../view_models/message_thread_viewmodel.dart';

/// How opaque the grey of the time and ticks is inside the user's own
/// (accent) bubble.
const onAccentMetaAlpha = 0.8;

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
    final mark = switch (state) {
      null || DeliveryState.failed => null,
      // Waiting says so in words under the message.
      DeliveryState.waiting => Icon(Icons.schedule, size: 14, color: grey),
      DeliveryState.sending => Semantics(
        label: 'Sending',
        child: Icon(Icons.schedule, size: 14, color: grey),
      ),
      _ => _Ticks(state: state, grey: grey, blue: blue),
    };
    // At large text sizes the ticks may drop under the time.
    return Wrap(
      spacing: 3,
      alignment: WrapAlignment.end,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (time case final time?)
          Text(
            DateFormat.jm().format(time),
            style: AppText.caption.copyWith(color: grey),
          ),
        ?mark,
      ],
    );
  }
}

/// One tick or two; the second slides in and both fade to blue.
class _Ticks extends StatelessWidget {
  const _Ticks({required this.state, required this.grey, required this.blue});

  final DeliveryState state;
  final Color grey;
  final Color blue;

  static const _size = 14.0;
  static const _offset = 5.0;

  @override
  Widget build(BuildContext context) {
    final duration = AppMotion.of(context, AppMotion.base);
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
              width: _size + _offset * second,
              height: _size,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned(
                    left: 0,
                    child: Icon(Icons.check, size: _size, color: color),
                  ),
                  if (second > 0)
                    Positioned(
                      left: _offset * second,
                      child: Opacity(
                        opacity: second.clamp(0, 1),
                        child: Icon(Icons.check, size: _size, color: color),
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

/// [text] with [meta] at its bottom right: on the last line when there's
/// room beside it, else on a line of its own.
class TextWithMeta extends MultiChildRenderObjectWidget {
  TextWithMeta({super.key, required Widget text, required Widget meta})
    : super(children: [text, meta]);

  @override
  RenderObject createRenderObject(BuildContext context) => RenderTextWithMeta();
}

class _MetaParentData extends ContainerBoxParentData<RenderBox> {}

class RenderTextWithMeta extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _MetaParentData>,
        RenderBoxContainerDefaultsMixin<RenderBox, _MetaParentData> {
  static const gap = 8.0;

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _MetaParentData) {
      child.parentData = _MetaParentData();
    }
  }

  static RenderParagraph? _paragraph(RenderObject object) {
    if (object is RenderParagraph) return object;
    RenderParagraph? found;
    object.visitChildren((child) => found ??= _paragraph(child));
    return found;
  }

  /// Where the last line of [text] ends; null if it can't be told.
  static double? _lastLineEnd(RenderBox text) {
    final paragraph = _paragraph(text);
    // Only where the paragraph is the whole of [text], so its boxes are in
    // the same coordinates.
    if (paragraph == null || paragraph.size != text.size) return null;
    final boxes = paragraph.getBoxesForSelection(
      TextSelection(
        baseOffset: 0,
        extentOffset: paragraph.text.toPlainText().length,
      ),
    );
    if (boxes.isEmpty) return null;
    final bottom = boxes.map((b) => b.bottom).reduce(math.max);
    // Emoji and bold runs don't all end at quite the same height.
    return boxes
        .where((b) => b.bottom > bottom - 6)
        .map((b) => b.right)
        .reduce(math.max);
  }

  @override
  void performLayout() {
    final text = firstChild!;
    final meta = lastChild!;
    final loose = constraints.loosen();
    meta.layout(loose, parentUsesSize: true);
    text.layout(loose, parentUsesSize: true);
    final end = _lastLineEnd(text);
    final beside =
        end != null && end + gap + meta.size.width <= constraints.maxWidth;
    size = constraints.constrain(
      beside
          ? Size(
              math.max(text.size.width, end + gap + meta.size.width),
              math.max(text.size.height, meta.size.height),
            )
          : Size(
              math.max(text.size.width, meta.size.width),
              text.size.height + meta.size.height,
            ),
    );
    (meta.parentData! as _MetaParentData).offset = Offset(
      size.width - meta.size.width,
      size.height - meta.size.height,
    );
  }

  @override
  double computeMinIntrinsicWidth(double height) => math.max(
    firstChild!.getMinIntrinsicWidth(height),
    lastChild!.getMinIntrinsicWidth(height),
  );

  @override
  double computeMaxIntrinsicWidth(double height) =>
      firstChild!.getMaxIntrinsicWidth(height) +
      gap +
      lastChild!.getMaxIntrinsicWidth(height);

  @override
  double computeMinIntrinsicHeight(double width) =>
      firstChild!.getMinIntrinsicHeight(width) +
      lastChild!.getMinIntrinsicHeight(width);

  @override
  double computeMaxIntrinsicHeight(double width) =>
      computeMinIntrinsicHeight(width);

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final loose = constraints.loosen();
    final text = firstChild!.getDryLayout(loose);
    final meta = lastChild!.getDryLayout(loose);
    return constraints.constrain(
      Size(math.max(text.width, meta.width), text.height + meta.height),
    );
  }

  @override
  void paint(PaintingContext context, Offset offset) =>
      defaultPaint(context, offset);

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      defaultHitTestChildren(result, position: position);
}
