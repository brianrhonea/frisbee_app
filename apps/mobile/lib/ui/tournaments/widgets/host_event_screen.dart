import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:go_router/go_router.dart';

import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team.dart';
import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/avatar.dart';
import '../../core/ui/layout.dart';
import '../../core/ui/scoreboard.dart';
import '../../core/ui/status_pill.dart';
import '../../core/ui/status_views.dart';
import '../view_models/host_event_viewmodel.dart';

/// Host an event (Option A, as the website's HostEvent): what to host (a
/// tournament, league or hat tournament, as three equal cards), who hosts
/// it (one "Host as" row that opens a picker over the teams, schools,
/// clubs, communities and official organizers the user can manage events
/// on), then Continue to the form. Someone who runs none yet is shown how
/// to start one.
class HostEventScreen extends StatelessWidget {
  const HostEventScreen({super.key, required this.viewModel});

  final HostEventViewModel viewModel;

  /// Width from which the three cards sit side by side (the website's 720).
  static const wideFrom = 720.0;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final host = viewModel.host;
        final ready = viewModel.loaded && viewModel.error == null;
        return Scaffold(
          appBar: AppBar(title: const Text('Host an event')),
          body: !viewModel.loaded
              ? const LoadingState()
              : viewModel.error != null
              ? ErrorState(error: viewModel.error)
              : ConstrainedContent(
                  child: ListView(
                    padding: const EdgeInsets.all(AppSpace.lg),
                    children: [
                      const SectionHeader('What are you hosting?'),
                      _TypePicker(
                        selected: viewModel.type,
                        onSelect: viewModel.setType,
                      ),
                      const SizedBox(height: AppSpace.xl),
                      if (host == null)
                        const _NoHost()
                      else ...[
                        const SectionHeader('Host as'),
                        _HostRow(
                          host: host,
                          onChange: () => _pickHost(context),
                        ),
                        const SizedBox(height: AppSpace.sm),
                        Text(
                          'You can host as any team, school, club or '
                          'community where you manage events.',
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.of(context).muted,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
          bottomNavigationBar: ready && host != null
              ? _ContinueBar(
                  onPressed: () => context.push(
                    Routes.newTournament(host.id, type: viewModel.type.name),
                  ),
                )
              : null,
        );
      },
    );
  }

  Future<void> _pickHost(BuildContext context) async {
    final picked = await showModalBottomSheet<Team>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      constraints: const BoxConstraints(maxWidth: 480),
      builder: (_) => _HostSheet(
        sections: viewModel.sections,
        selectedId: viewModel.host?.id,
      ),
    );
    if (picked != null) viewModel.pickHost(picked);
  }

  /// What each kind of event is, under its name (the website's words).
  static String typeBlurb(HostedType t) => switch (t) {
    HostedType.league =>
      'A weekly season with standings and optional playoffs.',
    HostedType.tournament =>
      'One or two days. Teams apply, you seed pools and brackets.',
    HostedType.hat => 'Players sign up alone and you draft balanced teams.',
  };
}

/// The radio dot: a ring, filled when [on].
class _RadioDot extends StatelessWidget {
  const _RadioDot({required this.on});

  final bool on;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      width: 22,
      height: 22,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: c.card,
        border: Border.all(color: on ? c.accent : c.border, width: 2),
      ),
      child: on
          ? Container(
              width: 10,
              height: 10,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: c.accent,
              ),
            )
          : null,
    );
  }
}

/// The kinds of event, as cards to pick from: icon, name, one line on what
/// it is and a radio. Phone: full-width horizontal cards of one height.
/// Tablet: three equal cards side by side.
class _TypePicker extends StatelessWidget {
  const _TypePicker({required this.selected, required this.onSelect});

  final HostedType selected;
  final ValueChanged<HostedType> onSelect;

  static const types = [
    HostedType.tournament,
    HostedType.league,
    HostedType.hat,
  ];

