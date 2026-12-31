import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../domain/models/outbox.dart';
import '../../../utils/command.dart';

/// What to ask before signing out with something unsent. The website asks
/// the same, in the same words.
class UnsentQuestion {
  const UnsentQuestion._({
    required this.title,
    required this.message,
    required this.failed,
  });

  /// The question about [unsent] (not empty): "messages" when they're all
  /// chat messages, else "items".
  factory UnsentQuestion.about(List<OutboxJob> unsent) {
    final messages = unsent.every(
      (j) =>
          j.kind == OutboxKind.directMessage || j.kind == OutboxKind.teamChat,
    );
    final noun = messages ? 'message' : 'item';
    final count = unsent.length;
    return UnsentQuestion._(
      title: 'Sign out and delete unsent ${noun}s?',
      message: count == 1
          ? "You have 1 unsent $noun. It'll be deleted from this device."
          : "You have $count unsent ${noun}s. They'll be deleted from this "
                'device.',
      failed:
          "Couldn't sign out. Your unsent ${noun}s haven't been deleted. "
          'Try again.',
    );
  }

  static const stay = 'Stay signed in';
  static const confirm = 'Sign out and delete';

  final String title;
  final String message;

  /// What to say when signing out then fails.
  final String failed;
}

/// Signing out, for every screen that can: whether to ask first, and doing
/// it with the screen's own sign-out command.
class SignOutViewModel {
  SignOutViewModel({required OutboxRepository? outbox}) : _outbox = outbox;

  final OutboxRepository? _outbox;

  /// What to ask first; null when nothing is unsent.
  Future<UnsentQuestion?> question() async {
    // Just after start the saved queue may still be being read.
    await _outbox?.loaded.catchError((Object _) {});
    final unsent = _outbox?.unsent ?? const <OutboxJob>[];
    return unsent.isEmpty ? null : UnsentQuestion.about(unsent);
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
