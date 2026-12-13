import '../../../data/repositories/draft/message_draft_repository.dart';

/// Comments written and not sent, by post: closing a comments sheet and
/// opening it again for the same post finds the text still there.
///
/// They are kept in the app's [MessageDraftRepository] (the one chats use:
/// on the device, under the signed-in user's own key, forgotten at sign-out)
/// under a `comment:` key, so they also survive a restart and never reach
/// the next person on the phone. Without a [store] (a test, or no device
/// storage) they are kept in memory for as long as this object lives.
class CommentDrafts {
  CommentDrafts([this._store]);

  final MessageDraftRepository? _store;
  final _memory = <String, String>{};

  static String _key(String id) => 'comment:$id';

  /// The unsent comment on [postId], or ''.
  String of(String postId) =>
      _store?.draft(_key(postId)) ?? _memory[postId] ?? '';

  /// Keeps [text] for [postId] (nothing for blank text).
  void set(String postId, String text) {
    final blank = text.trim().isEmpty;
    if (_store case final store?) {
      store.save(_key(postId), blank ? '' : text);
    } else if (blank) {
      _memory.remove(postId);
    } else {
      _memory[postId] = text;
    }
  }
}