  static IconData iconOf(HostedType t) => switch (t) {
    HostedType.tournament => Icons.emoji_events_outlined,
    HostedType.league => Icons.calendar_month_outlined,
    HostedType.hat => Icons.shuffle,
  };

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final wide = MediaQuery.sizeOf(context).width >= HostEventScreen.wideFrom;
    Widget card(HostedType t) {
      final on = t == selected;
      final icon = Container(
        key: ValueKey('host-type-icon-${t.name}'),
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          color: on ? c.card : c.field,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Icon(iconOf(t), size: 22, color: on ? c.accentInk : c.ink2),
      );
      final name = Text(
        t.label,
        style: TextStyle(
          fontSize: 16.5,
          fontWeight: FontWeight.w800,
          color: on ? c.accentInk : c.ink,
        ),
      );
      final blurb = Text(
        HostEventScreen.typeBlurb(t),
        style: TextStyle(fontSize: 13, height: 1.4, color: c.ink2),
      );
      return Semantics(
        inMutuallyExclusiveGroup: true,
        checked: on,
        label: '${t.label}. ${HostEventScreen.typeBlurb(t)}',
        excludeSemantics: true,
        onTap: () => onSelect(t),
        child: Material(
          key: ValueKey('host-type-${t.name}'),
          color: on ? c.accentSoft : c.card,
          shape: RoundedSuperellipseBorder(
            borderRadius: BorderRadius.circular(cardRadius),
            side: BorderSide(
              color: on ? c.accent : c.border,
              width: on ? 2 : 1,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => onSelect(t),
            child: wide
                ? Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            icon,
                            const Spacer(),
                            _RadioDot(on: on),
                          ],
                        ),
                        const SizedBox(height: 12),
                        name,
                        const SizedBox(height: 4),
                        blurb,
                      ],
                    ),
                  )
                : ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 84),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        children: [
                          icon,
                          const SizedBox(width: AppSpace.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                name,
                                const SizedBox(height: 2),
                                blurb,
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpace.md),
                          _RadioDot(on: on),
                        ],
                      ),
                    ),
                  ),
          ),
        ),
      );
    }

    return Semantics(
      container: true,
      label: 'What are you hosting?',
      child: wide
          ? IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final (i, t) in types.indexed) ...[
                    if (i > 0) const SizedBox(width: AppSpace.md),
                    Expanded(child: card(t)),
                  ],
                ],
              ),
            )
          : _EqualHeightColumn(
              spacing: AppSpace.md,
              children: [for (final t in types) card(t)],
            ),
    );
  }
}

/// A column whose children are all as tall as the tallest (the website's
/// equal-height grid rows), at the full width given.
class _EqualHeightColumn extends MultiChildRenderObjectWidget {
  const _EqualHeightColumn({required this.spacing, required super.children});

  final double spacing;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderEqualHeightColumn(spacing);

  @override
  void updateRenderObject(
    BuildContext context,
    _RenderEqualHeightColumn renderObject,
  ) => renderObject.spacing = spacing;
}

class _EqualParentData extends ContainerBoxParentData<RenderBox> {}

class _RenderEqualHeightColumn extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _EqualParentData>,
        RenderBoxContainerDefaultsMixin<RenderBox, _EqualParentData> {
  _RenderEqualHeightColumn(this._spacing);

  double _spacing;
  double get spacing => _spacing;
  set spacing(double v) {
    if (v == _spacing) return;
    _spacing = v;
    markNeedsLayout();
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _EqualParentData) {
      child.parentData = _EqualParentData();
    }
  }

  double _tallest(double width, ChildLayouter layout) {
    var tallest = 0.0;
    RenderBox? child = firstChild;
    while (child != null) {
      final h = layout(child, BoxConstraints.tightFor(width: width)).height;
      if (h > tallest) tallest = h;
      child = childAfter(child);
    }
    return tallest;
  }

  double _width(BoxConstraints c) =>
      c.hasBoundedWidth ? c.maxWidth : c.minWidth;

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final tallest = _tallest(
      _width(constraints),
      ChildLayoutHelper.dryLayoutChild,
    );
    final n = childCount;
    return constraints.constrain(
      Size(_width(constraints), n == 0 ? 0 : tallest * n + spacing * (n - 1)),
    );
  }

  @override
  void performLayout() {
    final width = _width(constraints);
    final tallest = _tallest(width, ChildLayoutHelper.layoutChild);
    var y = 0.0;
    RenderBox? child = firstChild;
    while (child != null) {
      child.layout(BoxConstraints.tight(Size(width, tallest)));
      (child.parentData! as _EqualParentData).offset = Offset(0, y);
      y += tallest + spacing;
      child = childAfter(child);
    }
    size = constraints.constrain(
      Size(width, childCount == 0 ? 0 : y - spacing),
    );
  }

  @override
  void paint(PaintingContext context, Offset offset) =>
      defaultPaint(context, offset);

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      defaultHitTestChildren(result, position: position);
}

/// The mark of a host: its initials in a rounded square.
class _HostMark extends StatelessWidget {
  const _HostMark({required this.host});

  final Team host;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final soft = host.official || host.kind != TeamKind.team;
    return Container(
      width: 38,
      height: 38,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: soft ? c.accentSoft : c.team,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        initialsOfName(host.name),
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w800,
          color: soft ? c.accentInk : c.card,
        ),
      ),
    );
  }
}

/// A host's name over its subtitle (ellipsised to one line each).
class _HostText extends StatelessWidget {
  const _HostText({required this.host});

