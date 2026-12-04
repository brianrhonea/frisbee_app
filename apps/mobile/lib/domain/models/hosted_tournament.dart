import 'follow.dart';
import 'group_tournament.dart';
import 'model_utils.dart';
import 'team.dart';

/// Who can take part in a hosted tournament. The page, schedule, results
/// and news are public either way.
enum TournamentVisibility {
  public('Public', 'Any team can apply'),
  inviteOnly('Invite only', 'Only teams you invite can play');

  const TournamentVisibility(this.label, this.summary);
  final String label;
  final String summary;
}

/// How teams get into a hosted tournament.
enum TournamentEntryType {
  /// Teams on the app register (club style).
  teams,

  /// Teams are built from players who RSVP'd (hat or pickup style).
  players,
}

/// Who can enter, as the host picks it (entryChoices in
/// packages/shared/src/tournaments.ts): teams apply; players sign up and
/// are drafted; or, for a league, both: a captain pays the team fee and
/// brings their own players, and everyone else is drafted onto the other
/// teams. A tournament still offers that third way as a switch.
enum EntryChoice {
  teams('Teams apply'),
  players('Players sign up'),
  both('Teams and players');

  const EntryChoice(this.label);
  final String label;

  /// The choices a [kind] offers: all three for a league.
  static List<EntryChoice> forKind(HostedKind kind) =>
      kind == HostedKind.league ? values : const [teams, players];

  /// The choice an event's fields make (a tournament's switch reads as
  /// [players]).
  static EntryChoice of(
    HostedKind kind,
    TournamentEntryType entryType,
    bool teamEntry,
  ) => entryType != TournamentEntryType.players
      ? teams
      : kind == HostedKind.league && teamEntry
      ? both
      : players;

  TournamentEntryType get entryType =>
      this == teams ? TournamentEntryType.teams : TournamentEntryType.players;
  bool get teamEntry => this == both;
}

/// What kind of event a hosted tournament is. A league runs a weekly
/// season (with optional playoffs) instead of one weekend.
enum HostedKind {
  tournament('Tournament'),
  league('League');

  const HostedKind(this.label);
  final String label;
}

/// The three kinds of hosted event, for filtering and badges.
enum HostedType {
  tournament('Tournament'),
  hat('Hat tournament'),
  league('League');

  const HostedType(this.label);
  final String label;
}

/// How teams are built from individual signups (player entry).
enum DraftMode {
  /// The app deals balanced teams from skill and gender.
  balanced('Balanced teams', 'Teams are dealt automatically, evened by skill'),

  /// The host picks captains, who take turns drafting players.
  captains('Captains draft', 'Captains take turns picking players');

  const DraftMode(this.label, this.summary);
  final String label;
  final String summary;
}

/// A league's season: how many weeks it runs and how the playoffs work.
/// The first night and its start time come from the division's
/// `settings.startsAt`; each following week is seven days on.
class LeagueSeason {
  const LeagueSeason({
    this.weeks = 8,
    this.playoffWeeks = 1,
    this.playoffTeams = 4,
    this.gamesPerNight = 1,
    this.skipDates = const [],
  });

  static const maxWeeks = 26;
  static const maxPlayoffWeeks = 3;
  static const playoffSizes = [0, 2, 4, 8];
  static const maxGamesPerNight = 2;
  static const maxSkipDates = 10;

  /// Total weeks, playoffs included.
  final int weeks;
  final int playoffWeeks;

  /// 0 for no playoffs.
  final int playoffTeams;
  final int gamesPerNight;

  /// Weeks with no games (holidays), as the date of that night.
  final List<DateTime> skipDates;

  bool get hasPlayoffs => playoffTeams > 0 && playoffWeeks > 0;

  /// Regular-season weeks.
  int get regularWeeks => hasPlayoffs ? weeks - playoffWeeks : weeks;

  LeagueSeason copyWith({
    int? weeks,
    int? playoffWeeks,
    int? playoffTeams,
    int? gamesPerNight,
    List<DateTime>? skipDates,
  }) => LeagueSeason(
    weeks: weeks ?? this.weeks,
    playoffWeeks: playoffWeeks ?? this.playoffWeeks,
    playoffTeams: playoffTeams ?? this.playoffTeams,
    gamesPerNight: gamesPerNight ?? this.gamesPerNight,
    skipDates: skipDates ?? this.skipDates,
  );

  static LeagueSeason? fromMap(Object? raw) {
    if (raw is! Map) return null;
    return LeagueSeason(
      weeks: ((raw['weeks'] as num?)?.toInt() ?? 8).clamp(1, maxWeeks),
      playoffWeeks: ((raw['playoffWeeks'] as num?)?.toInt() ?? 0).clamp(
        0,
        maxPlayoffWeeks,
      ),
      playoffTeams: (raw['playoffTeams'] as num?)?.toInt() ?? 0,
      gamesPerNight: ((raw['gamesPerNight'] as num?)?.toInt() ?? 1).clamp(
        1,
        maxGamesPerNight,
      ),
      skipDates: [
        for (final d in (raw['skipDates'] as List?) ?? const [])
          if (parseDate(d) != null) parseDate(d)!,
      ],
    );
  }

  Map<String, dynamic> toMap() => {
    'weeks': weeks,
    'playoffWeeks': playoffWeeks,
    'playoffTeams': playoffTeams,
    'gamesPerNight': gamesPerNight,
    'skipDates': skipDates,
  };

  @override
  bool operator ==(Object other) =>
      other is LeagueSeason &&
      other.weeks == weeks &&
      other.playoffWeeks == playoffWeeks &&
      other.playoffTeams == playoffTeams &&
      other.gamesPerNight == gamesPerNight &&
      other.skipDates.length == skipDates.length &&
      [
        for (var i = 0; i < skipDates.length; i++) skipDates[i],
      ].every((d) => other.skipDates.contains(d));

  @override
  int get hashCode =>
      Object.hash(weeks, playoffWeeks, playoffTeams, gamesPerNight);
}

/// Where a hosted tournament is in its life.
enum HostedStatus {
  /// Only the host's managers can see it.
  draft('Draft'),

  /// Published; teams apply or accept invites.
  registration('Registration open'),

  /// Registration closed; the host is seeding.
  seeding('Seeding'),

  /// Schedules are published.
  scheduled('Scheduled'),

  /// Games are being played.
  live('Live'),

  /// Every division has its results.
  finished('Final');

  const HostedStatus(this.label);
  final String label;

  bool get isPublished => this != draft;
  bool get acceptsEntries => this == registration;
}

/// The fee a team pays to hold its spot. Stall 10 doesn't take payments
/// yet: the host says how to pay and marks each team paid.
class BidFee {
  const BidFee({
    required this.amountCents,
    this.currency = 'USD',
    this.instructions = '',
    this.dueAt,
    this.payerCoversFees = false,
  });

  final int amountCents;
  final String currency;

  /// How to pay, e.g. "Venmo @club-treasurer".
  final String instructions;
  final DateTime? dueAt;

  /// Paid online, the payer also pays Stripe's and Stall 10's fees, so the
  /// host gets the whole [amountCents].
  final bool payerCoversFees;

