import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/profile/profile_repository.dart';
import '../../../domain/models/player_profile.dart';
import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/services/pending_ids.dart';
import '../../../domain/models/group_tournament.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/team.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';

/// Hosting a tournament or a league, or editing its details: name, dates,
/// place, who can play and the fee, for a league its season, the one format
/// every division plays, and which divisions are open (checkboxes).
///
/// A new event is a tournament or a league, and teams apply to it or
/// individual players sign up (a hat tournament is a tournament that takes
/// players). That's fixed once it's created; everything else can change.
class HostedTournamentFormViewModel extends ChangeNotifier {
  HostedTournamentFormViewModel({
    this.hostId,
    this.tournamentId,
    required HostedTournamentRepository tournamentRepository,
    required TeamRepository teamRepository,
    required AuthRepository authRepository,
    ProfileRepository? profileRepository,
    DateTime Function()? now,
    HostedType? type,
  }) : assert(hostId != null || tournamentId != null),
       _repo = tournamentRepository,
       _teams = teamRepository,
       _auth = authRepository,
       _profiles = profileRepository,
       _now = now ?? DateTime.now {
    final today = _now();
    // A month out on a Saturday, like most club events.
    var start = DateTime(today.year, today.month, today.day + 30);
    while (start.weekday != DateTime.saturday) {
      start = start.add(const Duration(days: 1));
    }
    _startsOn = start;
    _endsOn = start.add(const Duration(days: 1));
    _format = EventFormat.usual(_draft);
    save = Command0<String>(_save);
    publish = Command0<String>(_publish);
    final id = tournamentId;
    if (id == null) {
      _watchHost(hostId!);
      _loaded = true;
      // Started from "Host a league" (or a hat tournament).
      if (type == HostedType.league) setKind(HostedKind.league);
      if (type == HostedType.hat) setEntryType(TournamentEntryType.players);
    } else {
      _tournamentSub = _repo.watchTournament(id).listen((t) {
        if (t != null && _existing == null) _fill(t);
        _existing = t;
        _loaded = true;
        if (t != null && _hostSub == null) _watchHost(t.hostId);
        notifyListeners();
      }, onError: _onError);
      _divisionsSub = _repo.watchDivisions(id).listen((l) {
        final first = _divisions == null;
        _divisions = l;
        if (first) {
          _wanted = {for (final d in l) d.division};
          // Older events kept a format on each division.
          if (_existing?.format == null && l.isNotEmpty) {
            _format = EventFormat.of(l.first);
          }
        }
        notifyListeners();
      }, onError: _onError);
      // Only managers read these; a division someone has signed up for
      // or entered stays open.
      _entriesSub = _repo.watchEntries(id).listen((l) {
        _entries = l;
        _syncTaken();
      }, onError: (Object _) {});
      _signupsSub = _repo.watchSignups(id).listen((l) {
        _signups = l;
        _syncTaken();
      }, onError: (Object _) {});
    }
  }

  final String? hostId;
  final String? tournamentId;
  final HostedTournamentRepository _repo;
  final TeamRepository _teams;
  final AuthRepository _auth;
  final ProfileRepository? _profiles;

  /// Whether the Director step can search members.
  bool get canSearchPeople => _profiles != null;

  /// Stall 10 members matching [query], for the Director step.
  Future<List<PlayerProfile>> searchPeople(String query) async {
    final repo = _profiles;
    if (repo == null || query.trim().length < 2) return const [];
    return switch (await repo.searchPlayers(query.trim())) {
      Ok(:final value) => value,
      Error() => const [],
    };
  }

  StreamSubscription<Team?>? _hostSub;
  StreamSubscription<HostedTournament?>? _tournamentSub;
  StreamSubscription<List<TournamentDivision>>? _divisionsSub;
  StreamSubscription<List<TournamentEntry>>? _entriesSub;
  StreamSubscription<List<PlayerSignup>>? _signupsSub;

  /// Division ids with teams or players in them that haven't withdrawn.
  Set<String> _taken = {};
  List<TournamentEntry> _entries = const [];
  List<PlayerSignup> _signups = const [];

  void _syncTaken() {
    _taken = {
      for (final e in _entries)
        if (e.status != EntryStatus.withdrawn &&
            e.status != EntryStatus.declined)
          e.divisionId,
      for (final s in _signups)
        if (s.status != SignupStatus.withdrawn &&
            s.status != SignupStatus.declined)
          s.divisionId,
    };
    notifyListeners();
  }

