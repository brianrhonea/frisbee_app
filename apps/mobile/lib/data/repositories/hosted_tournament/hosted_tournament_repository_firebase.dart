import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../domain/models/app_user.dart';
import '../../../domain/models/group_tournament.dart';
import '../../../domain/models/hosted_tournament.dart';
import '../../../domain/models/live_draft.dart';
import '../../../domain/models/model_utils.dart';
import '../../../domain/models/team.dart' show CompetitionLevel, Division;
import '../../../domain/tournament_engine/progress.dart';
import '../../../utils/result.dart';
import '../../services/api_client.dart';
import '../../services/callable_client.dart';
import '../../services/feature_flags.dart';
import '../../services/firestore_utils.dart';
import 'hosted_tournament_repository.dart';

/// `tournaments/{id}` with `divisions/{divisionId}/games`, `entries` and
/// `payments` subcollections, read from Firestore. Running scores, the
/// respond flow (answering, rosters), confirming seeds and publishing
/// every division go through the API ([api]) only; status changes, the
/// host's entry decisions, publishing one division and deleting go
/// through it too while the `use_api_tournaments` flag is on, and
/// straight to Firestore (under firestore.rules) when it's off.
class HostedTournamentRepositoryFirebase implements HostedTournamentRepository {
  HostedTournamentRepositoryFirebase({
    FirebaseFirestore? firestore,
    CallableClient? functions,
    ApiClient? api,
    FeatureFlags? flags,
  }) : _db = firestore ?? FirebaseFirestore.instance,
       _functions = functions,
       _api = api,
       _flags = flags;

  final FirebaseFirestore _db;
  final CallableClient? _functions;
  final ApiClient? _api;
  final FeatureFlags? _flags;

  /// The API for writes that also have a Firestore path, while the flag is on.
  ApiClient? get _writes => (_flags?.useApiTournaments ?? true) ? _api : null;

  static String _t(String id) => '/v1/tournaments/${Uri.encodeComponent(id)}';

  static String _entry(String t, String team) =>
      '${_t(t)}/entries/${Uri.encodeComponent(team)}';

  static String _division(String t, String d) =>
      '${_t(t)}/divisions/${Uri.encodeComponent(d)}';

  /// A generated game as the API takes it (publishGameSchema).
  static Map<String, Object?> _publishGame(GroupGame g) => {
    'id': g.id,
    'order': g.order,
    'stage': g.stage.name,
    'round': g.round,
    'label': g.label,
    'pool': g.poolId,
    'field': g.field,
    'startsAt': g.startsAt?.toUtc().toIso8601String(),
    'teamA': g.teamA,
    'teamB': g.teamB,
    'sourceA': g.sourceA?.toMap(),
    'sourceB': g.sourceB?.toMap(),
    'ifNeeded': g.ifNeeded,
    'place': ?g.place,
  };

  static const _noApi =
      "Live scores aren't available in this version of the app. Update "
      'the app, or use stall10.app.';

  ApiClient get _client =>
      _api ?? (throw const ApiException('unavailable', _noApi));

  static String _gamePath(String t, String d, String g) =>
      '/v1/tournaments/${Uri.encodeComponent(t)}/divisions/'
      '${Uri.encodeComponent(d)}/games/${Uri.encodeComponent(g)}';

  CollectionReference<Map<String, dynamic>> get _tournaments =>
      _db.collection('tournaments');

  DocumentReference<Map<String, dynamic>> _doc(String id) =>
      _tournaments.doc(id);

  CollectionReference<Map<String, dynamic>> _divisions(String id) =>
      _doc(id).collection('divisions');

  CollectionReference<Map<String, dynamic>> _entries(String id) =>
      _doc(id).collection('entries');

  CollectionReference<Map<String, dynamic>> _payments(String id) =>
      _doc(id).collection('payments');

  CollectionReference<Map<String, dynamic>> _signups(String id) =>
      _doc(id).collection('signups');

  CollectionReference<Map<String, dynamic>> _drafts(String id) =>
      _doc(id).collection('drafts');

  CollectionReference<Map<String, dynamic>> _games(String id, String div) =>
      _divisions(id).doc(div).collection('games');

  List<HostedTournament> _list(QuerySnapshot<Map<String, dynamic>> snap) => [
    for (final d in snap.docs)
      HostedTournament.fromMap(d.id, plainData(d.data())),
  ];

