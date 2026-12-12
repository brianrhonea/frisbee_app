/// Reactions on posts, team posts and comments (LinkedIn / Facebook style):
/// each person picks one of a fixed set, or none. They replace likes.
/// A port of packages/shared/src/reactions.ts; fixtures/post_reactions keeps
/// the two in step. Contract:
/// docs/specifications/contracts/reactions-and-home-feed.md.
library;

/// The reactions offered, in picker order. The first is what a plain tap
/// gives.
enum ReactionType {
  like('like', '👍', 'Like'),
  love('love', '❤️', 'Love'),
  fire('fire', '🔥', 'Fire'),
  clap('clap', '👏', 'Clap'),
  haha('haha', '😂', 'Haha'),
  wow('wow', '😮', 'Wow');

  const ReactionType(this.wire, this.emoji, this.label);

  /// The name the API and Firestore use.
  final String wire;
  final String emoji;

  /// For buttons, menus and screen readers.
  final String label;

  /// A type from its wire name; null for anything else.
  static ReactionType? parse(Object? v) {
    if (v is! String) return null;
    for (final t in values) {
      if (t.wire == v) return t;
    }
    return null;
  }
}

/// What tapping the reaction button gives (a plain "Like").
const defaultReaction = ReactionType.like;

/// Most reactions shown next to the total ("👍🔥❤️ 12").
const reactionTopMax = 3;

/// People per page of the "who reacted" list.
const reactorPageSize = 50;

/// Most posts one state request asks about.
const reactionStateLimit = 50;

/// People per reaction type; types with nobody are absent.
typedef ReactionCounts = Map<ReactionType, int>;

/// One post's or comment's reactions, as everyone sees them.
class ReactionSummary {
  const ReactionSummary({
    this.counts = const {},
    this.total = 0,
    this.top = const [],
  });

  /// Only types with at least one person; never negative.
  final ReactionCounts counts;

  /// Everyone who reacted.
  final int total;

  /// The most used types (up to [reactionTopMax]), most first, ties in
  /// picker order.
  final List<ReactionType> top;

  static const empty = ReactionSummary();

  @override
  bool operator ==(Object other) =>
      other is ReactionSummary &&
      other.total == total &&
      _sameCounts(other.counts, counts);

  @override
  int get hashCode => Object.hash(total, counts.length);

  @override
  String toString() => 'ReactionSummary($total, $counts)';
}

bool _sameCounts(ReactionCounts a, ReactionCounts b) {
  if (a.length != b.length) return false;
  for (final e in a.entries) {
    if (b[e.key] != e.value) return false;
  }
  return true;
}

/// A whole number above 0 (JSON's `2.0` counts, as JavaScript's
/// `Number.isInteger` does); null for anything else.
int? _count(Object? v) {
  if (v is int) return v > 0 ? v : null;
  if (v is double && v.isFinite && v == v.roundToDouble() && v > 0) {
    return v.toInt();
  }
  return null;
}

/// A summary from stored counts (a parent's `reactionCounts`, or anything a
/// client got): a map keyed by wire name. Unknown types, non-numbers,
/// fractions and counts below 1 are dropped, so a bad or half-written
/// document can't show nonsense. (`summarizeReactions`.)
ReactionSummary summarizeReactions(Object? stored) {
  final counts = <ReactionType, int>{};
  var total = 0;
  if (stored is Map) {
    for (final type in ReactionType.values) {
      final n = _count(stored[type.wire]) ?? _count(stored[type]);
      if (n != null) {
        counts[type] = n;
        total += n;
      }
    }
  }
  final ranked =
      [
        for (final t in ReactionType.values)
          if (counts[t] != null) t,
      ]..sort((a, b) {
        final byCount = counts[b]!.compareTo(counts[a]!);
        return byCount != 0 ? byCount : a.index.compareTo(b.index);
      });
  return ReactionSummary(
    counts: Map.unmodifiable(counts),
    total: total,
    top: List.unmodifiable(ranked.take(reactionTopMax)),
  );
}

/// [counts] after one person goes from reaction [from] to [to] (null is no
/// reaction). The same type twice, or null to null, changes nothing. Never
/// goes below 0. Used for the optimistic update (`applyReaction`).
ReactionCounts applyReaction(
  ReactionCounts counts,
  ReactionType? from,
  ReactionType? to,
) {
  final next = {...summarizeReactions(counts).counts};
  if (from == to) return next;
  if (from != null) {
    final n = (next[from] ?? 0) - 1;
    if (n > 0) {
      next[from] = n;
    } else {
      next.remove(from);
    }
  }
  if (to != null) next[to] = (next[to] ?? 0) + 1;
  return next;
}

/// The caller's reaction and the totals for one post.
class ReactionState {
  const ReactionState({
    this.myReaction,
    this.reactions = ReactionSummary.empty,
    this.canListReactors = true,
  });