  /// Saves it (a new event as a draft only the host's managers see).
  late final Command0<String> save;

  /// Saves it and publishes it: a draft opens registration, as the event
  /// page's "Publish and open registration" does. Only for drafts
  /// ([isDraft]).
  late final Command0<String> publish;

  /// The form's steps, in order; the last is Review.
  static const steps = [
    'Details',
    'When & where',
    'Who can play',
    'Format & divisions',
    'Fees & deadline',
    'Director',
    'Review',
  ];

  /// Index of the Director step.
  static const directorStep = 5;

  int _step = 0;

  /// The step showing (an index into [steps]).
  int get step => _step;
  bool get onReview => _step == steps.length - 1;

  /// Why a draft can't be published yet: registration opens 60 days
  /// before the start ([registrationWindowProblem]). Save draft still works.
  String? get publishProblem =>
      isDraft ? registrationWindowProblem(_startsOn, _now()) : null;

  void goTo(int step) {
    final s = step.clamp(0, steps.length - 1);
    if (s == _step) return;
    _step = s;
    notifyListeners();
  }

  void next() => goTo(_step + 1);
  void back() => goTo(_step - 1);

  /// Still a draft (or not created yet): the form offers Save draft and
  /// Publish. A published event has a single Save, so editing it never
  /// changes where it stands.
  bool get isDraft =>
      isNew || (_existing?.status ?? HostedStatus.draft) == HostedStatus.draft;

  /// The new event Publish created but couldn't publish, so the screen
  /// opens it as a draft instead of creating it again.
  String? get createdDraftId => _createdDraftId;
  String? _createdDraftId;

  /// The existing event's divisions, once loaded.
  List<TournamentDivision>? _divisions;
  Set<Division> _wanted = {Division.mixed};
  late EventFormat _format;

  Team? _host;
  HostedTournament? _existing;

  /// The one id of the tournament this form creates, minted on the first
  /// Save and kept, so a retry, a double tap or a lost response never makes
  /// a second tournament.
  final _createId = ActionId();

  /// The new event as the first Save wrote it. Every later Save updates it.
  HostedTournament? _created;

  /// The host team is in its own event (entered once, when it's made).
  bool _hostEntered = false;
  bool _loaded = false;
  Object? _error;

  String name = '';
  String description = '';
  String location = '';
  late DateTime _startsOn;
  final DateTime Function() _now;
  DateTime? _endsOn;
  TournamentVisibility visibility = TournamentVisibility.public;

  /// Days before the start invited teams answer by, or null for none.
  int? inviteReplyDays = HostedTournament.defaultInviteReplyDays;
  bool _hasFee = false;
  String feeAmount = '';
  String currency = 'USD';
  String feeInstructions = '';

  /// The entry deadline: rosters and fees are due (the fee's due date).
  DateTime? _feeDue;
  bool _payerCoversFees = false;

  /// The tournament director, or null for none (a contact; no rights).
  TournamentDirector? _director;
  HostedKind _kind = HostedKind.tournament;
  TournamentEntryType _entryType = TournamentEntryType.teams;
  DraftMode draftMode = DraftMode.balanced;
  LeagueSeason _season = const LeagueSeason();
  bool _teamEntry = false;

  /// What a team pays to reserve a spot, as typed.
  String teamFeeAmount = '';

  bool get loaded => _loaded || _error != null;
  Object? get error => _error;
  bool get isNew => tournamentId == null;
  Team? get host => _host;
  HostedTournament? get existing => _existing;
  DateTime get startsOn => _startsOn;
  DateTime? get endsOn => _endsOn;
  bool get hasFee => _hasFee;
  DateTime? get feeDue => _feeDue;

  /// When rosters and fees are due (the same as [feeDue]).
  DateTime? get entryDeadline => _feeDue;

  TournamentDirector? get director => _director;

  void setDirector(TournamentDirector? d) {
    _director = d;
    notifyListeners();
  }

  /// The signed-in member, for "It's me" on the Director step.
  String? get myUid => _auth.currentUser?.uid;

  /// Their name on the host, else their account's (the website's
  /// DirectorStep); empty when neither is known.
  String get myName {
    final uid = myUid;
    final onHost = uid == null ? null : _host?.memberNames[uid];
    return (onHost ?? _auth.currentUser?.displayName ?? '').trim();
  }

