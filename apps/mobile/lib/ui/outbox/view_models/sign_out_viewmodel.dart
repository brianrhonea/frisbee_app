import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../data/repositories/workout_recorder/workout_recorder.dart';
import '../../../domain/models/outbox.dart';
import '../../../utils/command.dart';

/// What to ask before signing out would delete something: items not yet
/// sent, a recording not yet shared, or both. The website asks the same
/// about unsent items, in the same words; it records no workouts.
class UnsentQuestion {
  const UnsentQuestion._({
    required this.title,
    required this.message,
    required this.failed,
    required this.hasUnsent,
  });

  /// The question about [unsent] and, with [recording], a recording. One of
  /// the two must be there. "messages" when the items are all chat
  /// messages, else "items".
  factory UnsentQuestion.about(
    List<OutboxJob> unsent, {
    bool recording = false,
  }) {
    final messages = unsent.every(
      (j) =>
          j.kind == OutboxKind.directMessage || j.kind == OutboxKind.teamChat,
    );
    final noun = messages ? 'message' : 'item';
    final count = unsent.length;
    final plural = count == 1 ? noun : '${noun}s';
    if (recording) {
      return UnsentQuestion._(
        title: 'Sign out and delete your recording?',
        message: count == 0
            ? "Your recording hasn't been shared. It'll be deleted from this "
                  'device.'
            : "Your recording hasn't been shared, and you have $count unsent "
                  "$plural. They'll be deleted from this device.",
        failed:
            "Couldn't sign out. Your recording "
            "${count == 0 ? "hasn't" : 'and unsent $plural haven\'t'} been "
            'deleted. Try again.',
        hasUnsent: count > 0,
      );
    }
    return UnsentQuestion._(
      title: 'Sign out and delete unsent ${noun}s?',
      message: count == 1
          ? "You have 1 unsent $noun. It'll be deleted from this device."
          : "You have $count unsent ${noun}s. They'll be deleted from this "
                'device.',
      failed:
          "Couldn't sign out. Your unsent ${noun}s haven't been deleted. "
          'Try again.',
      hasUnsent: true,
    );
  }

  static const stay = 'Stay signed in';
  static const confirm = 'Sign out and delete';

  final String title;
  final String message;

  /// What to say when signing out then fails.
  final String failed;

  /// Whether items waiting to send are part of it.
  final bool hasUnsent;
}

/// Signing out, for every screen that can: whether to ask first, and doing
/// it with the screen's own sign-out command.
class SignOutViewModel {
  SignOutViewModel({
    required OutboxRepository? outbox,
    WorkoutRecorder? recorder,
  }) : _outbox = outbox,
       _recorder = recorder;

  final OutboxRepository? _outbox;
  final WorkoutRecorder? _recorder;

  /// What to ask first; null when signing out deletes nothing.
  Future<UnsentQuestion?> question() async {
    // Just after start the saved queue may still be being read.
    await _outbox?.loaded.catchError((Object _) {});
    final unsent = _outbox?.unsent ?? const <OutboxJob>[];
    // Going, or finished and not shared. The recorder itself throws it
    // away once signed out.
    final recording = switch (_recorder?.state) {
      RecorderState.recording ||
      RecorderState.paused ||
      RecorderState.finished => true,
      _ => false,
    };
    return unsent.isEmpty && !recording
        ? null
        : UnsentQuestion.about(unsent, recording: recording);
  }

  /// Runs [signOut] and, once it has signed out, deletes what was unsent.
  /// False when still signed in, with nothing deleted. The screen may close
  /// (and dispose [signOut]) as soon as the person is signed out.
  Future<bool> signOutAndDelete(Command0<void> signOut) {
    Future<bool> run() async {
      await signOut.execute();
      return signOut.completed;
    }

    return _outbox?.signOutDiscarding(run) ?? run();
  }
}
