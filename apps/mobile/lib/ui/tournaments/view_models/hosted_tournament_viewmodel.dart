import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart' show FirebaseException;

import '../../posts/view_models/reactions_controller.dart';
import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/services/api_client.dart' show ApiException;
import '../../../data/services/pending_ids.dart';
import '../../../data/repositories/team_post/team_post_repository.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/group_tournament.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team.dart';
import '../../../domain/models/team_post.dart';
import '../../../domain/models/tournament_live_gate.dart';
import '../../../domain/tournament_dashboard.dart';
import '../../../domain/tournament_engine/format_switch.dart';
import '../../../domain/tournament_engine/generator.dart';
import '../../../domain/tournament_engine/progress.dart';
import '../../../domain/tournament_engine/standings.dart';
import '../../../data/repositories/payment/payment_repository.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../follow/view_models/follow_viewmodel.dart';
import '../../../data/repositories/tournament_chat/tournament_chat_repository.dart';

typedef HostedScore = ({String gameId, int scoreA, int scoreB});
typedef EntryApplication = ({
  String teamId,
  String divisionId,
  List<String> captainIds,
});
typedef EntryDecision = ({TournamentEntry entry, EntryStatus status});

/// What the user may do with a game.
enum HostedGameAction {
  /// A captain enters the score.
  report,

  /// The other captain's report waits for this captain.
  confirm,

  /// This captain reported; the other has to confirm.
  awaiting,
}

/// A hosted tournament's page: overview, teams and bids, seeding,
/// schedules, results and news. The host's managers (Manage events) run
/// it; team admins apply and pick captains; captains report scores;
/// everyone else follows along.
/// A team can't register for a division with fewer than its
/// [TournamentDivision.effectiveMinRoster] players on its roster.
class RosterTooSmallException implements Exception {
  const RosterTooSmallException(this.teamName, this.players, this.minimum);

  final String teamName;
  final int players;
  final int minimum;

  @override
  String toString() =>
      '$teamName needs at least $minimum players on its '
      "roster to register (it has $players). Add players on the team's "
      'Roster tab, then try again.';
}

class HostedTournamentViewModel extends ChangeNotifier {
  HostedTournamentViewModel({
    required this.tournamentId,
    required HostedTournamentRepository tournamentRepository,
    required TeamRepository teamRepository,
    required AuthRepository authRepository,
    TeamPostRepository? postRepository,
    FollowRepository? followRepository,
    NotificationRepository? notificationRepository,
    PaymentRepository? paymentRepository,
    TournamentChatRepository? chatRepository,
    DateTime Function()? now,
    Duration clockTick = const Duration(minutes: 1),
  }) : _repo = tournamentRepository,
       _paymentsApi = paymentRepository,
       _chats = chatRepository,
       _teams = teamRepository,
       _posts = postRepository,
       reactions = postRepository == null
           ? null
           : ReactionsController(backend: postRepository.reactions),
       _now = now ?? DateTime.now,
       _auth = authRepository,
       _uid = authRepository.currentUser?.uid ?? '',
       _followSlot = FollowSlot(
         followRepository: followRepository,
         notificationRepository: notificationRepository,
         authRepository: authRepository,
       ) {
    setStatus = Command1<void, HostedStatus>(
      (s) => _repo.setStatus(tournamentId, s),
    );
    apply = Command1<void, EntryApplication>(_apply);
    reserveSpot = Command1<String, ({String name, String divisionId})>(
      _reserveSpot,
    );
    invite = Command1<void, ({TeamListing team, String divisionId})>(_invite);
    inviteAgain = Command1<void, TournamentEntry>(_inviteAgain);
    decide = Command1<void, EntryDecision>(_decide);
    updateCaptains =
        Command1<void, ({TournamentEntry entry, List<String> captainIds})>(
          _updateCaptains,
        );
    setPaid = Command1<void, ({String teamId, bool paid})>(_setPaid);
    setPaymentNote = Command1<void, ({String teamId, String note})>(
      _setPaymentNote,
    );
    refund = Command1<void, String>(_refund);
    openChat = Command1<String, String?>(_openChat);
    saveSeeds = Command1<void, List<String>>(_saveSeeds);
    publish = Command0<void>(_publish);
    confirmSeeds = Command1<void, String>(_confirmSeeds);
    publishAll = Command0<void>(_publishAll);
    report = Command1<void, HostedScore>(_report);
    confirm = Command1<void, GroupGame>(_confirm);
    setFinalScore = Command1<void, HostedScore>(_setFinalScore);
    liveScore = Command1<void, String>(_sendLive);
    stopLive = Command1<void, String>(_stopLive);
    seedBracket = Command0<void>(_seedBracket);
    delete = Command0<void>(() => _repo.deleteTournament(tournamentId));
    saveDivision = Command1<void, TournamentDivision>(_saveDivision);
    deleteDivision = Command1<void, String>(_deleteDivision);
    createTeams = Command1<void, String>(_createTeams);
    postNews = Command1<void, ({String title, String body})>(_postNews);
    _subs = [
      _repo.watchTournament(tournamentId).listen((t) {
        final hostChanged = t?.hostId != _tournament?.hostId;
        _tournament = t;
        _loaded = true;
        if (hostChanged && t != null) _watchHost(t);
        _pickDivision();
        notifyListeners();
      }, onError: _onError),
      _repo.watchDivisions(tournamentId).listen((d) {
        _divisions = {for (final x in d) x.id: x};
        _watchPublished();
        _pickDivision();
        _syncCaptains();
        notifyListeners();
      }, onError: (Object _) {}),
      _repo.watchEntries(tournamentId).listen((e) {
        _entries = e;
        _pickDivision();
        _watchMyPayments();
        _dropWithdrawn();
        _syncCaptains();
        notifyListeners();
      }, onError: (Object _) {}),
      if (_uid.isNotEmpty)
        _teams.watchMyTeams(_uid).listen((teams) {
          _myTeams = teams;
          _pickDivision();
          _watchMyPayments();
          notifyListeners();
        }, onError: (Object _) {}),
    ];
    _clockTick = clockTick;
  }

  // Whether the event shows as live depends on the clock (from its first
  // game's time), so while something listens, look again every minute and
  // redraw when it changed.
  late final Duration _clockTick;
  Timer? _clock;
  bool _wasLive = false;

  @override
  void addListener(VoidCallback listener) {
    super.addListener(listener);
    _clock ??= Timer.periodic(_clockTick, (_) {
      final live = isLiveNow;
      if (live == _wasLive) return;
      _wasLive = live;
      notifyListeners();
    });
    _wasLive = isLiveNow;
  }

  @override
  void removeListener(VoidCallback listener) {
    super.removeListener(listener);
    if (!hasListeners) {
      _clock?.cancel();
      _clock = null;
    }
  }

  final String tournamentId;
  final HostedTournamentRepository _repo;
  final TeamRepository _teams;
  final TeamPostRepository? _posts;

  /// The user's reactions on the host's news; null without posts.
  final ReactionsController? reactions;
  final DateTime Function() _now;

  /// The page's clock (tests set it): which league week opens first.
  DateTime now() => _now();
  final AuthRepository _auth;
  final String _uid;
  final FollowSlot _followSlot;
  late final List<StreamSubscription<Object?>> _subs;
  StreamSubscription<Team?>? _hostSub;
  StreamSubscription<List<EntryPayment>>? _paymentsSub;
  StreamSubscription<List<TeamPost>>? _newsSub;
  StreamSubscription<List<GroupGame>>? _gamesSub;
  final _myPaymentSubs = <String, StreamSubscription<EntryPayment?>>{};
  final _publishedSubs = <String, StreamSubscription<List<GroupGame>>>{};
  final _published = <String, bool>{};