  /// Paid online, payers also pay the processing fees so the host gets the
  /// whole fee.
  bool get payerCoversFees => _payerCoversFees;

  void setPayerCoversFees(bool v) {
    _payerCoversFees = v;
    notifyListeners();
  }

  HostedKind get kind => _kind;
  TournamentEntryType get entryType => _entryType;
  LeagueSeason get season => _season;
  bool get isLeague => _kind == HostedKind.league;
  bool get takesPlayers => _entryType == TournamentEntryType.players;

  /// What every division plays.
  EventFormat get format => _format;
  TournamentSettings get settings => _format.settings;

  void setFormat(EventFormat f) {
    _format = f;
    notifyListeners();
  }

  void setSettings(TournamentSettings s) =>
      setFormat(_format.copyWith(settings: s));

  /// A new field size also moves the roster minimum when it was still the
  /// usual one for the old size, so a 4v4 league asks for 4.
  void setFieldSize(int n) {
    final usual =
        _format.minRoster == null ||
        _format.minRoster == settings.playersOnField;
    setFormat(
      _format.copyWith(
        settings: settings.copyWith(playersOnField: n),
        minRoster: usual ? () => n : null,
      ),
    );
  }

  /// When the first game starts each day or night.
  void setFirstGame(int hour, int minute) {
    final s = settings.startsAt;
    setSettings(
      settings.copyWith(
        startsAt: DateTime(s.year, s.month, s.day, hour, minute),
      ),
    );
  }

  /// The divisions that will be open.
  Set<Division> get divisions => _wanted;

  bool isOpen(Division d) => _wanted.contains(d);

  /// Why [d] can't be closed: it already has teams or players.
  String? lockedReason(Division d) {
    final existing = _divisions?.where((x) => x.division == d).firstOrNull;
    if (existing == null) return null;
    if (existing.seeds.isNotEmpty || existing.teams.isNotEmpty) {
      return 'It has teams. Remove them on the event page first.';
    }
    if (_taken.contains(existing.id)) {
      return 'People have signed up for it.';
    }
    return null;
  }

  void setOpen(Division d, bool open) {
    if (!open && lockedReason(d) != null) return;
    _divisionsTouched = true;
    _wanted = open ? {..._wanted, d} : ({..._wanted}..remove(d));
    notifyListeners();
  }

  /// Whether divisions still take format changes: their schedules aren't
  /// out yet.
  bool get formatEditable {
    final s = _existing?.status ?? HostedStatus.draft;
    return s.index < HostedStatus.scheduled.index;
  }

  /// This event as it stands in the form, for working out its format.
  HostedTournament get _draft => HostedTournament(
    id: '',
    hostId: hostId ?? '',
    hostName: '',
    name: name,
    startsOn: _startsOn,
    endsOn: _endsOn,
    kind: _kind,
    entryType: _entryType,
    season: isLeague ? _season : null,
  );

  /// The fee is per player when players sign up, per team otherwise.
  String get feeName => takesPlayers ? 'Entry fee' : 'Bid fee';

  /// Players sign up, and teams can also reserve a whole spot.
  bool get teamEntry => takesPlayers && _teamEntry;

  /// Teams enter (so they can be invited, and answer by a reply-by time).
  bool get takesTeams => !takesPlayers || teamEntry;

  void setTeamEntry(bool v) {
    _teamEntry = v;
    notifyListeners();
  }

  /// The team spot fee in cents, or null when it isn't a valid amount.
  int? get teamFeeCents => _cents(teamFeeAmount);

  /// Only members of the host with Manage events may host.
  bool get canHost {
    final uid = _auth.currentUser?.uid;
    return uid != null &&
        (_host?.has(uid, TeamPermission.manageEvents) ?? false);
  }

  void _onError(Object e) {
    _error = e;
    notifyListeners();
  }

  void _watchHost(String id) {
    _hostSub = _teams.watchTeam(id).listen((t) {
      final first = _host == null;
      _host = t;
      if (first && t != null) _hostDefaults(t);
      notifyListeners();
    }, onError: _onError);
  }

  /// A team hosting a new event likely hosts for its own division and
  /// level (hostDefaults in packages/shared): they start ticked, until the
  /// user changes them. Leagues keep their own level.
  void _hostDefaults(Team t) {
    if (!isNew || !t.hasDivision || _divisionsTouched) return;
    _wanted = {t.division};
    if (!isLeague) _format = _format.copyWith(level: t.level);
  }

