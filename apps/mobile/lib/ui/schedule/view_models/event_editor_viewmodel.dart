import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/calendar/calendar_repository.dart';
import '../../../data/repositories/event/event_repository.dart';
import '../../../data/repositories/profile/profile_repository.dart';
import '../../../data/repositories/team/team_repository.dart';
import '../../../data/services/pending_ids.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../domain/models/calendar.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/player_profile.dart';
import '../../../domain/models/recurrence.dart';
import '../../../domain/models/team.dart';
import '../../../domain/models/team_event.dart';
import '../../../domain/models/user_post.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import 'event_overlap.dart';

/// Creates or edits a team or personal event. Form state lives in the
/// screen; this loads the original and saves the submitted draft.
///
/// A new event can go on My calendar (the user's personal schedule), on
/// another calendar they own or can edit ([setCalendar], through the API),
/// or on any team schedule they may edit ([setSchedule]); an existing one
/// stays where it is. A new one can also be posted for the user's
/// followers ([shareWith]), or go on a shared calendar made right here
/// ([createCalendar]: name, color and who to invite), without a trip to
/// Calendars first.
class EventEditorViewModel extends ChangeNotifier {
  EventEditorViewModel({
    required String? teamId,
    required this.eventId,
    required EventRepository eventRepository,
    required TeamRepository teamRepository,
    required AuthRepository authRepository,
    UserPostRepository? postRepository,
    CalendarRepository? calendarRepository,
    ProfileRepository? profileRepository,
    String? calendarId,
    DateTime? initialDay,
    List<TeamEvent> Function()? knownEvents,
  }) : assert(teamId == null || calendarId == null),
       _known = knownEvents,
       _teamId = teamId,
       _calendarId = calendarId,
       _calendarRepo = calendarRepository,
       _profiles = profileRepository,
       _events = eventRepository,
       _teams = teamRepository,
       _auth = authRepository,
       _posts = postRepository,
       _initialDay = initialDay {
    load = Command0<void>(_load)..execute();
    save = Command1<String, TeamEvent>(_save);
    createCalendar = Command1<void, NewSharedCalendar>(_createCalendar);
  }

  /// Null when creating an event.
  final String? eventId;
  final EventRepository _events;
  final TeamRepository _teams;
  final AuthRepository _auth;
  final UserPostRepository? _posts;
  final CalendarRepository? _calendarRepo;
  final ProfileRepository? _profiles;
  final DateTime? _initialDay;
  final List<TeamEvent> Function()? _known;

  /// The first event already on the schedule that [event] (saved with
  /// [repeat], when new) overlaps, to warn before saving. Looks only at
  /// the events the opener's schedule has loaded ([knownEvents]); with
  /// none, there is nothing to compare and it's null.
  TeamEvent? overlapFor(TeamEvent event, {Repeat? repeat}) {
    final known = _known;
    if (known == null) return null;
    return firstOverlap(
      event.copyWith(id: eventId ?? ''),
      known(),
      repeat: isNew ? repeat : null,
    );
  }

  /// A new event can go on a calendar made right here.
  bool get canCreateCalendar => isNew && _calendarRepo != null;

  /// Makes a calendar, invites the people picked (nothing is shared with
  /// them until they accept), and puts the new event on it.
  late final Command1<void, NewSharedCalendar> createCalendar;

  Future<Result<void>> _createCalendar(NewSharedCalendar n) async {
    final repo = _calendarRepo;
    if (repo == null || !isNew) {
      return Result.error(Exception('Calendars need a connection.'));
    }
    final made = await repo.create(n.name, n.color, id: _calendarAction.value);
    final CalendarInfo cal;
    switch (made) {
      case Ok(:final value):
        cal = value;
      case Error(:final error):
        return Result.error(error);
    }
    var missed = 0;
    for (final p in n.invite) {
      if (await repo.invite(cal.id, p.uid, n.role) is Error) missed++;
    }
    final list = await repo.calendars();
    _calendars = switch (list) {
      Ok(:final value) when value.any((c) => c.id == cal.id) => value,
      _ => [..._calendars, cal],
    };
    _calendarId = cal.id;
    _teamId = null;
    notifyListeners();
    // Kept when an invite missed, so trying again is the same calendar.
    if (missed == 0) _calendarAction.reset();
    return missed == 0
        ? const Result.ok(null)
        : Result.error(
            Exception(
              "${cal.name} is made, but $missed invite${missed == 1 ? '' : 's'} "
              "didn't send. Invite them from Calendars.",
            ),
          );
  }

  /// People to invite to a new calendar, by name or username.
  Future<List<PlayerProfile>> searchPeople(String query) async {
    final profiles = _profiles;
    if (profiles == null || query.trim().isEmpty) return const [];
    final r = await profiles.searchPlayers(query.trim());
    return switch (r) {
      Ok(:final value) => [
        for (final p in value)
          if (p.uid != _uid) p,
      ],
      Error() => const [],
    };
  }

