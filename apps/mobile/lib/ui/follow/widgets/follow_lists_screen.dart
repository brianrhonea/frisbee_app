import 'package:flutter/material.dart';

import '../../../data/services/connectivity_service.dart';
import '../../../domain/models/follow_list.dart';
import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/back_or.dart';
import '../../people/widgets/following_screen.dart';
import '../view_models/follow_lists_viewmodel.dart';
import 'follow_list_view.dart';

/// A player's Followers and Following, on two tabs, over the page it was
/// opened from.
///
/// Website counterpart: the followers dialog and page (apps/web).
class FollowListsScreen extends StatelessWidget {
  const FollowListsScreen({
    super.key,
    required this.viewModel,
    this.initial = FollowListKind.followers,
    this.connectivity,
  });

  final FollowListsViewModel viewModel;

  /// The tab to open on.
  final FollowListKind initial;
  final ConnectivityService? connectivity;

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: FollowListKind.values.length,
    initialIndex: initial.index,
    child: ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) => _page(context),
    ),
  );

  Widget _page(BuildContext context) {
    final vm = viewModel;
    final c = AppColors.of(context);
    final counts = vm.counts;
    final name = vm.name;
    final firstName = name.isEmpty
        ? 'this player'
        : name.trim().split(RegExp(r'\s+')).first;
    return Scaffold(
      appBar: AppBar(
        leading: backOr(
          context,
          vm.isMe ? Routes.profile : Routes.player(vm.uid),
        ),
        backgroundColor: c.card,
        titleSpacing: 4,
        title: vm.isMe
            ? _OwnTitle(style: AppText.bodyStrong.copyWith(color: c.ink))
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                  if (vm.username case final u?)
                    Text(
                      '@$u',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption.copyWith(color: c.muted),
                    ),
                ],
              ),
        bottom: TabBar(
          indicatorSize: TabBarIndicatorSize.tab,
          labelPadding: const EdgeInsets.symmetric(horizontal: AppSpace.xs),
          labelStyle: AppText.label,
          unselectedLabelStyle: AppText.label.copyWith(
            fontWeight: FontWeight.w500,
          ),
          tabs: [
            _tab(counts?.followers, 'Followers'),
            _tab(counts?.following, 'Following'),
          ],
        ),
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: TabBarView(
              children: [
                FollowListView(
                  viewModel: vm.followers,
                  ownList: vm.isMe,
                  ownPrivate: vm.isMe && vm.isPrivate,
                  firstName: firstName,
                  connectivity: connectivity,
                ),
                if (vm.myFollowing case final mine?)
                  FollowingBody(viewModel: mine)
                else
                  FollowListView(
                    viewModel: vm.following,
                    ownList: false,
                    firstName: firstName,
                    connectivity: connectivity,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// "214 Followers", read as "Followers, 214"; shrinks to fit rather than
  /// being cut with large text.
  Widget _tab(int? count, String label) => Tab(
    height: AppSpace.xxxl,
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(
        count == null ? label : '$count $label',
        semanticsLabel: count == null ? label : '$label, $count',
      ),
    ),
  );
}

/// The member's own page is titled for the tab showing.
class _OwnTitle extends StatelessWidget {
  const _OwnTitle({required this.style});

  final TextStyle style;

  @override
  Widget build(BuildContext context) {
    final tabs = DefaultTabController.of(context);
    return ListenableBuilder(
      listenable: tabs,
      builder: (context, _) => Text(
        tabs.index == FollowListKind.followers.index
            ? 'Your followers'
            : 'Following',
        style: style,
      ),
    );
  }
}
