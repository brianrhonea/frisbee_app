import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../data/repositories/workout_recorder/workout_recorder.dart';
import '../../../utils/command.dart';
import '../../core/ui/confirm_dialog.dart';
import '../view_models/sign_out_viewmodel.dart';

/// What every Sign out button does, with the screen's own [signOut]
/// command. With something still unsent, or a recording not yet shared, it
/// asks first ([SignOutViewModel]). Otherwise it signs out, after
/// [confirmPlain] if the screen asks one.
Future<void> signOutAsking(
  BuildContext context,
  Command0<void> signOut, {
  Future<bool> Function()? confirmPlain,
}) async {
  final viewModel = SignOutViewModel(
    outbox: context.read<OutboxRepository?>(),
    recorder: context.read<WorkoutRecorder?>(),
  );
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
  final bool out;
  if (question.hasUnsent) {
    out = await viewModel.signOutAndDelete(signOut);
  } else {
    await signOut.execute();
    out = signOut.completed;
  }
  if (!out) {
    // Over whatever the screen said, so it's clear nothing was deleted.
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(question.failed)));
  }
}
