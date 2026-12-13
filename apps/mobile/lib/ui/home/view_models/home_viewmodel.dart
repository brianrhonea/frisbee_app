import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import '../../../data/repositories/hosted_tournament/tournament_days.dart';
import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/draft/message_draft_repository.dart';
import '../../../data/repositories/event/event_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/meeting/meeting_repository.dart';
import '../../../data/repositories/outbox/outbox_repository.dart';
import '../../../data/repositories/post_comment/post_comment_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/repositories/team_post/team_post_repository.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../data/services/file_picker_service.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/feed_item.dart';
import '../../../domain/models/schedule_entry.dart';
import '../../../domain/models/team.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/models/user_post.dart';
import '../../../utils/command.dart';
import '../../../utils/pending_removals.dart';
import '../../../utils/result.dart';
import '../../posts/view_models/comment_drafts.dart';
import '../../posts/view_models/home_feed.dart';
import '../../posts/view_models/inline_composer_viewmodel.dart';
import '../../posts/view_models/post_actions.dart';
import '../../posts/view_models/post_detail_viewmodel.dart';
import '../../posts/view_models/suggested_feed.dart';
import '../../schedule/view_models/my_schedule.dart';
import '../../teams/view_models/team_home_viewmodel.dart' show pickPostImages;
import '../../teams/view_models/team_post_comments_viewmodel.dart';

/// A post to save on [teamId]'s page.
typedef FeedPostDraft = ({String teamId, PostDraft draft});

/// The new-member checklist on an empty For you feed, in order (the
/// website's onboardingSteps: same steps, same rules).
enum OnboardingStep {
  username('Pick a username'),
  join('Join or create a team'),
  find('Find a team or community near you'),
  follow('Follow people');

  const OnboardingStep(this.label);

  final String label;
}

/// A group the user approves members for, with people asking to join.
typedef PendingRequests = ({Team team, int count});

/// The one Home feed: the user's own posts and those of the people, teams
/// and tournaments they follow, every post of their teams and groups,
/// newest first, with what's coming up on their schedule beside it.
class HomeViewModel extends ChangeNotifier {
  HomeViewModel({
    required AuthRepository authRepository,
    required TeamRepository teamRepository,
    required EventRepository eventRepository,
    MeetingRepository? meetingRepository,
    required TeamPostRepository teamPostRepository,
    required FollowRepository followRepository,
    required UserPostRepository userPostRepository,
    required FilePickerService filePicker,
    HostedTournamentRepository? tournamentRepository,
    PostCommentRepository? commentRepository,
    MessageDraftRepository? draftRepository,
    OutboxRepository? outboxRepository,
    DateTime Function()? clock,
  }) : _auth = authRepository,
       _comments = commentRepository,
       commentDrafts = CommentDrafts(draftRepository),
       _outbox = outboxRepository,
       _teamRepo = teamRepository,
       _posts = teamPostRepository,
       _userPosts = userPostRepository,
       _picker = filePicker,
       _clock = clock ?? DateTime.now {
    joinTeam = Command1<String, String>(_joinTeam);
    final me = authRepository.currentUser?.uid ?? '';
    if (tournamentRepository != null && me.isNotEmpty) {
      _days = TournamentDays(
        repository: tournamentRepository,
        teams: teamRepository.watchMyTeams(me),
        uid: me,
        clock: clock,
      )..addListener(notifyListeners);
    }
    savePost = Command1<void, FeedPostDraft>(_savePost);
    deletePost = Command1<void, TeamPostItem>(
      (p) => _posts.deletePost(p.teamId, p.post.id),
    );
    deleteUserPost = Command1<void, String>(_userPosts.deletePost);
    actions = PostActions(
      userPostRepository: userPostRepository,
      authRepository: authRepository,
    )..addListener(notifyListeners);
    feed = HomeFeed(
      uid: _auth.currentUser?.uid ?? '',
      followRepository: followRepository,
      teamRepository: teamRepository,
      teamPostRepository: teamPostRepository,
      userPostRepository: userPostRepository,
    )..addListener(_onPosts);
    suggested = SuggestedFeed(
      userPostRepository: userPostRepository,
      teamPostRepository: teamPostRepository,
    )..addListener(_onPosts);
    unawaited(suggested.refresh());
    composer = InlineComposerViewModel(
      authRepository: authRepository,
      userPostRepository: userPostRepository,
      teamPostRepository: teamPostRepository,
      followRepository: followRepository,
      filePicker: filePicker,
      audiences: () => postableTeams,
    );
    _feed = MySchedule(
      teamRepository: teamRepository,
      eventRepository: eventRepository,
      meetingRepository: meetingRepository,
      uid: _auth.currentUser?.uid,
      clock: _clock,
      upcomingOnly: true,
    )..addListener(_onFeed);
  }