  /// "$250" or "$250.50".
  String get label {
    final whole = amountCents ~/ 100;
    final cents = amountCents % 100;
    final symbol = currency == 'USD' ? r'$' : '$currency ';
    return cents == 0
        ? '$symbol$whole'
        : '$symbol$whole.${cents.toString().padLeft(2, '0')}';
  }

  static BidFee? fromMap(Object? raw) {
    if (raw is! Map) return null;
    return BidFee(
      amountCents: (raw['amountCents'] as num?)?.toInt() ?? 0,
      currency: raw['currency'] as String? ?? 'USD',
      instructions: raw['instructions'] as String? ?? '',
      dueAt: parseDate(raw['dueAt']),
      payerCoversFees: raw['payerCoversFees'] == true,
    );
  }

  Map<String, dynamic> toMap() => {
    'amountCents': amountCents,
    'currency': currency,
    'instructions': instructions,
    'dueAt': dueAt,
    // Only when on, so events without it still pass rules from before it.
    if (payerCoversFees) 'payerCoversFees': true,
  };

  @override
  bool operator ==(Object other) =>
      other is BidFee &&
      other.amountCents == amountCents &&
      other.currency == currency &&
      other.instructions == instructions &&
      other.dueAt == dueAt &&
      other.payerCoversFees == payerCoversFees;

  @override
  int get hashCode =>
      Object.hash(amountCents, currency, instructions, dueAt, payerCoversFees);
}

/// What each player pays to enter a player-entry event. Same shape as a
/// team's [BidFee], and still stored under `bidFee`.
typedef EntryFee = BidFee;

/// A division's name, copied onto the tournament so lists don't need to
/// read every division.
class DivisionSummary implements FitDivision {
  const DivisionSummary({
    required this.id,
    required this.division,
    required this.level,
  });

  final String id;
  @override
  final Division division;
  @override
  final CompetitionLevel level;

  /// "Club Mixed".
  String get label => '${level.label} ${division.label}';

  factory DivisionSummary.fromMap(Map<String, dynamic> map) => DivisionSummary(
    id: '${map['id'] ?? ''}',
    division: enumByName(Division.values, map['division'], Division.mixed),
    level: enumByName(
      CompetitionLevel.values,
      map['level'],
      CompetitionLevel.club,
    ),
  );

  Map<String, dynamic> toMap() => {
    'id': id,
    'division': division.name,
    'level': level.name,
  };
}

/// A tournament a team, group or school/club hosts, at `tournaments/{id}`.
/// Members of the host with Manage events run it.
/// Registration (entries, signups and paying fees) opens at most this many
/// days before an event starts, so Stall 10 never holds fees for long
/// (registrationWindowDays in packages/shared). The location can come later.
const registrationWindowDays = 60;

/// Why registration can't open at [now] for an event starting [startsOn],
/// or null (registrationWindowProblem on the website and API).
String? registrationWindowProblem(DateTime startsOn, DateTime now) {
  final opens = startsOn.toUtc().subtract(
    const Duration(days: registrationWindowDays),
  );
  if (!opens.isAfter(now.toUtc())) return null;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final day = '${months[opens.month - 1]} ${opens.day}, ${opens.year}';
  return 'Registration opens $registrationWindowDays days before the event, '
      'on $day. Keep it as a draft until then.';
}

class HostedTournament {
  const HostedTournament({
    required this.id,
    required this.hostId,
    required this.hostName,
    required this.name,
    required this.startsOn,
    this.hostKind = TeamKind.community,
    this.hostOfficial = false,
    this.hostHidden = false,
    this.endsOn,
    this.description = '',
    this.location = '',
    this.visibility = TournamentVisibility.public,
    this.entryType = TournamentEntryType.teams,
    this.status = HostedStatus.draft,
    this.bidFee,
    this.teamEntry = false,
    this.teamFee,
    this.kind = HostedKind.tournament,
    this.season,
    this.draftMode = DraftMode.balanced,
    this.inviteReplyDays,
    this.divisions = const [],
    this.format,
    this.entryDeadline,
    this.director,
    this.firstGameAt,
    this.createdBy,
    this.createdAt,
  });

  static const maxDivisions = 12;

  /// The organizer's reply-by choices for invites, in days before the
  /// start (inviteReplyChoices in packages/shared): 2 weeks is the usual.
  static const inviteReplyChoices = [3, 7, 14, 21, 30];

  /// What a new event starts with.
  static const defaultInviteReplyDays = 14;

  /// The least time a team gets to answer an invite, however late.
  static const inviteMinReply = Duration(days: 2);

  /// A reply-by choice as the form shows it ("2 weeks before it starts");
  /// null: "No deadline". inviteReplyLabel in packages/shared.
  static String inviteReplyLabel(int? days) {
    if (days == null || days <= 0) return 'No deadline';
    final span = days % 7 == 0
        ? (days == 7 ? '1 week' : '${days ~/ 7} weeks')
        : '$days days';
    return '$span before it starts';
  }

  /// When a team invited at [now] answers by: [inviteReplyDays] before the
  /// start, at least [inviteMinReply] after the invite unless the event
  /// starts sooner (then by its start). Null without a deadline.
  /// inviteReplyBy in packages/shared.
  DateTime? inviteReplyBy(DateTime now) =>
      replyByFor(startsOn, inviteReplyDays, now);

  static DateTime? replyByFor(DateTime startsOn, int? days, DateTime now) {
    if (days == null || days <= 0) return null;
    final due = startsOn.subtract(Duration(days: days));
    final earliest = now.add(inviteMinReply);
    final later = due.isAfter(earliest) ? due : earliest;
    return later.isAfter(startsOn) ? startsOn : later;
  }

  /// The format every division plays (set once for the event). Null for
  /// events from before it was shared; see [formatOr].
  final EventFormat? format;

  /// [format], else one made from [division]'s settings (older events),
  /// else the usual one for this kind of event.
  EventFormat formatOr([TournamentDivision? division]) =>
      format ??
      (division == null ? EventFormat.usual(this) : EventFormat.of(division));

  /// Empty until saved.
  final String id;

  /// The team doc (team, group or school/club) hosting it.
  final String hostId;
  final String hostName;
  final TeamKind hostKind;

  /// Hosted by an official organizer ([Team.official]), e.g. Stall 10.
  /// The rules only allow it when the host team is official.
  final bool hostOfficial;

  /// The host is the hidden official organization (the API sets it): show
  /// its name and verified badge as plain text, with no link to its page.
  /// Read only: toMap leaves it out.
  final bool hostHidden;
  final String name;
  final DateTime startsOn;
  final DateTime? endsOn;
  final String description;
  final String location;
  final TournamentVisibility visibility;
  final TournamentEntryType entryType;
  final HostedStatus status;

  /// Null when it's free to enter. For player entry this is the per-player
  /// [EntryFee]; for team entry it's the team's bid fee.
  final BidFee? bidFee;

  /// Players sign up, and teams can also reserve a whole spot (and invite
  /// their own players). The rest of the spots are drafted from the
  /// players who signed up on their own.
  final bool teamEntry;

  /// What a team pays to reserve a spot, when [teamEntry].
  final BidFee? teamFee;
  final HostedKind kind;

