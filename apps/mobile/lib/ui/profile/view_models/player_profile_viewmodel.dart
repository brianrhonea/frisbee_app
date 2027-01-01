import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/direct_message/direct_message_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/profile/profile_repository.dart';
import '../../../data/repositories/stats/stats_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../data/services/file_picker_service.dart';
import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/cover_presets.dart';
import '../../../domain/models/direct_message.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/follow_list.dart';
import '../../../domain/models/player_profile.dart';
import '../../../domain/models/roster_player.dart';
import '../../../domain/models/stats.dart';
import '../../../domain/models/team.dart';
import '../../../domain/models/user_post.dart';
import '../../posts/view_models/post_actions.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../core/ui/error_message.dart' show errorMessage;
import '../../follow/view_models/follow_viewmodel.dart';
import 'profile_edit_form.dart';
import '../../teams/view_models/team_home_viewmodel.dart' show pickPostImages;
import '../../../data/repositories/moderation/moderation_repository.dart';

/// A team whose roster has a spot linked to the user.
typedef LinkedSpot = ({Team team, RosterPlayer player});

/// A player's profile. Anyone sees what the player published; on their own
/// profile the player sees their stats computed live from the games of
/// every team whose roster they're linked to, and their app publishes the
/// parts they choose to show.
///
/// With [FollowRepository] and [UserPostRepository] it also shows follower
/// counts, the Follow button and the player's posts. With
/// [FilePickerService] the user can change their profile picture and
/// header photo.
class PlayerProfileViewModel extends ChangeNotifier {
  PlayerProfileViewModel({
    required this.uid,
    required ProfileRepository profileRepository,
    required AuthRepository authRepository,
    required TeamRepository teamRepository,
    required StatsRepository statsRepository,
    required DirectMessageRepository directMessageRepository,
    FollowRepository? followRepository,
    UserPostRepository? userPostRepository,
    NotificationRepository? notificationRepository,
    FilePickerService? filePicker,
    ModerationRepository? moderationRepository,
    DateTime Function()? clock,
  }) : _profiles = profileRepository,
       _clock = clock ?? DateTime.now,
       _picker = filePicker,
       _auth = authRepository,
       _teamRepo = teamRepository,
       _stats = statsRepository,
       _dms = directMessageRepository,
       _userPosts = userPostRepository,
       _followSlot = FollowSlot(
         followRepository: followRepository,
         notificationRepository: notificationRepository,
         authRepository: authRepository,
       ) {
    saveDetails = Command1<void, ProfileDetails>(_saveDetails);
    saveEdit = Command0<void>(_saveEdit);
    unlink = Command1<void, (String, String)>(
      (r) => _teamRepo.linkPlayer(r.$1, r.$2, null),
    );
    message = Command0<String>(_message);
    changeImage = Command1<void, (ProfileImage, {bool camera})>(_changeImage);
    removeImage = Command1<void, ProfileImage>(_removeImage);
    chooseCover = Command1<void, String>((id) => _changeCover(id));
    removeCover = Command0<void>(() => _changeCover(null));
    deletePost = Command1<void, String>(
      (id) async =>
          await _userPosts?.deletePost(id) ??
          Result.error(Exception('Posts are unavailable')),
    );
    if (_userPosts case final posts?) {
      actions = PostActions(
        userPostRepository: posts,
        authRepository: authRepository,
      )..addListener(notifyListeners);
      // Someone else's: public posts until their profile says this user
      // may see more (_watchPosts again from _watchProfile).
      _watchPosts(includePrivate: isMe);
    }
    if (followRepository != null) {
      _subs.add(
        followRepository.watchCounts(FollowTarget.userKey(uid)).listen((c) {
          _counts = c;
          notifyListeners();
        }, onError: (Object _) {}),
      );
      if (!isMe && _me.isNotEmpty) _loadFollowedBy(followRepository);
    }
    if (moderationRepository != null) {
      _subs.add(
        moderationRepository.watchStaff(uid).listen((s) {
          _staff = s;
          notifyListeners();
        }, onError: (Object _) {}),
      );
    }
    _watchProfile();
    // A new profile picture comes through the account.
    _watchesAccount = isMe;
    if (_watchesAccount) authRepository.addListener(notifyListeners);
    if (isMe) {
      _subs.add(
        _teamRepo.watchMyTeams(uid).listen(_onTeams, onError: (Object _) {}),
      );
    }
  }