  /// A new event can be posted for followers, unless it's on a private
  /// group's schedule (members only) or a team's whose public page is off.
  bool get canShare =>
      isNew &&
      _posts != null &&
      !isPrivateGroup &&
      (scheduleTeam?.publicPage ?? true);

  String? _shareMessage;

  /// Whether the next [save] also posts the event, with [message] (which may
  /// be empty), for the user's followers to see. Null doesn't post it.
  void shareWith(String? message) => _shareMessage = message;

  Repeat? _repeat;

  /// Whether the next [save] of a new event writes a series ([repeat]),
  /// one event per occurrence. Null saves one event.
  void repeatWith(Repeat? repeat) => _repeat = isNew ? repeat : null;

  SeriesScope _scope = SeriesScope.one;

  /// Whether the next [save] of an event in a series changes it alone or
  /// it and every later one.
  void saveScope(SeriesScope scope) => _scope = scope;

  /// The event being edited is one of a repeating series.
  bool get isSeries => _original?.series != null;

  bool _shared = false;

  /// Whether the last [save] posted the event for followers.
  bool get shared => _shared;

  bool _shareFailed = false;

  /// The last [save] saved the event but couldn't post it.
  bool get shareFailed => _shareFailed;

  late final Command0<void> load;

  /// Result value is the saved event id.
  late final Command1<String, TeamEvent> save;

  TeamEvent? _original;

  bool get isNew => eventId == null;

  String get _uid => _auth.currentUser?.uid ?? '';

  String? _teamId;

  /// Team whose schedule the event is on; null for a calendar.
  String? get teamId => _teamId;

  String? _calendarId;

  /// The calendar the event is on when it isn't My calendar or a team's
  /// (saved through the API).
  String? get calendarId => _calendarId;

  /// On a calendar (My calendar or another), not a team's schedule.
  bool get isPersonal => _teamId == null;

  /// On My calendar (`users/{uid}/events`).
  bool get isMyCalendar => _teamId == null && _calendarId == null;

  List<CalendarInfo> _calendars = const [];

  /// The user's calendars other than My calendar that a new event may go
  /// on: their own, and others' they can edit.
  List<CalendarInfo> get editableCalendars => [
    for (final c in _calendars)
      if (c.canEdit && c.id != _uid) c,
  ];

  /// The calendar picked, or My calendar's info when known.
  CalendarInfo? get scheduleCalendar =>
      _calendars.where((c) => c.id == (_calendarId ?? _uid)).firstOrNull;

  List<Team> _editableTeams = const [];

  /// Teams whose schedule a new event may go on.
  List<Team> get editableTeams => _editableTeams;

  bool get canChooseSchedule =>
      isNew &&
      (_editableTeams.isNotEmpty ||
          editableCalendars.isNotEmpty ||
          canCreateCalendar);

  /// The team whose schedule the event is on: one of [editableTeams]
  /// for a new event, or the event's own team when editing.
  Team? get scheduleTeam =>
      _editableTeams.where((t) => t.id == _teamId).firstOrNull ??
      (_team?.id == _teamId ? _team : null);
  Team? _team;

  /// The event is on a community group's (or school or club's) schedule.
  bool get isCommunity => scheduleTeam?.isCommunity ?? false;

  /// The event is on a school or club community's schedule, so it says
  /// which roles see it ([audienceChoices]).
  bool get isOrganization => scheduleTeam?.isOrganization ?? false;

  /// Who a community event can be shown to, id → label: everyone, then
  /// each role. Empty for other schedules.
  Map<String, String> get audienceChoices => switch (scheduleTeam) {
    final t? when t.isOrganization => {
      for (final id in ChatAudience.choicesFor(t))
        id: ChatAudience.labelOf(t, id),
    },
    _ => const {},
  };

  /// The event is on a private group's schedule, so it can't be public.
  bool get isPrivateGroup => scheduleTeam?.isPrivateGroup ?? false;

  /// Event types the chosen schedule offers. A school or club's events are
  /// like a team's (practices, games, socials).
  List<EventType> get types => isPersonal
      ? EventType.editableFor(community: false)
      : EventType.editableFor(community: isCommunity && !isOrganization);

  /// Moves a new event to [teamId]'s schedule, or My calendar if null.
  void setSchedule(String? teamId) {
    if (!isNew) return;
    if (teamId != null && !_editableTeams.any((t) => t.id == teamId)) return;
    _teamId = teamId;
    _calendarId = null;
    notifyListeners();
  }

  /// Moves a new event to [calendarId], or My calendar if null.
  void setCalendar(String? calendarId) {
    if (!isNew) return;
    if (calendarId != null &&
        !editableCalendars.any((c) => c.id == calendarId)) {
      return;
    }
    _calendarId = calendarId;
    _teamId = null;
    notifyListeners();
  }

  /// Starting values for the form.
  TeamEvent get initial =>
      _original ??
      TeamEvent(
        id: '',
        title: '',
        startsAt: _defaultStart(_initialDay ?? DateTime.now()),
      );

  /// 6 PM on [day], the usual practice slot.
  static DateTime _defaultStart(DateTime day) =>
      DateTime(day.year, day.month, day.day, 18);