  /// Leagues only.
  final LeagueSeason? season;

  /// How player-entry teams are built.
  final DraftMode draftMode;

  /// Days before the start invited teams answer by (inviteReplyChoices), or
  /// null for no deadline.
  final int? inviteReplyDays;
  final List<DivisionSummary> divisions;

  /// When rosters and fees are due (the fee's due date follows it); null
  /// for [effectiveDeadline]'s fallbacks.
  final DateTime? entryDeadline;

  /// The main contact for questions and logistics; not an organizer.
  final TournamentDirector? director;

  /// The earliest game start, kept by the server whenever schedules are
  /// written (`firstGameAt`); null on older events or with no games yet.
  /// Read only: [toMap] leaves it out. See tournament_live_gate.dart.
  final DateTime? firstGameAt;
  final String? createdBy;
  final DateTime? createdAt;

  bool get isNew => id.isEmpty;

  /// When rosters and fees are due: [entryDeadline], else the fee's due
  /// date, else the day before it starts (effectiveDeadline in
  /// packages/shared).
  DateTime get effectiveDeadline {
    if (entryDeadline != null) return entryDeadline!;
    final fee = takesPlayers
        ? ((teamEntry ? teamFee : null) ?? bidFee)
        : bidFee;
    return fee?.dueAt ?? startsOn.subtract(const Duration(days: 1));
  }

  /// Why [deadline] can't be the entry deadline, or null
  /// (entryDeadlineProblem in packages/shared).
  static String? deadlineProblem(DateTime? deadline, DateTime startsOn) {
    if (deadline == null) return null;
    if (deadline.isAfter(startsOn)) {
      return 'The entry deadline has to be before the event starts.';
    }
    return null;
  }

  bool get isLeague => kind == HostedKind.league;

  /// Individuals sign up and teams are generated (a hat tournament, or a
  /// league that takes players).
  bool get takesPlayers => entryType == TournamentEntryType.players;

  /// A one-off hat tournament.
  bool get isHat => takesPlayers && !isLeague && !teamEntry;

  /// Teams can enter: every team-entry event, and player events that also
  /// let teams reserve a spot.
  bool get takesTeams => !takesPlayers || teamEntry;

  /// Both: players sign up on their own and teams reserve spots.
  bool get mixedEntry => takesPlayers && teamEntry;

  /// What a team pays to enter (its bid fee or spot fee), if anything.
  BidFee? get spotFee => takesPlayers ? (teamEntry ? teamFee : null) : bidFee;

  /// What [teamId] pays to enter: [spotFee], except for the host's own
  /// team, which plays its event for free (teamFee in packages/shared).
  BidFee? feeFor(String? teamId) =>
      teamId != null && teamId == hostId ? null : spotFee;

  /// What kind of event it is, for lists.
  HostedType get type => isLeague
      ? HostedType.league
      : isHat
      ? HostedType.hat
      : HostedType.tournament;

  EntryFee? get entryFee => bidFee;

  /// What follows and tagged posts use, the same shape as group
  /// tournaments: `tournament_{hostId}_{id}`.
  String get followKey => FollowTarget.tournamentKey(hostId, id);

  DivisionSummary? division(String id) =>
      divisions.where((d) => d.id == id).firstOrNull;

  HostedTournament copyWith({
    String? id,
    String? name,
    String? hostName,
    TeamKind? hostKind,
    bool? hostOfficial,
    bool? hostHidden,
    DateTime? startsOn,
    DateTime? Function()? endsOn,
    String? description,
    String? location,
    TournamentVisibility? visibility,
    HostedStatus? status,
    BidFee? Function()? bidFee,
    bool? teamEntry,
    BidFee? Function()? teamFee,
    LeagueSeason? Function()? season,
    DraftMode? draftMode,
    int? Function()? inviteReplyDays,
    List<DivisionSummary>? divisions,
    EventFormat? format,
    DateTime? Function()? entryDeadline,
    TournamentDirector? Function()? director,
    DateTime? Function()? firstGameAt,
  }) => HostedTournament(
    id: id ?? this.id,
    hostId: hostId,
    hostName: hostName ?? this.hostName,
    hostKind: hostKind ?? this.hostKind,
    hostOfficial: hostOfficial ?? this.hostOfficial,
    hostHidden: hostHidden ?? this.hostHidden,
    name: name ?? this.name,
    startsOn: startsOn ?? this.startsOn,
    endsOn: endsOn != null ? endsOn() : this.endsOn,
    description: description ?? this.description,
    location: location ?? this.location,
    visibility: visibility ?? this.visibility,
    entryType: entryType,
    status: status ?? this.status,
    bidFee: bidFee != null ? bidFee() : this.bidFee,
    teamEntry: teamEntry ?? this.teamEntry,
    teamFee: teamFee != null ? teamFee() : this.teamFee,
    kind: kind,
    season: season != null ? season() : this.season,
    draftMode: draftMode ?? this.draftMode,
    inviteReplyDays: inviteReplyDays != null
        ? inviteReplyDays()
        : this.inviteReplyDays,
    divisions: divisions ?? this.divisions,
    format: format ?? this.format,
    entryDeadline: entryDeadline != null ? entryDeadline() : this.entryDeadline,
    director: director != null ? director() : this.director,
    firstGameAt: firstGameAt != null ? firstGameAt() : this.firstGameAt,
    createdBy: createdBy,
    createdAt: createdAt,
  );

  factory HostedTournament.fromMap(
    String id,
    Map<String, dynamic> map,
  ) => HostedTournament(
    id: id,
    hostId: map['hostId'] as String? ?? '',
    hostName: map['hostName'] as String? ?? '',
    hostKind: enumByName(TeamKind.values, map['hostKind'], TeamKind.community),
    hostOfficial: map['hostOfficial'] == true,
    hostHidden: map['hostHidden'] == true,
    name: map['name'] as String? ?? '',
    startsOn: parseDate(map['startsOn']) ?? DateTime(2000),
    endsOn: parseDate(map['endsOn']),
    description: map['description'] as String? ?? '',
    location: map['location'] as String? ?? '',
    visibility: enumByName(
      TournamentVisibility.values,
      map['visibility'],
      TournamentVisibility.public,
    ),
    entryType: enumByName(
      TournamentEntryType.values,
      map['entryType'],
      TournamentEntryType.teams,
    ),
    status: enumByName(HostedStatus.values, map['status'], HostedStatus.draft),
    bidFee: BidFee.fromMap(map['bidFee']),
    teamEntry: map['teamEntry'] == true,
    teamFee: BidFee.fromMap(map['teamFee']),
    kind: enumByName(HostedKind.values, map['kind'], HostedKind.tournament),
    season: LeagueSeason.fromMap(map['season']),
    draftMode: enumByName(
      DraftMode.values,
      map['draftMode'],
      DraftMode.balanced,
    ),
    inviteReplyDays: switch (map['inviteReplyDays']) {
      final num n when inviteReplyChoices.contains(n.toInt()) => n.toInt(),
      _ => null,
    },
    divisions: [
      for (final d in (map['divisions'] as List?) ?? const [])
        if (d is Map) DivisionSummary.fromMap(Map<String, dynamic>.from(d)),
    ],
    format: EventFormat.fromMap(map['format']),
    entryDeadline: parseDate(map['entryDeadline']),
    director: TournamentDirector.fromMap(map['director']),
    firstGameAt: parseDate(map['firstGameAt']),
    createdBy: map['createdBy'] as String?,
    createdAt: parseDate(map['createdAt']),
  );