  /// Whose profile this is.
  final String uid;
  final DateTime Function() _clock;

  /// This year, for "13 seasons".
  int get year => _clock().year;

  FollowedBy _followedBy = const FollowedBy();
  bool _disposed = false;

  /// People the member follows who follow this player; empty on their own
  /// profile and whenever it can't be read (an older server).
  FollowedBy get followedBy => _followedBy;

  /// Once per page: the answer is rate limited.
  Future<void> _loadFollowedBy(FollowRepository follows) async {
    final result = await follows.followedBy(uid);
    if (_disposed) return;
    if (result case Ok(:final value)) {
      _followedBy = value;
      notifyListeners();
    }
  }

  /// Whether Followers and Following open the lists: signed in, and your
  /// own, a public profile, or a private one that accepted you. The server
  /// decides again.
  bool get canOpenLists =>
      social && _me.isNotEmpty && (isMe || (_profile != null && !locked));

  bool _staff = false;

  /// Whether they're Stall 10 staff: a "Stall 10 staff" badge by the name.
  bool get isStaff => _staff;
  final ProfileRepository _profiles;
  final AuthRepository _auth;
  final TeamRepository _teamRepo;
  final StatsRepository _stats;
  final DirectMessageRepository _dms;
  final UserPostRepository? _userPosts;
  final FilePickerService? _picker;
  bool _watchesAccount = false;
  final FollowSlot _followSlot;
  final _downloads = <String, Future<Result<Uint8List>>>{};
  final List<StreamSubscription<Object?>> _subs = [];

  String get _me => _auth.currentUser?.uid ?? '';

  /// The signed-in user's own profile.
  bool get isMe => uid == _me;

  PlayerProfile? _profile;
  bool _profileLoaded = false;
  Object? _error;
  StreamSubscription<PlayerProfile?>? _profileSub;

  StreamSubscription<List<UserPost>>? _postsSub;
  bool? _postsIncludePrivate;

  /// Watches the player's posts: every one for the user's own profile or a
  /// private profile they're an accepted follower of (the rules check the
  /// follow), else public ones only.
  void _watchPosts({required bool includePrivate}) {
    final posts = _userPosts;
    if (posts == null || _postsIncludePrivate == includePrivate) return;
    _postsIncludePrivate = includePrivate;
    _postsSub?.cancel();
    _postsSub = posts
        .watchPostsBy(uid, includePrivate: includePrivate)
        .listen(
          (p) {
            _posts = p;
            _postsError = null;
            actions?.track(p);
            _postsLoaded = true;
            notifyListeners();
          },
          onError: (Object e) {
            _postsError = e;
            _postsLoaded = true;
            notifyListeners();
          },
        );
  }

  void _watchProfile() {
    _profileSub?.cancel();
    _profileSub = _profiles
        .watchProfile(uid)
        .listen(
          (p) {
            _profile = p;
            _profileLoaded = true;
            // The saved cover has reached us: show the stored one again.
            if (_optimisticCover?.saved ?? false) _optimisticCover = null;
            _watchPosts(
              includePrivate: isMe || (p != null && p.isPrivate && !p.locked),
            );
            _syncFollow();
            _maybePublish();
            notifyListeners();
          },
          onError: (Object e) {
            _error = e;
            _profileLoaded = true;
            notifyListeners();
          },
        );
  }

  FollowViewModel? _followed;
  bool _wasFollowing = false;

  /// Tells the Follow button whether it sends a request, and watches it so
  /// the profile opens up once the player accepts.
  void _syncFollow() {
    final p = _profile;
    if (isMe || p == null) return;
    final f = follow;
    if (f == null) return;
    if (_followed != f) {
      _followed?.removeListener(_onFollowChanged);
      _followed = f..addListener(_onFollowChanged);
      _wasFollowing = f.following;
    }
    f.requiresApproval = p.isPrivate;
  }

