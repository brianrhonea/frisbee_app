import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/draft/message_draft_repository.dart';
import 'package:frisbee_app/data/services/shared_preferences_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/posts/view_models/comment_drafts.dart';
import 'package:frisbee_app/ui/posts/view_models/post_detail_viewmodel.dart';

import '../testing/fakes.dart';
import '../testing/social_fakes.dart';

class _Store implements MessageDraftRepository {
  final saved = <String, String>{};

  @override
  String draft(String key) => saved[key] ?? '';

  @override
  void save(String key, String text) =>
      text.isEmpty ? saved.remove(key) : saved[key] = text;
}

class _MemoryPrefs implements SharedPreferencesService {
  final values = <String, String>{};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;

  @override
  Future<void> remove(String key) async => values.remove(key);
}

Future<void> _settle() => Future<void>.delayed(const Duration(milliseconds: 5));

void main() {
  test(
    'a comment draft is gone after sign-out and empty for the next user',
    () async {
      final prefs = _MemoryPrefs();
      final auth = FakeAuthRepository(user: testUser);
      final store = MessageDraftRepositoryPrefs(
        prefs,
        auth: auth,
        writeDelay: Duration.zero,
      );
      addTearDown(store.dispose);
      final drafts = CommentDrafts(store);
      drafts.set('p1', 'Half a thought');
      await _settle();
      expect(drafts.of('p1'), 'Half a thought');
      expect(
        prefs.values[MessageDraftRepositoryPrefs.keyFor('u1')],
        contains('comment:p1'),
      );

      auth.setUser(null);
      await _settle();
      expect(drafts.of('p1'), isEmpty);
      expect(
        prefs.values.containsKey(MessageDraftRepositoryPrefs.keyFor('u1')),
        isFalse,
      );

      auth.setUser(const AppUser(uid: 'u2', email: 'b@c.com'));
      await _settle();
      expect(drafts.of('p1'), isEmpty, reason: 'user B never sees user A\'s');
      // And back as A: still nothing.
      auth.setUser(testUser);
      await _settle();
      expect(drafts.of('p1'), isEmpty);
    },
  );

  test('sending clears the key from the store', () async {
    final prefs = _MemoryPrefs();
    final store = MessageDraftRepositoryPrefs(
      prefs,
      auth: FakeAuthRepository(user: testUser),
      writeDelay: Duration.zero,
    );
    addTearDown(store.dispose);
    final drafts = CommentDrafts(store);
    drafts.set('p1', 'Hello');
    await _settle();
    expect(prefs.values.values.single, contains('comment:p1'));
    drafts.set('p1', ''); // the box is cleared on send
    await _settle();
    expect(drafts.of('p1'), isEmpty);
    expect(prefs.values.values.join(), isNot(contains('comment:p1')));
  });

  test('with the app\'s draft store, drafts go there under a comment key', () {
    final store = _Store();
    final drafts = CommentDrafts(store);
    drafts.set('p1', 'Half');
    expect(store.saved, {'comment:p1': 'Half'});
    expect(CommentDrafts(store).of('p1'), 'Half', reason: 'a new object');
    drafts.set('p1', ' ');
    expect(store.saved, isEmpty);
  });

  test('a draft is kept per post, and blank text clears it', () {
    final drafts = CommentDrafts();
    expect(drafts.of('p1'), isEmpty);
    drafts.set('p1', 'Half');
    drafts.set('p2', 'Other');
    expect(drafts.of('p1'), 'Half');
    expect(drafts.of('p2'), 'Other');
    drafts.set('p1', '   ');
    expect(drafts.of('p1'), isEmpty);
    expect(drafts.of('p2'), 'Other');
  });

  test('retryComments listens again after the comments failed', () async {
    final posts = FakeUserPostRepository()
      ..posts.add(UserPost(id: 'p1', authorId: 'sam', body: 'Hi'));
    final comments = FakePostCommentRepository(posts: posts);
    final vm = PostDetailViewModel(
      postId: 'p1',
      userPostRepository: posts,
      authRepository: FakeAuthRepository(user: testUser),
      commentRepository: comments,
    );
    addTearDown(vm.dispose);
    await pumpEventQueue();
    expect(vm.comments, isEmpty);
    var heard = 0;
    vm.addListener(() => heard++);
    vm.retryComments();
    expect(vm.comments, isNull, reason: 'loading again');
    await pumpEventQueue();
    expect(vm.comments, isEmpty);
    expect(heard, greaterThan(0));
  });
}