  /// Every division's games as last seen (the dashboards read across
  /// divisions; the selected division's are also in [games]).
  final _divisionGames = <String, List<GroupGame>>{};
  bool _pickedByUser = false;

  HostedTournament? _tournament;
  Team? _host;
  Map<String, TournamentDivision> _divisions = const {};
  List<TournamentEntry> _entries = const [];
  Map<String, EntryPayment> _payments = const {};
  final PaymentRepository? _paymentsApi;
  final TournamentChatRepository? _chats;

  /// Opens a chat with the organizers and returns its conversation: the
  /// Captains' channel (null), or a team's thread ([teamId]).
  late final Command1<String, String?> openChat;

  Future<Result<String>> _openChat(String? teamId) {
    final chats = _chats;
    if (chats == null) {
      return Future.value(
        Result.error(Exception("Chats aren't available in this build.")),
      );
    }
    return teamId == null
        ? chats.openCaptains(tournamentId)
        : chats.openTeam(tournamentId, teamId);
  }

  /// Entries the user is a captain of (an admin of the team, or one of its
  /// listed captains) that are in: applied, accepted or waitlisted
  /// (tournamentChatStatuses). Their captains are in the chats with the
  /// organizers; invited teams aren't until they apply.
  List<TournamentEntry> get myChatEntries => [
    for (final e in _entries)
      if (_chatStatuses.contains(e.status) &&
          (myAdminTeams.any((t) => t.id == e.teamId) ||
              (e.captainIds.contains(_uid) &&
                  _myTeams.any((t) => t.id == e.teamId))))
        e,
  ];

  static const _chatStatuses = {
    EntryStatus.applied,
    EntryStatus.accepted,
    EntryStatus.waitlisted,
  };

  /// Whether an entry's captains can message the organizers about it.
  static bool inChats(TournamentEntry e) => _chatStatuses.contains(e.status);

  /// Whether the user is in the Captains' channel: an organizer, or one of
  /// the captains picked with an entered team's roster (team admins who
  /// aren't captains only have their team's own thread).
  bool get inCaptainsChannel =>
      isManager ||
      myChatEntries.any(
        (e) =>
            e.captainIds.contains(_uid) &&
            _myTeams.any((t) => t.id == e.teamId),
      );

  /// Whether to show the chats with the organizers: the API is there, the
  /// tournament is out, and the user organizes it or captains a team in it.
  bool get offersChats =>
      (_chats?.available ?? false) &&
      (_tournament?.status ?? HostedStatus.draft) != HostedStatus.draft &&
      (_tournament?.takesTeams ?? false) &&
      (isManager || myChatEntries.isNotEmpty);
  List<Team> _myTeams = const [];
  List<TeamPost> _news = const [];
  String? _divisionId;
  List<GroupGame> _games = const [];
  bool _loaded = false;
  Object? _error;

  late final Command1<void, HostedStatus> setStatus;
  late final Command1<void, EntryApplication> apply;

  /// Starts a new team and reserves it a spot (events that take both
  /// players and teams). Returns the new team's id, for inviting players.
  late final Command1<String, ({String name, String divisionId})> reserveSpot;
  late final Command1<void, ({TeamListing team, String divisionId})> invite;

  /// Invites a team again once its invite expired, with a new reply-by time.
  late final Command1<void, TournamentEntry> inviteAgain;
  late final Command1<void, EntryDecision> decide;
  late final Command1<void, ({TournamentEntry entry, List<String> captainIds})>
  updateCaptains;
  late final Command1<void, ({String teamId, bool paid})> setPaid;

  /// The host's note on a team's payment ("Check #1042").
  late final Command1<void, ({String teamId, String note})> setPaymentNote;

  /// Refunds a team's fee paid online (organizers; the payment record then
  /// says so).
  late final Command1<void, String> refund;
  late final Command1<void, List<String>> saveSeeds;
  late final Command0<void> publish;
  late final Command1<void, HostedScore> report;
  late final Command1<void, GroupGame> confirm;
  late final Command1<void, HostedScore> setFinalScore;

  /// Sends running scores (from a game, by id) until the server has the
  /// last one asked for on every game ([setLive] calls it).
  late final Command1<void, String> liveScore;

  /// Takes a game's running score off (by id).
  late final Command1<void, String> stopLive;
  late final Command0<void> seedBracket;
  late final Command0<void> delete;
  late final Command1<void, TournamentDivision> saveDivision;
  late final Command1<void, String> deleteDivision;
  late final Command1<void, String> createTeams;
  late final Command1<void, ({String title, String body})> postNews;

  List<Command<void>> get commands => [
    setStatus,
    apply,
    invite,
    decide,
    updateCaptains,
    setPaid,
    saveSeeds,
    publish,
    confirmSeeds,
    publishAll,
    report,
    confirm,
    setFinalScore,
    liveScore,
    stopLive,
    seedBracket,
    delete,
    saveDivision,
    deleteDivision,
    createTeams,
    postNews,
  ];

  bool get loaded => _loaded || _error != null;
  Object? get error => _error;
  HostedTournament? get tournament => _tournament;
  String get uid => _uid;
  List<TeamPost> get news => _news;

  bool _newsLoaded = false;
  Object? _newsError;

  /// Whether the host's posts have loaded (or can't: no post repository,
  /// or an error). "Latest from the host" shows a spinner until then.
  bool get newsLoaded => _posts == null || _newsLoaded || _newsError != null;

  /// Why the host's posts couldn't load, or null.
  Object? get newsError => _newsError;

  void _onError(Object e) {
    _error = e;
    notifyListeners();
  }

  /// The tournament's Follow button.
  FollowViewModel? get follow {
    final t = _tournament;
    return _followSlot.of(
      t == null ? null : FollowTarget.tournament(t.hostId, t.id, t.name),
    );
  }

  void _watchHost(HostedTournament t) {
    _hostSub?.cancel();
    _hostSub = _teams.watchTeam(t.hostId).listen((h) {
      final wasManager = isManager;
      _host = h;
      if (isManager != wasManager) _watchPayments();
      notifyListeners();
    }, onError: (Object _) {});
    _newsSub?.cancel();
    _newsLoaded = false;
    _newsError = null;
    _newsSub = _posts
        ?.watchTournamentPosts(t.hostId, t.followKey)
        .listen(
          (p) {
            _news = p;
            _newsLoaded = true;
            _newsError = null;
            notifyListeners();
          },
          onError: (Object e) {
            _newsError = e;
            notifyListeners();
          },
        );
  }

  /// News goes out as a public post on the host's page, tagged with the
  /// tournament, so followers of either see it.
  bool get canPostNews =>
      _posts != null && (_host?.has(_uid, TeamPermission.manageTeam) ?? false);

  Future<Result<void>> _postNews(({String title, String body}) n) async {
    final t = _tournament;
    final me = _auth.currentUser;
    final posts = _posts;
    if (t == null || me == null || posts == null) {
      return Result.error(Exception("Can't post here."));
    }
    if (n.body.trim().isEmpty && n.title.trim().isEmpty) {
      return Result.error(Exception('Write something first.'));
    }
    return posts.savePost(
      t.hostId,
      PostDraft(
        post: TeamPost(
          id: '',
          title: n.title.trim(),
          body: n.body.trim(),
          isPublic: true,
          tournamentKey: t.followKey,
        ),
      ),
      me,
    );
  }

  /// Loads a news post's photo.
  Future<Result<Uint8List>> loadImage(ChatAttachment image) =>
      _posts?.downloadImage(image) ??
      Future.value(Result.error(Exception('Photos are unavailable.')));

  /// Teams in the directory matching [query], to invite.
  Future<Result<List<TeamListing>>> searchTeams(String query) async {
    final r = await _teams.searchTeams(query);
    return switch (r) {
      Ok(:final value) => Result.ok([
        for (final t in value)
          if (t.kind == TeamKind.team) t,
      ]),
      Error(:final error) => Result.error(error),
    };
  }