  void _onFollowChanged() {
    final now = _followed?.following ?? false;
    final became = now && !_wasFollowing;
    _wasFollowing = now;
    // Accepted: the private details are readable now (the rules check
    // the follow), so read them again.
    if (became && (_profile?.locked ?? false)) _watchProfile();
  }

  /// A private profile this user may not see beyond the name, username
  /// and photo.
  bool get locked => !isMe && (_profile?.locked ?? false);

  /// The profile is private (only accepted followers see more).
  bool get isPrivate => _profile?.isPrivate ?? false;

  bool get loaded => _profileLoaded && (!isMe || _teamsLoaded);
  Object? get error => _error;

  /// The published profile; null if the player has none.
  PlayerProfile? get profile => _profile;

  /// The name to show: the account's for the user, else the profile's.
  String get name =>
      isMe ? (_auth.currentUser?.label ?? '') : (_profile?.name ?? '');

  String? get photoUrl =>
      isMe ? _auth.currentUser?.photoUrl : _profile?.photoUrl;

  /// The wide photo across the top; null when there is none (the chosen or
  /// default design shows instead).
  String? get headerUrl => _optimisticCover != null
      ? _optimisticCover!.headerUrl
      : _profile?.headerUrl;

  /// The chosen ready-made cover design's id; null for none.
  String? get coverPreset => _optimisticCover != null
      ? _optimisticCover!.coverPreset
      : _profile?.coverPreset;

  /// What the header draws: the photo, else the chosen design, else the
  /// default design for this profile. Null until the profile has loaded.
  EffectiveCover? get cover => !_profileLoaded
      ? null
      : effectiveCover(
          headerUrl: headerUrl,
          coverPreset: coverPreset,
          docId: uid,
        );

  /// Whether the cover has a photo or a chosen design to remove.
  bool get hasCover =>
      (headerUrl ?? '').trim().isNotEmpty || (coverPreset ?? '').isNotEmpty;

  /// A cover change shown before the server has confirmed it ([saved] once
  /// it has; then the next profile update replaces it). Undone on error.
  ({String? headerUrl, String? coverPreset, bool saved})? _optimisticCover;

  /// Whether the user can change the pictures here: their own profile.
  bool get canEditImages => isMe && _picker != null;

  /// Whether a new picture can come straight from the camera.
  bool get canUseCamera => _picker?.canUseCamera ?? false;

  /// Their @username, without the @; null before they pick one.
  String? get username =>
      (isMe ? _auth.currentUser?.username : null) ?? _profile?.username;

  ProfileDetails get details => _profile?.details ?? const ProfileDetails();

  ProfileVisibility get visibility => details.visibility;

  /// What to show: the live summary on the user's own profile (all of it,
  /// hidden parts included), else what the player published.
  ProfileSummary get summary =>
      isMe ? _live : (_profile?.summary ?? const ProfileSummary());

  /// Whether others see the stats, teams and recent games. Always true
  /// for what another player published, since hidden parts aren't.
  bool get showsStats => isMe || visibility.stats;
  bool get showsTeams => isMe || visibility.teams;
  bool get showsGames => isMe || visibility.games;

  // Seasons and teams -----------------------------------------------------

  String? _statsTeam;

  /// Which team's numbers show: the Team filter's options and pick.
  ProfileStatsChoice get statsChoice =>
      ProfileStatsChoice.of(summary, _statsTeam);

  /// Narrows the numbers and season table to one team; null for all.
  void selectStatsTeam(String? teamId) {
    _statsTeam = teamId;
    notifyListeners();
  }

  /// Season → totals for the team picked, or every team.
  Map<String, StatTotals> get seasonTotals => statsChoice.seasons;

  /// Seasons with stats, newest first (for the team picked, if any).
  List<String> get seasons =>
      seasonTotals.keys.toList()..sort((a, b) => b.compareTo(a));

  String? _season;

  /// The season "By the numbers" shows; null for every season.
  String? get season => seasons.contains(_season) ? _season : null;

  void selectSeason(String? season) {
    _season = season;
    notifyListeners();
  }

  /// Totals for [season] (and the team picked).
  StatTotals get totals => switch (season) {
    final s? => seasonTotals[s] ?? const StatTotals(),
    null => career,
  };

