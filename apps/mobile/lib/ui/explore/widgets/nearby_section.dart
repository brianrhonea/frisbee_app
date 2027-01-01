import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/skeleton.dart';
import '../../core/ui/status_views.dart';
import '../view_models/nearby_viewmodel.dart';
import 'choose_location_sheet.dart';
import 'nearby_cards.dart';

/// "Near you", under Discover's search: the place, and rows of communities
/// to join, teams and athletes to follow. Tells the view model each time
/// Discover shows again.
class NearbySection extends StatefulWidget {
  const NearbySection({super.key, required this.viewModel});

  final NearbyViewModel viewModel;

  /// Most cards in a row; "See all" lists the rest.
  static const rowLimit = 20;

  @override
  State<NearbySection> createState() => _NearbySectionState();
}

class _NearbySectionState extends State<NearbySection> {
  NearbyViewModel get vm => widget.viewModel;

  AppLifecycleListener? _lifecycle;

  /// Discover's tab is the one showing.
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    // Back from the system settings or the permission prompt.
    _lifecycle = AppLifecycleListener(
      onResume: () {
        if (_visible) unawaited(vm.opened());
      },
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final visible = TickerMode.valuesOf(context).enabled;
    if (visible && !_visible) {
      scheduleMicrotask(() {
        if (mounted) unawaited(vm.opened());
      });
    }
    _visible = visible;
  }

  @override
  void dispose() {
    _lifecycle?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: vm,
    builder: (context, _) {
      if (vm.status == NearbyStatus.hidden) return const SizedBox.shrink();
      final c = AppColors.of(context);
      return Padding(
        padding: const EdgeInsets.only(top: AppSpace.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Near you',
                style: AppText.section.copyWith(color: c.ink),
              ),
            ),
            const SizedBox(height: AppSpace.md),
            if (vm.place != null && vm.status != NearbyStatus.firstVisit) ...[
              _LocationBar(viewModel: vm),
              const SizedBox(height: AppSpace.md),
            ],
            ..._body(context),
            const SizedBox(height: AppSpace.sm),
          ],
        ),
      );
    },
  );

  List<Widget> _body(BuildContext context) {
    final page = vm.page;
    return switch (vm.status) {
      NearbyStatus.hidden => const [],
      NearbyStatus.loading => [
        _Loading(
          vm.place == null ? 'Finding your location…' : 'Looking nearby…',
        ),
      ],
      NearbyStatus.firstVisit => [_FirstVisit(viewModel: vm)],
      NearbyStatus.offline => [
        ErrorState(
          title: "You're offline",
          error: _unreachable,
          onRetry: vm.retry,
        ),
      ],
      NearbyStatus.error when vm.accountIncomplete => [
        ErrorState(
          error: nearbyProblem(vm.error, "Couldn't load what's near you."),
          onRetry: vm.finishAccount,
          retryLabel: 'Finish setting up',
        ),
      ],
      NearbyStatus.error => [
        ErrorState(
          error: nearbyProblem(vm.error, "Couldn't load what's near you."),
          onRetry: vm.retry,
        ),
      ],
      NearbyStatus.ready when page == null => const [],
      NearbyStatus.ready when page!.nothingFound => [
        if (vm.offline) const _OfflineLine(),
        _NothingFound(viewModel: vm),
        if (page.farther.isNotEmpty) _row(NearbyKind.farther),
        if (page.athletes.isNotEmpty) _row(NearbyKind.athletes),
      ],
      NearbyStatus.ready => [
        if (vm.offline) const _OfflineLine(),
        for (final kind in const [
          NearbyKind.communities,
          NearbyKind.teams,
          NearbyKind.athletes,
        ])
          if (kind.count(page!) > 0) _row(kind),
      ],
    };
  }

  Widget _row(NearbyKind kind) =>
      _NearbyRow(key: ValueKey(kind), viewModel: vm, kind: kind);
}

/// What is being waited for, over placeholder rows.
class _Loading extends StatelessWidget {
  const _Loading(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Semantics(
        liveRegion: true,
        child: Text(
          label,
          style: AppText.secondary.copyWith(color: AppColors.of(context).muted),
        ),
      ),
      const SizedBox(height: AppSpace.sm),
      // The line above says it.
      const ExcludeSemantics(
        child: SkeletonList(count: 3, padding: EdgeInsets.zero),
      ),
    ],
  );
}

/// No connection (the website's words).
const _unreachable =
    "Couldn't reach Hylite. Check your connection and try again.";

/// Over results that couldn't be read again.
class _OfflineLine extends StatelessWidget {
  const _OfflineLine();

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpace.sm),
    child: Semantics(
      liveRegion: true,
      child: Text(
        _unreachable,
        style: AppText.secondary.copyWith(color: AppColors.of(context).muted),
      ),
    ),
  );
}

/// A row's name, and "See all" when there are more than fit. As tall with
/// the button as without, so rows are evenly spaced.
class _RowHeader extends StatelessWidget {
  const _RowHeader(this.title, {this.onSeeAll});

