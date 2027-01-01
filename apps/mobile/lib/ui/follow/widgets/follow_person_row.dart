import 'package:flutter/material.dart';

import '../../../domain/models/follow_list.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/avatar.dart';

/// What a row's button or menu asked for.
enum FollowRowAction { open, follow, unfollow, cancelRequest, remove }

/// Someone in a follow list: photo, name (with a lock when private),
/// @username and the button for what the member is to them.
///
/// Website counterpart: the follow list's row (apps/web).
class FollowPersonRow extends StatelessWidget {
  const FollowPersonRow({
    super.key,
    required this.person,
    required this.onAction,
    this.busy = false,
    this.offerRemove = false,
    this.offerMenu = false,
  });

  final FollowPerson person;
  final ValueChanged<FollowRowAction> onAction;

  /// An action on this row is on its way.
  final bool busy;

  /// The button is Remove (a follower of yours whom you follow back).
  final bool offerRemove;

  /// A menu with Remove follower beside the button (your other followers).
  final bool offerMenu;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    // With large text the button goes under the name, so neither is
    // squeezed.
    final stacked = MediaQuery.textScalerOf(context).scale(14) > 19;
    final button = _button(context);
    final menu = offerMenu
        ? PopupMenuButton<FollowRowAction>(
            tooltip: 'Options for ${person.name}',
            icon: Icon(Icons.more_vert, color: c.muted),
            onSelected: onAction,
            itemBuilder: (_) => const [
              PopupMenuItem(
                value: FollowRowAction.remove,
                child: Text('Remove follower'),
              ),
            ],
          )
        : null;
    final who = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Flexible(
              child: Text(
                person.name,
                maxLines: stacked ? 2 : 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.label.copyWith(fontSize: 15, color: c.ink),
              ),
            ),
            if (person.isPrivate) ...[
              const SizedBox(width: AppSpace.xs),
              Icon(
                Icons.lock_outline,
                size: 14,
                color: c.muted,
                semanticLabel: 'Private account',
              ),
            ],
          ],
        ),
        if (person.username case final u?)
          Text(
            '@$u',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.secondary.copyWith(fontSize: 13, color: c.muted),
          ),
      ],
    );
    // The name opens the profile; the button is a control of its own.
    final open = Semantics(
      container: true,
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.control),
        onTap: () => onAction(FollowRowAction.open),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              children: [
                Avatar(
                  name: person.name,
                  imageUrl: person.photoUrl,
                  size: 44,
                  decorative: true,
                ),
                const SizedBox(width: AppSpace.md),
                Expanded(child: who),
              ],
            ),
          ),
        ),
      ),
    );
    return Material(
      type: MaterialType.transparency,
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          AppSpace.postCard,
          AppSpace.xs,
          menu == null ? AppSpace.postCard : AppSpace.xs,
          AppSpace.xs,
        ),
        child: stacked
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  open,
                  if (button != null || menu != null)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        if (button != null) Flexible(child: button),
                        ?menu,
                      ],
                    ),
                ],
              )
            : Row(
                children: [
                  Expanded(child: open),
                  if (button != null) ...[
                    const SizedBox(width: AppSpace.sm),
                    button,
                  ],
                  ?menu,
                ],
              ),
      ),
    );
  }

  Widget? _button(BuildContext context) {
    final c = AppColors.of(context);
    if (person.relation == FollowRelation.self) return null;
    const style = ButtonStyle(
      minimumSize: WidgetStatePropertyAll(Size(90, 40)),
      padding: WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: AppSpace.postCard),
      ),
      tapTargetSize: MaterialTapTargetSize.padded,
    );
    Widget outlined(String label, FollowRowAction action, {Color? ink}) =>
        OutlinedButton(
          style: ink == null
              ? style
              : style.copyWith(
                  foregroundColor: WidgetStatePropertyAll(ink),
                  backgroundColor: WidgetStatePropertyAll(c.field),
                ),
          onPressed: busy ? null : () => onAction(action),
          child: Text(label, semanticsLabel: '$label ${person.name}'),
        );
    if (offerRemove) return outlined('Remove', FollowRowAction.remove);
    return switch (person.relation) {
      FollowRelation.following => outlined(
        'Following',
        FollowRowAction.unfollow,
      ),
      FollowRelation.requested => outlined(
        'Requested',
        FollowRowAction.cancelRequest,
        ink: c.ink2,
      ),
      FollowRelation.none => FilledButton(
        style: style,
        onPressed: busy ? null : () => onAction(FollowRowAction.follow),
        child: Text('Follow', semanticsLabel: 'Follow ${person.name}'),
      ),
      FollowRelation.self => null,
    };
  }
}