  /// Every season added up (for the team picked).
  StatTotals get career =>
      seasonTotals.values.fold(const StatTotals(), (a, b) => a + b);

  TeamKind? _teamKind;

  /// The kind of team [shownTeams] is narrowed to; null for all.
  TeamKind? get teamKindFilter => _teamKind;

  /// How many of their teams are of each kind, in [TeamKind] order; only
  /// kinds they have.
  Map<TeamKind, int> get teamKindCounts {
    final counts = <TeamKind, int>{};
    for (final t in summary.teams) {
      counts[t.kind] = (counts[t.kind] ?? 0) + 1;
    }
    return {for (final k in TeamKind.values) k: ?counts[k]};
  }

  /// Whether their teams are of more than one kind to filter by.
  bool get filtersTeams => teamKindCounts.length > 1;

  /// Their teams, narrowed to [teamKindFilter].
  List<ProfileTeam> get shownTeams {
    final kind = filtersTeams ? _teamKind : null;
    return kind == null
        ? summary.teams
        : [
            for (final t in summary.teams)
              if (t.kind == kind) t,
          ];
  }

  void setTeamKindFilter(TeamKind? kind) {
    _teamKind = kind;
    notifyListeners();
  }

  /// Jersey number and position from the first team that has one.
  ProfileTeam? get primaryTeam =>
      summary.teams.where((t) => t.number != null).firstOrNull ??
      summary.teams.where((t) => t.kind == TeamKind.team).firstOrNull;

  // The user's own teams and stats ----------------------------------------

  bool _teamsLoaded = false;
  List<Team> _teams = const [];
  final Map<String, StreamSubscription<List<RosterPlayer>>> _rosterSubs = {};
  final Map<String, List<RosterPlayer>> _rosters = {};
  final Map<String, StreamSubscription<List<StatsGame>>> _gameSubs = {};
  final Map<String, List<StatsGame>> _games = {};
  ProfileSummary _live = const ProfileSummary();

  void _onTeams(List<Team> teams) {
    _teams = [...teams]..sort((a, b) => a.name.compareTo(b.name));
    _teamsLoaded = true;
    final ids = {for (final t in teams) t.id};
    for (final id in _rosterSubs.keys.toList()) {
      if (ids.contains(id)) continue;
      _rosterSubs.remove(id)?.cancel();
      _gameSubs.remove(id)?.cancel();
      _rosters.remove(id);
      _games.remove(id);
    }
    for (final t in teams.where((t) => !t.isCommunity)) {
      _rosterSubs[t.id] ??= _teamRepo
          .watchRoster(t.id)
          .listen(
            (r) {
              _rosters[t.id] = r;
              _watchGames(t.id);
              _recompute();
            },
            onError: (Object _) {
              _rosters[t.id] = const [];
              _recompute();
            },
          );
    }
    _recompute();
  }

  /// Follows a team's games once the user is linked to its roster.
  void _watchGames(String teamId) {
    if (_mine(teamId) == null || _gameSubs.containsKey(teamId)) return;
    _gameSubs[teamId] = _stats
        .watchGames(teamId)
        .listen(
          (g) {
            _games[teamId] = g;
            _recompute();
          },
          onError: (Object _) {
            _games[teamId] = const [];
            _recompute();
          },
        );
  }

  RosterPlayer? _mine(String teamId) =>
      _rosters[teamId]?.where((p) => p.userId == uid).firstOrNull;

  /// The user's roster spot on [team], if they've claimed one.
  RosterPlayer? linkedPlayer(Team team) => _mine(team.id);

  /// The roster spots linked to the user, by team. A team admin links
  /// people to spots; the user can only let go of their own.
  List<LinkedSpot> get linkedSpots => [
    for (final t in _teams)
      if (!t.isCommunity)
        if (_mine(t.id) case final p?) (team: t, player: p),
  ];

  /// Whether every linked team's games have loaded.
  bool get _statsLoaded =>
      _teams
          .where((t) => !t.isCommunity)
          .every((t) => _rosters.containsKey(t.id)) &&
      _gameSubs.keys.every(_games.containsKey);