  final Team host;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          host.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: c.ink,
          ),
        ),
        Text(
          HostEventViewModel.subtitleOf(host),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 12.5, color: c.muted),
        ),
      ],
    );
  }
}

/// The chosen host on one row, with Change.
class _HostRow extends StatelessWidget {
  const _HostRow({required this.host, required this.onChange});

  final Team host;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      label:
          '${host.name}, ${HostEventViewModel.subtitleOf(host)}. Change host',
      excludeSemantics: true,
      onTap: onChange,
      child: Material(
        color: c.card,
        shape: RoundedSuperellipseBorder(
          borderRadius: BorderRadius.circular(cardRadius),
          side: BorderSide(color: c.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const Key('host-as-row'),
          onTap: onChange,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 64),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(
                children: [
                  _HostMark(host: host),
                  const SizedBox(width: AppSpace.md),
                  Expanded(child: _HostText(host: host)),
                  const SizedBox(width: AppSpace.md),
                  Text(
                    'Change',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: c.accentInk,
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

/// Continue: full width, pinned at the bottom above the safe area.
class _ContinueBar extends StatelessWidget {
  const _ContinueBar({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        border: Border(top: BorderSide(color: c.border)),
      ),
      child: SafeArea(
        top: false,
        child: Align(
          heightFactor: 1,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: Padding(
              padding: const EdgeInsets.all(AppSpace.lg),
              child: SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton(
                  key: const Key('host-continue'),
                  onPressed: onPressed,
                  child: const Text('Continue'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The "Host as" bottom sheet: the hosts as a radio list, official ones
/// first in a box headed HYLITE STAFF, then Teams, Schools and clubs and
/// Communities. Picking one closes it with that host.
class _HostSheet extends StatelessWidget {
  const _HostSheet({required this.sections, required this.selectedId});

  final List<HostSection> sections;
  final String? selectedId;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    Widget row(Team t) => _PickRow(
      host: t,
      selected: t.id == selectedId,
      onTap: () => Navigator.of(context).pop(t),
    );
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpace.lg,
          AppSpace.sm,
          AppSpace.lg,
          AppSpace.lg,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      'Host as',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: c.ink,
                      ),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            for (final s in sections) ...[
              const SizedBox(height: AppSpace.lg),
              if (s.kind == HostSectionKind.official)
                Container(
                  key: const Key('host-staff'),
                  padding: const EdgeInsets.all(AppSpace.md),
                  decoration: BoxDecoration(
                    color: c.accentSoft,
                    borderRadius: BorderRadius.circular(cardRadius),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  s.kind.title,
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 0.8,
                                    color: c.accentInk,
                                  ),
                                ),
                                Text(
                                  'Official event · verified badge',
                                  style: TextStyle(fontSize: 13, color: c.ink2),
                                ),
                              ],
                            ),
                          ),
                          const StatusPill(
                            'Verified',
                            tone: PillTone.accent,
                            icon: Icons.check,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpace.xs),
                      for (final t in s.teams) row(t),
                    ],
                  ),
                )
              else ...[
                Semantics(
                  header: true,
                  child: Text(
                    s.kind.title,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: c.muted,
                    ),
                  ),
                ),
                const SizedBox(height: AppSpace.xs),
                for (final t in s.teams) row(t),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _PickRow extends StatelessWidget {
  const _PickRow({
    required this.host,
    required this.selected,
    required this.onTap,
  });

  final Team host;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      label: '${host.name}, ${HostEventViewModel.subtitleOf(host)}',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        key: ValueKey('host-pick-${host.id}'),
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.control),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              children: [
                _HostMark(host: host),
                const SizedBox(width: AppSpace.md),
                Expanded(child: _HostText(host: host)),
                const SizedBox(width: AppSpace.md),
                _RadioDot(on: selected),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The user runs nothing they can host from yet.
class _NoHost extends StatelessWidget {
  const _NoHost();

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return SectionCard(
      title: 'Host as',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            "You don't run a team, school or club, or group yet. Start one to "
            "host from, for example your league's name. Joining one isn't "
            'enough: its owner can give you the Manage events permission.',
            style: TextStyle(color: c.ink, fontSize: 13.5),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: () => context.go(Routes.createCommunity),
            icon: const Icon(Icons.apartment_outlined),
            label: const Text('Start a school or club'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () => context.go(Routes.createGroup),
            icon: const Icon(Icons.diversity_3_outlined),
            label: const Text('Start a pickup community'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () => context.go(Routes.createTeam),
            icon: const Icon(Icons.groups_outlined),
            label: const Text('Start a team'),
          ),
        ],
      ),
    );
  }
}
