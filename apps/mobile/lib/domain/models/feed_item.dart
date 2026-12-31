import 'team_post.dart';
import 'user_post.dart';

/// One entry in the home feed: a person's post or a team/group post.
sealed class FeedItem {
  const FeedItem();

  /// Unique across both kinds.
  String get id;
  DateTime? get createdAt;

  /// Newest first; pending server timestamps count as now.
  static int newestFirst(FeedItem a, FeedItem b) =>
      (b.createdAt ?? DateTime(9999)).compareTo(a.createdAt ?? DateTime(9999));
}

class UserPostItem extends FeedItem {
  const UserPostItem(this.post);

  final UserPost post;

  @override
  String get id => userFeedKey(post.id);

  @override
  DateTime? get createdAt => post.createdAt;
}

class TeamPostItem extends FeedItem {
  const TeamPostItem({
    required this.teamId,
    required this.teamName,
    required this.post,
  });

  final String teamId;
  final String teamName;
  final TeamPost post;

  @override
  String get id => teamFeedKey(teamId, post.id);

  @override
  DateTime? get createdAt => post.createdAt;
}

/// Combines the feed's sources into one newest-first list of at most
/// [limit] items. The same post can come from several sources (a followed
/// author who tagged a followed tournament), so items are deduped by id.
List<FeedItem> mergeFeed(Iterable<Iterable<FeedItem>> sources, {int? limit}) {
  final byId = <String, FeedItem>{
    for (final source in sources)
      for (final item in source) item.id: item,
  };
  final items = byId.values.toList()..sort(FeedItem.newestFirst);
  return limit == null || items.length <= limit
      ? items
      : items.sublist(0, limit);
}

// Suggested posts: a port of packages/shared/src/home_feed.ts. The fixtures
// in packages/shared/fixtures/home_feed keep the two in step. -----------------

/// Suggestions `GET /v1/me/suggested` gives at most.
const suggestedMax = 30;

/// How far back suggestions look.
const suggestedWindowDays = 7;

/// One suggestion in the feed after this many of the member's own posts.
const suggestedEvery = 5;

/// Feed keys, so a post shows once: `user/{id}`, `team/{teamId}/{postId}`.
String userFeedKey(String postId) => 'user/$postId';
String teamFeedKey(String teamId, String postId) => 'team/$teamId/$postId';

/// A post the API suggests: a player's, or a public team post. Only what
/// the app needs to watch it live; the post itself comes from Firestore.
class SuggestedRef {
  const SuggestedRef.user(this.postId) : teamId = null, teamName = '';
  const SuggestedRef.team(
    String this.teamId,
    this.postId, {
    this.teamName = '',
  });

  final String postId;

  /// Null for a player's post.
  final String? teamId;
  final String teamName;

  bool get isTeam => teamId != null;

  /// What the main feed dedupes on (`suggestedFeedKey`).
  String get key =>
      teamId == null ? userFeedKey(postId) : teamFeedKey(teamId!, postId);

  /// One entry of `GET /v1/me/suggested`'s `items`; null if it isn't one.
  static SuggestedRef? fromJson(Object? json) {
    if (json is! Map) return null;
    final post = json['post'];
    final id = post is Map ? post['id'] : null;
    if (id is! String || id.isEmpty) return null;
    final teamId = json['teamId'];
    return switch (json['kind']) {
      'user' => SuggestedRef.user(id),
      'team' when teamId is String && teamId.isNotEmpty => SuggestedRef.team(
        teamId,
        id,
        teamName: json['teamName'] is String ? json['teamName'] as String : '',
      ),
      _ => null,
    };
  }
}

/// Where an item sits in the mixed feed.
sealed class Placed<M, S> {
  const Placed();
  bool get suggested;
}

class PlacedMain<M, S> extends Placed<M, S> {
  const PlacedMain(this.item);
  final M item;
  @override
  bool get suggested => false;
}

class PlacedSuggested<M, S> extends Placed<M, S> {
  const PlacedSuggested(this.item);
  final S item;
  @override
  bool get suggested => true;
}

/// The feed as shown: [main] in its order, with one of [suggested] (in its
/// order) after every [every] main items. Suggestions whose key is already
/// in [main], or repeated, are dropped. Leftover suggestions come after
/// [main] only once it has ended ([mainEnded]: no older pages), so a page
/// still loading doesn't push them up; with an empty feed that's all of
/// them. (`interleaveSuggested`.)
List<Placed<M, S>> interleaveSuggested<M, S>(
  List<M> main,
  List<S> suggested, {
  required String Function(M) mainKey,
  required String Function(S) suggestedKey,
  int every = suggestedEvery,
  required bool mainEnded,
}) {
  final step = every < 1 ? 1 : every;
  final seen = {for (final m in main) mainKey(m)};
  final extra = <S>[];
  for (final s in suggested) {
    if (seen.add(suggestedKey(s))) extra.add(s);
  }
  final out = <Placed<M, S>>[];
  var next = 0;
  for (var i = 0; i < main.length; i++) {
    out.add(PlacedMain(main[i]));
    if ((i + 1) % step == 0 && next < extra.length) {
      out.add(PlacedSuggested(extra[next++]));
    }
  }
  if (mainEnded) {
    while (next < extra.length) {
      out.add(PlacedSuggested(extra[next++]));
    }
  }
  return out;
}