  bool _divisionsTouched = false;

  /// "Enter [the team] in this event": the host team joins its own event,
  /// accepted in its division, with no fee. On by default.
  bool enterHost = true;

  /// Whether to offer [enterHost]: a new event, hosted by a team (not a
  /// group), that teams enter.
  bool get canEnterHost =>
      isNew && (_host?.hasDivision ?? false) && !takesPlayers;

  /// The division the host team would go into: the first open one it fits
  /// (its division and the event's level, or any level in a league's
  /// League-level division), else null: it isn't entered.
  Division? get hostDivision {
    final h = _host;
    if (h == null) return null;
    final level = _format.level;
    final order = [
      if (_wanted.contains(h.division)) h.division,
      for (final d in EventFormat.divisionChoices)
        if (_wanted.contains(d) && d != h.division) d,
    ];
    for (final d in order) {
      if (entryFitProblem(h.fit, _Candidate(d, level), _kind) == null) return d;
    }
    return null;
  }

  /// Said when the host team would be left out: no open division fits it.
  static const hostNotEnteredMessage =
      "Your team wasn't entered: no division fits it.";

  void setEnterHost(bool on) {
    enterHost = on;
    notifyListeners();
  }

  void _fill(HostedTournament t) {
    name = t.name;
    description = t.description;
    location = t.location;
    _startsOn = t.startsOn;
    _endsOn = t.endsOn;
    visibility = t.visibility;
    inviteReplyDays = t.inviteReplyDays;
    _kind = t.kind;
    _entryType = t.entryType;
    draftMode = t.draftMode;
    _director = t.director;
    _feeDue = t.entryDeadline;
    _teamEntry = t.teamEntry;
    if (t.teamFee case final f?) {
      teamFeeAmount = (f.amountCents / 100).toStringAsFixed(
        f.amountCents % 100 == 0 ? 0 : 2,
      );
    }
    _season = t.season ?? const LeagueSeason();
    if (t.format case final f?) _format = f;
    final fee = t.bidFee;
    _hasFee = fee != null;
    if (fee != null) {
      feeAmount = (fee.amountCents / 100).toStringAsFixed(
        fee.amountCents % 100 == 0 ? 0 : 2,
      );
      currency = fee.currency;
      feeInstructions = fee.instructions;
      _feeDue = t.entryDeadline ?? fee.dueAt;
      _payerCoversFees = fee.payerCoversFees;
    }
  }

  void setDates(DateTime start, DateTime end) {
    _startsOn = DateTime(start.year, start.month, start.day);
    final last = DateTime(end.year, end.month, end.day);
    _endsOn = last == _startsOn ? null : last;
    notifyListeners();
  }

  /// A league's first night; the season's last night follows from its
  /// length.
  void setFirstNight(DateTime night) {
    _startsOn = DateTime(night.year, night.month, night.day);
    _syncSeasonEnd();
    notifyListeners();
  }

  void setKind(HostedKind k) {
    if (!isNew) return;
    _kind = k;
    if (isLeague) {
      _syncSeasonEnd();
    } else {
      _endsOn = _startsOn.add(const Duration(days: 1));
    }
    _format = EventFormat.usual(_draft);
    _fitLevel();
    notifyListeners();
  }

  void setEntryType(TournamentEntryType t) {
    if (!isNew) return;
    _entryType = t;
    _fitLevel();
    notifyListeners();
  }

  /// Who can enter (a league's third choice is teams and players).
  EntryChoice get entryChoice => EntryChoice.of(_kind, _entryType, _teamEntry);
  List<EntryChoice> get entryChoices => EntryChoice.forKind(_kind);

  void setEntryChoice(EntryChoice c) {
    if (!isNew) return;
    _entryType = c.entryType;
    _teamEntry = c.teamEntry;
    _fitLevel();
    notifyListeners();
  }

  void setDraftMode(DraftMode m) {
    draftMode = m;
    notifyListeners();
  }

  void setSeason(LeagueSeason s) {
    _season = s;
    _syncSeasonEnd();
    notifyListeners();
  }

