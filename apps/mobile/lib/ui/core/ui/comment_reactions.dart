import 'package:flutter/material.dart';

import '../../../domain/models/reactions.dart';
import '../../../routing/open_link.dart';
import '../../../routing/routes.dart';
import '../../posts/view_models/reactions_controller.dart';
import 'reaction_button.dart';
import 'reaction_summary_row.dart';
import 'reactors_sheet.dart';

/// Under a comment: the React button (tap toggles, long-press picks) and,
/// once someone has reacted, who ([ReactionSummaryRow], which opens the
/// list). Used by both kinds of comment.
class CommentReactions extends StatelessWidget {
  const CommentReactions({
    super.key,
    required this.controller,
    required this.target,
    required this.live,
  });

  final ReactionsController controller;
  final ReactionTarget target;
  final ReactionSummary live;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final summary = controller.summary(target, live);
        return Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            ReactionButton(
              controller: controller,
              target: target,
              live: live,
              compact: true,
            ),
            ReactionSummaryRow(
              summary: summary,
              onTap: () => showReactorsSheet(
                context,
                backend: controller.backend,
                target: target,
                summary: summary,
                onOpenProfile: (uid) => openPage(context, Routes.player(uid)),
              ),
            ),
          ],
        );
      },
    );
  }
}