  final String title;
  final VoidCallback? onSeeAll;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 48),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              header: true,
              child: Text(
                title,
                style: AppText.bodyStrong.copyWith(
                  fontWeight: FontWeight.w800,
                  letterSpacing: -0.2,
                  color: c.ink,
                ),
              ),
            ),
          ),
          if (onSeeAll != null)
            Semantics(
              button: true,
              label: 'See all: $title',
              onTap: onSeeAll,
              excludeSemantics: true,
              child: TextButton(
                onPressed: onSeeAll,
                style: TextButton.styleFrom(
                  foregroundColor: c.accent,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  minimumSize: const Size(48, 48),
                  textStyle: AppText.label.copyWith(fontSize: 13),
                ),
                child: const Text('See all'),
              ),
            ),
        ],
      ),
    );
  }
}

/// One kind's cards, swiped sideways, with "See all" when they don't fit.
class _NearbyRow extends StatelessWidget {
  const _NearbyRow({super.key, required this.viewModel, required this.kind});

  final NearbyViewModel viewModel;
  final NearbyKind kind;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      const gap = AppSpace.md;
      final width = kind.cardWidth(context, constraints.maxWidth);
      final count = kind.count(viewModel.page!);
      final overflows = count * (width + gap) - gap > constraints.maxWidth;
      return Padding(
        padding: const EdgeInsets.only(top: AppSpace.sm),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _RowHeader(
              kind.title,
              onSeeAll: overflows
                  ? () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) =>
                            NearbyListScreen(viewModel: viewModel, kind: kind),
                      ),
                    )
                  : null,
            ),
            // Every card is built, so screen readers reach all of them.
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: NearbyCardLine(
                cards: kind.cards(viewModel, limit: NearbySection.rowLimit),
                width: width,
                gap: gap,
              ),
            ),
          ],
        ),
      );
    },
  );
}

/// The pin, the city, "Within 25 miles" and "Change".
class _LocationBar extends StatelessWidget {
  const _LocationBar({required this.viewModel});

  final NearbyViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(
        AppSpace.lg,
        AppSpace.sm,
        AppSpace.sm,
        AppSpace.sm,
      ),
      decoration: BoxDecoration(
        color: c.field,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: c.border2, width: 2),
      ),
      child: Row(
        children: [
          Icon(Icons.place_outlined, color: c.accent),
          const SizedBox(width: AppSpace.md),
          Expanded(
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    viewModel.place!.label,
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                  Text(
                    'Within ${viewModel.miles} miles',
                    style: AppText.caption.copyWith(color: c.muted),
                  ),
                ],
              ),
            ),
          ),
          Semantics(
            button: true,
            label: 'Change location',
            onTap: () => showChooseLocation(context, viewModel),
            excludeSemantics: true,
            child: TextButton(
              style: TextButton.styleFrom(
                foregroundColor: c.accent,
                minimumSize: const Size(48, 48),
              ),
              onPressed: () => showChooseLocation(context, viewModel),
              child: const Text('Change'),
            ),
          ),
        ],
      ),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({
    required this.title,
    required this.text,
    required this.actions,
  });

  final String title;
  final String text;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      padding: const EdgeInsets.all(AppSpace.lg),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: c.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: AppText.bodyStrong.copyWith(color: c.ink)),
          const SizedBox(height: AppSpace.xs),
          Text(text, style: AppText.secondary.copyWith(color: c.ink2)),
          const SizedBox(height: AppSpace.md),
          ...actions,
        ],
      ),
    );
  }
}

/// No place yet.
class _FirstVisit extends StatelessWidget {
  const _FirstVisit({required this.viewModel});

  final NearbyViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return _Panel(
      title: 'Find ultimate near you',
      text: 'Pick a place to see communities, teams and athletes around it.',
      actions: [
        // Looks like the field it opens.
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
            alignment: AlignmentDirectional.centerStart,
            backgroundColor: c.field,
            foregroundColor: c.muted,
          ),
          onPressed: () =>
              showChooseLocation(context, viewModel, focusSearch: true),
          icon: const Icon(Icons.place_outlined, size: 18),
          label: const Text('City or ZIP code'),
        ),
        const SizedBox(height: AppSpace.md),
        UseCurrentLocation(viewModel: viewModel, miles: () => viewModel.miles),
        const SizedBox(height: AppSpace.md),
        Text(
          locationPrivacyNote,
          style: AppText.caption.copyWith(color: c.muted),
        ),
      ],
    );
  }
}

class _NothingFound extends StatelessWidget {
  const _NothingFound({required this.viewModel});

  final NearbyViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final miles = viewModel.page!.miles;
    const size = Size.fromHeight(48);
    return _Panel(
      title: 'Nothing within $miles miles yet',
      text:
          'Look a little farther, or start something for players in '
          '${viewModel.page!.place.city}.',
      actions: [
        if (miles < 100) ...[
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: size),
            onPressed: () => viewModel.setMiles(100),
            child: const Text(
              'Search within 100 miles',
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: AppSpace.sm),
        ],
        OutlinedButton(
          style: OutlinedButton.styleFrom(minimumSize: size),
          onPressed: () => context.go(Routes.createGroup),
          child: const Text(
            'Start a pickup community',
            textAlign: TextAlign.center,
          ),
        ),
      ],
    );
  }
}
