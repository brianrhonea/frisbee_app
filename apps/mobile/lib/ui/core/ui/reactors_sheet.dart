import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/reaction/reaction_backend.dart';
import '../../../data/services/connectivity_service.dart';
import '../../../domain/models/reactions.dart';
import '../../posts/view_models/reactors_viewmodel.dart';
import '../themes/theme.dart';
import 'error_message.dart';
import 'user_avatar.dart';

/// Opens "who reacted" for [target]: an All tab and one tab per reaction
/// used, each paged. Choosing a person calls [onOpenProfile] after the
/// sheet has closed.
Future<void> showReactorsSheet(
  BuildContext context, {
  required ReactionBackend backend,
  required ReactionTarget target,
  required ReactionSummary summary,
  required void Function(String uid) onOpenProfile,
  bool Function()? isOffline,
}) async {
  final connectivity = context.read<ConnectivityService?>();
  final offline =
      isOffline ?? () => connectivity != null && !connectivity.online;
  final vm = ReactorsViewModel(
    backend: backend,
    target: target,
    summary: summary,
  );
  String? chosen;
  try {
    await showModalBottomSheet<void>(
      context: context,
      sheetAnimationStyle: AppMotion.sheetStyle(context),
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (sheet) => ReactorsSheet(
        viewModel: vm,
        isOffline: offline,
        connectivity: connectivity,
        onOpenProfile: (uid) {
          chosen = uid;
          Navigator.of(sheet).pop();
        },
      ),
    );
  } finally {
    vm.dispose();
  }
  if (chosen case final uid?) onOpenProfile(uid);
}

// Sizes with no spacing token: the list's height in the sheet, a person's
// picture and their reaction emoji.
const _listHeight = 420.0;
const _avatarRadius = 18.0;
const _emojiSize = 20.0;

/// The tabs and lists of [showReactorsSheet].
class ReactorsSheet extends StatefulWidget {
  const ReactorsSheet({
    super.key,
    required this.viewModel,
    required this.onOpenProfile,
    this.isOffline,
    this.connectivity,
  });

  final ReactorsViewModel viewModel;
  final void Function(String uid) onOpenProfile;

  /// Changes when the device goes offline or back, so an error already on
  /// screen follows it.
  final Listenable? connectivity;

  /// Whether the device is offline now (read when a load has failed).
  final bool Function()? isOffline;

  @override
  State<ReactorsSheet> createState() => _ReactorsSheetState();
}

class _ReactorsSheetState extends State<ReactorsSheet>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;

  ReactorsViewModel get vm => widget.viewModel;

  List<ReactionType?> get _kinds => [null, ...vm.types];

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: _kinds.length, vsync: this)
      ..addListener(_shown);
    vm.load(null);
  }

  void _shown() => vm.load(_kinds[_tabs.index]);

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.7,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpace.pageEdge,
              0,
              AppSpace.pageEdge,
              AppSpace.sm,
            ),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Text(
                'Reactions',
                style: AppText.bodyStrong.copyWith(color: c.ink),
              ),
            ),
          ),
          TabBar(
            controller: _tabs,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              Tab(
                height: AppSpace.xxxl,
                child: Text(
                  'All ${vm.total}',
                  semanticsLabel: 'All reactions, ${vm.total}',
                ),
              ),
              for (final t in vm.types)
                Tab(
                  height: AppSpace.xxxl,
                  child: Text(
                    '${t.emoji} ${vm.counts[t] ?? 0}',
                    semanticsLabel: '${t.label}, ${vm.counts[t] ?? 0}',
                  ),
                ),
            ],
          ),
          Flexible(
            child: SizedBox(
              height: _listHeight,
              child: TabBarView(
                controller: _tabs,
                children: [
                  for (final k in _kinds)
                    _ReactorList(
                      viewModel: vm,
                      type: k,
                      onOpenProfile: widget.onOpenProfile,
                      isOffline: widget.isOffline,
                      connectivity: widget.connectivity,
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ReactorList extends StatelessWidget {
  const _ReactorList({
    required this.viewModel,
    required this.type,
    required this.onOpenProfile,
    this.isOffline,
    this.connectivity,
  });

  final Listenable? connectivity;
  final ReactorsViewModel viewModel;
  final ReactionType? type;
  final void Function(String uid) onOpenProfile;
  final bool Function()? isOffline;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return ListenableBuilder(
      listenable: Listenable.merge([viewModel, ?connectivity]),
      builder: (context, _) {
        final tab = viewModel.tab(type);
        if (tab.people.isEmpty) {
          if (tab.error != null) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(AppSpace.lg),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        isOffline?.call() ?? false
                            ? offlineMessage
                            : "Couldn't load. ${errorMessage(tab.error)}",
                        textAlign: TextAlign.center,
                      ),
                    ),
                    TextButton(
                      onPressed: () => viewModel.retry(type),
                      child: const Text('Try again'),
                    ),
                  ],
                ),
              ),
            );
          }
          if (!tab.loaded) {
            return const Center(
              child: CircularProgressIndicator(
                semanticsLabel: 'Loading reactions',
              ),
            );
          }
          return Center(
            child: Text('No reactions yet.', style: TextStyle(color: c.muted)),
          );
        }
        return ListView.builder(
          itemCount: tab.people.length + (tab.done ? 0 : 1),
          itemBuilder: (context, i) {
            if (i == tab.people.length) {
              // The end of what's loaded: ask for more as it scrolls in.
              if (tab.error == null) {
                WidgetsBinding.instance.addPostFrameCallback(
                  (_) => viewModel.more(type),
                );
              }
              return Padding(
                padding: const EdgeInsets.all(AppSpace.md),
                child: Center(
                  child: tab.error != null
                      ? TextButton(
                          onPressed: () => viewModel.retry(type),
                          child: const Text("Couldn't load more. Try again"),
                        )
                      : const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            semanticsLabel: 'Loading reactions',
                          ),
                        ),
                ),
              );
            }
            final r = tab.people[i];
            final name = r.name.isEmpty ? 'Someone' : r.name;
            return ListTile(
              key: ValueKey('reactor-${r.uid}'),
              minTileHeight: AppSpace.xxxl + AppSpace.sm,
              contentPadding: const EdgeInsets.symmetric(
                horizontal: AppSpace.pageEdge,
              ),
              leading: UserAvatar(
                uid: r.uid,
                name: name,
                photoUrl: r.photoUrl,
                radius: _avatarRadius,
              ),
              title: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: Semantics(
                label: r.type.label,
                child: ExcludeSemantics(
                  child: Text(
                    r.type.emoji,
                    style: const TextStyle(fontSize: _emojiSize),
                  ),
                ),
              ),
              onTap: () => onOpenProfile(r.uid),
            );
          },
        );
      },
    );
  }
}