  void _recompute() {
    final teams = <ProfileTeam>[];
    final seasons = <String, StatTotals>{};
    final teamSeasons = <String, Map<String, StatTotals>>{};
    final games = <ProfileGame>[];
    for (final t in _teams) {
      // The hidden official org stays out of the profile: the published
      // summary, the search tags and the screen's public teams list.
      if (t.hidden) continue;
      final mine = t.isCommunity ? null : _mine(t.id);
      final role = t.roleOf(uid);
      teams.add(
        ProfileTeam(
          id: t.id,
          name: t.name,
          kind: t.kind,
          subtitle: TeamListing.of(t).subtitle,
          role: role == null ? null : t.roleLabel(role),
          number: mine?.number,
          position: mine?.position.label,
        ),
      );
      if (mine == null) continue;
      for (final g in _games[t.id] ?? const <StatsGame>[]) {
        if (g.points.isEmpty) continue;
        final p = StatSheet.fromPoints(g.points).players[mine.id];
        if (p == null || (p.pointsPlayed == 0 && p.touches == 0)) continue;
        final line = StatTotals.fromPlayer(p);
        // The UTC year, as the API's team history counts seasons; a date
        // outside 1900-2100 is bad data and counts nothing (as on the API).
        final yearNumber = g.date.toUtc().year;
        if (yearNumber < 1900 || yearNumber > 2100) continue;
        final year = '$yearNumber';
        seasons[year] = (seasons[year] ?? const StatTotals()) + line;
        final mineByYear = teamSeasons[t.id] ??= {};
        mineByYear[year] = (mineByYear[year] ?? const StatTotals()) + line;
        games.add(
          ProfileGame(
            teamName: t.name,
            opponent: g.opponent,
            date: g.date,
            ourScore: g.ourScore,
            theirScore: g.theirScore,
            line: line,
          ),
        );
      }
    }
    games.sort((a, b) => b.date.compareTo(a.date));
    _live = ProfileSummary(
      teams: teams,
      seasons: seasons,
      teamSeasons: teamSeasons,
      games: games.take(ProfileSummary.maxGames).toList(),
    );
    _maybePublish();
    notifyListeners();
  }

  /// [_live] with the parts the user hides left out.
  ProfileSummary get _visibleLive {
    final v = visibility;
    return ProfileSummary(
      teams: v.teams ? _live.teams : const [],
      seasons: v.stats ? _live.seasons : const {},
      // Says which teams they're on, so only with both shown.
      teamSeasons: v.stats && v.teams ? _live.teamSeasons : const {},
      games: v.games ? _live.games : const [],
    );
  }

  bool _publishing = false;

  /// Publishing is a write, and stats change with every save while one of
  /// the user's games is tracked, so stats-only changes wait at least this
  /// long between publishes. Team and visibility changes go out at once.
  static const publishGap = Duration(seconds: 60);
  DateTime? _lastPublish;
  ProfileVisibility? _publishedVisibility;
  Timer? _publishLater;

  /// Keeps the published summary in step with the live one.
  Future<void> _maybePublish() async {
    final user = _auth.currentUser;
    if (!isMe || user == null || _publishing) return;
    if (_publishLater != null) return;
    if (!_profileLoaded || !_teamsLoaded || !_statsLoaded) return;
    // Users without a display name aren't in the directory.
    if ((user.displayName?.trim() ?? '').isEmpty) return;
    final visible = _visibleLive;
    final published = _profile?.summary ?? const ProfileSummary();
    if (_profile != null && visible.sameAs(published)) return;
    final last = _lastPublish;
    final statsOnly =
        _profile != null &&
        visibility == _publishedVisibility &&
        listEquals(visible.teams, published.teams);
    if (last != null && statsOnly) {
      final wait = publishGap - DateTime.now().difference(last);
      if (wait > Duration.zero) {
        _publishLater = Timer(wait, () {
          _publishLater = null;
          _maybePublish();
        });
        return;
      }
    }
    _lastPublish = DateTime.now();
    _publishedVisibility = visibility;
    _publishing = true;
    try {
      await _profiles.publishSummary(
        user,
        visible,
        tags: PlayerProfile(
          uid: uid,
          name: user.label,
          details: details,
          summary: visible,
        ).searchTags,
      );
    } finally {
      _publishing = false;
    }
  }

  // Editing in place -----------------------------------------------------