  /// Everything but createdBy/createdAt, which are set once.
  Map<String, dynamic> toMap() => {
    'hostId': hostId,
    'hostName': hostName,
    'hostKind': hostKind.name,
    'hostOfficial': hostOfficial,
    'name': name,
    'startsOn': startsOn,
    'endsOn': endsOn,
    'description': description,
    'location': location,
    'visibility': visibility.name,
    'entryType': entryType.name,
    'status': status.name,
    'bidFee': bidFee?.toMap(),
    'teamEntry': teamEntry,
    'teamFee': teamFee?.toMap(),
    'kind': kind.name,
    'season': season?.toMap(),
    'draftMode': draftMode.name,
    'inviteReplyDays': takesTeams ? inviteReplyDays : null,
    'divisions': [for (final d in divisions) d.toMap()],
    'format': format?.toMap(),
    'entryDeadline': entryDeadline,
    'director': director?.toMap(),
  };
}

/// The tournament director (directorSchema in packages/shared): a Stall 10
/// member ([uid], with their name copied for display) or anyone by name,
/// with an optional email and phone. Members see the email and phone;
/// visitors to the website see the name only.
class TournamentDirector {
  const TournamentDirector({
    required this.name,
    this.uid,
    this.email = '',
    this.phone = '',
  });

  static const maxName = 100;
  static const maxEmail = 200;
  static const maxPhone = 40;

  final String? uid;
  final String name;
  final String email;
  final String phone;

  bool get isMember => uid != null && uid!.isNotEmpty;

  static final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
  static final _phone = RegExp(r'^[+()\-.\s\d]*$');

  /// Why it can't be saved, or null.
  String? get problem {
    if (name.trim().isEmpty) return "Give the director's name.";
    if (name.trim().length > maxName) return 'Use a shorter name.';
    final e = email.trim();
    if (e.isNotEmpty && (e.length > maxEmail || !_email.hasMatch(e))) {
      return 'Enter a valid email.';
    }
    final ph = phone.trim();
    if (ph.length > maxPhone || !_phone.hasMatch(ph)) {
      return 'Enter a valid phone number.';
    }
    return null;
  }

  static TournamentDirector? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final name = raw['name'];
    if (name is! String || name.isEmpty) return null;
    final uid = raw['uid'];
    return TournamentDirector(
      uid: uid is String && uid.isNotEmpty ? uid : null,
      name: name,
      email: raw['email'] as String? ?? '',
      phone: raw['phone'] as String? ?? '',
    );
  }

  Map<String, dynamic> toMap() => {
    'uid': uid,
    'name': name.trim(),
    'email': email.trim(),
    'phone': phone.trim(),
  };

  @override
  bool operator ==(Object other) =>
      other is TournamentDirector &&
      other.uid == uid &&
      other.name == name &&
      other.email == email &&
      other.phone == phone;

  @override
  int get hashCode => Object.hash(uid, name, email, phone);
}

/// A team's (or player's) progress through entering, before the deadline
/// (entryChecklist in packages/shared; shared fixtures keep them in step).
class EntryChecklist {
  const EntryChecklist({
    required this.accepted,
    required this.rosterSet,
    required this.paid,
    required this.owes,
    required this.deadline,
    required this.overdue,
    required this.complete,
  });

  /// [rosterSize] is how many players the team named (null for a player
  /// signup), [minRoster] how many the division needs, [paid] whether
  /// `payments/{payer}.paid`, [owes] whether there's a fee at all.
  factory EntryChecklist.of({
    required String status,
    required int? rosterSize,
    required int minRoster,
    required bool paid,
    required bool owes,
    required DateTime? deadline,
    required DateTime now,
  }) {
    final rosterSet = rosterSize == null || rosterSize >= minRoster;
    final isPaid = !owes || paid;
    final complete = rosterSet && isPaid;
    return EntryChecklist(
      accepted: status == 'accepted',
      rosterSet: rosterSet,
      paid: isPaid,
      owes: owes,
      deadline: deadline,
      overdue: !complete && deadline != null && now.isAfter(deadline),
      complete: complete,
    );
  }

  /// In the event, not still waiting on the organizer.
  final bool accepted;

  /// The team named enough players (always true for a player signup).
  final bool rosterSet;

  /// Paid, or nothing to pay.
  final bool paid;
  final bool owes;
  final DateTime? deadline;

  /// Past the deadline with something left to do.
  final bool overdue;
  final bool complete;

  Map<String, dynamic> toJson() => {
    'accepted': accepted,
    'rosterSet': rosterSet,
    'paid': paid,
    'owes': owes,
    'overdue': overdue,
    'complete': complete,
  };
}

/// What every division of an event plays: its level, team cap, roster
/// minimum, and game rules ([settings]: field size, scoring, game length,
/// fields and the first game's time). Divisions copy it when they're added
/// and again whenever the host changes it, until their schedule is out.
class EventFormat {
  const EventFormat({
    required this.settings,
    this.level = CompetitionLevel.club,
    this.maxTeams = 16,
    this.minRoster,
  });

  /// The divisions a host can open: one per gender division, all at the
  /// event's [level].
  static const divisionChoices = Division.values;

  final TournamentSettings settings;
  final CompetitionLevel level;
  final int maxTeams;

  /// Players a registered team needs; null means the field size.
  final int? minRoster;

  int get effectiveMinRoster => minRoster ?? settings.playersOnField;

  factory EventFormat.of(TournamentDivision d) => EventFormat(
    settings: d.settings,
    level: d.level,
    maxTeams: d.maxTeams,
    minRoster: d.minRoster,
  );

  /// A weekly 7v7 league night, or a two-day club tournament.
  factory EventFormat.usual(HostedTournament t) {
    final s = t.startsOn;
    if (t.isLeague) {
      return EventFormat(
        level: CompetitionLevel.league,
        maxTeams: 8,
        settings: TournamentSettings(
          startsAt: DateTime(s.year, s.month, s.day, 18, 30),
          format: TournamentFormat.roundRobin,
          playersOnField: 7,
          gameMinutes: 60,
          breakMinutes: 10,
          scoreCap: 15,
          timeoutsPerHalf: 2,
          fields: 2,
        ),
      );
    }
    final first = DateTime(s.year, s.month, s.day, 9);
    return EventFormat(
      maxTeams: 16,
      settings: TournamentSettings(
        playersOnField: 7,
        startsAt: first,
        format: TournamentFormat.poolsPlacement,
        poolCount: 4,
        gameMinutes: 90,
        breakMinutes: 15,
        scoreCap: 15,
        timeoutsPerHalf: 2,
        fields: 4,
        laterDays: daysAfter(first, t.endsOn),
      ),
    );
  }