  /// A league's last night: its first plus a week for each of the season's
  /// weeks, skipped weeks included.
  void _syncSeasonEnd() {
    if (!isLeague) return;
    final nights = _season.weeks + _season.skipDates.length;
    final last = DateTime(
      _startsOn.year,
      _startsOn.month,
      _startsOn.day + 7 * (nights - 1),
    );
    _endsOn = last == _startsOn ? null : last;
  }

  void setVisibility(TournamentVisibility v) {
    visibility = v;
    notifyListeners();
  }

  void setInviteReplyDays(int? days) {
    inviteReplyDays = days;
    notifyListeners();
  }

  void setHasFee(bool v) {
    _hasFee = v;
    notifyListeners();
  }

  void setFeeDue(DateTime? d) {
    _feeDue = d;
    notifyListeners();
  }

  void setCurrency(String c) {
    currency = c;
    notifyListeners();
  }

  /// The fee in cents, or null when [feeAmount] isn't a valid amount.
  int? get feeCents => _cents(feeAmount);

  static int? _cents(String amount) {
    final v = double.tryParse(amount.trim().replaceAll(r'$', ''));
    if (v == null || v < 0 || v > 100000) return null;
    return (v * 100).round();
  }

  /// The levels this event's divisions can be at (a league players sign up
  /// for: League or Youth).
  List<CompetitionLevel> get levelOptions => eventLevels(_kind, _entryType);

  /// Moves the level to one the kind and entry allow (League, for a league
  /// players sign up for) when it was set to another.
  void _fitLevel() {
    if (!isNew || levelOptions.contains(_format.level)) return;
    _format = _format.copyWith(level: CompetitionLevel.league);
  }

  /// Set when the API created the event but the host team fit no division
  /// (hostEntered false): the form says "Your team wasn't entered".
  bool hostNotEntered = false;

  String? get problem {
    if (name.trim().isEmpty) return 'Give it a name.';
    if (eventLevelProblem(_kind, _entryType, _format.level) case final p?) {
      return p;
    }
    if (_hasFee && feeCents == null) {
      return 'Enter the ${feeName.toLowerCase()}, e.g. 250.';
    }
    if (_hasFee && teamEntry && teamFeeCents == null) {
      return 'Enter the team spot fee, e.g. 300.';
    }
    if (HostedTournament.deadlineProblem(_feeDue, _startsOn) case final p?) {
      return p;
    }
    if (_director?.problem case final p?) return p;
    if (_wanted.isEmpty) return 'Open at least one division.';
    if (_wanted.length > HostedTournament.maxDivisions) {
      return 'Up to ${HostedTournament.maxDivisions} divisions.';
    }
    if (isLeague && _season.playoffTeams > 0) {
      if (_season.playoffWeeks < 1) {
        return 'Give the playoffs at least one week.';
      }
      if (_season.playoffWeeks >= _season.weeks) {
        return 'Leave at least one week for the regular season.';
      }
    }
    return null;
  }

