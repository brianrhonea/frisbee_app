import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../../../domain/models/chat.dart';
import '../../../utils/result.dart';
import '../themes/theme.dart';
import 'photo_viewer.dart';
import 'skeleton.dart' show fadeInImageFrame;

/// Loads a post photo's bytes.
typedef PostPhotoLoader =
    Future<Result<Uint8List>> Function(ChatAttachment image);

/// The photos of a post (1 to 4), laid out like the website's
/// `PostPhotoGrid` (contract: docs/specifications/contracts/post-card-redesign.md):
///
/// - 1: one photo at 4:5
/// - 2: side by side, each 4:5
/// - 3: a large photo on the left spanning two rows, two stacked on the
///   right; 1:1 overall
/// - 4: 2x2 squares
///
/// 4 dp gaps and [AppRadius.postPhoto] corners. A photo that is loading
/// shows a placeholder block at its final size (nothing jumps); one that
/// fails shows "Tap to retry". Each tile is a button reading "Photo n of N
/// from {author}'s post"; a tap calls [onOpen] with its index, or by default
/// opens the swipeable gallery at that photo.
///
/// Bytes are loaded once per photo path while this widget lives and decoded
/// at tile size, so a long feed of photo posts stays light.
class PostPhotoGrid extends StatefulWidget {
  const PostPhotoGrid({
    super.key,
    required this.images,
    required this.author,
    required this.loadImage,
    this.onOpen,
    this.heroOverlay,
    this.heroFooter,
  });

  /// 1 to 4 photos; more are not shown.
  final List<ChatAttachment> images;

  /// Whose post, for the screen-reader label.
  final String author;
  final PostPhotoLoader loadImage;

  /// Replaces opening the gallery.
  final ValueChanged<int>? onOpen;

  /// Team posts: makes the first photo a full-width 4:5 hero with this
  /// drawn over it (it ignores taps, so the photo still opens the gallery),
  /// and lays the other photos out below it. Its semantics come before the
  /// photo's.
  final Widget? heroOverlay;

  /// With [heroOverlay]: drawn between the hero and the other photos (a team
  /// post's text, as on the website: hero, text, then the rest).
  final Widget? heroFooter;

  /// Gap between tiles.
  static const gap = 4.0;

  /// Photos shown.
  static const maxPhotos = 4;

  /// Width / height of a single photo (and each photo of a pair).
  static const photoRatio = 4 / 5;

  @override
  State<PostPhotoGrid> createState() => _PostPhotoGridState();
}

class _PostPhotoGridState extends State<PostPhotoGrid> {
  final _loads = <String, Future<Result<Uint8List>>>{};

  Future<Result<Uint8List>> _bytes(ChatAttachment image) =>
      _loads.putIfAbsent(image.path, () => widget.loadImage(image));

  void _retry(ChatAttachment image) {
    final load = widget.loadImage(image);
    setState(() {
      _loads[image.path] = load;
    });
  }

  List<ChatAttachment> get _shown =>
      widget.images.take(PostPhotoGrid.maxPhotos).toList();

  String _label(int i) =>
      'Photo ${i + 1} of ${_shown.length} from ${widget.author}\'s post';

