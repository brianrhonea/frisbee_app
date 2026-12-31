import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../utils/command.dart';
import '../../core/ui/confirm_dialog.dart';
import '../view_models/sign_out_viewmodel.dart';

/// What every Sign out button does, with the screen's own [signOut]
/// command. With something still unsent it asks first ([SignOutViewModel]).
/// With nothing unsent it signs out, after [confirmPlain] if the screen
/// asks one.
Future<void> signOutAsking(
  BuildContext context,
  Command0<void> signOut, {
  Future<bool> Function()? confirmPlain,
}) async {
  final viewModel = SignOutViewModel(outbox: context.read<OutboxRepository?>());
  final messenger = ScaffoldMessenger.maybeOf(context);
  final question = await viewModel.question();
  if (!context.mounted || signOut.running) return;
  if (question == null) {
    if (confirmPlain != null && !await confirmPlain()) return;
    await signOut.execute();
    return;
  }
  final agreed = await confirmDialog(
    context,
    title: question.title,
    message: question.message,
    cancelLabel: UnsentQuestion.stay,
    confirmLabel: UnsentQuestion.confirm,
    destructive: true,
  );
  if (!agreed) return;
  if (!await viewModel.signOutAndDelete(signOut)) {
    // Over whatever the screen said, so it's clear nothing was deleted.
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(question.failed)));
  }
}