  ProfileEditForm? _form;
  Map<ProfileField, String> _fieldErrors = const {};
  String? _saveError;

  /// Edit mode: the profile page shows inline fields instead of the
  /// header text. Only on the user's own profile.
  bool get editing => _form != null;

  /// What's been typed so far; null unless [editing].
  ProfileEditForm? get form => _form;

  /// Whether the draft differs from what's saved (asks before discarding).
  bool get editDirty => _form?.dirty ?? false;

  /// Inline errors, by field, from the last Save.
  Map<ProfileField, String> get fieldErrors => _fieldErrors;

  /// Why the last Save failed when no one field is to blame.
  String? get saveError => _saveError;

  /// Their @username can't be changed once claimed.
  bool get usernameLocked => true;

  /// Puts the page in edit mode with a draft of what's saved.
  void startEditing() {
    if (!isMe || _form != null) return;
    _form = ProfileEditForm(name: name, details: details);
    _fieldErrors = const {};
    _saveError = null;
    notifyListeners();
  }

  /// Leaves edit mode and drops the draft. Photo changes were already
  /// saved when they were made.
  void discardEditing() {
    if (_form == null) return;
    _form = null;
    _fieldErrors = const {};
    _saveError = null;
    notifyListeners();
  }

  /// Changes a draft field; clears that field's error.
  void edit(void Function(ProfileEditForm form) change, [ProfileField? field]) {
    final f = _form;
    if (f == null) return;
    change(f);
    if (field != null && _fieldErrors.containsKey(field)) {
      _fieldErrors = {..._fieldErrors}..remove(field);
    }
    _saveError = null;
    notifyListeners();
  }

  /// Checks the draft, then saves the name (to the account) and the details
  /// with the repository methods Settings and the old Edit dialog used. On
  /// any error the page stays in edit mode with the error shown inline.
  late final Command0<void> saveEdit;

  Future<Result<void>> _saveEdit() async {
    final f = _form;
    if (f == null) return const Result.ok(null);
    _saveError = null;
    _fieldErrors = f.validate();
    if (_fieldErrors.isNotEmpty) {
      notifyListeners();
      return Result.error(Exception('Fix the highlighted fields'));
    }
    var renamed = false;
    if (f.nameChanged) {
      final r = await _auth.updateDisplayName(f.name);
      if (r is Error<void>) {
        _fieldErrors = {ProfileField.name: errorMessage(r.error)};
        notifyListeners();
        return r;
      }
      f.baseName = f.name;
      renamed = true;
    }
    if (f.detailsChanged) {
      final d = f.details;
      final r = await _saveDetails(
        d,
        displayName: renamed ? f.name.trim() : null,
      );
      if (r is Error<void>) {
        _saveError = errorMessage(r.error);
        notifyListeners();
        return r;
      }
      f.baseDetails = d;
    }
    _form = null;
    notifyListeners();
    return const Result.ok(null);
  }

  // Commands -------------------------------------------------------------

  /// Saves the user's bio, details and what others may see.
  late final Command1<void, ProfileDetails> saveDetails;

  /// Unlinks the user from roster spot (teamId, playerId), so its stats
  /// stop counting on their profile. Only a team admin can link them again.
  late final Command1<void, (String, String)> unlink;

  /// Opens a direct-message conversation with this player; the result is
  /// its id.
  late final Command0<String> message;

  /// Lets the screen edit a picked header photo (the cover crop) before it
  /// uploads; null result means the user cancelled. Unset: the photo
  /// uploads as picked.
  Future<NewAttachment?> Function(NewAttachment picked)? headerEditor;

  /// Picks a new profile picture or header (from the camera when
  /// `camera`), uploads it and shows it. Picking nothing changes nothing.
  late final Command1<void, (ProfileImage, {bool camera})> changeImage;

  /// Goes back to no profile picture, or the default banner.
  late final Command1<void, ProfileImage> removeImage;

  /// Picks the ready-made cover design with this id (which replaces the
  /// header photo). Shown at once; undone if saving fails.
  late final Command1<void, String> chooseCover;

  /// Removes the header photo or chosen design, back to the default design.
  /// Shown at once; undone if saving fails.
  late final Command0<void> removeCover;