  Future<Result<void>> _load() async {
    final id = eventId;
    if (id == null) return _loadTeams();
    final teamId = _teamId;
    if (_calendarId case final cal?) {
      final repo = _calendarRepo;
      if (repo == null) return Result.error(Exception('Calendars are off.'));
      final r = await repo.event(cal, id);
      if (r case Ok(:final value)) {
        _original = value;
        notifyListeners();
        return const Result.ok(null);
      }
      return Result.error((r as Error<TeamEvent>).error);
    }
    try {
      _original =
          await (teamId == null
                  ? _events.watchMyEvent(_uid, id)
                  : _events.watchEvent(teamId, id))
              .first;
    } on Exception catch (e) {
      return Result.error(e);
    }
    if (_original == null) {
      return Result.error(Exception('Event not found.'));
    }
    if (teamId != null) {
      try {
        _team = await _teams.watchTeam(teamId).first;
      } on Exception {
        _team = null;
      }
    }
    notifyListeners();
    return const Result.ok(null);
  }

  Future<Result<void>> _loadTeams() async {
    final repo = _calendarRepo;
    if (repo != null && repo.enabled) {
      // Without them the event can still go on My calendar or a team's.
      if (await repo.calendars() case Ok(:final value)) _calendars = value;
    }
    if (_calendarId != null &&
        !editableCalendars.any((c) => c.id == _calendarId)) {
      _calendarId = null;
    }
    try {
      final teams = await _teams.watchMyTeams(_uid).first;
      _editableTeams = [
        for (final t in teams)
          if (t.has(_uid, TeamPermission.manageEvents)) t,
      ];
    } on Exception {
      // Without the team list the event can still go on the personal
      // schedule.
      _editableTeams = const [];
    }
    if (!_editableTeams.any((t) => t.id == _teamId)) _teamId = null;
    notifyListeners();
    return const Result.ok(null);
  }

  /// One id per calendar made here, and per event made here: a retry, a
  /// double tap or a lost response is the same create, never a second one.
  final _calendarAction = ActionId();
  final _eventAction = ActionId();

  /// The event as first saved; a later Save updates it.
  String? _createdId;
  bool _postedShare = false;

  Future<Result<String>> _save(TeamEvent draft) async {
    _shared = _postedShare;
    _shareFailed = false;
    final event = draft.copyWith(id: eventId ?? _createdId ?? '');
    final teamId = _teamId;
    final calendarId = _calendarId;
    final calendars = _calendarRepo;
    final repeat = isNew && _createdId == null ? _repeat : null;
    if (repeat != null) {
      if (repeatProblem(event.startsAt, repeat) case final problem?) {
        return Result.error(Exception(problem));
      }
    }
    final scope = isSeries ? _scope : SeriesScope.one;
    final saved = calendarId != null && calendars != null
        ? await calendars.saveEvent(
            calendarId,
            event.copyWith(poll: () => null),
            repeat: repeat,
            scope: scope,
            id: _eventAction.value,
          )
        : teamId == null
        ? await _events.saveMyEvent(
            _uid,
            event.copyWith(poll: () => null),
            repeat: repeat,
            scope: scope,
            id: _eventAction.value,
          )
        : await _events.saveEvent(
            teamId,
            event,
            _uid,
            clearVotes: _pollChanged(_original?.poll, event.poll),
            repeat: repeat,
            scope: scope,
            id: _eventAction.value,
          );
    if (saved case Ok(:final value) when eventId == null) _createdId = value;
    if (saved case Ok(
      :final value,
    ) when canShare && _shareMessage != null && !_postedShare) {
      await _share(event.copyWith(id: value), _shareMessage!);
    }
    return saved;
  }

  /// Posts [event] on the user's profile, so their followers see it. The
  /// event is already saved, so a failure here only says it wasn't posted.
  Future<void> _share(TeamEvent event, String message) async {
    final me = _auth.currentUser;
    final posts = _posts;
    if (me == null || posts == null) {
      _shareFailed = true;
      return;
    }
    final teamId = _teamId;
    final post = UserPost(
      id: '',
      body: message.trim(),
      event: SharedEvent.of(
        event,
        teamId: teamId,
        teamName: _editableTeams.where((t) => t.id == teamId).firstOrNull?.name,
      ),
    );
    final result = await posts.savePost(UserPostDraft(post: post), me);
    _shared = result is Ok;
    _postedShare = _shared;
    _shareFailed = !_shared;
  }

  /// Votes are cleared when the poll is removed or its options change, so
  /// tallies never count votes cast for a different set of choices.
  static bool _pollChanged(EventPoll? before, EventPoll? after) {
    if (before == null) return false;
    if (after == null) return true;
    String key(EventPoll p) =>
        [for (final o in p.options) '${o.id}=${o.text}'].join('|');
    return key(before) != key(after);
  }
}

/// A calendar to make from the event editor: its name and color, who to
/// invite, and what they may do on it.
typedef NewSharedCalendar = ({
  String name,
  CalendarColor color,
  List<PlayerProfile> invite,
  CalendarRole role,
});