  // ---- Roles --------------------------------------------------------------

  /// The host's members with Manage events run the tournament.
  bool get isManager => _host?.has(_uid, TeamPermission.manageEvents) ?? false;

  /// Teams this user can enter: their teams (not groups) they manage.
  List<Team> get myAdminTeams => [
    for (final t in _myTeams)
      if (t.kind == TeamKind.team && t.has(_uid, TeamPermission.manageTeam)) t,
  ];

  /// Why [team] can't enter [division] of this event, or null (the shared
  /// entryFitProblem).
  String? fitProblem(Team team, TournamentDivision? division) =>
      entryFitProblem(
        team.fit,
        division,
        _tournament?.kind ?? HostedKind.tournament,
      );

  /// Why a searched [team] can't be invited into [divisionId], or null.
  String? inviteFitProblem(TeamListing team, String? divisionId) =>
      entryFitProblem(
        team.fit,
        _divisions[divisionId],
        _tournament?.kind ?? HostedKind.tournament,
      );

  Team? myTeam(String teamId) =>
      _myTeams.where((t) => t.id == teamId).firstOrNull;

  /// Entries of teams this user manages.
  List<TournamentEntry> get myEntries => [
    for (final e in _entries)
      if (myAdminTeams.any((t) => t.id == e.teamId)) e,
  ];

  /// Every entry and the divisions, as the dashboard selectors read them.
  List<DashEntry> get dashEntries => [
    for (final e in _entries) DashEntry.of(e),
  ];

  List<DashDivision> get dashDivisions => [
    for (final d in divisions) DashDivision.of(d),
  ];

  /// The latest posts from the host, newest first, without the automatic
  /// score posts (those are on the News tab).
  List<TeamPost> latestHostPosts([int limit = 3]) => [
    for (final p in _news)
      if (!p.isScoreKind) p,
  ].take(limit).toList();

  /// Per division, how many games are out (1 once its schedule is
  /// published; the count itself isn't loaded for every division).
  List<int> get divisionGameCounts => [
    for (final d in divisions) publishedIn(d.id) ? 1 : 0,
  ];

  /// Whether to show this event as live now (status live and the first
  /// game's time has come).
  bool get isLiveNow => _tournament?.isLiveAt(_now()) ?? false;

  /// Admin teams that haven't entered yet.
  List<Team> get teamsToEnter => [
    for (final t in myAdminTeams)
      if (!_entries.any(
        (e) => e.teamId == t.id && e.status != EntryStatus.withdrawn,
      ))
        t,
  ];

  /// Whether this user can apply now: registration is open and the
  /// tournament is public (invited teams answer their invite instead).
  bool get canApply {
    final t = _tournament;
    return t != null &&
        t.takesTeams &&
        t.status.acceptsEntries &&
        t.visibility == TournamentVisibility.public &&
        teamsToEnter.isNotEmpty &&
        divisions.isNotEmpty;
  }

  /// Whether [t] fits some division of this event.
  bool teamFits(Team t) =>
      eventFitProblem(
        t.fit,
        _divisions.values,
        _tournament?.kind ?? HostedKind.tournament,
      ) ==
      null;

  /// Whether the user could apply, but none of the teams they run fits
  /// any division (they see "Not able to register for this event").
  bool get cannotRegister => canApply && !teamsToEnter.any(teamFits);

  /// Whether the user can start a team here and reserve it a spot: events
  /// that take both players and teams, while registration is open.
  bool get canReserve {
    final t = _tournament;
    return t != null &&
        t.mixedEntry &&
        t.status.acceptsEntries &&
        t.visibility == TournamentVisibility.public &&
        divisions.isNotEmpty;
  }

  /// The user's team that's entered here, if any: someone on a registered
  /// team doesn't also sign up on their own (they'd end up on two teams).
  TournamentEntry? get myActiveEntry => _entries
      .where(
        (e) =>
            _myTeams.any((t) => t.id == e.teamId) &&
            (e.status == EntryStatus.applied ||
                e.status == EntryStatus.accepted ||
                e.status == EntryStatus.waitlisted),
      )
      .firstOrNull;

  /// The one action under the event info, on every tab (primaryAction in
  /// tournament_dashboard.dart, the Dart port of the shared selector):
  /// apply with a team, not able to register, reserve a spot, sign up to
  /// play, respond to an invite, or nothing. [signup] is the user's own
  /// player signup status (the signups view model's `mine`), for events
  /// that take players. An organizer gets what any viewer in their
  /// position would.
  PrimaryAction primaryActionFor({SignupStatus? signup}) {
    final t = _tournament;
    if (t == null) return const PrimaryNone(NoneReason.nothingToDo);
    return primaryAction(
      tournament: t,
      divisions: divisions,
      signedIn: _uid.isNotEmpty,
      myAdminTeams: [for (final m in myAdminTeams) DashTeam.of(m)],
      myTeamIds: [for (final m in _myTeams) m.id],
      entries: [for (final e in _entries) DashEntry.of(e)],
      signup: signup,
      now: _now(),
    );
  }

  /// How many players [teamId] still needs to reach its division's roster
  /// minimum, or null if that isn't known (only its admins see it).
  int? playersShort(String teamId) {
    final e = entryOf(teamId);
    final team = myTeam(teamId);
    if (e == null || team == null) return null;
    final min = _divisions[e.divisionId]?.effectiveMinRoster;
    if (min == null) return null;
    final short = min - team.members.length;
    return short > 0 ? short : 0;
  }

  // ---- Divisions and entries ---------------------------------------------

  /// In the tournament's order.
  List<TournamentDivision> get divisions => [
    for (final s in _tournament?.divisions ?? const <DivisionSummary>[])
      ?_divisions[s.id],
  ];

  TournamentDivision? divisionById(String? id) => _divisions[id];

  TournamentDivision? get division => _divisions[_divisionId];

  void selectDivision(String id) {
    if (id == _divisionId || !_divisions.containsKey(id)) return;
    _pickedByUser = true;
    _divisionId = id;
    _watchGames();
    notifyListeners();
  }

  /// Shows the user's own division until they pick another, else the
  /// first.
  void _pickDivision() {
    final mine = _pickedByUser ? null : myDivisionId;
    if (mine != null && mine != _divisionId) {
      _divisionId = mine;
      _watchGames();
      return;
    }
    if (_divisionId != null && _divisions.containsKey(_divisionId)) return;
    final first = divisions.firstOrNull;
    if (first == null) return;
    _divisionId = first.id;
    _watchGames();
  }

  /// Whether each division's schedule is out, for the host's checklist
  /// (the selected division's games are watched in full anyway).
  void _watchPublished() {
    for (final id in [..._publishedSubs.keys]) {
      if (!_divisions.containsKey(id)) {
        _publishedSubs.remove(id)?.cancel();
        _published.remove(id);
        _divisionGames.remove(id);
      }
    }
    for (final id in _divisions.keys) {
      _publishedSubs[id] ??= _repo.watchGames(tournamentId, id).listen((g) {
        _divisionGames[id] = g;
        _published[id] = g.isNotEmpty;
        notifyListeners();
      }, onError: (Object _) {});
    }
  }

  /// Whether [divisionId]'s schedule is published.
  bool publishedIn(String divisionId) => divisionId == _divisionId
      ? _games.isNotEmpty
      : _published[divisionId] ?? false;

  /// [divisionId]'s games as last seen (empty until they load).
  List<GroupGame> gamesIn(String divisionId) =>
      _divisionGames[divisionId] ?? const [];

  /// Whether every division's games have come in (the dashboards wait for
  /// this before saying "nothing live").
  bool get allGamesLoaded =>
      divisions.every((d) => _divisionGames.containsKey(d.id));