  final AuthRepository _auth;
  final TeamRepository _teamRepo;
  final TeamPostRepository _posts;
  final UserPostRepository _userPosts;
  final PostCommentRepository? _comments;
  final FilePickerService _picker;
  final DateTime Function() _clock;
  final _downloads = <String, Future<Result<Uint8List>>>{};
  late final MySchedule _feed;

  /// Joins by invite code; result value is the team id.
  late final Command1<String, String> joinTeam;

  /// The composer at the top of the feed: a post to Everyone or, for a
  /// team the user manages, a team post, written in place.
  late final InlineComposerViewModel composer;

  /// Edits a post on one of the user's teams.
  late final Command1<void, FeedPostDraft> savePost;
  late final Command1<void, TeamPostItem> deletePost;

  /// Deletes one of the user's own posts, by id.
  late final Command1<void, String> deleteUserPost;

  /// Posts deleted from the feed, hidden while "Undo" is offered.
  late final removals = PendingRemovals<FeedItem>(
    keyOf: (item) => item.id,
    commit: (item) => switch (item) {
      UserPostItem(:final post) => deleteUserPost.execute(post.id),
      final TeamPostItem p => deletePost.execute(p),
    },
    onChange: notifyListeners,
  );

  /// Likes and reposts, and the posts reposts show.
  late final PostActions actions;

  AppUser? get user => _auth.currentUser;

  String get _uid => user?.uid ?? '';

  DateTime get now => _clock();

  /// First name for the greeting: the first word of the display name, or
  /// the part of the email before "@".
  String get firstName {
    final u = user;
    final name = u?.displayName?.trim() ?? '';
    if (name.isNotEmpty) return name.split(RegExp(r'\s+')).first;
    final email = u?.email ?? '';
    return email.contains('@') ? email.split('@').first : 'player';
  }

  // Teams ------------------------------------------------------------------

  List<Team> get teams => _feed.teams;

  /// False until the team list first loads, so the join card doesn't flash.
  bool get teamsLoaded => _feed.teamsLoaded;

  bool canEdit(Team team) => team.canEdit(_uid);

  /// The strip under the composer, by name. As on the Teams tab, a team
  /// one of the user's communities lists is reached through the community.
  List<Team> get stripTeams => [
    for (final t in teams)
      if (!(t.inCommunity &&
          teams.any((c) => c.id == t.orgId && c.linkedTeams.containsKey(t.id))))
        t,
  ]..sort((a, b) => a.name.compareTo(b.name));

  /// Teams the user may post on: those they own, coach or captain.
  List<Team> get postableTeams => teams.where(canEdit).toList();

  void _onFeed() {
    _watchJoinRequests();
    notifyListeners();
  }

  // Needs you ---------------------------------------------------------------

  /// Groups watched for join requests at most (one listener each).
  static const needsYouGroups = 10;

  final _requestSubs = <String, StreamSubscription<List<GroupJoinRequest>>>{};
  final _requestCounts = <String, int>{};

  /// Groups that approve who joins and teams that allow join requests
  /// (F26) the user may approve for (Manage members), by name: the only
  /// ones with join requests, and the rules let these members read them.
  List<Team> get _approvingGroups => ([
    for (final t in teams)
      if ((t.isPrivateGroup || t.allowJoinRequests) &&
          t.has(_uid, TeamPermission.manageMembers))
        t,
  ]..sort((a, b) => a.name.compareTo(b.name))).take(needsYouGroups).toList();

  void _watchJoinRequests() {
    final wanted = {for (final t in _approvingGroups) t.id};
    for (final id in _requestSubs.keys.toList()) {
      if (!wanted.contains(id)) {
        _requestSubs.remove(id)?.cancel();
        _requestCounts.remove(id);
      }
    }
    for (final id in wanted) {
      _requestSubs[id] ??= _teamRepo.watchJoinRequests(id).listen((r) {
        _requestCounts[id] = r.length;
        notifyListeners();
      }, onError: (Object _) => _requestCounts.remove(id));
    }
  }