  final ReactionType? myReaction;
  final ReactionSummary reactions;

  /// Whether the caller may open "who reacted" (team posts only; the API
  /// refuses it to some viewers). Missing (an older API) means true.
  final bool canListReactors;

  /// From `GET /v1/posts/state` (one entry) or `GET /v1/teams/posts/state`.
  /// An API older than reactions has only `liked` and `likeCount`: that is a
  /// 👍 each.
  static ReactionState fromJson(Map<String, Object?> json) {
    final mine = json.containsKey('myReaction')
        ? ReactionType.parse(json['myReaction'])
        : (json['liked'] == true ? ReactionType.like : null);
    final ReactionSummary summary;
    if (json['reactions'] is Map) {
      summary = summarizeReactions((json['reactions'] as Map)['counts']);
    } else {
      final n = _count(json['likeCount']);
      summary = n == null
          ? ReactionSummary.empty
          : summarizeReactions({ReactionType.like.wire: n});
    }
    return ReactionState(
      myReaction: mine,
      reactions: summary,
      canListReactors: json['canListReactors'] != false,
    );
  }
}

/// After `PUT|DELETE …/reaction`: the caller's reaction now, and the totals.
class ReactionResult {
  const ReactionResult({this.reaction, this.reactions = ReactionSummary.empty});

  final ReactionType? reaction;
  final ReactionSummary reactions;

  static ReactionResult fromJson(Map<String, Object?> json) => ReactionResult(
    reaction: ReactionType.parse(json['reaction']),
    reactions: summarizeReactions(json['counts']),
  );
}

/// One person on the "who reacted" list.
class Reactor {
  const Reactor({
    required this.uid,
    required this.name,
    this.photoUrl,
    required this.type,
  });

  final String uid;
  final String name;
  final String? photoUrl;
  final ReactionType type;

  static Reactor? fromJson(Object? v) {
    if (v is! Map) return null;
    final type = ReactionType.parse(v['type']);
    final uid = v['uid'];
    if (type == null || uid is! String || uid.isEmpty) return null;
    return Reactor(
      uid: uid,
      name: v['name'] is String ? v['name'] as String : '',
      photoUrl: v['photoUrl'] as String?,
      type: type,
    );
  }
}

/// A page of `GET …/reactions`: newest first; [next] goes back as `after`.
class ReactorPage {
  const ReactorPage({this.reactors = const [], this.next});

  final List<Reactor> reactors;
  final String? next;

  static ReactorPage fromJson(Map<String, Object?> json) => ReactorPage(
    reactors: [
      for (final r in (json['reactors'] as List?) ?? const [])
        ?Reactor.fromJson(r),
    ],
    next: json['next'] as String?,
  );
}

/// What can be reacted to: a person's post (a repost's original), a team
/// post, or a comment on either.
sealed class ReactionTarget {
  const ReactionTarget();

  /// A person's post. Pass a repost's original id ([UserPost.originalId]).
  const factory ReactionTarget.post(String postId) = PostTarget;
  const factory ReactionTarget.teamPost(String teamId, String postId) =
      TeamPostTarget;
  const factory ReactionTarget.comment(String postId, String commentId) =
      CommentTarget;
  const factory ReactionTarget.teamComment(
    String teamId,
    String postId,
    String commentId,
  ) = TeamCommentTarget;

  /// Unique across kinds: `user/{id}`, `team/{t}/{p}`, `comment/{p}/{c}`,
  /// `teamcomment/{t}/{p}/{c}`.
  String get key;

  /// The post a comment is on; a post is its own.
  ReactionTarget get post => this;

  bool get isComment => this is CommentTarget || this is TeamCommentTarget;

  @override
  bool operator ==(Object other) => other is ReactionTarget && other.key == key;

  @override
  int get hashCode => key.hashCode;
}

class PostTarget extends ReactionTarget {
  const PostTarget(this.postId);
  final String postId;
  @override
  String get key => 'user/$postId';
}

class TeamPostTarget extends ReactionTarget {
  const TeamPostTarget(this.teamId, this.postId);
  final String teamId;
  final String postId;
  @override
  String get key => 'team/$teamId/$postId';
}

class CommentTarget extends ReactionTarget {
  const CommentTarget(this.postId, this.commentId);
  final String postId;
  final String commentId;
  @override
  String get key => 'comment/$postId/$commentId';
  @override
  ReactionTarget get post => PostTarget(postId);
}

class TeamCommentTarget extends ReactionTarget {
  const TeamCommentTarget(this.teamId, this.postId, this.commentId);
  final String teamId;
  final String postId;
  final String commentId;
  @override
  String get key => 'teamcomment/$teamId/$postId/$commentId';
  @override
  ReactionTarget get post => TeamPostTarget(teamId, postId);
}

/// A team post's reference in a state request: `teamId/postId`.
String teamPostRef(String teamId, String postId) => '$teamId/$postId';
