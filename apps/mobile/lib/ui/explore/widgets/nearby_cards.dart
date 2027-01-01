import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../domain/models/nearby.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/cover_strip.dart';
import '../../core/ui/layout.dart' show PersonAvatar, TeamBadge;
import '../../workouts/widgets/exercise_list.dart' show announce;
import '../view_models/nearby_viewmodel.dart';

/// The three kinds of card in "Near you".
enum NearbyKind {
  communities('Communities to join'),
  teams('Teams to follow'),
  athletes('Athletes to follow'),

  /// Communities beyond the distance, when nothing is within it.
  farther('Farther away');

  const NearbyKind(this.title);
  final String title;

  double get baseWidth => this == athletes ? 160 : 204;

  /// A card's width: wider with larger text, never past [available] (less
  /// a sliver, so the next card still peeks).
  double cardWidth(BuildContext context, double available) {
    final scale = MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 2.0);
    return math.min(baseWidth * scale, math.max(0, available - 24));
  }

  int count(NearbyPage page) => switch (this) {
    communities => page.communities.length,
    teams => page.teams.length,
    athletes => page.athletes.length,
    farther => page.farther.length,
  };

  /// The first [limit] cards of this kind.
  List<Widget> cards(NearbyViewModel vm, {int? limit}) {
    final page = vm.page;
    if (page == null) return const [];
    List<Widget> listings(List<NearbyListing> l, {required bool follow}) => [
      for (final item in l.take(limit ?? l.length))
        NearbyListingCard(
          key: ValueKey(item.listing.id),
          viewModel: vm,
          item: item,
          follow: follow,
        ),
    ];
    return switch (this) {
      communities => listings(page.communities, follow: false),
      farther => listings(page.farther, follow: false),
      teams => listings(page.teams, follow: true),
      athletes => [
        for (final a in page.athletes.take(limit ?? page.athletes.length))
          NearbyAthleteCard(key: ValueKey(a.uid), viewModel: vm, athlete: a),
      ],
    };
  }
}

/// Large text gets more lines rather than a cut-off name.
int _lines(BuildContext context, int usual) =>
    MediaQuery.textScalerOf(context).scale(1) > 1.3 ? usual + 2 : usual;

/// The card's surface, as search results' [CoverCard].
class _CardSurface extends StatelessWidget {
  const _CardSurface({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final tokens = PostCardTokens.of(context);
    final radius = BorderRadius.circular(AppRadius.postCard);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: radius,
        border: Border.all(color: c.border),
        boxShadow: tokens.shadow,
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: Material(type: MaterialType.transparency, child: child),
      ),
    );
  }
}

class _PlaceLine extends StatelessWidget {
  const _PlaceLine(this.text, {this.center = false});

  final String text;
  final bool center;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Row(
      mainAxisAlignment: center
          ? MainAxisAlignment.center
          : MainAxisAlignment.start,
      children: [
        Icon(Icons.place_outlined, size: 14, color: c.muted),
        const SizedBox(width: AppSpace.xs),
        Flexible(
          child: Text(
            text,
            maxLines: _lines(context, 1),
            overflow: TextOverflow.ellipsis,
            style: AppText.secondary.copyWith(color: c.muted),
          ),
        ),
      ],
    );
  }
}

/// A card's Join, Ask to join or Follow button, then what it did. Read as
/// "Join: Denver Open Pickup".
class _CardButton extends StatelessWidget {
  const _CardButton({
    required this.viewModel,
    required this.id,
    required this.name,
    required this.label,
    required this.send,
    this.outlined = false,
  });

  final NearbyViewModel viewModel;
  final String id;
  final String name;
  final String label;
  final Future<Result<void>> Function() send;
  final bool outlined;

  Future<void> _press(BuildContext context) async {
    final messenger = ScaffoldMessenger.of(context);
    final result = await send();
    // The website's words: "Joined: Denver Open Pickup".
    if (result is Ok && context.mounted) {
      if (viewModel.doneFor(id) case final done?) {
        announce(context, '${done.label}: $name');
      }
    }
    if (result case Error(:final error)) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(nearbyProblem(error, "Couldn't do that. Try again.")),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final done = viewModel.doneFor(id);
    final text = done?.label ?? label;
    final VoidCallback? onPressed = done != null || viewModel.busy(id)
        ? null
        : () => _press(context);
    const size = Size.fromHeight(48);
    final child = Text(text, textAlign: TextAlign.center);
    return Semantics(
      button: true,
      enabled: onPressed != null,
      label: '$text: $name',
      onTap: onPressed,
      excludeSemantics: true,
      child: outlined || done != null
          ? OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: size,
                disabledForegroundColor: c.ink2,
              ),
              onPressed: onPressed,
              child: child,
            )
          : FilledButton(
              style: FilledButton.styleFrom(minimumSize: size),
              onPressed: onPressed,
              child: child,
            ),
    );
  }
}

/// A community to join or a team to follow: its cover, mark, name, what it
/// is and where. Opens its page.
class NearbyListingCard extends StatelessWidget {
  const NearbyListingCard({
    super.key,
    required this.viewModel,
    required this.item,
    required this.follow,
  });