  @override
  Stream<HostedTournament?> watchTournament(String id) =>
      _doc(id).snapshots().map(
        (d) => d.exists
            ? HostedTournament.fromMap(d.id, plainData(d.data()))
            : null,
      );

  @override
  Stream<List<HostedTournament>> watchHostedBy(
    String hostId, {
    required bool manager,
  }) {
    // Rules hide drafts from everyone but managers, so others must ask
    // for published ones only.
    var query = _tournaments.where('hostId', isEqualTo: hostId);
    if (!manager) {
      query = query.where(
        'status',
        whereIn: [
          for (final s in HostedStatus.values)
            if (s.isPublished) s.name,
        ],
      );
    }
    return query.snapshots().map(
      (snap) => _list(snap)..sort((a, b) => b.startsOn.compareTo(a.startsOn)),
    );
  }

  @override
  Stream<List<EnteredTournament>> watchEnteredBy(String teamId) => _db
      .collection('teams')
      .doc(teamId)
      .collection('tournamentEntries')
      .snapshots()
      .map(
        (snap) => sortEntered([
          for (final d in snap.docs)
            EnteredTournament.fromMap(d.id, plainData(d.data())),
        ]),
      );

  @override
  Future<Result<TeamTournamentBusiness>> teamInvites(String teamId) =>
      guard(() async {
        final json = await _client.send(
          'GET',
          '/v1/teams/${Uri.encodeComponent(teamId)}/tournament-invites',
        );
        return TeamTournamentBusiness(
          invites: [
            for (final i in (json['invites'] as List?) ?? const [])
              if (i is Map)
                TeamTournamentInvite.fromMap(Map<String, dynamic>.from(i)),
          ],
          toFinish: [
            for (final i in (json['toFinish'] as List?) ?? const [])
              if (i is Map)
                TeamEntryToFinish.fromMap(Map<String, dynamic>.from(i)),
          ],
        );
      });

  @override
  Future<Result<void>> declineInvite(String tournamentId, String teamId) =>
      guard(() async {
        final api = _writes;
        if (api != null) {
          await api.put('${_entry(tournamentId, teamId)}/status', {
            'status': EntryStatus.withdrawn.name,
            'reason': 'declined',
          });
          return;
        }
        // The flag off: the team withdraws (the rules' teamWithdraws).
        await _entries(tournamentId).doc(teamId).update({
          'status': EntryStatus.withdrawn.name,
          'reason': 'declined',
          'updatedAt': FieldValue.serverTimestamp(),
        });
      });

