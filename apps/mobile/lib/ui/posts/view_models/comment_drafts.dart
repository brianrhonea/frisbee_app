/// Comments written and not sent, by post: closing a comments sheet and
/// opening it again for the same post finds the text still there. Kept for
/// as long as its owner (Home) lives; nothing is stored on the device or
/// the server.
class CommentDrafts {
  final _drafts = <String, String>{};

  /// The unsent comment on [postId], or ''.
  String of(String postId) => _drafts[postId] ?? '';

  /// Keeps [text] for [postId] (nothing for blank text).
  void set(String postId, String text) {
    if (text.trim().isEmpty) {
      _drafts.remove(postId);
    } else {
      _drafts[postId] = text;
    }
  }
}