  /// "Needs you": the groups with people asking to join, by name.
  List<PendingRequests> get needsYou => [
    for (final t in _approvingGroups)
      if ((_requestCounts[t.id] ?? 0) > 0)
        (team: t, count: _requestCounts[t.id]!),
  ];

  Future<Result<String>> _joinTeam(String code) async {
    final user = _auth.currentUser;
    if (user == null) return Result.error(Exception('Not signed in'));
    return _teamRepo.joinTeam(code, user);
  }

  // Posts ------------------------------------------------------------------

  /// Posts from the user, their teams and everything they follow.
  late final HomeFeed feed;

  /// Popular public posts mixed into the feed; never an error (see
  /// [SuggestedFeed]).
  late final SuggestedFeed suggested;

  bool get postsLoaded => feed.loaded;
  List<FeedItem> get posts => removals.visible(feed.items);

  /// The feed as shown: [posts] with a suggested post after every
  /// [suggestedEvery], and the rest after the last post once the feed has
  /// ended (`interleaveSuggested`).
  List<Placed<FeedItem, FeedItem>> get entries =>
      interleaveSuggested<FeedItem, FeedItem>(
        posts,
        removals.visible(suggested.items),
        mainKey: (m) => m.id,
        suggestedKey: (s) => s.id,
        mainEnded: feed.ended,
      );
  bool get hasMorePosts => feed.hasMore;
  bool get loadingMorePosts => feed.loadingMore;

  /// The For you feed (or the follows and teams behind it) failed to load,
  /// so "caught up" and "no posts" would be untrue.
  bool get postsError => feed.error;
  void loadMorePosts() => feed.loadMore();

  /// Back to the newest posts (Home tapped again, or pulled down).
  Future<void> refreshFeed() async {
    // Cards ask again for the user's own reactions.
    actions.reactions.invalidate();
    await Future.wait([feed.refresh(), suggested.refresh()]);
  }

  /// Whether the user follows anything yet, for the empty feed's advice.
  bool get followsAnything => feed.follows.isNotEmpty;

  /// No username yet (the router asks for one first, so rarely).
  bool get needsUsername => _auth.needsUsername;

  /// The checklist's steps and whether each is done: a username; joining
  /// or creating a team and finding one are done once on any team (by
  /// code, by finding it or by creating it); following once following
  /// anything.
  List<(OnboardingStep, bool)> get onboarding => [
    (OnboardingStep.username, !needsUsername),
    (OnboardingStep.join, teams.isNotEmpty),
    (OnboardingStep.find, teams.isNotEmpty),
    (OnboardingStep.follow, followsAnything),
  ];

  /// The checklist shows on an empty For you feed until every step is done.
  bool get showOnboarding =>
      postsLoaded &&
      teamsLoaded &&
      posts.isEmpty &&
      onboarding.any((s) => !s.$2);

  // Posts, continued -------------------------------------------------------

  /// Comments written and not sent, kept while Home is open, so a comments
  /// sheet closed and opened again for the same post still has them.
  final CommentDrafts commentDrafts;

  final OutboxRepository? _outbox;

  /// Changes when the device goes offline or back (for a comments sheet's
  /// offline strip); null without the outbox.
  Listenable? get connectivity => _outbox;

  /// Whether the app can't reach the network now.
  bool get offline => _outbox != null && !_outbox.online;

  /// Whether comments are available (not in every test).
  bool get canOpenComments => _comments != null;

  /// The comments of a user's post for its sheet on Home (the sheet
  /// disposes it): the same view model as the post's page, without the
  /// page's "seen" notification clearing. Null without the comments API.
  PostDetailViewModel? commentsForPost(UserPost post) {
    final repo = _comments;
    if (repo == null) return null;
    return PostDetailViewModel(
      postId: post.id,
      userPostRepository: _userPosts,
      authRepository: _auth,
      commentRepository: repo,
    );
  }

  /// Whether the user may read and write the comments of [item]: the
  /// team's members (as on the team's own page).
  bool canCommentOnTeamPost(TeamPostItem item) => teamOf(item) != null;

  /// The comment thread of a team post for its sheet on Home (the sheet
  /// disposes it).
  TeamPostCommentsViewModel commentsForTeamPost(TeamPostItem item) =>
      TeamPostCommentsViewModel(
        teamId: item.teamId,
        postId: item.post.id,
        repository: _posts,
        reactions: actions.reactions,
        uid: _uid,
        canModerate: canEditPost(item),
      );