  /// The teams the user plays on here: drafted onto (player entry), or an
  /// accepted team they're a member of (team entry).
  Set<String> get myTeamIds => {
    for (final d in _divisions.values)
      for (final t in d.teams)
        if (t.playerIds.contains(_uid)) t.id,
    for (final e in _entries)
      if (e.status == EntryStatus.accepted &&
          _myTeams.any((t) => t.id == e.teamId))
        e.teamId,
  };

  /// The division the user plays in, if any.
  String? get myDivisionId {
    final mine = myTeamIds;
    if (mine.isEmpty) return null;
    for (final d in divisions) {
      if (d.seeds.any(mine.contains) ||
          d.teams.any((t) => mine.contains(t.id))) {
        return d.id;
      }
    }
    return null;
  }

  /// The user's next game to play in the selected division.
  GroupGame? get myNextGame {
    final mine = myTeamIds;
    return gamesToPlay(_games)
        .where((g) => mine.contains(g.teamA) || mine.contains(g.teamB))
        .firstOrNull;
  }

  /// The user's team in [g]: the other team is the opponent.
  String? myTeamIn(GroupGame g) {
    final mine = myTeamIds;
    return mine.contains(g.teamA)
        ? g.teamA
        : mine.contains(g.teamB)
        ? g.teamB
        : null;
  }

  void _watchGames() {
    _gamesSub?.cancel();
    _games = const [];
    final id = _divisionId;
    if (id == null) return;
    _pendingLive.clear();
    _unsentLive.clear();
    _gamesSub = _repo.watchGames(tournamentId, id).listen((g) {
      _games = g;
      // The server's running scores take over once nothing is on its way.
      if (!liveScore.running) _pendingLive.clear();
      _catchUp();
      _goLive();
      _recordPlacements();
      notifyListeners();
    }, onError: (Object _) {});
  }

  List<TournamentEntry> entriesIn(String divisionId, {EntryStatus? status}) => [
    for (final e in _entries)
      if (e.divisionId == divisionId && (status == null || e.status == status))
        e,
  ];

  List<TournamentEntry> entriesWith(EntryStatus status) => [
    for (final e in _entries)
      if (e.status == status) e,
  ];

  TournamentEntry? entryOf(String teamId) =>
      _entries.where((e) => e.teamId == teamId).firstOrNull;

  String teamName(String? id) {
    if (id == null) return 'TBD';
    final entry = entryOf(id);
    if (entry != null) return entry.teamName;
    // Teams drafted from player signups have no entry, only the division.
    for (final d in _divisions.values) {
      final drafted = d.teams.where((t) => t.id == id).firstOrNull;
      if (drafted != null) return drafted.name;
    }
    return 'Team';
  }

  /// Accepted teams of [divisionId] in seed order.
  List<String> seedsOf(String divisionId) =>
      _divisions[divisionId]?.seeds ?? const [];

  // ---- Bid fees -----------------------------------------------------------

  /// Managers see every team's payment; team admins see their own.
  bool get canSeePayments => isManager || myEntries.isNotEmpty;

  EntryPayment? paymentOf(String teamId) => _payments[teamId];

  bool isPaid(String teamId) => _payments[teamId]?.paid ?? false;

  /// Unpaid once the bid fee's due date has passed.
  /// Unpaid past the entry deadline (effectiveDeadline, as the website).
  bool isOverdue(String teamId) {
    final t = _tournament;
    if (t?.feeFor(teamId) == null) return false;
    return !isPaid(teamId) && _now().isAfter(t!.effectiveDeadline);
  }

  /// Accepted teams (any division) that haven't paid.
  int get unpaidCount => [
    for (final e in entriesWith(EntryStatus.accepted))
      if (!isPaid(e.teamId) && owesSpotFee(e.teamId)) e,
  ].length;

  /// Whether [teamId] pays to enter as a team: not a league team drafted
  /// from players who signed up (they each pay their own entry fee).
  bool owesSpotFee(String teamId) =>
      _tournament?.feeFor(teamId) != null &&
      !(_tournament!.takesPlayers &&
          teamId.startsWith(TournamentDivision.leagueTeamPrefix));

  void _watchPayments() {
    _paymentsSub?.cancel();
    _paymentsSub = null;
    if (!isManager) {
      _watchMyPayments();
      return;
    }
    for (final s in _myPaymentSubs.values) {
      s.cancel();
    }
    _myPaymentSubs.clear();
    _paymentsSub = _repo.watchPayments(tournamentId).listen((p) {
      _payments = {for (final x in p) x.teamId: x};
      notifyListeners();
    }, onError: (Object _) {});
  }

  /// Team admins read only their own teams' payment docs.
  void _watchMyPayments() {
    if (isManager) return;
    final wanted = {for (final e in myEntries) e.teamId};
    for (final id in [..._myPaymentSubs.keys]) {
      if (!wanted.contains(id)) _myPaymentSubs.remove(id)?.cancel();
    }
    for (final id in wanted) {
      _myPaymentSubs[id] ??= _repo.watchPayment(tournamentId, id).listen((p) {
        _payments = {..._payments, id: ?p};
        notifyListeners();
      }, onError: (Object _) {});
    }
  }

  // ---- Registration actions ----------------------------------------------

  Future<Result<void>> _apply(EntryApplication a) async {
    final t = _tournament;
    final team = myTeam(a.teamId);
    if (t == null || team == null) {
      return Result.error(Exception('Pick one of your teams.'));
    }
    if (!t.takesTeams) {
      return Result.error(
        Exception(
          'Players sign up one by one here; teams are drawn from them.',
        ),
      );
    }
    if (a.captainIds.isEmpty) {
      return Result.error(Exception('Pick at least one captain.'));
    }
    if (a.captainIds.length > TournamentEntry.maxCaptains) {
      return Result.error(
        Exception('Pick up to ${TournamentEntry.maxCaptains} captains.'),
      );
    }
    final problem = fitProblem(team, _divisions[a.divisionId]);
    if (problem != null) return Result.error(Exception(problem));
    // Past its reply-by time an invite can't be taken up.
    if (entryOf(team.id)?.isExpired(_now()) ?? false) {
      return Result.error(Exception(TournamentEntry.expiredMessage));
    }
    // Applying and accepting an invite both register the team.
    final int players;
    try {
      players = (await _teams.watchRoster(team.id).first).length;
    } on Exception catch (e) {
      return Result.error(e);
    }
    final minimum =
        _divisions[a.divisionId]?.effectiveMinRoster ??
        TournamentDivision.defaultMinRoster;
    // Where teams reserve spots they fill their roster afterwards.
    if (players < minimum && !t.mixedEntry) {
      return Result.error(RosterTooSmallException(team.name, players, minimum));
    }
    return _repo.saveEntry(
      tournamentId,
      TournamentEntry(
        teamId: team.id,
        teamName: team.name,
        divisionId: a.divisionId,
        captainIds: a.captainIds,
      ),
    );
  }

  /// One id per reserved team: a retry after the entry failed is the same team.
  final _reserveId = ActionId();

  Future<Result<String>> _reserveSpot(
    ({String name, String divisionId}) r,
  ) async {
    final t = _tournament;
    final d = _divisions[r.divisionId];
    final me = _auth.currentUser;
    if (t == null || d == null || me == null) {
      return Result.error(Exception('Pick a division.'));
    }
    if (!canReserve) {
      return Result.error(Exception("Teams can't reserve spots here."));
    }
    final name = r.name.trim();
    if (name.isEmpty) return Result.error(Exception('Name your team.'));
    // A team of the division's kind, so it fits the league.
    final made = await _teams.createTeam(
      NewTeam(
        name: name,
        division: d.division,
        level: d.level,
        leagueId: tournamentId,
      ),
      me,
      id: _reserveId.value,
    );
    final String teamId;
    switch (made) {
      case Ok(:final value):
        teamId = value;
      case Error(:final error):
        return Result.error(error);
    }
    final saved = await _repo.saveEntry(
      tournamentId,
      TournamentEntry(
        teamId: teamId,
        teamName: name,
        divisionId: d.id,
        captainIds: [me.uid],
      ),
    );
    if (saved is Ok) _reserveId.reset();
    return switch (saved) {
      Ok() => Result.ok(teamId),
      Error(:final error) => Result.error(error),
    };
  }