  @override
  Future<Result<EntryStatus>> respond(
    String tournamentId,
    String teamId, {
    required String divisionId,
    required List<String> captainIds,
  }) => guard(() async {
    final api = _writes;
    if (api != null) {
      final json = await api.put(_entry(tournamentId, teamId), {
        'divisionId': divisionId,
        'captainIds': captainIds,
      });
      return enumByName(
        EntryStatus.values,
        json['status'],
        EntryStatus.applied,
      );
    }
    // The flag off: the old answer. An invite or a new entry is applied
    // (the organizer accepts it); an entered team changes its captains.
    final ref = _entries(tournamentId).doc(teamId);
    final was = (await ref.get()).data();
    final status = was == null
        ? EntryStatus.applied
        : enumByName(EntryStatus.values, was['status'], EntryStatus.applied);
    final next =
        status == EntryStatus.invited ||
            status == EntryStatus.withdrawn ||
            status == EntryStatus.declined
        ? EntryStatus.applied
        : status;
    if (was == null) {
      final team = (await _db.collection('teams').doc(teamId).get()).data();
      await ref.set({
        'teamName': (team?['name'] as String?) ?? 'Team',
        'divisionId': divisionId,
        'status': next.name,
        'captainIds': captainIds,
        'teamId': teamId,
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } else {
      await ref.update({
        if (next != status) 'status': next.name,
        if (next != status) 'reason': null,
        'divisionId': divisionId,
        'captainIds': captainIds,
        'updatedAt': FieldValue.serverTimestamp(),
      });
    }
    return next;
  });

  @override
  Future<Result<void>> saveRoster(
    String tournamentId,
    String teamId,
    List<String> playerIds,
  ) => guard(
    () => _client.put('${_entry(tournamentId, teamId)}/roster', {
      'playerIds': playerIds,
    }),
  );

  @override
  Future<Result<void>> saveSeeds(
    String tournamentId,
    String divisionId,
    List<String> seeds, {
    bool confirm = false,
  }) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_division(tournamentId, divisionId)}/seeds', {
        'seeds': seeds,
        if (confirm) 'confirm': true,
      });
      return;
    }
    // The flag off: managers write the division (a change unconfirms).
    await _divisions(tournamentId).doc(divisionId).update({
      'seeds': seeds,
      'seedsConfirmedAt': confirm ? FieldValue.serverTimestamp() : null,
    });
  });

  @override
  Future<Result<void>> publishAll(
    String tournamentId,
    Map<String, List<GroupGame>> games,
  ) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_t(tournamentId)}/schedule', {
        'divisions': [
          for (final e in games.entries)
            {
              'divisionId': e.key,
              'games': [for (final g in e.value) _publishGame(g)],
            },
        ],
      });
      return;
    }
    // The flag off: one division at a time, as before.
    for (final e in games.entries) {
      final snap = await _divisions(tournamentId).doc(e.key).get();
      final data = snap.data();
      if (data == null) continue;
      final r = await publishSchedule(
        tournamentId,
        TournamentDivision.fromMap(snap.id, plainData(data)),
        e.value,
      );
      if (r case Error(:final error)) throw error;
    }
  });

  @override
  Stream<List<HostedTournament>> watchUpcoming({int limit = 50}) {
    final today = DateTime.now();
    final midnight = DateTime(today.year, today.month, today.day);
    final open = [
      HostedStatus.registration.name,
      HostedStatus.seeding.name,
      HostedStatus.scheduled.name,
      HostedStatus.live.name,
    ];
    // Ones that start soon or just started.
    final starting = _tournaments
        .where('status', whereIn: open)
        .where(
          'startsOn',
          isGreaterThanOrEqualTo: midnight.subtract(const Duration(days: 7)),
        )
        .orderBy('startsOn')
        .limit(limit);
    // A league that began weeks ago still runs until its last night.
    final running = _tournaments
        .where('status', whereIn: open)
        .where('endsOn', isGreaterThanOrEqualTo: midnight)
        .orderBy('endsOn')
        .limit(limit);
    return _merged(
      starting.snapshots().map(_list),
      // Without its index yet, the first query still lists everything else.
      running.snapshots().map(_list).handleError((Object _) {}),
      limit,
    );
  }

  /// [a] and [b] combined as each updates: tournaments once each, soonest
  /// first, at most [limit].
  Stream<List<HostedTournament>> _merged(
    Stream<List<HostedTournament>> a,
    Stream<List<HostedTournament>> b,
    int limit,
  ) {
    late final StreamController<List<HostedTournament>> out;
    StreamSubscription<List<HostedTournament>>? subA;
    StreamSubscription<List<HostedTournament>>? subB;
    var latestA = const <HostedTournament>[];
    var latestB = const <HostedTournament>[];
    var gotA = false;
    void emit() {
      if (!gotA) return;
      final byId = {
        for (final t in [...latestA, ...latestB]) t.id: t,
      };
      out.add(
        (byId.values.toList()..sort((x, y) => x.startsOn.compareTo(y.startsOn)))
            .take(limit)
            .toList(),
      );
    }

    out = StreamController<List<HostedTournament>>(
      onListen: () {
        subA = a.listen((v) {
          latestA = v;
          gotA = true;
          emit();
        }, onError: out.addError);
        subB = b.listen((v) {
          latestB = v;
          emit();
        }, onError: (Object _) {});
      },
      onCancel: () async {
        await subA?.cancel();
        await subB?.cancel();
      },
    );
    return out.stream;
  }

  @override
  Stream<List<TournamentDivision>> watchDivisions(String tournamentId) =>
      _divisions(tournamentId).snapshots().map(
        (snap) => [
          for (final d in snap.docs)
            TournamentDivision.fromMap(d.id, plainData(d.data())),
        ],
      );

  @override
  Stream<List<TournamentEntry>> watchEntries(String tournamentId) =>
      _entries(tournamentId).snapshots().map(
        (snap) => [
          for (final d in snap.docs)
            TournamentEntry.fromMap(d.id, plainData(d.data())),
        ]..sort((a, b) => a.teamName.compareTo(b.teamName)),
      );

  @override
  Stream<List<EntryPayment>> watchPayments(String tournamentId) =>
      _payments(tournamentId).snapshots().map(
        (snap) => [
          for (final d in snap.docs)
            EntryPayment.fromMap(d.id, plainData(d.data())),
        ],
      );

  @override
  Stream<EntryPayment?> watchPayment(String tournamentId, String teamId) =>
      _payments(tournamentId)
          .doc(teamId)
          .snapshots()
          .map(
            (d) => d.exists
                ? EntryPayment.fromMap(d.id, plainData(d.data()))
                : null,
          );

  @override
  Stream<List<PlayerSignup>> watchSignups(String tournamentId) =>
      _signups(tournamentId).snapshots().map(
        (snap) => [
          for (final d in snap.docs)
            PlayerSignup.fromMap(d.id, plainData(d.data())),
        ]..sort(PlayerSignup.compareByName),
      );

  @override
  Stream<PlayerSignup?> watchSignup(String tournamentId, String uid) =>
      _signups(tournamentId)
          .doc(uid)
          .snapshots()
          .map(
            (d) => d.exists
                ? PlayerSignup.fromMap(d.id, plainData(d.data()))
                : null,
          );

  @override
  Stream<LiveDraft?> watchDraft(String tournamentId, String divisionId) =>
      _drafts(tournamentId)
          .doc(divisionId)
          .snapshots()
          .map(
            (d) =>
                d.exists ? LiveDraft.fromMap(d.id, plainData(d.data())) : null,
          );

  @override
  Stream<Map<String, DraftDetail>?> watchDraftDetails(
    String tournamentId,
    String divisionId,
  ) => _drafts(tournamentId)
      .doc(divisionId)
      .collection('details')
      .doc('pool')
      .snapshots()
      .map<Map<String, DraftDetail>?>(
        (d) => d.exists
            ? LiveDraft.detailsFromMap(plainData(d.data()))
            : <String, DraftDetail>{},
      )
      // Players who aren't captains can't read it; that's fine.
      .transform(
        StreamTransformer<
          Map<String, DraftDetail>?,
          Map<String, DraftDetail>?
        >.fromHandlers(handleError: (e, s, sink) => sink.add(null)),
      );

  @override
  bool get canKeepLiveScores => _api != null;

  @override
  Future<Result<void>> setLiveScore(
    String tournamentId,
    String divisionId,
    String gameId, {
    required int scoreA,
    required int scoreB,
  }) => guard(
    () => _client.post('${_gamePath(tournamentId, divisionId, gameId)}/live', {
      'scoreA': scoreA,
      'scoreB': scoreB,
    }),
  );

  @override
  Future<Result<void>> clearLiveScore(
    String tournamentId,
    String divisionId,
    String gameId,
  ) => guard(
    () => _client.delete('${_gamePath(tournamentId, divisionId, gameId)}/live'),
  );

  @override
  Stream<List<GroupGame>> watchLiveGames(
    String tournamentId,
    String divisionId,
  ) => _games(tournamentId, divisionId)
      .where(
        'live.updatedAt',
        isGreaterThanOrEqualTo: Timestamp.fromDate(
          DateTime.now().subtract(LiveScore.staleAfter),
        ),
      )
      .limit(64)
      .snapshots()
      .map(
        (snap) => [
          for (final d in snap.docs)
            GroupGame.fromMap(d.id, plainData(d.data())),
        ],
      );

  @override
  Stream<List<GroupGame>> watchGames(String tournamentId, String divisionId) =>
      _games(tournamentId, divisionId)
          .orderBy('order')
          .snapshots()
          .map(
            (snap) => [
              for (final d in snap.docs)
                GroupGame.fromMap(d.id, plainData(d.data())),
            ],
          );

  @override
  Future<Result<String>> saveTournament(
    HostedTournament tournament,
    AppUser by, {
    String? id,
  }) => guard(() async {
    if (tournament.isNew) {
      final ref = id == null ? _tournaments.doc() : _tournaments.doc(id);
      await createOnce(
        ref,
        {
          ...tournament.toMap(),
          'createdBy': by.uid,
          'createdAt': FieldValue.serverTimestamp(),
        },
        ownerField: 'createdBy',
        uid: by.uid,
      );
      return ref.id;
    }
    await _doc(tournament.id).update(tournament.toMap());
    return tournament.id;
  });

  @override
  bool get savesEventsWithApi => _writes != null;

  /// Plain JSON for the API: dates as ISO strings with an offset.
  static Object? _json(Object? v) => switch (v) {
    DateTime d => d.toUtc().toIso8601String(),
    Timestamp t => t.toDate().toUtc().toIso8601String(),
    Map m => {for (final e in m.entries) '${e.key}': _json(e.value)},
    Iterable l => [for (final x in l) _json(x)],
    _ => v,
  };

  /// The details the create and save requests take (detailsShape in
  /// packages/shared), as the website's requestOf sends them.
  static Map<String, Object?> eventBody(
    HostedTournament t,
    List<Division> divisions,
  ) {
    final m = t.toMap();
    return {
      for (final k in const [
        'name',
        'description',
        'location',
        'startsOn',
        'endsOn',
        'visibility',
        'bidFee',
        'teamEntry',
        'teamFee',
        'season',
        'draftMode',
        'inviteReplyDays',
        'format',
        'entryDeadline',
        'director',
      ])
        k: _json(m[k]),
      'divisions': [
        for (final d in Division.values)
          if (divisions.contains(d)) d.name,
      ],
    };
  }

  @override
  Future<Result<({String id, bool? hostEntered})>> saveEvent(
    HostedTournament tournament, {
    String? id,
    required List<Division> divisions,
    bool enterHost = false,
  }) => guard(() async {
    final api = _writes;
    if (api == null) throw StateError('Events are saved through the API.');
    final body = eventBody(tournament, divisions);
    if (!tournament.isNew) {
      await api.patch(_t(tournament.id), body);
      return (id: tournament.id, hostEntered: null);
    }
    try {
      final json = await api.post('/v1/tournaments', {
        'hostId': tournament.hostId,
        'kind': tournament.kind.name,
        'entryType': tournament.entryType.name,
        if (enterHost) 'enterHost': true,
        ...body,
        'id': ?id,
      });
      return (
        id: '${json['id'] ?? id}',
        hostEntered: json['hostEntered'] is bool
            ? json['hostEntered'] as bool
            : null,
      );
    } on ApiException catch (e) {
      // A replay of this create (a retry, a second tap): it was made.
      if (e.code == 'already_exists' && id != null) {
        return (id: id, hostEntered: null);
      }
      rethrow;
    }
  });

  @override
  Future<Result<String>> saveDivision(
    HostedTournament tournament,
    TournamentDivision division,
  ) => guard(() async {
    final col = _divisions(tournament.id);
    final ref = division.isNew ? col.doc() : col.doc(division.id);
    final summary = division.copyWith(id: ref.id).summary;
    // Keep the division's place in the list; new ones go last.
    final ordered = [
      for (final d in tournament.divisions) d.id == ref.id ? summary : d,
      if (!tournament.divisions.any((d) => d.id == ref.id)) summary,
    ];
    await (_db.batch()
          ..set(ref, division.toMap())
          ..update(_doc(tournament.id), {
            'divisions': [for (final d in ordered) d.toMap()],
          }))
        .commit();
    return ref.id;
  });

  @override
  Future<Result<void>> saveDivisions(
    HostedTournament tournament,
    List<TournamentDivision> divisions,
  ) => guard(() async {
    final col = _divisions(tournament.id);
    final batch = _db.batch();
    final summaries = {for (final d in tournament.divisions) d.id: d};
    final order = [for (final d in tournament.divisions) d.id];
    for (final d in divisions) {
      if (d.isNew) {
        final ref = col.doc();
        batch.set(ref, d.toMap());
        summaries[ref.id] = d.copyWith(id: ref.id).summary;
        order.add(ref.id);
      } else {
        batch.update(col.doc(d.id), {
          'level': d.level.name,
          'maxTeams': d.maxTeams,
          'minRoster': d.minRoster,
          'settings': d.settings.toMap(),
        });
        summaries[d.id] = d.summary;
        if (!order.contains(d.id)) order.add(d.id);
      }
    }
    batch.update(_doc(tournament.id), {
      'divisions': [for (final id in order) summaries[id]!.toMap()],
    });
    await batch.commit();
  });

  @override
  Future<Result<void>> deleteDivision(
    HostedTournament tournament,
    String divisionId,
  ) => guard(() async {
    final games = await _games(tournament.id, divisionId).get();
    final draft = _drafts(tournament.id).doc(divisionId);
    await deleteDocs(_db, [
      for (final d in games.docs) d.reference,
      // A captains' draft, its private details first.
      draft.collection('details').doc('pool'),
      draft,
    ]);
    await (_db.batch()
          ..delete(_divisions(tournament.id).doc(divisionId))
          ..update(_doc(tournament.id), {
            'divisions': [
              for (final d in tournament.divisions)
                if (d.id != divisionId) d.toMap(),
            ],
          }))
        .commit();
  });

  @override
  Future<Result<void>> setStatus(
    String tournamentId,
    HostedStatus status,
  ) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_t(tournamentId)}/status', {'status': status.name});
      return;
    }
    await _doc(tournamentId).update({
      'status': status.name,
      // Reopened: the server stamps a new finish (the payout hold).
      if (status != HostedStatus.finished) 'finishedAt': FieldValue.delete(),
    });
  });

  @override
  Future<Result<void>> saveEntry(String tournamentId, TournamentEntry entry) =>
      guard(() async {
        final api = _writes;
        if (api != null) {
          await api.put(_entry(tournamentId, entry.teamId), {
            'divisionId': entry.divisionId,
            'captainIds': entry.captainIds,
          });
          return;
        }
        await _entries(tournamentId).doc(entry.teamId).set({
          ...entry.toMap(),
          'updatedAt': FieldValue.serverTimestamp(),
        });
      });

  @override
  Future<Result<void>> inviteTeam(
    String tournamentId,
    String teamId,
    String divisionId, {
    String teamName = '',
    DateTime? replyBy,
  }) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.post('${_entry(tournamentId, teamId)}/invite', {
        'divisionId': divisionId,
      });
      return;
    }
    await _entries(tournamentId).doc(teamId).set({
      ...TournamentEntry(
        teamId: teamId,
        teamName: teamName,
        divisionId: divisionId,
        status: EntryStatus.invited,
        replyBy: replyBy,
      ).toMap(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
  });

  @override
  Future<Result<void>> enterHostTeam(
    String tournamentId, {
    required String teamId,
    required String teamName,
    required Division division,
    required CompetitionLevel level,
    required HostedKind kind,
    required String captainId,
  }) => guard(() async {
    final divs = (await _divisions(tournamentId).get()).docs;
    final team = (name: teamName, division: division, level: level);
    // The first division the team fits: never another by default.
    final match = divs
        .where(
          (d) =>
              entryFitProblem(
                team,
                DivisionSummary.fromMap({'id': d.id, ...d.data()}),
                kind,
              ) ==
              null,
        )
        .firstOrNull;
    if (match == null) return;
    final entry = TournamentEntry(
      teamId: teamId,
      teamName: teamName,
      divisionId: match.id,
      status: EntryStatus.accepted,
      captainIds: [captainId],
    );
    await (_db.batch()
          ..set(_entries(tournamentId).doc(teamId), {
            ...entry.toMap(),
            'updatedAt': FieldValue.serverTimestamp(),
          })
          ..update(match.reference, {
            'seeds': FieldValue.arrayUnion([teamId]),
            'captains.$teamId': [captainId],
          }))
        .commit();
  });

  @override
  Future<Result<void>> acceptEntry(
    String tournamentId,
    TournamentDivision division,
    TournamentEntry entry,
  ) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_entry(tournamentId, entry.teamId)}/status', {
        'status': EntryStatus.accepted.name,
      });
      return;
    }
    await (_db.batch()
          ..set(_entries(tournamentId).doc(entry.teamId), {
            ...entry.copyWith(status: EntryStatus.accepted).toMap(),
            'updatedAt': FieldValue.serverTimestamp(),
          })
          ..update(_divisions(tournamentId).doc(division.id), {
            'seeds': FieldValue.arrayUnion([entry.teamId]),
            'captains.${entry.teamId}': entry.captainIds,
            'seedsConfirmedAt': null,
          }))
        .commit();
  });

  @override
  Future<Result<void>> setEntryStatus(
    String tournamentId,
    TournamentEntry entry,
    EntryStatus status, {
    TournamentDivision? division,
  }) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_entry(tournamentId, entry.teamId)}/status', {
        'status': status.name,
      });
      return;
    }
    final batch = _db.batch()
      ..set(_entries(tournamentId).doc(entry.teamId), {
        ...entry.copyWith(status: status).toMap(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
    if (division != null && division.seeds.contains(entry.teamId)) {
      batch.update(_divisions(tournamentId).doc(division.id), {
        'seeds': FieldValue.arrayRemove([entry.teamId]),
        'captains.${entry.teamId}': FieldValue.delete(),
        'seedsConfirmedAt': null,
      });
    }
    await batch.commit();
  });

  @override
  Future<Result<void>> savePayment(String tournamentId, EntryPayment payment) =>
      guard(
        () => _payments(tournamentId).doc(payment.teamId).set(payment.toMap()),
      );

  @override
  Future<Result<void>> saveSignup(String tournamentId, PlayerSignup signup) =>
      guard(() async {
        final ref = _signups(tournamentId).doc(signup.uid);
        // createdAt is set once: rules allow it on create only.
        final exists = (await ref.get()).exists;
        if (exists) {
          await ref.update({
            ...signup.toMap(),
            'updatedAt': FieldValue.serverTimestamp(),
          });
        } else {
          await ref.set({
            ...signup.toMap(),
            'createdAt': FieldValue.serverTimestamp(),
            'updatedAt': FieldValue.serverTimestamp(),
          });
        }
      });

  @override
  Future<Result<void>> setSignupStatus(
    String tournamentId,
    String uid,
    SignupStatus status,
  ) => guard(
    () => _signups(tournamentId).doc(uid).update({
      'status': status.name,
      'updatedAt': FieldValue.serverTimestamp(),
    }),
  );

  @override
  Future<Result<void>> saveDraftTeams(
    String tournamentId,
    TournamentDivision division,
    List<TournamentTeam> teams,
  ) => guard(() {
    // Registered teams keep their seeds; only the drafted ones change.
    final d = division.withDrafted(teams);
    return _divisions(tournamentId).doc(division.id).update({
      'teams': [for (final t in d.teams) t.toMap()],
      'seeds': d.seeds,
      'captains': d.captains,
    });
  });

  @override
  Future<Result<void>> publishSchedule(
    String tournamentId,
    TournamentDivision division,
    List<GroupGame> games,
  ) => guard(() async {
    final api = _writes;
    if (api != null) {
      await api.put('${_division(tournamentId, division.id)}/schedule', {
        'games': [for (final g in games) _publishGame(g)],
      });
      return;
    }
    final col = _games(tournamentId, division.id);
    final old = await col.get();
    await deleteDocs(_db, [for (final d in old.docs) d.reference]);
    // A batch takes 500 writes; the division update rides in the last.
    for (var i = 0; i < games.length || i == 0; i += 450) {
      final batch = _db.batch();
      for (final g in games.skip(i).take(450)) {
        batch.set(col.doc(g.id), g.toMap());
      }
      if (i + 450 >= games.length) {
        batch.set(
          _divisions(tournamentId).doc(division.id),
          division.copyWith(placements: const []).toMap(),
        );
      }
      await batch.commit();
    }
    // Publishing makes it scheduled, as the API does.
    final t = await _doc(tournamentId).get();
    final status = t.data()?['status'];
    if (status == 'draft' || status == 'registration' || status == 'seeding') {
      await _doc(tournamentId).update({'status': HostedStatus.scheduled.name});
    }
  });

  @override
  Future<Result<void>> createLeagueTeams(
    String tournamentId,
    String divisionId,
  ) => guard(() async {
    final functions = _functions;
    if (functions == null) throw const CallableException('Not available.');
    await functions.call('tournaments-createLeagueTeams', {
      'tournamentId': tournamentId,
      'divisionId': divisionId,
    });
  });

  Future<void> _call(String name, Map<String, Object?> data) async {
    final functions = _functions;
    if (functions == null) throw const CallableException('Not available.');
    await functions.call('tournaments-$name', data);
  }

  @override
  Future<Result<void>> startDraft(
    String tournamentId,
    String divisionId,
    List<String> captainIds, {
    int pickSeconds = 0,
  }) => guard(
    () => _call('startDraft', {
      'tournamentId': tournamentId,
      'divisionId': divisionId,
      'captainIds': captainIds,
      'pickSeconds': pickSeconds,
    }),
  );

  @override
  Future<Result<void>> draftPick(
    String tournamentId,
    String divisionId,
    String uid,
  ) => guard(
    () => _call('draftPick', {
      'tournamentId': tournamentId,
      'divisionId': divisionId,
      'uid': uid,
    }),
  );

  @override
  Future<Result<void>> draftControl(
    String tournamentId,
    String divisionId,
    DraftControl action,
  ) => guard(
    () => _call('draftControl', {
      'tournamentId': tournamentId,
      'divisionId': divisionId,
      'action': action.name,
    }),
  );

  @override
  Future<Result<void>> finishDraft(String tournamentId, String divisionId) =>
      guard(
        () => _call('finishDraft', {
          'tournamentId': tournamentId,
          'divisionId': divisionId,
        }),
      );

  @override
  Future<Result<void>> reportScore(
    String tournamentId,
    String divisionId,
    String gameId,
    ScoreReport report,
  ) => guard(
    () => _games(tournamentId, divisionId).doc(gameId).update({
      'report': report.toMap(),
      'status': GameStatus.reported.name,
    }),
  );

  void _fill(
    WriteBatch batch,
    String tournamentId,
    String divisionId,
    List<SlotFill> fills,
  ) {
    for (final f in fills) {
      batch.update(_games(tournamentId, divisionId).doc(f.gameId), {
        if (f.teamA != null) 'teamA': f.teamA,
        if (f.teamB != null) 'teamB': f.teamB,
      });
    }
  }

  Future<void> _final(
    String tournamentId,
    String divisionId,
    String gameId,
    int scoreA,
    int scoreB,
    List<SlotFill> fills,
  ) {
    final batch = _db.batch()
      ..update(_games(tournamentId, divisionId).doc(gameId), {
        'status': GameStatus.done.name,
        'scoreA': scoreA,
        'scoreB': scoreB,
        'report': null,
      });
    _fill(batch, tournamentId, divisionId, fills);
    return batch.commit();
  }

  @override
  Future<Result<void>> confirmScore(
    String tournamentId,
    String divisionId,
    GroupGame game,
    List<SlotFill> fills,
  ) => guard(() {
    final report = game.report;
    if (report == null) throw Exception('No score to confirm');
    return _final(
      tournamentId,
      divisionId,
      game.id,
      report.scoreA,
      report.scoreB,
      fills,
    );
  });

  @override
  Future<Result<void>> setFinalScore(
    String tournamentId,
    String divisionId,
    String gameId, {
    required int scoreA,
    required int scoreB,
    required List<SlotFill> fills,
  }) => guard(
    () => _final(tournamentId, divisionId, gameId, scoreA, scoreB, fills),
  );

  @override
  Future<Result<void>> applyFills(
    String tournamentId,
    String divisionId,
    List<SlotFill> fills,
  ) => guard(() async {
    if (fills.isEmpty) return;
    final batch = _db.batch();
    _fill(batch, tournamentId, divisionId, fills);
    await batch.commit();
  });

  @override
  Future<Result<void>> deleteTournament(String tournamentId) => guard(() async {
    // The API also deletes the captains' chats (and the tournamentDeleted
    // function cleans up after either path).
    final api = _writes;
    if (api != null) {
      await api.delete(_t(tournamentId));
      return;
    }
    final divisions = await _divisions(tournamentId).get();
    final refs = <DocumentReference<Map<String, dynamic>>>[];
    for (final d in divisions.docs) {
      final games = await d.reference.collection('games').get();
      refs.addAll([for (final g in games.docs) g.reference]);
      refs.add(d.reference);
    }
    final entries = await _entries(tournamentId).get();
    final payments = await _payments(tournamentId).get();
    final signups = await _signups(tournamentId).get();
    final drafts = await _drafts(tournamentId).get();
    await deleteDocs(_db, [
      ...refs,
      for (final d in entries.docs) d.reference,
      for (final d in payments.docs) d.reference,
      for (final d in signups.docs) d.reference,
      for (final d in drafts.docs) ...[
        d.reference.collection('details').doc('pool'),
        d.reference,
      ],
      _doc(tournamentId),
    ]);
  });
}
