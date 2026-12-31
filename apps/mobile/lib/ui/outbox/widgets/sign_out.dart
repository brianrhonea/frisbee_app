import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../domain/models/outbox.dart';
import '../../../utils/command.dart';
import '../../core/ui/confirm_dialog.dart';

/// What every Sign out button does, with the screen's own [signOut]
/// command. With something still unsent it asks first, and deletes it once
/// signed out ([OutboxRepository.signOutDiscarding]). With nothing unsent
/// it signs out, after [confirmPlain] if the screen asks one.
///
/// Website counterpart: the same question on its sign-out buttons.
Future<void> signOutAsking(
  BuildContext context,
  Command0<void> signOut, {
  Future<bool> Function()? confirmPlain,
}) async {
  final outbox = context.read<OutboxRepository?>();
  final messenger = ScaffoldMessenger.maybeOf(context);
  // Just after start the saved queue may still be being read.
  await outbox?.loaded.catchError((Object _) {});
  if (!context.mounted || signOut.running) return;
  final unsent = outbox?.unsent ?? const <OutboxJob>[];
  if (outbox == null || unsent.isEmpty) {
    if (confirmPlain != null && !await confirmPlain()) return;
    await signOut.execute();
    return;
  }
  final count = unsent.length;
  final messages = unsent.every(
    (j) => j.kind == OutboxKind.directMessage || j.kind == OutboxKind.teamChat,
  );
  final noun = messages ? 'message' : 'item';
  final agreed = await confirmDialog(
    context,
    title: 'Sign out and delete unsent ${noun}s?',
    message: count == 1
        ? "You have 1 unsent $noun. It'll be deleted from this device."
        : "You have $count unsent ${noun}s. They'll be deleted from this "
              'device.',
    cancelLabel: 'Stay signed in',
    confirmLabel: 'Sign out and delete',
    destructive: true,
  );
  if (!agreed) return;
  final out = await outbox.signOutDiscarding(() async {
    await signOut.execute();
    return signOut.completed;
  });
  if (!out) {
    // Over whatever the screen said, so it's clear nothing was deleted.
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            "Couldn't sign out. Your unsent ${noun}s haven't been deleted. "
            'Try again.',
          ),
        ),
      );
  }
}