  Future<Result<void>> _invite(({TeamListing team, String divisionId}) i) {
    final existing = entryOf(i.team.id);
    if (existing != null &&
        existing.status != EntryStatus.withdrawn &&
        !existing.isExpired(_now())) {
      return Future.value(
        Result.error(
          Exception(
            '${i.team.name} is already ${existing.status.label.toLowerCase()}.',
          ),
        ),
      );
    }
    final problem = inviteFitProblem(i.team, i.divisionId);
    if (problem != null) return Future.value(Result.error(Exception(problem)));
    return _repo.inviteTeam(
      tournamentId,
      i.team.id,
      i.divisionId,
      teamName: i.team.name,
      replyBy: _tournament?.inviteReplyBy(_now()),
    );
  }

  Future<Result<void>> _inviteAgain(TournamentEntry e) {
    if (!e.isExpired(_now()) && e.status != EntryStatus.withdrawn) {
      return Future.value(
        Result.error(Exception('${e.teamName} is already invited.')),
      );
    }
    return _repo.inviteTeam(
      tournamentId,
      e.teamId,
      e.divisionId,
      teamName: e.teamName,
      replyBy: _tournament?.inviteReplyBy(_now()),
    );
  }

  Future<Result<void>> _decide(EntryDecision d) async {
    final division = _divisions[d.entry.divisionId];
    if (d.status == EntryStatus.accepted) {
      if (division == null) {
        return Result.error(Exception('That division no longer exists.'));
      }
      if (division.isFull && !division.seeds.contains(d.entry.teamId)) {
        return Result.error(
          Exception(
            '${division.label} is full (${division.maxTeams} teams). '
            'Waitlist the team or raise the cap.',
          ),
        );
      }
      return _repo.acceptEntry(tournamentId, division, d.entry);
    }
    // Withdrawn, declined or back to the waitlist: out of the seeds. Only
    // managers write the division; a manager's view tidies up after a
    // team withdraws itself (see _syncCaptains).
    return _repo.setEntryStatus(
      tournamentId,
      d.entry,
      d.status,
      division: isManager ? division : null,
    );
  }

  Future<Result<void>> _updateCaptains(
    ({TournamentEntry entry, List<String> captainIds}) u,
  ) async {
    if (u.captainIds.isEmpty) {
      return Result.error(Exception('Pick at least one captain.'));
    }
    return _repo.saveEntry(
      tournamentId,
      u.entry.copyWith(captainIds: u.captainIds),
    );
  }

  bool _syncing = false;

  /// A team that withdraws itself can't write the division, so a
  /// manager's view drops it from the seeds. Runs when entries change (not
  /// divisions), so a just-accepted team is never mistaken for one that
  /// left.
  void _dropWithdrawn() {
    final t = _tournament;
    if (!isManager || _syncing || t == null) return;
    for (final d in _divisions.values) {
      final gone = {
        for (final id in d.seeds)
          if (entryOf(id)?.status == EntryStatus.withdrawn) id,
      };
      // Teams stay in a published schedule; the host sorts that out.
      if (gone.isEmpty || (d.id == _divisionId && isPublished)) continue;
      _syncing = true;
      _repo
          .saveDivision(
            t,
            d.copyWith(
              seeds: [
                for (final id in d.seeds)
                  if (!gone.contains(id)) id,
              ],
              captains: {
                for (final c in d.captains.entries)
                  if (!gone.contains(c.key)) c.key: c.value,
              },
            ),
          )
          .whenComplete(() => _syncing = false);
      return;
    }
  }

  /// Team admins change captains on their entry, but only managers can
  /// write the division; copy changes over when a manager is looking.
  void _syncCaptains() {
    if (!isManager || _syncing) return;
    final t = _tournament;
    if (t == null) return;
    for (final e in entriesWith(EntryStatus.accepted)) {
      final d = _divisions[e.divisionId];
      if (d == null || !d.seeds.contains(e.teamId)) continue;
      if (listEquals(d.captains[e.teamId], e.captainIds)) continue;
      _syncing = true;
      _repo
          .saveDivision(
            t,
            d.copyWith(captains: {...d.captains, e.teamId: e.captainIds}),
          )
          .whenComplete(() => _syncing = false);
      return;
    }
  }

  Future<Result<void>> _setPaid(({String teamId, bool paid}) p) {
    final old = _payments[p.teamId];
    return _savePayment(
      EntryPayment(
        teamId: p.teamId,
        paid: p.paid,
        paidAt: p.paid ? (old?.paidAt ?? _now()) : null,
        note: old?.note ?? '',
        offlineAt: old?.offlineAt,
      ),
    );
  }

  Future<Result<void>> _refund(String teamId) async {
    final api = _paymentsApi;
    if (api == null || !api.available) {
      return Result.error(Exception("Online payments aren't set up here yet."));
    }
    return api.refund(tournamentId, teamId);
  }

  Future<Result<void>> _setPaymentNote(({String teamId, String note}) p) {
    final old = _payments[p.teamId] ?? EntryPayment(teamId: p.teamId);
    return _savePayment(
      EntryPayment(
        teamId: p.teamId,
        paid: old.paid,
        paidAt: old.paidAt,
        note: p.note,
        offlineAt: old.offlineAt,
      ),
    );
  }

  /// Shows [payment] at once, then saves it: through the API when it's
  /// there (so it's in the payment history), else straight to Firestore.
  /// A failed save puts the old one back.
  Future<Result<void>> _savePayment(EntryPayment payment) async {
    final old = _payments[payment.teamId];
    _payments = {..._payments, payment.teamId: payment};
    notifyListeners();
    final api = _paymentsApi;
    final r = api != null && api.available
        ? await api.mark(
            tournamentId,
            payment.teamId,
            paid: payment.paid,
            note: payment.note,
          )
        : await _repo.savePayment(tournamentId, payment);
    if (r is Error) {
      _payments = {..._payments};
      if (old == null) {
        _payments.remove(payment.teamId);
      } else {
        _payments[payment.teamId] = old;
      }
      notifyListeners();
    }
    return r;
  }

  /// A new Mixed division playing the event's format (or, for events from
  /// before it was shared, the usual one: 7v7 from 9am each day for a
  /// tournament, a weekly 6:30pm round robin for a league).
  TournamentDivision newDivision() {
    final t =
        _tournament ??
        HostedTournament(
          id: '',
          hostId: '',
          hostName: '',
          name: '',
          startsOn: _now(),
        );
    return t.formatOr().on(t).divisionFor(Division.mixed);
  }