  void _open(int i) {
    if (widget.onOpen case final open?) return open(i);
    final shown = _shown;
    showPhotoGallery(
      context,
      initialIndex: i,
      photos: [
        for (var n = 0; n < shown.length; n++)
          GalleryPhoto.loader(
            label: _label(n),
            load: () async => switch (await _bytes(shown[n])) {
              Ok(:final value) => value,
              _ => null,
            },
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final shown = _shown;
    if (shown.isEmpty) return const SizedBox.shrink();
    const gap = PostPhotoGrid.gap;
    final overlay = widget.heroOverlay;
    return LayoutBuilder(
      builder: (context, box) {
        final w = box.maxWidth.isFinite
            ? box.maxWidth
            : MediaQuery.sizeOf(context).width;
        final half = (w - gap) / 2;
        Widget tile(int i, double width, double height) => _PhotoTile(
          key: ValueKey(shown[i].path),
          image: shown[i],
          label: _label(i),
          width: width,
          height: height,
          future: _bytes(shown[i]),
          onTap: () => _open(i),
          onRetry: () => _retry(shown[i]),
          sortKey: i == 0 && overlay != null ? const OrdinalSortKey(1) : null,
        );
        // [at] are indexes into [shown], laid out as 1 to 4 photos.
        Widget layout(List<int> at) => switch (at.length) {
          1 => tile(at[0], w, w / PostPhotoGrid.photoRatio),
          2 => Row(
            children: [
              tile(at[0], half, half / PostPhotoGrid.photoRatio),
              const SizedBox(width: gap),
              tile(at[1], half, half / PostPhotoGrid.photoRatio),
            ],
          ),
          3 => Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              tile(at[0], half, w),
              const SizedBox(width: gap),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  tile(at[1], half, half),
                  const SizedBox(height: gap),
                  tile(at[2], half, half),
                ],
              ),
            ],
          ),
          _ => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  tile(at[0], half, half),
                  const SizedBox(width: gap),
                  tile(at[1], half, half),
                ],
              ),
              const SizedBox(height: gap),
              Row(
                children: [
                  tile(at[2], half, half),
                  const SizedBox(width: gap),
                  tile(at[3], half, half),
                ],
              ),
            ],
          ),
        };
        if (overlay == null) {
          return layout([for (var i = 0; i < shown.length; i++) i]);
        }
        final hero = w / PostPhotoGrid.photoRatio;
        return Column(
          mainAxisSize: MainAxisSize.min,
          // The text under the hero reads from the left (as on the website).
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              width: w,
              height: hero,
              child: Stack(
                children: [
                  tile(0, w, hero),
                  Positioned.fill(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.postPhoto),
                      child: IgnorePointer(
                        child: Semantics(
                          sortKey: const OrdinalSortKey(0),
                          child: overlay,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            ?widget.heroFooter,
            if (shown.length > 1) ...[
              const SizedBox(height: gap),
              layout([for (var i = 1; i < shown.length; i++) i]),
            ],
          ],
        );
      },
    );
  }
}

class _PhotoTile extends StatelessWidget {
  const _PhotoTile({
    super.key,
    required this.image,
    required this.label,
    required this.width,
    required this.height,
    required this.future,
    required this.onTap,
    required this.onRetry,
    this.sortKey,
  });

  final ChatAttachment image;
  final String label;
  final double width;
  final double height;
  final Future<Result<Uint8List>> future;
  final VoidCallback onTap;
  final VoidCallback onRetry;

  /// Puts the tile after a hero overlay in reading order.
  final SemanticsSortKey? sortKey;

  @override
  Widget build(BuildContext context) {
    final tokens = PostCardTokens.of(context);
    final c = AppColors.of(context);
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final box = SizedBox(
      width: width,
      height: height,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.postPhoto),
        child: ColoredBox(
          color: tokens.photoPlaceholder,
          child: FutureBuilder<Result<Uint8List>>(
            future: future,
            builder: (context, snap) {
              final result = snap.data;
              if (result == null) {
                // Loading: the placeholder block, at its final size.
                return Semantics(label: label, image: true);
              }
              if (result is Error<Uint8List>) {
                return Semantics(
                  button: true,
                  label: '$label. Couldn\'t load. Tap to retry',
                  excludeSemantics: true,
                  onTap: onRetry,
                  child: InkWell(
                    onTap: onRetry,
                    child: Center(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Padding(
                          padding: const EdgeInsets.all(AppSpace.sm),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.broken_image_outlined, color: c.ink2),
                              const SizedBox(height: AppSpace.xs),
                              Text(
                                'Tap to retry',
                                style: AppText.secondary.copyWith(
                                  color: c.ink2,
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
              final bytes = (result as Ok<Uint8List>).value;
              return Semantics(
                button: true,
                label: label,
                excludeSemantics: true,
                onTap: onTap,
                child: InkWell(
                  onTap: onTap,
                  child: Image.memory(
                    bytes,
                    fit: BoxFit.cover,
                    width: width,
                    height: height,
                    cacheWidth: (width * dpr).round(),
                    gaplessPlayback: true,
                    excludeFromSemantics: true,
                    frameBuilder: fadeInImageFrame,
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
    return sortKey == null ? box : Semantics(sortKey: sortKey, child: box);
  }
}