  var _coverBusy = false;

  Future<Result<void>> _changeCover(String? id) async {
    final me = _auth.currentUser;
    if (!canEditImages || me == null) {
      return Result.error(Exception('Only you can change your cover.'));
    }
    if (_coverBusy) return const Result.ok(null);
    final photo = id == null && (headerUrl ?? '').trim().isNotEmpty
        ? headerUrl
        : null;
    if (id == null && !hasCover) return const Result.ok(null);
    // The photo a design replaces (the server deletes its file; this covers
    // a write made without the API).
    final replaced = id != null && (headerUrl ?? '').trim().isNotEmpty
        ? headerUrl
        : null;
    _coverBusy = true;
    _optimisticCover = (headerUrl: null, coverPreset: id, saved: false);
    notifyListeners();
    try {
      // Removing a photo goes through the header write; a design change,
      // and removing a design, through the identity route.
      final result = photo != null
          ? await _profiles.setHeader(me, null)
          : await _profiles.setCoverPreset(me, id);
      if (result is Error) {
        _optimisticCover = null;
        return result;
      }
      if (photo ?? replaced case final old?) {
        unawaited(_profiles.deleteImage(old));
      }
      final shown = _profile;
      final o = _optimisticCover;
      if (o != null &&
          shown != null &&
          (shown.headerUrl ?? '').isEmpty == (o.headerUrl ?? '').isEmpty &&
          shown.coverPreset == o.coverPreset) {
        _optimisticCover = null;
      } else if (o != null) {
        _optimisticCover = (
          headerUrl: o.headerUrl,
          coverPreset: o.coverPreset,
          saved: true,
        );
      }
      return result;
    } finally {
      _coverBusy = false;
      notifyListeners();
    }
  }

  // Follows and posts -----------------------------------------------------

  /// Whether this profile shows posts and follows at all.
  bool get social => _userPosts != null;

  List<UserPost> _posts = const [];
  bool _postsLoaded = false;
  Object? _postsError;
  FollowCounts _counts = const FollowCounts();

  /// The player's posts, newest first; none on a locked profile.
  List<UserPost> get posts => locked ? const [] : _posts;

  /// Likes and reposts, and the posts reposts show; null without posts.
  PostActions? actions;
  bool get postsLoaded => _postsLoaded;
  Object? get postsError => _postsError;

  /// How many posts the Posts tile counts: the posts the list shows, which
  /// the query caps at [postCountCap] (the rules' list limit).
  static const postCountCap = 50;

  /// The Posts tile's number ("50+" at the cap), or null to hide the tile:
  /// still loading, failed, no posts here, or a locked profile.
  String? get postCountLabel {
    final n = _postCount;
    if (n == null) return null;
    return n >= postCountCap ? '$postCountCap+' : '$n';
  }

  /// A locked profile's posts can't be read, so the API counts them.
  int? get _postCount {
    if (!social) return null;
    if (locked) return _followedBy.posts;
    return _postsLoaded && _postsError == null ? _posts.length : null;
  }

  /// "Post" or "Posts" for [postCountLabel].
  String get postCountCaption => _postCount == 1 ? 'Post' : 'Posts';

  int get followers => _counts.followers;
  int get following => _counts.following;

  /// The Follow button; null on the user's own profile, and until the
  /// profile loads.
  FollowViewModel? get follow => isMe || !_profileLoaded
      ? null
      : _followSlot.of(FollowTarget.user(uid, name, photoUrl: photoUrl));

  /// Deletes one of the user's own posts, by id.
  late final Command1<void, String> deletePost;

  /// A post photo's bytes, fetched once per photo.
  Future<Result<Uint8List>> imageData(ChatAttachment image) =>
      _downloads[image.path] ??=
          (_userPosts?.downloadImage(image) ??
                  Future.value(
                    Result<Uint8List>.error(Exception('No posts here')),
                  ))
              .then((r) {
                if (r is Error) _downloads.remove(image.path);
                return r;
              });