  /// The team behind [item] if the user is on it.
  Team? teamOf(TeamPostItem item) =>
      teams.where((t) => t.id == item.teamId).firstOrNull;

  /// Whether the user may edit or delete [item].
  bool canEditPost(TeamPostItem item) => teamOf(item)?.canEdit(_uid) ?? false;

  Future<Result<void>> _savePost(FeedPostDraft d) async {
    final me = _auth.currentUser;
    if (me == null) return Result.error(Exception('Not signed in'));
    return _posts.savePost(d.teamId, d.draft, me);
  }

  /// Lets an admin pick photos for a post; empty when cancelled.
  Future<Result<List<NewAttachment>>> pickImages({bool camera = false}) =>
      pickPostImages(_picker, camera: camera);

  /// Whether posts can take a photo with the camera here.
  bool get canUseCamera => _picker.canUseCamera;

  /// A post photo's bytes, fetched once per photo.
  /// People's photos are under `users/`, team posts' under `teams/`.
  Future<Result<Uint8List>> imageData(ChatAttachment image) =>
      _downloads[image.path] ??=
          (image.path.startsWith('users/')
                  ? _userPosts.downloadImage(image)
                  : _posts.downloadImage(image))
              .then((r) {
                if (r is Error) _downloads.remove(image.path);
                return r;
              });

  // Schedule ---------------------------------------------------------------

  /// The next event of one of the user's teams, for the "Up next" card.
  TournamentDays? _days;

  /// The user's teams on a tournament day (today, or this evening for
  /// tomorrow): shown in place of the next event.
  List<TeamTournamentDay> get tournamentDays => _days?.days ?? const [];

  /// How many cards "Coming up" shows in all, tournament-day cards included.
  static const comingUpLimit = 3;

  /// The soonest events that haven't ended, across team, personal and
  /// shared-calendar events, strictly by start time (the event id breaks a
  /// tie), up to [comingUpLimit] in all. On a tournament day its card takes
  /// the first spot, so fewer events follow, and that tournament's own
  /// events are left out. The first one is the "up next" card on wide
  /// screens; phone and wide use this same list.
  List<ScheduleEntry> get comingUp {
    final days = tournamentDays;
    final inDay = {for (final d in days) d.tournament.id};
    final list =
        _feed
            .upcoming()
            .where((e) => !inDay.contains(e.event.tournamentId))
            .toList()
          ..sort((a, b) {
            final byStart = a.event.startsAt.compareTo(b.event.startsAt);
            if (byStart != 0) return byStart;
            final byId = a.event.id.compareTo(b.event.id);
            return byId != 0 ? byId : a.key.compareTo(b.key);
          });
    final slots = (comingUpLimit - days.length).clamp(0, comingUpLimit);
    return list.take(slots).toList();
  }

  /// What the "Coming up" badge counts: the cards listed.
  int get comingUpCount => tournamentDays.length + comingUp.length;

  /// [team]'s next event that hasn't ended.
  ScheduleEntry? nextEventFor(Team team) =>
      _feed.upcoming().where((e) => e.team?.id == team.id).firstOrNull;

  void _onPosts() {
    actions.track([
      for (final item in feed.items)
        if (item case UserPostItem(:final post)) post,
      for (final item in suggested.items)
        if (item case UserPostItem(:final post)) post,
    ]);
    notifyListeners();
  }

  @override
  void dispose() {
    removals.flush(
      (item) => switch (item) {
        UserPostItem(:final post) => _userPosts.deletePost(post.id),
        final TeamPostItem p => _posts.deletePost(p.teamId, p.post.id),
      },
    );
    _feed
      ..removeListener(_onFeed)
      ..dispose();
    _days
      ?..removeListener(notifyListeners)
      ..dispose();
    for (final sub in _requestSubs.values) {
      sub.cancel();
    }
    suggested
      ..removeListener(_onPosts)
      ..dispose();
    feed
      ..removeListener(_onPosts)
      ..dispose();
    joinTeam.dispose();
    composer.dispose();
    savePost.dispose();
    deletePost.dispose();
    deleteUserPost.dispose();
    actions
      ..removeListener(notifyListeners)
      ..dispose();
    super.dispose();
  }
}