  /// Each day after [first] up to [last], starting at [first]'s time.
  static List<DateTime> daysAfter(DateTime first, DateTime? last) {
    if (last == null) return const [];
    final end = DateTime(last.year, last.month, last.day);
    return [
      for (
        var d = DateTime(
          first.year,
          first.month,
          first.day + 1,
          first.hour,
          first.minute,
        );
        !DateTime(d.year, d.month, d.day).isAfter(end);
        d = DateTime(d.year, d.month, d.day + 1, d.hour, d.minute)
      )
        d,
    ].take(6).toList();
  }

  /// This format on [t]'s dates: the first game on its first day at the
  /// same time, every later day for a tournament, and for a league the
  /// format its season needs (a bracket after the table when it has
  /// playoffs).
  EventFormat on(HostedTournament t) {
    final s = t.startsOn;
    final first = DateTime(
      s.year,
      s.month,
      s.day,
      settings.startsAt.hour,
      settings.startsAt.minute,
    );
    final season = t.season;
    return copyWith(
      settings: settings.copyWith(
        startsAt: first,
        laterDays: t.isLeague ? const [] : daysAfter(first, t.endsOn),
        format: t.isLeague
            ? (season?.hasPlayoffs ?? false)
                  ? TournamentFormat.singleElim
                  : TournamentFormat.roundRobin
            : null,
      ),
    );
  }

  /// A new [division] playing this format.
  TournamentDivision divisionFor(Division division) => TournamentDivision(
    id: '',
    division: division,
    level: level,
    maxTeams: maxTeams,
    minRoster: minRoster,
    settings: settings,
  );

  /// [d] playing this format; its teams, seeds and results stay.
  TournamentDivision restamp(TournamentDivision d) => d.copyWith(
    level: level,
    maxTeams: maxTeams < d.seeds.length ? d.seeds.length : maxTeams,
    minRoster: () => minRoster,
    settings: settings,
  );

  EventFormat copyWith({
    TournamentSettings? settings,
    CompetitionLevel? level,
    int? maxTeams,
    int? Function()? minRoster,
  }) => EventFormat(
    settings: settings ?? this.settings,
    level: level ?? this.level,
    maxTeams: maxTeams ?? this.maxTeams,
    minRoster: minRoster != null ? minRoster() : this.minRoster,
  );

  static EventFormat? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final map = Map<String, dynamic>.from(raw);
    final s = map['settings'];
    if (s is! Map) return null;
    return EventFormat(
      settings: TournamentSettings.fromMap(Map<String, dynamic>.from(s)),
      level: enumByName(
        CompetitionLevel.values,
        map['level'],
        CompetitionLevel.club,
      ),
      maxTeams: map['maxTeams'] is num ? (map['maxTeams'] as num).toInt() : 16,
      minRoster: map['minRoster'] is num
          ? (map['minRoster'] as num).toInt()
          : null,
    );
  }

  Map<String, dynamic> toMap() => {
    'settings': settings.toMap(),
    'level': level.name,
    'maxTeams': maxTeams,
    'minRoster': minRoster,
  };
}

/// One division of a hosted tournament, at
/// `tournaments/{id}/divisions/{divisionId}`: its own teams, format,
/// seeds, schedule and results.
class TournamentDivision implements FitDivision {
  const TournamentDivision({
    required this.id,
    required this.division,
    required this.level,
    required this.settings,
    this.maxTeams = 16,
    this.seeds = const [],
    this.captains = const {},
    this.placements = const [],
    this.minRoster,
    this.teams = const [],
    this.seedsConfirmedAt,
  });

  /// Whole numbers only; the engine handles up to [TournamentSettings.maxTeams].
  static const teamCaps = [4, 6, 8, 10, 12, 16, 20, 24, 32];

  static const maxMinRoster = 30;

  /// What divisions needed before it was a setting: a full club roster.
  static const defaultMinRoster = 7;

  /// Players a team needs on its roster to apply or accept an invite. Null
  /// means [defaultMinRoster]; the form sets it from the field size.
  final int? minRoster;

  /// Teams built from individual signups (player entry). Empty until the
  /// host drafts them.
  final List<TournamentTeam> teams;

  /// The roster size a team must reach: the host's setting, or the default.
  int get effectiveMinRoster => minRoster ?? defaultMinRoster;

  /// Ids of the real teams a league makes from its drafted ones start with
  /// this (functions/src/tournaments/league.ts).
  static const leagueTeamPrefix = 'league_';

  /// Every drafted team has become a real team (a league that takes
  /// players): from then on rosters are managed on the teams themselves.
  bool get teamsCreated =>
      teams.isNotEmpty && teams.every((t) => t.id.startsWith(leagueTeamPrefix));

  final String id;
  @override
  final Division division;
  @override
  final CompetitionLevel level;

  /// Format and game rules.
  final TournamentSettings settings;
  final int maxTeams;

  /// Accepted teams' ids in seed order (seed 1 first). The host reorders
  /// them until the schedule is published.
  final List<String> seeds;

  /// teamId → the uids who report that team's scores.
  final Map<String, List<String>> captains;

  /// Team ids by final place (1st first), once games are done.
  final List<String> placements;

  /// When the host confirmed [seeds]; any change to them clears it. Every
  /// division needs it before the schedule is published (PUT /schedule).
  final DateTime? seedsConfirmedAt;

  bool get seedsConfirmed => seedsConfirmedAt != null && seeds.length >= 2;

  bool get isNew => id.isEmpty;
  bool get isFull => seeds.length >= maxTeams;

  DivisionSummary get summary =>
      DivisionSummary(id: id, division: division, level: level);

  String get label => summary.label;

  /// Seed number of [teamId], 1-based; null if it isn't seeded.
  int? seedOf(String teamId) {
    final i = seeds.indexOf(teamId);
    return i < 0 ? null : i + 1;
  }

  /// Every uid who reports scores for some team.
  Set<String> get captainIds => {for (final c in captains.values) ...c};

  /// Ids of the teams the host drafted (as opposed to ones that
  /// registered on their own).
  Set<String> get draftedIds => {for (final t in teams) t.id};

  /// Teams that registered on their own and are in (a league can take
  /// these alongside drafted ones).
  List<String> get registeredSeeds => [
    for (final id in seeds)
      if (!draftedIds.contains(id)) id,
  ];

  /// This division with [drafted] as its drafted teams. Registered teams
  /// keep their seeds and captains; a drafted team replaced by one at the
  /// same position keeps its seed (mirrors withDrafted in
  /// functions/src/tournaments/draft_model.ts).
  TournamentDivision withDrafted(List<TournamentTeam> drafted) {
    final before = [for (final t in teams) t.id];
    final fresh = [for (final t in drafted) t.id];
    final out = <String>[];
    final used = <String>{};
    for (final s in seeds) {
      final i = before.indexOf(s);
      if (i >= 0) {
        if (i < fresh.length && used.add(fresh[i])) out.add(fresh[i]);
      } else if (!fresh.contains(s) && !out.contains(s)) {
        out.add(s);
      }
    }
    for (final f in fresh) {
      if (used.add(f)) out.add(f);
    }
    return copyWith(
      teams: drafted,
      seeds: out,
      captains: {
        for (final e in captains.entries)
          if (!before.contains(e.key) && !fresh.contains(e.key)) e.key: e.value,
        for (final t in drafted) t.id: [?t.captainId],
      },
    );
  }