  Future<Result<void>> _saveDetails(
    ProfileDetails d, {
    String? displayName,
  }) async {
    var user = _auth.currentUser;
    if (user == null) return Result.error(Exception('Not signed in'));
    // Just renamed: the account's change can reach us a moment later, and
    // the profile must be written with the new name, not the old one.
    if (displayName != null) {
      user = AppUser(
        uid: user.uid,
        email: user.email,
        displayName: displayName,
        photoUrl: user.photoUrl,
        username: user.username,
      );
    }
    if ((user.displayName?.trim() ?? '').isEmpty) {
      return Result.error(
        Exception('Set a display name first, in Settings below.'),
      );
    }
    final v = d.visibility;
    return _profiles.saveDetails(
      user,
      d,
      tags: PlayerProfile(
        uid: uid,
        name: user.label,
        details: d,
        summary: ProfileSummary(teams: v.teams ? _live.teams : const []),
      ).searchTags,
    );
  }

  /// Shows [url] as [kind]: the profile picture on the account (which
  /// updates the profile and the people directory), the header on the
  /// profile.
  Future<Result<void>> _setImage(AppUser me, ProfileImage kind, String? url) =>
      switch (kind) {
        ProfileImage.photo => _auth.updatePhotoUrl(url),
        ProfileImage.header => _profiles.setHeader(me, url),
      };

  String? _imageUrl(ProfileImage kind) => switch (kind) {
    ProfileImage.photo => photoUrl,
    ProfileImage.header => headerUrl,
  };

  Future<Result<void>> _changeImage((ProfileImage, {bool camera}) r) async {
    final (kind, :camera) = r;
    final me = _auth.currentUser;
    final picker = _picker;
    if (!isMe || me == null || picker == null) {
      return Result.error(Exception('Only you can change your pictures.'));
    }
    // A header is cropped to a fixed 1500x500 afterwards, so it's picked at
    // full size rather than shrunk to 1920 first.
    final editor = kind == ProfileImage.header ? headerEditor : null;
    final picked = await pickPostImages(
      picker,
      camera: camera,
      compress: editor == null,
    );
    NewAttachment image;
    switch (picked) {
      case Error(:final error):
        return Result.error(error);
      case Ok(:final value) when value.isEmpty:
        return const Result.ok(null);
      case Ok(:final value):
        image = value.first;
    }
    if (editor != null) {
      final edited = await editor(image);
      if (edited == null) return const Result.ok(null);
      image = edited;
    }
    final old = _imageUrl(kind);
    final uploaded = await _profiles.uploadImage(me, kind, image);
    if (uploaded case Error(:final error)) return Result.error(error);
    final url = (uploaded as Ok<String>).value;
    final set = await _setImage(me, kind, url);
    if (set is Error) {
      unawaited(_profiles.deleteImage(url));
      return set;
    }
    if (old != null) unawaited(_profiles.deleteImage(old));
    return const Result.ok(null);
  }

  Future<Result<void>> _removeImage(ProfileImage kind) async {
    final me = _auth.currentUser;
    if (!isMe || me == null) {
      return Result.error(Exception('Only you can change your pictures.'));
    }
    final old = _imageUrl(kind);
    if (old == null) return const Result.ok(null);
    final result = await _setImage(me, kind, null);
    if (result is Ok) unawaited(_profiles.deleteImage(old));
    return result;
  }

  Future<Result<String>> _message() async {
    final me = _auth.currentUser;
    if (me == null) return Result.error(Exception('Not signed in'));
    return _dms.openConversation(
      me,
      UserProfile(uid: uid, name: name, photoUrl: photoUrl),
    );
  }

  @override
  void dispose() {
    _disposed = true;
    _publishLater?.cancel();
    _profileSub?.cancel();
    _postsSub?.cancel();
    _followed?.removeListener(_onFollowChanged);
    if (_watchesAccount) _auth.removeListener(notifyListeners);
    for (final s in [..._subs, ..._rosterSubs.values, ..._gameSubs.values]) {
      s.cancel();
    }
    saveDetails.dispose();
    saveEdit.dispose();
    unlink.dispose();
    message.dispose();
    changeImage.dispose();
    removeImage.dispose();
    chooseCover.dispose();
    removeCover.dispose();
    deletePost.dispose();
    actions
      ?..removeListener(notifyListeners)
      ..dispose();
    _followSlot.dispose();
    super.dispose();
  }
}
