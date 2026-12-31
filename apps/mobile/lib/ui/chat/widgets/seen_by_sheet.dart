import 'package:flutter/material.dart';

import '../../../domain/models/chat.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/user_avatar.dart';
import '../../moderation/widgets/report_sheet.dart';
import '../view_models/message_thread_viewmodel.dart';

const _avatarRadius = 18.0;

/// "Seen by N" under the user's newest message in a group; opens who.
class SeenByButton extends StatelessWidget {
  const SeenByButton({super.key, required this.label, required this.onPressed});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: TextButton.styleFrom(
      foregroundColor: AppColors.of(context).accent,
      minimumSize: const Size(AppSpace.xxxl, AppSpace.xxxl),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
      alignment: AlignmentDirectional.centerEnd,
      textStyle: AppText.caption.copyWith(
        fontWeight: FontWeight.w600,
        decoration: TextDecoration.underline,
      ),
    ),
    child: Text(label),
  );
}

/// A card from the bottom naming who has seen [message], following along
/// as more people do.
Future<void> showSeenBySheet(
  BuildContext context,
  MessageThreadViewModel viewModel,
  ChatMessage message,
) => showModalBottomSheet<void>(
  context: context,
  sheetAnimationStyle: AppMotion.sheetStyle(context),
  isScrollControlled: true,
  showDragHandle: true,
  useSafeArea: true,
  builder: (_) => SeenBySheet(viewModel: viewModel, message: message),
);

class SeenBySheet extends StatelessWidget {
  const SeenBySheet({
    super.key,
    required this.viewModel,
    required this.message,
  });

  final MessageThreadViewModel viewModel;
  final ChatMessage message;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    // People blocked either way aren't shown, as in the thread.
    final hidden = watchBlocks(context).hides;
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final people = viewModel.seenBy(message, hidden: hidden);
        final title = viewModel.seenLabel(message, hidden: hidden);
        return ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.sizeOf(context).height * 0.7,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpace.pageEdge,
                  0,
                  AppSpace.pageEdge,
                  AppSpace.sm,
                ),
                child: Semantics(
                  header: true,
                  child: Text(
                    title ?? 'Seen by',
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                ),
              ),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  padding: const EdgeInsets.only(bottom: AppSpace.sm),
                  children: [
                    for (final uid in people)
                      ListTile(
                        key: ValueKey('seen-$uid'),
                        minTileHeight: AppSpace.xxxl + AppSpace.sm,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: AppSpace.pageEdge,
                        ),
                        leading: UserAvatar(
                          uid: uid,
                          name: viewModel.memberName(uid),
                          radius: _avatarRadius,
                        ),
                        title: Text(viewModel.memberName(uid)),
                      ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