  TournamentDivision copyWith({
    String? id,
    Division? division,
    CompetitionLevel? level,
    TournamentSettings? settings,
    int? maxTeams,
    List<String>? seeds,
    Map<String, List<String>>? captains,
    List<String>? placements,
    int? Function()? minRoster,
    List<TournamentTeam>? teams,
    DateTime? Function()? seedsConfirmedAt,
  }) => TournamentDivision(
    id: id ?? this.id,
    division: division ?? this.division,
    level: level ?? this.level,
    settings: settings ?? this.settings,
    maxTeams: maxTeams ?? this.maxTeams,
    seeds: seeds ?? this.seeds,
    captains: captains ?? this.captains,
    placements: placements ?? this.placements,
    minRoster: minRoster != null ? minRoster() : this.minRoster,
    teams: teams ?? this.teams,
    // A change of seeds unconfirms them, as the API does.
    seedsConfirmedAt: seedsConfirmedAt != null
        ? seedsConfirmedAt()
        : (seeds != null && !_same(seeds, this.seeds)
              ? null
              : this.seedsConfirmedAt),
  );

  static bool _same(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  /// Moves the team at seed index [from] to [to] (0-based, as
  /// ReorderableListView reports them after adjusting for the removal).
  TournamentDivision reseed(int from, int to) {
    final list = [...seeds];
    final team = list.removeAt(from);
    list.insert(to.clamp(0, list.length), team);
    return copyWith(seeds: list);
  }

  factory TournamentDivision.fromMap(String id, Map<String, dynamic> map) =>
      TournamentDivision(
        id: id,
        division: enumByName(Division.values, map['division'], Division.mixed),
        level: enumByName(
          CompetitionLevel.values,
          map['level'],
          CompetitionLevel.club,
        ),
        settings: TournamentSettings.fromMap(
          Map<String, dynamic>.from((map['settings'] as Map?) ?? const {}),
        ),
        maxTeams: (map['maxTeams'] as num?)?.toInt() ?? 16,
        seeds: [for (final s in (map['seeds'] as List?) ?? const []) '$s'],
        captains: {
          for (final e in ((map['captains'] as Map?) ?? const {}).entries)
            '${e.key}': [for (final u in (e.value as List?) ?? const []) '$u'],
        },
        placements: [
          for (final p in (map['placements'] as List?) ?? const []) '$p',
        ],
        minRoster: (map['minRoster'] as num?)?.toInt(),
        teams: [
          for (final t in (map['teams'] as List?) ?? const [])
            if (t is Map) TournamentTeam.fromMap(Map<String, dynamic>.from(t)),
        ],
        seedsConfirmedAt: parseDate(map['seedsConfirmedAt']),
      );

  Map<String, dynamic> toMap() => {
    'division': division.name,
    'level': level.name,
    'settings': settings.toMap(),
    'maxTeams': maxTeams,
    'seeds': seeds,
    'captains': captains,
    'placements': placements,
    'minRoster': minRoster,
    'teams': [for (final t in teams) t.toMap()],
    'seedsConfirmedAt': seedsConfirmedAt,
  };
}

/// Where a team's entry stands.
enum EntryStatus {
  /// The host invited the team; its admins haven't answered.
  invited('Invited'),

  /// The team asked to play; the host hasn't decided.
  applied('Applied'),
  accepted('Accepted'),
  waitlisted('Waitlist'),
  declined('Declined'),

  /// The team pulled out.
  withdrawn('Withdrawn');

  const EntryStatus(this.label);
  final String label;

  /// Still in the running for a spot.
  bool get isActive => this == invited || this == applied || this == waitlisted;
}

/// A team's entry, at `tournaments/{id}/entries/{teamId}`.
class TournamentEntry {
  const TournamentEntry({
    required this.teamId,
    required this.teamName,
    required this.divisionId,
    this.status = EntryStatus.applied,
    this.captainIds = const [],
    this.replyBy,
    this.updatedAt,
    this.roster = const [],
    this.rosterSetAt,
    this.reason,
  });

  static const maxCaptains = 4;

  /// Most players a team brings to one event (tournamentLimits.maxEventRoster).
  static const maxRoster = 60;

  /// Shown when an invite's reply-by time has passed (inviteExpiredMessage).
  static const expiredMessage =
      'This invite has expired. Ask the organizers to invite your team again.';

  final String teamId;
  final String teamName;
  final String divisionId;
  final EntryStatus status;

  /// Who reports scores for the team, picked by its admins.
  final List<String> captainIds;

  /// An invite's answer-by time (HostedTournament.inviteReplyBy); past it,
  /// the invite is expired ([isExpired]).
  final DateTime? replyBy;
  final DateTime? updatedAt;

  /// The team's players for this event (roster ids), set in the respond
  /// flow or later, by the deadline.
  final List<String> roster;
  final DateTime? rosterSetAt;

  /// Why it's withdrawn: 'declined' when the team turned down an invite.
  final String? reason;

  bool get declinedInvite =>
      status == EntryStatus.withdrawn && reason == 'declined';

  /// An invite nobody answered by its reply-by time (inviteExpired in
  /// packages/shared): it can't be accepted; the host can invite again.
  bool isExpired(DateTime now) =>
      status == EntryStatus.invited && replyBy != null && now.isAfter(replyBy!);

  TournamentEntry copyWith({
    String? divisionId,
    EntryStatus? status,
    List<String>? captainIds,
    List<String>? roster,
    DateTime? rosterSetAt,
    String? reason,
  }) => TournamentEntry(
    teamId: teamId,
    teamName: teamName,
    divisionId: divisionId ?? this.divisionId,
    status: status ?? this.status,
    captainIds: captainIds ?? this.captainIds,
    replyBy: replyBy,
    updatedAt: updatedAt,
    roster: roster ?? this.roster,
    rosterSetAt: rosterSetAt ?? this.rosterSetAt,
    reason: reason ?? this.reason,
  );

  factory TournamentEntry.fromMap(String teamId, Map<String, dynamic> map) =>
      TournamentEntry(
        teamId: teamId,
        teamName: map['teamName'] as String? ?? '',
        divisionId: map['divisionId'] as String? ?? '',
        status: enumByName(
          EntryStatus.values,
          map['status'],
          EntryStatus.applied,
        ),
        captainIds: [
          for (final u in (map['captainIds'] as List?) ?? const []) '$u',
        ],
        replyBy: parseDate(map['replyBy']),
        updatedAt: parseDate(map['updatedAt']),
        roster: [for (final u in (map['roster'] as List?) ?? const []) '$u'],
        rosterSetAt: parseDate(map['rosterSetAt']),
        reason: map['reason'] as String?,
      );