  final NearbyViewModel viewModel;
  final NearbyListing item;

  /// A team to follow, not a community to join.
  final bool follow;

  static const _cover = 72.0;
  static const _mark = 40.0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final t = item.listing;
    return _CardSurface(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        // A row's cards are one height: the button sits at the foot.
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => context.push(Routes.teamOver(t.id)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Stack(
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Its height, said here: the strip's
                        // LayoutBuilder can't be asked for one.
                        SizedBox(
                          height: _cover,
                          child: CoverStrip(
                            docId: t.id,
                            coverPreset: t.coverPreset,
                            height: _cover,
                          ),
                        ),
                        const SizedBox(height: _mark / 2),
                      ],
                    ),
                    Positioned(
                      left: AppSpace.md,
                      bottom: 0,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: PostCardTokens.of(context).surface,
                          borderRadius: BorderRadius.circular(AppRadius.card),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(2),
                          child: TeamBadge(
                            size: _mark,
                            community: !follow,
                            name: follow ? t.name : null,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpace.md,
                    AppSpace.sm,
                    AppSpace.md,
                    AppSpace.md,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        t.name,
                        maxLines: _lines(context, 1),
                        overflow: TextOverflow.ellipsis,
                        style: AppText.bodyStrong.copyWith(color: c.ink),
                      ),
                      Text(
                        t.details,
                        maxLines: _lines(context, 1),
                        overflow: TextOverflow.ellipsis,
                        style: AppText.secondary.copyWith(color: c.muted),
                      ),
                      const SizedBox(height: 2),
                      _PlaceLine(item.placeLine),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpace.md,
              0,
              AppSpace.md,
              AppSpace.md,
            ),
            child: _CardButton(
              viewModel: viewModel,
              id: t.id,
              name: t.name,
              label: follow
                  ? 'Follow'
                  : t.requiresApproval
                  ? 'Ask to join'
                  : 'Join',
              outlined: !follow && t.requiresApproval,
              send: () => follow ? viewModel.followTeam(t) : viewModel.join(t),
            ),
          ),
        ],
      ),
    );
  }
}

/// An athlete to follow: photo, name and city. Opens their profile.
class NearbyAthleteCard extends StatelessWidget {
  const NearbyAthleteCard({
    super.key,
    required this.viewModel,
    required this.athlete,
  });

  final NearbyViewModel viewModel;
  final NearbyAthlete athlete;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final a = athlete;
    return _CardSurface(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        // A row's cards are one height: the button sits at the foot.
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => context.push(Routes.player(a.uid)),
            child: Padding(
              padding: const EdgeInsets.all(AppSpace.md),
              child: Column(
                children: [
                  ExcludeSemantics(
                    child: PersonAvatar(
                      name: a.name,
                      photoUrl: a.photoUrl,
                      radius: 30,
                    ),
                  ),
                  const SizedBox(height: AppSpace.sm),
                  Text(
                    a.name,
                    maxLines: _lines(context, 1),
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                  if (a.place.isNotEmpty) _PlaceLine(a.place, center: true),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpace.md,
              0,
              AppSpace.md,
              AppSpace.md,
            ),
            child: _CardButton(
              viewModel: viewModel,
              id: a.uid,
              name: a.name,
              label: 'Follow',
              send: () => viewModel.followAthlete(a),
            ),
          ),
        ],
      ),
    );
  }
}

/// Cards side by side, as tall as the tallest.
class NearbyCardLine extends StatelessWidget {
  const NearbyCardLine({
    super.key,
    required this.cards,
    required this.width,
    required this.gap,
  });

  final List<Widget> cards;
  final double width;
  final double gap;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: gap,
      children: [for (final card in cards) SizedBox(width: width, child: card)],
    ),
  );
}

/// "See all": every card of one kind, in as many columns as fit.
class NearbyListScreen extends StatelessWidget {
  const NearbyListScreen({
    super.key,
    required this.viewModel,
    required this.kind,
  });

  final NearbyViewModel viewModel;
  final NearbyKind kind;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(kind.title)),
    body: SafeArea(
      child: ListenableBuilder(
        listenable: viewModel,
        builder: (context, _) => LayoutBuilder(
          builder: (context, constraints) {
            const gap = AppSpace.md;
            final available = constraints.maxWidth - 2 * AppSpace.pageEdge;
            final fit = kind.cardWidth(context, available + 24);
            final columns = math.max(
              1,
              ((available + gap) / (fit + gap)).floor(),
            );
            final width = (available - gap * (columns - 1)) / columns;
            final cards = kind.cards(viewModel);
            return SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpace.pageEdge),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: gap,
                children: [
                  for (var i = 0; i < cards.length; i += columns)
                    NearbyCardLine(
                      cards: cards.skip(i).take(columns).toList(),
                      width: width,
                      gap: gap,
                    ),
                ],
              ),
            );
          },
        ),
      ),
    ),
  );
}
