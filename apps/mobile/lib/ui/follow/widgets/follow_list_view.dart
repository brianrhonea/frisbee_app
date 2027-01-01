import 'package:flutter/material.dart';

import '../../../data/services/connectivity_service.dart';
import '../../../domain/models/follow_list.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/app_button.dart';
import '../../core/ui/app_search_field.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/status_views.dart';
import '../../moderation/widgets/report_sheet.dart' show watchBlocks;
import '../view_models/follow_list_viewmodel.dart';
import 'follow_person_row.dart';

/// One tab of the list page: the search, the people the member follows,
/// everyone else (more pages as they're scrolled to), and the states in
/// between.
class FollowListView extends StatefulWidget {
  const FollowListView({
    super.key,
    required this.viewModel,
    required this.ownList,
    required this.firstName,
    this.ownPrivate = false,
    this.connectivity,
  });

  final FollowListViewModel viewModel;

  /// The member's own followers: rows can be removed.
  final bool ownList;

  /// The player's first name, for what an empty or private list says.
  final String firstName;

  /// The member's own profile is private: someone removed has to ask.
  final bool ownPrivate;

  final ConnectivityService? connectivity;

  @override
  State<FollowListView> createState() => _FollowListViewState();
}

class _FollowListViewState extends State<FollowListView>
    with AutomaticKeepAliveClientMixin {
  FollowListViewModel get vm => widget.viewModel;
  late final _search = TextEditingController(text: vm.query);

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    vm.start();
  }

  @override
  void didUpdateWidget(FollowListView old) {
    super.didUpdateWidget(old);
    if (old.viewModel != vm) {
      _search.text = vm.query;
      vm.start();
    }
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final error = await vm.refresh();
    if (error != null && mounted) showErrorSnackBar(context, error);
  }

  Future<void> _on(FollowPerson p, FollowRowAction action) async {
    final Future<Result<void>> Function() send;
    final String failed;
    switch (action) {
      case FollowRowAction.open:
        openPage(context, Routes.player(p.uid));
        return;
      case FollowRowAction.follow:
        send = () => vm.follow(p);
        failed = "Couldn't follow ${p.name}.";
      case FollowRowAction.cancelRequest:
        send = () => vm.cancelRequest(p);
        failed = "Couldn't cancel your request to ${p.name}.";
      case FollowRowAction.unfollow:
        final sure = await confirmDialog(
          context,
          title: 'Unfollow ${p.name}?',
          message: p.isPrivate
              ? "Their profile is private, so you'd have to ask to follow "
                    'again.'
              : "You won't see their posts on Home.",
          confirmLabel: 'Unfollow',
          destructive: true,
        );
        if (!sure || !mounted) return;
        send = () => vm.unfollow(p);
        failed = "Couldn't unfollow ${p.name}.";
      case FollowRowAction.remove:
        final sure = await confirmDialog(
          context,
          title: 'Remove ${p.name}?',
          message: widget.ownPrivate
              ? "They'll stop following you. To follow you again they'd have "
                    'to ask.'
              : "They'll stop following you. They can follow you again.",
          confirmLabel: 'Remove',
          destructive: true,
        );
        if (!sure || !mounted) return;
        send = () => vm.removeFollower(p);
        failed = "Couldn't remove ${p.name}.";
    }
    final result = await send();
    if (result case Error(:final error) when mounted) {
      showSnackBar(context, '$failed ${errorMessage(error)}');
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final blocks = watchBlocks(context);
    return ListenableBuilder(
      listenable: Listenable.merge([vm, ?widget.connectivity]),
      builder: (context, _) {
        final mutual = [
          for (final p in vm.mutual)
            if (!blocks.hides(p.uid)) p,
        ];
        final people = [
          for (final p in vm.people)
            if (!blocks.hides(p.uid)) p,
        ];
        final problem = vm.problem;
        // Nothing to search when the list isn't ours to see.
        final searchable =
            problem != FollowListProblem.private &&
            problem != FollowListProblem.notFound;
        final empty = mutual.isEmpty && people.isEmpty;
        return RefreshIndicator(
          onRefresh: _refresh,
          child: CustomScrollView(
            key: PageStorageKey(vm.kind),
            physics: const AlwaysScrollableScrollPhysics(),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            slivers: [
              if (searchable)
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpace.pageEdge,
                    AppSpace.postCard,
                    AppSpace.pageEdge,
                    0,
                  ),
                  sliver: SliverToBoxAdapter(
                    child: AppSearchField(
                      hint: widget.ownList ? 'Search your followers' : 'Search',
                      controller: _search,
                      onChanged: vm.search,
                    ),
                  ),
                ),
              if (vm.loading)
                const SliverToBoxAdapter(child: LoadingState())
              else if (problem != null)
                _fill(_problem(problem))
              else if (empty && vm.next == null)
                _fill(_empty())
              else ...[
                // Only one group: no headings.
                if (mutual.isNotEmpty)
                  ..._group(
                    people.isEmpty && vm.next == null ? null : _mutualHeading,
                    mutual,
                    count: vm.mutualCount,
                  ),
                if (people.isNotEmpty)
                  ..._group(mutual.isEmpty ? null : _restHeading, people),
                if (vm.next case final next?)
                  SliverList.list(
                    children: [_More(key: ValueKey(next), viewModel: vm)],
                  ),
                if (vm.searchCapped) _capped(),
              ],
              const SliverPadding(
                padding: EdgeInsets.only(bottom: AppSpace.xl),
              ),
            ],
          ),
        );
      },
    );
  }

  String get _mutualHeading => widget.ownList
      ? 'You follow each other'
      : vm.kind == FollowListKind.followers
      ? 'People you follow'
      : 'You both follow';

  String get _restHeading =>
      widget.ownList ? "You don't follow them yet" : 'Everyone else';

  /// A card of rows, under [heading] when there's one.
  List<Widget> _group(String? heading, List<FollowPerson> rows, {int? count}) {
    final c = AppColors.of(context);
    final style = AppText.label.copyWith(fontSize: 13, color: c.muted);
    return [
      if (heading != null)
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            AppSpace.pageEdge + AppSpace.xs,
            AppSpace.lg,
            AppSpace.pageEdge + AppSpace.xs,
            0,
          ),
          sliver: SliverToBoxAdapter(
            child: MergeSemantics(
              child: Semantics(
                header: true,
                child: Row(
                  children: [
                    Expanded(child: Text(heading, style: style)),
                    if (count != null) Text('$count', style: style),
                  ],
                ),
              ),
            ),
          ),
        ),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(
          AppSpace.pageEdge,
          AppSpace.sm,
          AppSpace.pageEdge,
          0,
        ),
        sliver: DecoratedSliver(
          decoration: BoxDecoration(
            color: c.card,
            border: Border.all(color: c.border),
            borderRadius: BorderRadius.circular(AppRadius.card),
          ),
          sliver: SliverPadding(
            padding: const EdgeInsets.symmetric(vertical: AppSpace.xs),
            sliver: SliverList.builder(
              itemCount: rows.length,
              itemBuilder: (context, i) {
                final p = rows[i];
                final back = widget.ownList && vm.followedWhenListed(p.uid);
                return FollowPersonRow(
                  key: ValueKey(p.uid),
                  person: p,
                  busy: vm.busy(p.uid),
                  offerRemove: back,
                  offerMenu: widget.ownList && !back,
                  onAction: (a) => _on(p, a),
                );
              },
            ),
          ),
        ),
      ),
    ];
  }

  /// Under a search's results when it answered as many as it can.
  Widget _capped() => SliverPadding(
    padding: const EdgeInsets.fromLTRB(
      AppSpace.pageEdge,
      AppSpace.md,
      AppSpace.pageEdge,
      0,
    ),
    sliver: SliverToBoxAdapter(
      child: Text(
        'Showing the first $followListSearchLimit. Type more to narrow it.',
        textAlign: TextAlign.center,
        style: AppText.secondary.copyWith(color: AppColors.of(context).muted),
      ),
    ),
  );

  Widget _fill(Widget child) =>
      SliverFillRemaining(hasScrollBody: false, child: child);

  Widget _empty() {
    final followers = vm.kind == FollowListKind.followers;
    if (vm.query.isNotEmpty) {
      return EmptyState(
        icon: Icons.search_off,
        title: 'No matches',
        message: 'No one matches “${vm.query}”.',
      );
    }
    return EmptyState(
      icon: Icons.people_outline,
      title: followers ? 'No followers yet' : 'Not following any people yet',
      message: widget.ownList
          ? 'People who follow you show here.'
          : followers
          ? '${widget.firstName} has no followers to show yet.'
          : '${widget.firstName} has no one to show here yet.',
    );
  }

  Widget _problem(FollowListProblem problem) {
    switch (problem) {
      case FollowListProblem.private:
        return EmptyState(
          icon: Icons.lock_outline,
          title: 'This profile is private',
          message:
              "${widget.firstName}'s followers and following are only shown "
              'to people they approve.',
        );
      case FollowListProblem.notFound:
        return const EmptyState(
          icon: Icons.person_off_outlined,
          title: "This list isn't available.",
        );
      case FollowListProblem.offline:
      case FollowListProblem.other:
        final online = widget.connectivity?.online ?? true;
        if (problem == FollowListProblem.offline || !online) {
          return EmptyState(
            icon: Icons.cloud_off_outlined,
            title: "You're offline",
            message: offlineMessage,
            action: AppButton.secondary(
              'Retry',
              icon: Icons.refresh,
              onPressed: vm.retry,
            ),
          );
        }
        return ErrorState(
          error: vm.error,
          title: "Couldn't load this list",
          onRetry: vm.retry,
        );
    }
  }
}

/// The end of a list with more to come: asks for the next page as it's
/// built, or offers Retry after that failed.
class _More extends StatefulWidget {
  const _More({super.key, required this.viewModel});

  final FollowListViewModel viewModel;

  @override
  State<_More> createState() => _MoreState();
}

class _MoreState extends State<_More> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.viewModel.loadMore();
    });
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.viewModel;
    return Padding(
      padding: const EdgeInsets.all(AppSpace.lg),
      child: Center(
        child: vm.moreError != null
            ? AppButton.secondary(
                "Couldn't load more. Retry",
                icon: Icons.refresh,
                onPressed: vm.loadMore,
              )
            : SizedBox.square(
                dimension: 24,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  semanticsLabel: 'Loading more',
                  value: MediaQuery.disableAnimationsOf(context) ? 0.7 : null,
                ),
              ),
      ),
    );
  }
}