  /// Everything but `updatedAt`, which the repository stamps. The reply-by
  /// time is kept as it is (the rules let a team withdraw without
  /// changing it).
  Map<String, dynamic> toMap() => {
    'teamName': teamName,
    'divisionId': divisionId,
    'status': status.name,
    'captainIds': captainIds,
    'teamId': teamId,
    'replyBy': replyBy,
    'roster': roster,
    'rosterSetAt': rosterSetAt,
    'reason': status == EntryStatus.withdrawn ? reason : null,
  };
}

/// Whether a team has paid its bid fee, at
/// `tournaments/{id}/payments/{teamId}`. Only the host's managers and the
/// team's admins can see it.
/// The note the server sets when a fee is paid online (packages/shared).
const paidOnlineNote = 'Paid online through Hylite';

/// The same note as written before the Hylite rename (legacyPaidOnlineNote);
/// records saved then still count as paid online.
const legacyPaidOnlineNote = 'Paid online through Stall 10';

/// The note when a fee is refunded through the API (refundedNote), and its
/// wording before the rename.
const refundedNote = 'Refunded through Hylite';
const legacyRefundedNote = 'Refunded through Stall 10';

/// True for a payment note the API set on a fee paid online (either wording),
/// as the shared isPaidOnlineNote.
bool isPaidOnlineNote(Object? note) =>
    note == paidOnlineNote || note == legacyPaidOnlineNote;

/// True for the note of a fee refunded through the API (either wording).
bool isRefundedNote(Object? note) =>
    note == refundedNote || note == legacyRefundedNote;

class EntryPayment {
  const EntryPayment({
    required this.teamId,
    this.paid = false,
    this.paidAt,
    this.note = '',
    this.offlineAt,
  });

  static const maxNoteLength = 200;

  final String teamId;
  final bool paid;
  final DateTime? paidAt;

  /// The host's own note, e.g. "Venmo 3/2".
  final String note;

  /// When the payer said they'll pay another way (a check, a PO); set
  /// through the API. Kept by the host's marks.
  final DateTime? offlineAt;

  /// Unpaid, but the payer said they'll pay another way.
  bool get payingAnotherWay => !paid && offlineAt != null;

  /// Paid online through Hylite (the server's note, either wording): refunded
  /// through the API, not switched off by hand.
  bool get paidOnline => paid && isPaidOnlineNote(note);

  factory EntryPayment.fromMap(String teamId, Map<String, dynamic> map) =>
      EntryPayment(
        teamId: teamId,
        paid: map['paid'] as bool? ?? false,
        paidAt: parseDate(map['paidAt']),
        note: map['note'] as String? ?? '',
        offlineAt: parseDate(map['offlineAt']),
      );

  Map<String, dynamic> toMap() => {
    'paid': paid,
    'paidAt': paidAt,
    'note': note,
    'offlineAt': ?offlineAt,
  };
}

/// Where a player's signup stands (player entry).
enum SignupStatus {
  applied('Signed up'),
  accepted('Accepted'),
  waitlisted('Waitlist'),
  declined('Declined'),
  withdrawn('Withdrawn');

  const SignupStatus(this.label);
  final String label;

  bool get isActive => this == applied || this == waitlisted;
}

/// Who a player is matched against in mixed divisions: the usual
/// "gender match" labels used for line calls.
enum GenderMatch {
  mmp('MMP'),
  wmp('WMP');

  const GenderMatch(this.label);
  final String label;
}

/// A player's signup for a player-entry tournament or league, at
/// `tournaments/{id}/signups/{uid}`. Skill and gender are private: only the
/// host's managers and the player can read it. Whether they've paid lives
/// in `payments/{uid}`, which only the host writes.
class PlayerSignup {
  const PlayerSignup({
    required this.uid,
    required this.name,
    required this.divisionId,
    this.skill = 3,
    this.gender,
    this.status = SignupStatus.applied,
    this.createdAt,
    this.updatedAt,
  });

  static const minSkill = 1;
  static const maxSkill = 5;

  /// Signups by name, ignoring case, then by uid so equal names keep one
  /// order (Dart's sort isn't stable): the order players are listed and
  /// drafted in. The website sorts the same way (signupOrder in
  /// packages/shared/src/drafts.ts), so a seed deals the same teams.
  static int compareByName(PlayerSignup a, PlayerSignup b) {
    final byName = a.name.toLowerCase().compareTo(b.name.toLowerCase());
    return byName != 0 ? byName : a.uid.compareTo(b.uid);
  }

  final String uid;
  final String name;
  final String divisionId;

  /// Self-rated, 1 (new) to 5 (very experienced).
  final int skill;

  /// Mixed divisions only; null otherwise.
  final GenderMatch? gender;
  final SignupStatus status;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  PlayerSignup copyWith({
    String? name,
    String? divisionId,
    int? skill,
    GenderMatch? Function()? gender,
    SignupStatus? status,
  }) => PlayerSignup(
    uid: uid,
    name: name ?? this.name,
    divisionId: divisionId ?? this.divisionId,
    skill: skill ?? this.skill,
    gender: gender != null ? gender() : this.gender,
    status: status ?? this.status,
    createdAt: createdAt,
    updatedAt: updatedAt,
  );

  factory PlayerSignup.fromMap(String uid, Map<String, dynamic> map) =>
      PlayerSignup(
        uid: uid,
        name: map['name'] as String? ?? '',
        divisionId: map['divisionId'] as String? ?? '',
        skill: ((map['skill'] as num?)?.toInt() ?? 3).clamp(minSkill, maxSkill),
        gender: switch (map['gender']) {
          'mmp' => GenderMatch.mmp,
          'wmp' => GenderMatch.wmp,
          _ => null,
        },
        status: enumByName(
          SignupStatus.values,
          map['status'],
          SignupStatus.applied,
        ),
        createdAt: parseDate(map['createdAt']),
        updatedAt: parseDate(map['updatedAt']),
      );

  /// Everything but createdAt/updatedAt, which the repository stamps.
  Map<String, dynamic> toMap() => {
    'name': name,
    'divisionId': divisionId,
    'skill': skill,
    'gender': gender?.name,
    'status': status.name,
  };
}

/// A hosted tournament a team has entered, from the team's side
/// (`teams/{teamId}/tournamentEntries/{tournamentId}`, kept by the server):
/// what its Tournaments tab lists under "Playing in".
class EnteredTournament {
  const EnteredTournament({
    required this.tournamentId,
    required this.name,
    required this.status,
    this.hostName = '',
    this.startsOn,
    this.endsOn,
    this.location = '',
  });

  final String tournamentId;
  final String name;
  final String hostName;
  final DateTime? startsOn;
  final DateTime? endsOn;
  final String location;
  final EntryStatus status;

  /// Still in it, or waiting to hear: not declined or withdrawn.
  bool get isCurrent => status == EntryStatus.accepted || status.isActive;

  factory EnteredTournament.fromMap(String id, Map<String, dynamic> map) =>
      EnteredTournament(
        tournamentId: id,
        name: map['name'] as String? ?? 'Tournament',
        hostName: map['hostName'] as String? ?? '',
        startsOn: parseDate(map['startsOn']),
        endsOn: parseDate(map['endsOn']),
        location: map['location'] as String? ?? '',
        status: enumByName(
          EntryStatus.values,
          map['status'],
          EntryStatus.applied,
        ),
      );
}

/// A tournament or league invite waiting on a team, for its admins
/// (`GET /v1/teams/:id/tournament-invites`; TeamTournamentInvite in
/// packages/shared): the team page's Accept / Decline.
class TeamTournamentInvite {
  const TeamTournamentInvite({
    required this.tournamentId,
    required this.name,
    required this.startsOn,
    this.hostName = '',
    this.endsOn,
    this.location = '',
    this.divisionId = '',
    this.divisionLabel = '',
    this.replyBy,
    this.expired = false,
  });