  Future<Result<void>> _saveDivision(TournamentDivision d) async {
    final t = _tournament;
    if (t == null) return Result.error(Exception('Tournament not loaded.'));
    final taken = t.divisions.any(
      (x) => x.id != d.id && x.division == d.division && x.level == d.level,
    );
    if (taken) {
      return Result.error(Exception('There is already a ${d.label} division.'));
    }
    if (d.isNew && t.divisions.length >= HostedTournament.maxDivisions) {
      return Result.error(
        Exception('Up to ${HostedTournament.maxDivisions} divisions.'),
      );
    }
    if (d.seeds.length > d.maxTeams) {
      return Result.error(
        Exception(
          '${d.seeds.length} teams are already in. Raise the cap or '
          'remove teams first.',
        ),
      );
    }
    // A league's results come from its table and playoffs, so the format
    // follows the season: no playoffs is a round robin, otherwise a bracket
    // after it. The host doesn't pick one.
    final season = t.season;
    final saved = t.isLeague && season != null
        ? d.copyWith(
            settings: d.settings.copyWith(
              format: season.hasPlayoffs
                  ? TournamentFormat.singleElim
                  : TournamentFormat.roundRobin,
            ),
          )
        : d;
    final r = await _repo.saveDivision(t, saved);
    if (r case Ok(:final value) when d.isNew) {
      _divisionId = value;
      _watchGames();
    }
    return switch (r) {
      Ok() => const Result.ok(null),
      Error(:final error) => Result.error(error),
    };
  }

  /// A league that takes players turns the host's drafted teams into real
  /// teams (with chat and a roster) before the schedule is published. A
  /// division where only registered teams play has none to make (when
  /// teams can reserve spots).
  bool get needsTeamsCreated {
    final t = _tournament;
    final d = division;
    return t != null &&
        t.isLeague &&
        t.takesPlayers &&
        d != null &&
        !d.teamsCreated &&
        (d.teams.isNotEmpty || !t.mixedEntry);
  }

  Future<Result<void>> _createTeams(String divisionId) async {
    final t = _tournament;
    final d = _divisions[divisionId];
    if (t == null || d == null) {
      return Result.error(Exception('Pick a division.'));
    }
    if (!isManager) {
      return Result.error(Exception('Only the host can do that.'));
    }
    if (!t.isLeague || !t.takesPlayers) {
      return Result.error(
        Exception('Only leagues where players sign up make teams.'),
      );
    }
    if (d.teams.length < 2) {
      return Result.error(Exception('Draft at least two teams first.'));
    }
    if (_divisionId == divisionId && _games.isNotEmpty) {
      return Result.error(
        Exception('The schedule is published. Create the teams before it.'),
      );
    }
    return _repo.createLeagueTeams(tournamentId, divisionId);
  }

  Future<Result<void>> _deleteDivision(String id) async {
    final t = _tournament;
    if (t == null) return Result.error(Exception('Tournament not loaded.'));
    if (entriesIn(id).any((e) => e.status == EntryStatus.accepted)) {
      return Result.error(
        Exception('Move or remove its accepted teams first.'),
      );
    }
    if (_divisionId == id) {
      _divisionId = null;
      _gamesSub?.cancel();
      _games = const [];
    }
    return _repo.deleteDivision(t, id);
  }

  // ---- Seeding and schedule ----------------------------------------------

  /// Seeds lock once the division's schedule is published; republishing
  /// regenerates every game.
  bool get isPublished => _games.isNotEmpty;

  /// Message for the "Regenerate the schedule?" confirm: what is lost, and
  /// (FMT1) that the division moves to the new format when a fresh
  /// generation would differ in shape from the published games.
  String get regenerateMessage {
    final played = _games.any((g) => g.status != GameStatus.scheduled);
    final base = played
        ? 'Scores already entered are lost: every game is regenerated from '
              'the current seeds.'
        : 'Every game is regenerated from the current seeds.';
    final d = division;
    final plan = preview().plan;
    final note = d == null || plan == null
        ? null
        : formatSwitchSentence(
            d.settings.copyWith(format: formatOf(d)),
            d.seeds.length,
            published: _games,
            fresh: plan.games,
          );
    return note == null ? base : '$base $note';
  }

  /// Whether regenerating would clear entered scores (the confirm is
  /// destructive).
  bool get regenerateLosesScores =>
      _games.any((g) => g.status != GameStatus.scheduled);

  Future<Result<void>> _saveSeeds(List<String> seeds) async {
    final t = _tournament;
    final d = division;
    if (t == null || d == null) {
      return Result.error(Exception('Pick a division.'));
    }
    // Through the API: a change unconfirms the seeds.
    return _repo.saveSeeds(tournamentId, d.id, seeds);
  }

  /// The host confirms [divisionId]'s seeds as they stand (the run sheet).
  late final Command1<void, String> confirmSeeds;

  Future<Result<void>> _confirmSeeds(String divisionId) async {
    final d = divisionById(divisionId);
    if (d == null) return Result.error(Exception('Pick a division.'));
    if (d.seeds.length < 2) {
      return Result.error(Exception('A division needs at least 2 teams.'));
    }
    return _repo.saveSeeds(tournamentId, d.id, d.seeds, confirm: true);
  }

  /// Accepted teams whose event roster is short of their division's
  /// minimum (the organizer's "Roster missing" flag).
  List<TournamentEntry> get teamsMissingRoster {
    final t = _tournament;
    // Rosters lock once play starts: nothing left to flag.
    if (t == null ||
        t.mixedEntry ||
        t.status == HostedStatus.live ||
        t.status == HostedStatus.finished) {
      return const [];
    }
    return [
      for (final e in entriesWith(EntryStatus.accepted))
        if (e.roster.length <
            (divisionById(e.divisionId)?.effectiveMinRoster ??
                TournamentDivision.defaultMinRoster))
          e,
    ];
  }

  /// Accepted teams that haven't paid a fee they owe ("Unpaid").
  List<TournamentEntry> get teamsUnpaid {
    final fee = _tournament?.spotFee;
    if (fee == null || fee.amountCents <= 0) return const [];
    return [
      for (final e in entriesWith(EntryStatus.accepted))
        if (!isPaid(e.teamId) && owesSpotFee(e.teamId)) e,
    ];
  }

  /// Past the entry deadline (flags turn amber).
  bool get pastDeadline {
    final t = _tournament;
    return t != null && _now().isAfter(t.effectiveDeadline);
  }

  /// Every division's seeds are confirmed: the schedule can be published.
  bool get allSeedsConfirmed =>
      divisions.isNotEmpty && divisions.every((d) => d.seedsConfirmed);

  /// Publishes every division's schedule at once (PUT /schedule); the
  /// event becomes scheduled and teams are notified.
  late final Command0<void> publishAll;

  Future<Result<void>> _publishAll() async {
    final t = _tournament;
    if (t == null) return Result.error(Exception('Nothing to publish.'));
    final games = <String, List<GroupGame>>{};
    for (final d in divisions) {
      try {
        games[d.id] = planFor(t, d, d.seeds).games;
      } on ScheduleException catch (e) {
        return Result.error(Exception('${d.label}: ${e.message}'));
      }
    }
    return _repo.publishAll(tournamentId, games);
  }

  /// The schedule [division] would get now, or why it can't have one.
  ({SchedulePlan? plan, String? problem}) preview() {
    final t = _tournament;
    final d = division;
    if (t == null || d == null) {
      return (plan: null, problem: 'Add a division first.');
    }
    if (needsTeamsCreated) {
      return (
        plan: null,
        problem:
            "Create the league's teams first: on the Players tab, draft "
            'teams, then Create teams.',
      );
    }
    try {
      // A league gets its weekly season; anything else the usual schedule.
      return (plan: planFor(t, d, d.seeds), problem: null);
    } on ScheduleException catch (e) {
      return (plan: null, problem: e.message);
    }
  }

  /// The format [d]'s games follow. A league's comes from its season (no
  /// playoffs is a round robin, otherwise a bracket after it), however the
  /// division was saved before the season changed.
  TournamentFormat formatOf(TournamentDivision d) {
    final season = _tournament?.season;
    if (_tournament?.isLeague == true && season != null) {
      return season.hasPlayoffs
          ? TournamentFormat.singleElim
          : TournamentFormat.roundRobin;
    }
    return d.settings.format;
  }