  Future<Result<String>> _save() async {
    final user = _auth.currentUser;
    final host = _host;
    final why = problem;
    if (why != null) return Result.error(Exception(why));
    if (user == null || host == null || !canHost) {
      return Result.error(
        Exception('Only members who manage events can host tournaments.'),
      );
    }
    final fee = _hasFee
        ? BidFee(
            amountCents: feeCents!,
            currency: currency,
            instructions: feeInstructions.trim(),
            dueAt: _feeDue,
            payerCoversFees: _payerCoversFees,
          )
        : null;
    final created = _created;
    if (_existing == null && created != null) {
      // Saved before (a later step failed, or this is a second tap): its
      // divisions are whatever the first Save made, so none is made twice.
      try {
        _divisions = await _repo
            .watchDivisions(created.id)
            .first
            .timeout(const Duration(seconds: 8));
      } catch (_) {
        return Result.error(
          Exception("Couldn't check the divisions. Try again."),
        );
      }
    }
    final base =
        _existing ??
        created?.copyWith(
          divisions: [for (final d in _divisions ?? const []) d.summary],
        ) ??
        HostedTournament(
          id: '',
          hostId: host.id,
          hostName: host.name,
          hostKind: host.kind,
          hostOfficial: host.official,
          name: '',
          startsOn: _startsOn,
          kind: _kind,
          entryType: _entryType,
        );
    var t = base.copyWith(
      name: name.trim(),
      // The rules need both to equal the host team's name and kind now.
      hostName: host.name,
      hostKind: host.kind,
      hostOfficial: host.official,
      description: description.trim(),
      location: location.trim(),
      startsOn: _startsOn,
      endsOn: () => _endsOn,
      visibility: visibility,
      bidFee: () => fee,
      teamEntry: teamEntry,
      teamFee: () => fee != null && teamEntry
          ? BidFee(
              amountCents: teamFeeCents!,
              currency: fee.currency,
              instructions: fee.instructions,
              dueAt: fee.dueAt,
              payerCoversFees: fee.payerCoversFees,
            )
          : null,
      season: () => isLeague ? _season : null,
      draftMode: draftMode,
      inviteReplyDays: () => inviteReplyDays,
      entryDeadline: () => _feeDue,
      director: () => _director,
    );
    final format = _format.on(t);
    t = t.copyWith(format: format);
    if (_repo.savesEventsWithApi) {
      // The website's requests: the API opens and updates the divisions
      // and enters the host team (its answer's hostEntered).
      final wantsHost =
          _existing == null && created == null && canEnterHost && enterHost;
      final r = await _repo.saveEvent(
        t,
        id: _createId.value,
        divisions: [
          for (final d in EventFormat.divisionChoices)
            if (_wanted.contains(d)) d,
        ],
        enterHost: wantsHost,
      );
      switch (r) {
        case Error(:final error):
          return Result.error(error);
        case Ok(:final value):
          if (_existing == null) {
            _created = t.copyWith(id: value.id, format: format);
          }
          if (wantsHost && value.hostEntered == false) hostNotEntered = true;
          if (wantsHost) _hostEntered = true;
          return Result.ok(value.id);
      }
    }
    final saved = await _repo.saveTournament(t, user, id: _createId.value);
    if (saved case Error(:final error)) return Result.error(error);
    final id = (saved as Ok<String>).value;
    t = (_existing ?? t).copyWith(id: id, format: format);
    if (_existing == null) _created = t;
    final existing = _divisions ?? const <TournamentDivision>[];
    // Close the unticked ones that have nothing in them yet.
    for (final d in existing) {
      if (_wanted.contains(d.division) || lockedReason(d.division) != null) {
        continue;
      }
      final r = await _repo.deleteDivision(t, d.id);
      if (r case Error(:final error)) return Result.error(error);
      t = t.copyWith(
        divisions: [
          for (final s in t.divisions)
            if (s.id != d.id) s,
        ],
      );
    }
    // Open the new ones, and give the rest the format while it can change.
    final changes = [
      if (formatEditable)
        for (final d in existing)
          if (_wanted.contains(d.division)) format.restamp(d),
      for (final g in EventFormat.divisionChoices)
        if (_wanted.contains(g) && !existing.any((d) => d.division == g))
          format.divisionFor(g),
    ];
    if (changes.isNotEmpty) {
      final r = await _repo.saveDivisions(t, changes);
      if (r case Error(:final error)) return Result.error(error);
    }
    // The host team in its own event, once, when it's made.
    if (_existing == null && !_hostEntered && canEnterHost && enterHost) {
      // No fit, no entry: never the first division by default.
      if (hostDivision == null) hostNotEntered = true;
      if (hostDivision case final d?) {
        final r = await _repo.enterHostTeam(
          id,
          teamId: host.id,
          teamName: host.name,
          division: d,
          level: _format.level,
          kind: _kind,
          captainId: user.uid,
        );
        if (r case Error(:final error)) return Result.error(error);
        _hostEntered = true;
      }
    }
    return Result.ok(id);
  }

  Future<Result<String>> _publish() async {
    if (!isDraft) return Result.error(Exception('It is already published.'));
    final saved = await _save();
    if (saved case Error(:final error)) return Result.error(error);
    final id = (saved as Ok<String>).value;
    final r = await _repo.setStatus(id, HostedStatus.registration);
    if (r case Error(:final error)) {
      if (isNew) _createdDraftId = id;
      return Result.error(error);
    }
    return Result.ok(id);
  }

  @override
  void dispose() {
    _hostSub?.cancel();
    _tournamentSub?.cancel();
    _divisionsSub?.cancel();
    _entriesSub?.cancel();
    _signupsSub?.cancel();
    super.dispose();
  }
}

/// A division the form would open, for the entry fit check.
class _Candidate implements FitDivision {
  const _Candidate(this.division, this.level);
  @override
  final Division division;
  @override
  final CompetitionLevel level;
}