  final String tournamentId;
  final String name;
  final String hostName;
  final DateTime startsOn;
  final DateTime? endsOn;
  final String location;
  final String divisionId;
  final String divisionLabel;

  /// When the team must answer by; null without a deadline.
  final DateTime? replyBy;

  /// Past [replyBy]: it can't be accepted any more.
  final bool expired;

  factory TeamTournamentInvite.fromMap(Map<String, dynamic> map) =>
      TeamTournamentInvite(
        tournamentId: map['tournamentId'] as String? ?? '',
        name: map['name'] as String? ?? 'Tournament',
        hostName: map['hostName'] as String? ?? '',
        startsOn: parseDate(map['startsOn']) ?? DateTime(2000),
        endsOn: parseDate(map['endsOn']),
        location: map['location'] as String? ?? '',
        divisionId: map['divisionId'] as String? ?? '',
        divisionLabel: map['divisionLabel'] as String? ?? '',
        replyBy: parseDate(map['replyBy']),
        expired: map['expired'] == true,
      );
}

/// One of a team's entries still missing its roster or fee before the
/// event (`toFinish` from `GET /v1/teams/:id/tournament-invites`;
/// TeamEntryToFinish in packages/shared): the team page's Finish entry.
class TeamEntryToFinish {
  const TeamEntryToFinish({
    required this.tournamentId,
    required this.name,
    required this.startsOn,
    required this.status,
    this.hostName = '',
    this.divisionLabel = '',
    this.rosterSet = false,
    this.paid = false,
    this.deadline,
    this.overdue = false,
  });

  final String tournamentId;
  final String name;
  final String hostName;
  final DateTime startsOn;
  final String divisionLabel;
  final EntryStatus status;
  final bool rosterSet;

  /// Paid, or nothing to pay.
  final bool paid;
  final DateTime? deadline;
  final bool overdue;

  /// "Roster and fee", "Roster" or "Fee".
  String get stillToDo => !rosterSet && !paid
      ? 'Roster and fee'
      : rosterSet
      ? 'Fee'
      : 'Roster';

  factory TeamEntryToFinish.fromMap(Map<String, dynamic> map) =>
      TeamEntryToFinish(
        tournamentId: map['tournamentId'] as String? ?? '',
        name: map['name'] as String? ?? 'Tournament',
        hostName: map['hostName'] as String? ?? '',
        startsOn: parseDate(map['startsOn']) ?? DateTime(2000),
        divisionLabel: map['divisionLabel'] as String? ?? '',
        status: enumByName(
          EntryStatus.values,
          map['status'],
          EntryStatus.applied,
        ),
        rosterSet: map['rosterSet'] == true,
        paid: map['paid'] == true,
        deadline: parseDate(map['deadline']),
        overdue: map['overdue'] == true,
      );
}

/// A team's tournament business for its admins: invites to answer and
/// entries to finish.
class TeamTournamentBusiness {
  const TeamTournamentBusiness({
    this.invites = const [],
    this.toFinish = const [],
  });

  final List<TeamTournamentInvite> invites;
  final List<TeamEntryToFinish> toFinish;

  bool get isEmpty => invites.isEmpty && toFinish.isEmpty;
}

/// Soonest first; undated ones last.
List<EnteredTournament> sortEntered(List<EnteredTournament> list) =>
    list..sort((a, b) {
      final x = a.startsOn;
      final y = b.startsOn;
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return x.compareTo(y);
    });

// ---- Entry fit (entryFitProblem in packages/shared/src/tournaments.ts) ----

/// What a team that fits none of an event's divisions sees.
const notEligibleLabel = 'Not able to register for this event';

/// Under division choices when some are disabled for the picked team.
const divisionMatchNote = "Division and level must match your team's.";

/// A team as entry fit reads it: no division reads as mixed, no level as
/// club (teams made before those were stored).
typedef FitTeam = ({String name, Division? division, CompetitionLevel? level});

/// A division as entry fit reads it.
abstract interface class FitDivision {
  Division get division;
  CompetitionLevel get level;
}

extension TeamFit on Team {
  FitTeam get fit => (name: name, division: division, level: level);
}

extension TeamListingFit on TeamListing {
  FitTeam get fit => (name: name, division: division, level: level);
}

/// Why [team] can't enter [d], or null. A division takes teams of its own
/// division and level (College Women takes college women's teams). In a
/// league, a division at the League level takes teams of any level (of
/// its division). A team's division and level never change.
String? entryFitProblem(FitTeam team, FitDivision? d, HostedKind kind) {
  if (d == null) return null;
  final division = team.division ?? Division.mixed;
  final level = team.level ?? CompetitionLevel.club;
  final label = '${d.level.label} ${d.division.label}';
  if (division != d.division) {
    return '$label is for ${d.division.label} teams; '
        '${team.name} plays ${division.label}.';
  }
  if (!(kind == HostedKind.league && d.level == CompetitionLevel.league) &&
      level != d.level) {
    return '$label is for ${d.level.label} teams; '
        '${team.name} is ${level.label}.';
  }
  return null;
}

/// The first of [divisions] [team] fits, or null.
T? fittingDivision<T extends FitDivision>(
  FitTeam team,
  Iterable<T> divisions,
  HostedKind kind,
) {
  for (final d in divisions) {
    if (entryFitProblem(team, d, kind) == null) return d;
  }
  return null;
}

/// Why [team] can't enter the event at all, or null: it fits none of
/// [divisions]. "College Women · this event has Club Mixed, Club Open".
String? eventFitProblem(
  FitTeam team,
  Iterable<FitDivision> divisions,
  HostedKind kind,
) {
  if (divisions.isEmpty || fittingDivision(team, divisions, kind) != null) {
    return null;
  }
  final own =
      '${(team.level ?? CompetitionLevel.club).label} '
      '${(team.division ?? Division.mixed).label}';
  final has = divisions.map((d) => '${d.level.label} ${d.division.label}');
  return '$own · this event has ${has.join(', ')}';
}

/// The levels an event's divisions can be at (eventLevels in
/// packages/shared/src/tournaments.ts). A league that players sign up for
/// makes its own teams (League level, or Youth in a youth division), so its
/// divisions are at the League or Youth level.
List<CompetitionLevel> eventLevels(
  HostedKind kind,
  TournamentEntryType entryType,
) => kind == HostedKind.league && entryType == TournamentEntryType.players
    ? const [CompetitionLevel.league, CompetitionLevel.youth]
    : CompetitionLevel.values;

/// Why an event can't be at [level], or null (eventLevelProblem).
String? eventLevelProblem(
  HostedKind kind,
  TournamentEntryType entryType,
  CompetitionLevel level,
) => eventLevels(kind, entryType).contains(level)
    ? null
    : 'A league players sign up for plays at the League or Youth level.';