  Future<Result<void>> _publish() async {
    final t = _tournament;
    final d = division;
    final (:plan, :problem) = preview();
    if (t == null || d == null || plan == null) {
      return Result.error(Exception(problem ?? 'Nothing to publish.'));
    }
    // Publishing makes the event scheduled (the repository does it).
    return _repo.publishSchedule(
      tournamentId,
      d.copyWith(settings: d.settings.copyWith(format: formatOf(d))),
      plan.games,
    );
  }

  // ---- Games --------------------------------------------------------------

  List<GroupGame> get games => _games;

  int gameNumber(GroupGame g) => g.order + 1;

  /// "Winner of game 5", "Pool A #1" or the team's name.
  ///
  /// [among] are the games of [g]'s division when it isn't the selected one.
  String slotLabel(GroupGame g, {required bool a, List<GroupGame>? among}) {
    final team = a ? g.teamA : g.teamB;
    if (team != null) return teamName(team);
    final source = a ? g.sourceA : g.sourceB;
    String number(String id) =>
        switch ((among ?? _games).where((x) => x.id == id).firstOrNull) {
          final x? => '${gameNumber(x)}',
          null => '?',
        };
    return switch (source) {
      WinnerOf(:final gameId) => 'Winner of game ${number(gameId)}',
      LoserOf(:final gameId) => 'Loser of game ${number(gameId)}',
      PoolRank(:final poolId, :final rank) => 'Pool $poolId #$rank',
      null => 'TBD',
    };
  }

  Map<String, List<Standing>> get poolStandings => {
    for (final e in poolTeams(_games).entries)
      e.key: standings(e.value, _games.where((g) => g.poolId == e.key)),
  };

  List<GroupGame> get bracketGames => [
    for (final g in _games)
      if (g.stage.isBracket) g,
  ];

  bool isSkipped(GroupGame g) => skippedGame(g, _games);

  bool get canSeedBracket => isManager && bracketSeeds(_games).isNotEmpty;

  bool get awaitingBracketSeeds => awaitingSeeds(_games);

  /// Final places in the selected division, best first; empty until
  /// every game is played.
  List<String> get placements {
    final d = division;
    if (d == null) return const [];
    if (d.placements.isNotEmpty) return d.placements;
    return placementsOf(d.settings.format, d.seeds, _games);
  }

  String? get championId => placements.firstOrNull;

  /// Teams in the selected division whose captain this user is.
  Set<String> get _captainOf => _captainsIn(_divisionId);

  Set<String> _captainsIn(String? divisionId) {
    final d = _divisions[divisionId];
    if (d == null) return const {};
    return {
      for (final e in d.captains.entries)
        if (e.value.contains(_uid)) e.key,
    };
  }

  /// The user's games still to play in the selected division.
  List<GroupGame> get myUpcoming => [
    for (final g in gamesToPlay(_games))
      if (_captainOf.contains(g.teamA) || _captainOf.contains(g.teamB)) g,
  ];

  HostedGameAction? actionFor(GroupGame g) => actionForIn(_divisionId, g);

  /// [actionFor] for a game of [divisionId] (not just the selected one).
  HostedGameAction? actionForIn(String? divisionId, GroupGame g) {
    if (!g.hasTeams || g.isDone) return null;
    final mine = _captainsIn(divisionId);
    final mineA = mine.contains(g.teamA);
    final mineB = mine.contains(g.teamB);
    if (!mineA && !mineB) return null;
    final r = g.report;
    if (g.status != GameStatus.reported || r == null) {
      return HostedGameAction.report;
    }
    final myTeam = mineA ? g.teamA : g.teamB;
    return r.byTeamId == myTeam
        ? HostedGameAction.awaiting
        : HostedGameAction.confirm;
  }

  /// The user's first game that waits on them for a score (to report or
  /// to confirm), for the "your game" card on the schedule.
  GroupGame? get gameNeedingMe => myUpcoming
      .where(
        (g) => switch (actionFor(g)) {
          HostedGameAction.report || HostedGameAction.confirm => true,
          _ => false,
        },
      )
      .firstOrNull;

  bool canSetScore(GroupGame g) =>
      isManager && g.hasTeams && !laterGamesPlayed(g, _games);

  /// [canSetScore] for a game of [divisionId].
  bool canSetScoreIn(String divisionId, GroupGame g) =>
      isManager &&
      g.hasTeams &&
      !laterGamesPlayed(
        g,
        divisionId == _divisionId ? _games : gamesIn(divisionId),
      );

  /// Why a score (reported, confirmed or host-set) can't be entered for [g]
  /// yet, or null when it can: nothing takes a score before its game starts
  /// (the live gate; the rules and the API refuse it too).
  String? scoreGateReason(GroupGame g) {
    final t = _tournament;
    if (t == null || canScoreGame(g.startsAt, t.liveGate, _now())) return null;
    return gameNotStartedMessage;
  }

  /// A refused score write, in words: a permission-denied (the rules) while
  /// [g] hasn't started reads as the gate's message; an API refusal keeps
  /// its own message.
  Result<void> _gateError(Result<void> r, GroupGame? g) {
    if (r is! Error<void>) return r;
    final e = r.error;
    final denied = e is FirebaseException && e.code == 'permission-denied';
    // Within five minutes of the start counts too: the server's clock may be
    // a little behind this phone's.
    final t = _tournament;
    final at = g == null || t == null
        ? null
        : gameStartAt(g.startsAt, t.liveGate);
    final early =
        g != null &&
        (scoreGateReason(g) != null ||
            (at != null && _now().difference(at) < const Duration(minutes: 5)));
    if (denied && early) return Result.error(Exception(gameNotStartedMessage));
    if (e is ApiException && e.code == 'failed_precondition') {
      return Result.error(Exception(e.message));
    }
    return r;
  }

  // ---- Live running scores -------------------------------------------------

  /// Running scores the user set that the server may not have yet, by
  /// game id: shown straight away, sent in order (latest wins).
  final _pendingLive = <String, ({int a, int b})>{};

  /// Games whose pending running score isn't sent yet.
  final _unsentLive = <String>{};

  /// Whether this build keeps running scores (they need the API).
  bool get canKeepLiveScores => _repo.canKeepLiveScores;

  /// Whether the user may keep [g]'s running score now: either team's
  /// captain (who report its score) or one of the host's managers, on the
  /// game's day, while it's still to be scored (not reported or final).
  /// The API checks all of it again.
  bool canKeepLive(GroupGame g) {
    final t = _tournament;
    if (!_repo.canKeepLiveScores || t == null) return false;
    if (t.status == HostedStatus.draft || t.status == HostedStatus.finished) {
      return false;
    }
    if (!g.hasTeams || g.status != GameStatus.scheduled) return false;
    final mine = _captainOf;
    if (!isManager && !mine.contains(g.teamA) && !mine.contains(g.teamB)) {
      return false;
    }
    return g.inLiveWindow(_now(), fallbackStart: t.firstGameTime);
  }

  /// [g]'s running score if it's being played: what the user just set,
  /// else the server's while it's fresh ([GroupGame.liveAt]).
  LiveScore? liveOf(GroupGame g) => _liveOf(g, pending: true);

  /// [liveOf] for a game of [divisionId]: only the selected division has
  /// running scores the user just set (game ids repeat across divisions).
  LiveScore? liveOfIn(String divisionId, GroupGame g) =>
      _liveOf(g, pending: divisionId == _divisionId);

  LiveScore? _liveOf(GroupGame g, {required bool pending}) {
    if (g.status != GameStatus.scheduled) return null;
    final p = pending ? _pendingLive[g.id] : null;
    if (p != null) {
      return LiveScore(
        scoreA: p.a,
        scoreB: p.b,
        startedAt: g.live?.startedAt ?? _now(),
        updatedAt: _now(),
      );
    }
    // A running score only shows from its game's start (the live gate); an
    // older one kept in the two-hour early window stays hidden until then.
    final t = _tournament;
    if (t != null && !canScoreGame(g.startsAt, t.liveGate, _now())) return null;
    return g.liveAt(_now());
  }

  /// The selected division's games being played now, in schedule order.
  List<GroupGame> get liveGames => [
    for (final g in _games)
      if (liveOf(g) != null) g,
  ];

  /// Sets [gameId]'s running score to [a]–[b] (0–0 starts the game).
  /// Shown at once; sent in the background, so quick taps aren't lost.
  void setLive(String gameId, int a, int b) {
    _pendingLive[gameId] = (a: a.clamp(0, 99), b: b.clamp(0, 99));
    _unsentLive.add(gameId);
    notifyListeners();
    if (!liveScore.running) liveScore.execute(gameId);
  }

  /// Adds [by] (1, or -1 to undo) to team A's ([teamA]) or B's running score.
  void bumpLive(String gameId, {required bool teamA, int by = 1}) {
    final g = _games.where((x) => x.id == gameId).firstOrNull;
    if (g == null) return;
    final l = liveOf(g);
    final a = l?.scoreA ?? 0;
    final b = l?.scoreB ?? 0;
    setLive(gameId, teamA ? a + by : a, teamA ? b : b + by);
  }

  /// Starts [gameId] at 0–0.
  void startLive(String gameId) => setLive(gameId, 0, 0);

  /// Sends [first]'s pending running score, then any tapped meanwhile
  /// (on it or another game), each game's latest only.
  Future<Result<void>> _sendLive(String first) async {
    final d = division;
    if (d == null) return Result.error(Exception('Game not found.'));
    Result<void> result = const Result.ok(null);
    while (_unsentLive.isNotEmpty) {
      final gameId = _unsentLive.contains(first) ? first : _unsentLive.first;
      _unsentLive.remove(gameId);
      final want = _pendingLive[gameId];
      if (want == null) continue;
      final r = await _repo.setLiveScore(
        tournamentId,
        d.id,
        gameId,
        scoreA: want.a,
        scoreB: want.b,
      );
      if (r is Error<void>) {
        // Back to the server's score; a newer tap still goes.
        if (_pendingLive[gameId] == want) _pendingLive.remove(gameId);
        notifyListeners();
        result = r;
      }
    }
    return result;
  }

  Future<Result<void>> _stopLive(String gameId) async {
    final d = division;
    if (d == null) return Result.error(Exception('Game not found.'));
    _pendingLive.remove(gameId);
    _unsentLive.remove(gameId);
    notifyListeners();
    return _repo.clearLiveScore(tournamentId, d.id, gameId);
  }

  Future<Result<void>> _report(HostedScore s) async {
    final why = scoreError(s.scoreA, s.scoreB);
    if (why != null) return Result.error(Exception(why));
    final g = _games.where((x) => x.id == s.gameId).firstOrNull;
    final mine = _captainOf;
    final team = g == null
        ? null
        : (mine.contains(g.teamA)
              ? g.teamA
              : (mine.contains(g.teamB) ? g.teamB : null));
    final d = division;
    if (team == null || d == null) {
      return Result.error(Exception('Only team captains report scores.'));
    }
    final early = g == null ? null : scoreGateReason(g);
    if (early != null) return Result.error(Exception(early));
    final result = await _repo.reportScore(
      tournamentId,
      d.id,
      s.gameId,
      ScoreReport(scoreA: s.scoreA, scoreB: s.scoreB, byTeamId: team),
    );
    return _gateError(result, g);
  }

  Future<Result<void>> _confirm(GroupGame g) async {
    final r = g.report;
    final d = division;
    if (r == null || d == null) {
      return Result.error(Exception('Nothing to confirm.'));
    }
    if (scoreGateReason(g) case final why?) {
      return Result.error(Exception(why));
    }
    final done = g.copyWith(
      status: GameStatus.done,
      scoreA: () => r.scoreA,
      scoreB: () => r.scoreB,
      report: () => null,
    );
    final result = await _repo.confirmScore(
      tournamentId,
      d.id,
      g,
      fillsAfter(done, _games),
    );
    return _gateError(result, g);
  }

  Future<Result<void>> _setFinalScore(HostedScore s) async {
    final why = scoreError(s.scoreA, s.scoreB);
    if (why != null) return Result.error(Exception(why));
    final g = _games.where((x) => x.id == s.gameId).firstOrNull;
    final d = division;
    if (g == null || d == null) {
      return Result.error(Exception('Game not found.'));
    }
    if (laterGamesPlayed(g, _games)) {
      return Result.error(
        Exception('Later games already depend on this result.'),
      );
    }
    if (scoreGateReason(g) case final why?) {
      return Result.error(Exception(why));
    }
    final done = g.copyWith(
      status: GameStatus.done,
      scoreA: () => s.scoreA,
      scoreB: () => s.scoreB,
      report: () => null,
    );
    final result = await _repo.setFinalScore(
      tournamentId,
      d.id,
      g.id,
      scoreA: s.scoreA,
      scoreB: s.scoreB,
      fills: fillsAfter(done, _games, overwrite: true),
    );
    return _gateError(result, g);
  }

  bool _goingLive = false;

  /// Shown when a score is refused before its game starts.
  static const gameNotStartedMessage = "This game hasn't started yet.";

  /// Shown when the event can't go live yet.
  static const notLiveYetMessage = 'The event goes live at its first game.';

  /// The first final score moves a scheduled tournament to live; only
  /// managers can, so their view does it whoever entered the score.
  void _goLive() {
    final t = _tournament;
    if (!isManager || _goingLive || t == null) return;
    if (t.status != HostedStatus.scheduled || !_games.any((g) => g.isDone)) {
      return;
    }
    // Not before the first game: the rules refuse it (the live gate).
    final first = t.firstGameTime;
    if (first == null || first.isAfter(_now())) return;
    _goingLive = true;
    _repo
        .setStatus(tournamentId, HostedStatus.live)
        .whenComplete(() => _goingLive = false);
  }

  Future<Result<void>> _seedBracket() async {
    final d = division;
    if (d == null) return const Result.ok(null);
    return _repo.applyFills(tournamentId, d.id, bracketSeeds(_games));
  }

  bool _catchingUp = false;

  /// Moves teams on if a finished game's bracket update didn't land.
  void _catchUp() {
    final d = division;
    final fills = pendingFills(_games);
    if (d == null || fills.isEmpty || _catchingUp) return;
    if (!isManager && _captainOf.isEmpty) return;
    _catchingUp = true;
    _repo
        .applyFills(tournamentId, d.id, fills)
        .whenComplete(() => _catchingUp = false);
  }

  bool _recording = false;

  /// Once a division's games are all played, a manager's view saves its
  /// final places; when every division has them the tournament is final.
  void _recordPlacements() {
    final t = _tournament;
    final d = division;
    if (!isManager || _recording || t == null || d == null) return;
    if (d.placements.isNotEmpty) return;
    final places = placementsOf(formatOf(d), d.seeds, _games);
    if (places.isEmpty) return;
    _recording = true;
    _repo
        .saveDivision(t, d.copyWith(placements: places))
        .then((r) {
          final others = divisions.where((x) => x.id != d.id);
          if (r is Ok && others.every((x) => x.placements.isNotEmpty)) {
            _repo.setStatus(tournamentId, HostedStatus.finished);
          }
        })
        .whenComplete(() => _recording = false);
  }

  @override
  void dispose() {
    reactions?.dispose();
    _clock?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    _hostSub?.cancel();
    _paymentsSub?.cancel();
    _newsSub?.cancel();
    _gamesSub?.cancel();
    for (final s in _myPaymentSubs.values) {
      s.cancel();
    }
    for (final s in _publishedSubs.values) {
      s.cancel();
    }
    _followSlot.dispose();
    super.dispose();
  }
}
