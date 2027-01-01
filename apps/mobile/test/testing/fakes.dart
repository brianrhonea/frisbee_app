import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import 'reaction_fakes.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/domain/models/outbox.dart';
import 'package:frisbee_app/domain/models/word_filter.dart';
import 'package:frisbee_app/data/repositories/agreement/agreement_repository.dart';
import 'package:frisbee_app/data/repositories/calendar/calendar_repository.dart';
import 'package:frisbee_app/domain/models/calendar.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/event/event_repository.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository.dart';
import 'package:frisbee_app/data/repositories/playbook/play_repository.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/repositories/personal/personal_repository.dart';
import 'package:frisbee_app/domain/models/personal_details.dart';
import 'package:frisbee_app/data/repositories/stats/stats_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/team_post/team_post_repository.dart';
import 'package:frisbee_app/data/repositories/theme/theme_repository.dart';
import 'package:frisbee_app/data/services/api_client.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/data/services/image_compressor.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/data/services/account_service.dart';
import 'package:frisbee_app/domain/models/person_name.dart';
import 'package:frisbee_app/domain/models/username.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/invite_code.dart';
import 'package:frisbee_app/domain/models/notification.dart';
import 'package:frisbee_app/domain/models/pending_invite.dart';
import 'package:frisbee_app/domain/models/play.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/domain/models/roster_player.dart';
import 'package:frisbee_app/domain/models/stats.dart';
import 'package:frisbee_app/domain/models/team_name.dart';
import 'package:frisbee_app/domain/models/recurrence.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_page.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:frisbee_app/domain/models/mentions.dart';

const testUser = AppUser(uid: 'u1', email: 'a@b.com', displayName: 'Alex');

class FakeAuthRepository extends AuthRepository {
  FakeAuthRepository({AppUser? user, bool ready = true})
    : _user = user,
      _ready = ready;

  AppUser? _user;
  bool _ready;
  Exception? nextError;

  @override
  AppUser? get currentUser => _user;

  @override
  bool get isReady => _ready;

  void setUser(AppUser? user, {bool ready = true}) {
    _user = user;
    _ready = ready;
    notifyListeners();
  }

  Future<Result<void>> _run(void Function() action) async {
    final e = nextError;
    if (e != null) {
      nextError = null;
      return Result.error(e);
    }
    try {
      action();
    } on Exception catch (e) {
      return Result.error(e);
    }
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> signInWithEmail(String email, String password) =>
      _run(() => setUser(AppUser(uid: 'u1', email: email)));

  /// Username → email, for signing in with a username.
  final emailsByUsername = <String, String>{};

  @override
  Future<Result<void>> signIn(String emailOrUsername, String password) {
    final id = emailOrUsername.trim();
    if (isEmail(id)) return signInWithEmail(id, password);
    final email = emailsByUsername[Username.normalize(id)];
    if (email == null) {
      return Future.value(
        const Result.error(
          UsernameSignInException('Incorrect username or password.'),
        ),
      );
    }
    return signInWithEmail(email, password);
  }

  @override
  Future<Result<void>> signUpWithEmail({
    required String email,
    required String password,
    required String firstName,
    required String lastName,
    required String username,
    Future<bool> Function()? afterCreate,
  }) async {
    if (takenUsernames.contains(Username.normalize(username))) {
      return Result.error(UsernameTakenException(username));
    }
    final result = await _run(
      () => setUser(
        AppUser(uid: 'u1', email: email, displayName: '$firstName $lastName'),
      ),
    );
    if (result is Error) return result;
    events.add('account-created');
    if (!(await afterCreate?.call() ?? true)) return const Result.ok(null);
    events.add('claim-username');
    return claimUsername(username);
  }

  /// Usernames someone else has.
  final takenUsernames = <String>{};

  /// What sign-up did, in order (the account, then the username claim).
  final events = <String>[];

  /// The account's `ageOk` claim; on by default so most tests go straight
  /// in.
  bool ageOkClaim = true;

  @override
  bool get ageOk => ageOkClaim;

  /// Whether the email is verified, and what the verification calls did.
  bool verified = true;
  bool verifiedAfterCheck = true;
  int verificationsSent = 0;
  int verifiedChecks = 0;

  @override
  bool get emailVerified => verified;

  @override
  Future<Result<void>> sendEmailVerification() =>
      _run(() => verificationsSent++);

  @override
  Future<Result<bool>> checkEmailVerified() async {
    verifiedChecks++;
    final e = nextError;
    if (e != null) {
      nextError = null;
      return Result.error(e);
    }
    verified = verifiedAfterCheck;
    notifyListeners();
    return Result.ok(verified);
  }

  /// Whether the signed-in user is still to pick one; off so most tests
  /// go straight in.
  bool usernameMissing = false;

  @override
  bool get needsUsername => _user != null && usernameMissing;

  @override
  bool get needsName => _user != null && PersonName.missing(_user!.displayName);

  /// What [saveName] was given.
  ({String first, String last})? savedName;

  @override
  Future<Result<void>> saveName({
    required String firstName,
    required String lastName,
  }) => _run(() {
    savedName = (first: firstName.trim(), last: lastName.trim());
    setUser(
      AppUser(
        uid: _user!.uid,
        email: _user!.email,
        displayName: PersonName.join(firstName, lastName),
        photoUrl: _user!.photoUrl,
        username: _user!.username,
      ),
    );
  });

  @override
  Future<Result<bool>> isUsernameAvailable(String username) async {
    final name = Username.normalize(username);
    return Result.ok(
      Username.problem(name) == null && !takenUsernames.contains(name),
    );
  }

  @override
  Future<Result<void>> claimUsername(String username) async {
    final name = Username.normalize(username);
    if (takenUsernames.contains(name)) {
      return Result.error(UsernameTakenException(name));
    }
    takenUsernames.add(name);
    usernameMissing = false;
    setUser(_user?.withUsername(name));
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> signInWithGoogle() => _run(() => setUser(testUser));

  @override
  Future<Result<void>> signInWithApple() => _run(() => setUser(testUser));

  @override
  Future<Result<void>> sendPasswordReset(String email) => _run(() {});

  @override
  Future<Result<void>> updatePhotoUrl(String? url) =>
      _run(() => setUser(_user!.withPhotoUrl(url)));

  @override
  Future<Result<void>> updateDisplayName(String name) => _run(
    () => setUser(
      AppUser(
        uid: _user!.uid,
        email: _user!.email,
        displayName: name,
        photoUrl: _user!.photoUrl,
        username: _user!.username,
      ),
    ),
  );

  @override
  Future<Result<void>> signOut() => _run(() => setUser(null));

  @override
  Future<Result<void>> deleteAccount() async {
    if (nextError != null) return _run(() {});
    if (!reauthenticated) {
      return Result.error(Exception('Sign in again first.'));
    }
    deleted = true;
    if (currentUser?.uid case final uid?) await notifyAccountDeleted(uid);
    return _run(() {
      _signedOutNotice = 'Account deleted successfully';
      setUser(null);
    });
  }

  /// What [exportData] answers; set an exception to fail it.
  Object exportResult = '{\n  "format": "stall10-data-export"\n}';

  /// How many times [exportData] ran.
  int exports = 0;

  @override
  Future<Result<String>> exportData() async {
    exports++;
    return switch (exportResult) {
      final Exception e => Result.error(e),
      final Object s => Result.ok('$s'),
    };
  }

  /// What [reauthMethod] says; password by default.
  SignInMethod? method = SignInMethod.password;

  /// The password [reauthenticate] accepts.
  String password = 'secret';
  bool reauthenticated = false;
  bool deleted = false;

  @override
  SignInMethod? get reauthMethod => currentUser == null ? null : method;

  @override
  Future<Result<void>> changePassword({
    required String current,
    required String next,
  }) => _run(() {
    if (current != password) throw Exception('Incorrect email or password.');
    password = next;
  });

  @override
  Future<Result<void>> reauthenticate({String? password}) => _run(() {
    if (method == SignInMethod.password && password != this.password) {
      throw Exception('Incorrect email or password.');
    }
    reauthenticated = true;
  });

  String? _signedOutNotice;

  @override
  String? get signedOutNotice => _signedOutNotice;

  @override
  void clearSignedOutNotice() => _signedOutNotice = null;
}

class FakeTeamRepository implements TeamRepository {
  /// The client id the last createTeam carried.
  String? lastCreateId;

  final teams = <String, Team>{};
  final roster = <String, List<RosterPlayer>>{};
  final _teamsController = StreamController<void>.broadcast();
  String? joinedCode;

  /// Minted codes and link tokens by code. Every team also takes `CODE`
  /// plus its id, which never expires, so join tests needn't mint one.
  final inviteCodes = <String, InviteCode>{};

  /// Links minted, with how long each lasts.
  final linkExpiries = <String, InviteLinkExpiry>{};

  /// Set to fail minting, e.g. for someone the rules would refuse.
  Exception? mintError;

  /// Set to fail joining (code, link or invite), as the API refuses
  /// someone, e.g. under 16 for a club team.
  Exception? joinError;

  var _minted = 0;

  /// The team [code] joins, or an error if it's unknown or expired.
  Result<String> _teamForCode(String code) {
    final minted = inviteCodes[code];
    if (minted != null) {
      return DateTime.now().isBefore(minted.expiresAt)
          ? Result.ok(minted.teamId)
          : Result.error(Exception('That invite has expired.'));
    }
    final team = teams.values.where((t) => 'CODE${t.id}' == code).firstOrNull;
    return team == null
        ? Result.error(Exception('No team found for that invite code.'))
        : Result.ok(team.id);
  }

  Future<Result<InviteCode>> _mint(
    String teamId,
    String code,
    Duration ttl,
  ) async {
    if (mintError case final e?) return Result.error(e);
    final minted = InviteCode(
      code: code,
      teamId: teamId,
      expiresAt: DateTime.now().add(ttl),
    );
    inviteCodes[code] = minted;
    return Result.ok(minted);
  }

  void _emit() {
    _syncCommunities();
    _teamsController.add(null);
  }

  /// Tells watchers [teams] changed, e.g. after editing a team directly.
  void changed() => _emit();

  /// teamId → community id → waiting link request.
  final linkRequests = <String, Map<String, TeamLinkRequest>>{};

  /// What the communities Cloud Functions do: link teams both sides agree
  /// on, and keep their members in step with the community's roles.
  void _syncCommunities() {
    for (final org in teams.values.where((t) => t.isOrganization).toList()) {
      for (final t in teams.values.where((t) => t.orgId == org.id).toList()) {
        final link = org.linkedTeams[t.id];
        final cur = teams[t.id]!;
        if (link == null) {
          if (!cur.orgLinked) continue;
          teams[t.id] = _without(cur, cur.orgMembers).copyWith(
            orgId: () => null,
            orgName: '',
            orgLinked: false,
            orgMembers: const {},
          );
          continue;
        }
        final want = {
          for (final e in org.memberRoles.entries)
            if (org.members.containsKey(e.key) &&
                e.value.any(link.roles.contains))
              e.key,
        };
        final add = want.where((u) => !cur.members.containsKey(u));
        final drop = cur.orgMembers.where((u) => !want.contains(u)).toSet();
        final next = _without(cur, drop);
        teams[t.id] = next.copyWith(
          members: {...next.members, for (final u in add) u: TeamRole.player},
          memberNames: {
            ...next.memberNames,
            for (final u in add) u: org.nameOf(u),
          },
          orgLinked: true,
          orgName: org.name,
          orgMembers: {...cur.orgMembers.difference(drop), ...add},
        );
        _mirror(t.id, org);
      }
    }
  }

  /// Team copies of community roles go to exactly the members holding
  /// the community role (communities functions' mirrorUpdate).
  void _mirror(String teamId, Team org) {
    final t = teams[teamId]!;
    if (t.orgRoles.isEmpty) return;
    final copies = t.orgRoles.keys.toSet();
    final memberRoles = <String, Set<String>>{};
    for (final uid in t.members.keys) {
      final held = org.members.containsKey(uid)
          ? org.memberRoles[uid] ?? const <String>{}
          : const <String>{};
      final roles = {
        for (final r in t.memberRoles[uid] ?? const <String>{})
          if (!copies.contains(r)) r,
        for (final e in t.orgRoles.entries)
          if (held.contains(e.value) && t.roles.containsKey(e.key)) e.key,
      };
      if (roles.isNotEmpty) memberRoles[uid] = roles;
    }
    teams[teamId] = t.copyWith(
      memberRoles: memberRoles,
      memberPerms: memberPermsFor(memberRoles, t.roles, t.memberGrants),
    );
  }

  Team _without(Team t, Set<String> uids) => t.copyWith(
    members: {
      for (final e in t.members.entries)
        if (!uids.contains(e.key) || e.value == TeamRole.owner) e.key: e.value,
    },
    memberRoles: {
      for (final e in t.memberRoles.entries)
        if (!uids.contains(e.key)) e.key: e.value,
    },
  );

  @override
  Future<Result<String>> createTeamInCommunity(
    NewTeam team,
    AppUser owner,
    Team org,
    Set<String> roles, {
    String? id,
  }) async {
    final made = await createTeam(team.inCommunity(org), owner, id: id);
    if (made is! Ok<String>) return made;
    final madeId = made.value;
    final o = teams[org.id]!;
    teams[org.id] = o.copyWith(
      linkedTeams: {
        ...o.linkedTeams,
        madeId: LinkedTeam(
          id: madeId,
          name: team.name,
          division: team.division,
          roles: roles,
        ),
      },
    );
    _emit();
    return made;
  }

  @override
  Future<Result<void>> requestCommunityLink(
    Team team,
    TeamListing org,
    AppUser by,
  ) async {
    teams[team.id] = teams[team.id]!.copyWith(
      orgId: () => org.id,
      orgName: org.name,
    );
    (linkRequests[org.id] ??= {})[team.id] = TeamLinkRequest(
      teamId: team.id,
      teamName: team.name,
      division: team.division,
      requestedBy: by.uid,
      requestedByName: by.label,
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> leaveCommunity(Team team) async {
    final cur = teams[team.id]!;
    if (cur.orgId case final orgId?) linkRequests[orgId]?.remove(team.id);
    final org = teams[cur.orgId];
    if (org != null) {
      teams[org.id] = org.copyWith(
        linkedTeams: {...org.linkedTeams}..remove(team.id),
      );
    }
    teams[team.id] = _without(cur, cur.orgMembers).copyWith(
      orgId: () => null,
      orgName: '',
      orgLinked: false,
      orgMembers: const {},
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Stream<bool> watchLinkRequested(String orgId, String teamId) async* {
    yield linkRequests[orgId]?.containsKey(teamId) ?? false;
    yield* _teamsController.stream.map(
      (_) => linkRequests[orgId]?.containsKey(teamId) ?? false,
    );
  }

  @override
  Stream<List<TeamLinkRequest>> watchLinkRequests(String orgId) async* {
    yield [...?linkRequests[orgId]?.values];
    yield* _teamsController.stream.map(
      (_) => [...?linkRequests[orgId]?.values],
    );
  }

  @override
  Future<Result<void>> acceptLinkRequest(
    Team org,
    TeamLinkRequest request,
    Set<String> roles,
  ) async {
    linkRequests[org.id]?.remove(request.teamId);
    return saveLinkedTeam(
      org.id,
      LinkedTeam(
        id: request.teamId,
        name: request.teamName,
        division: request.division,
        roles: roles,
      ),
    );
  }

  @override
  Future<Result<void>> declineLinkRequest(String orgId, String teamId) async {
    linkRequests[orgId]?.remove(teamId);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> saveLinkedTeam(String orgId, LinkedTeam team) async {
    final o = teams[orgId]!;
    teams[orgId] = o.copyWith(linkedTeams: {...o.linkedTeams, team.id: team});
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> unlinkTeam(String orgId, String teamId) async {
    final o = teams[orgId]!;
    teams[orgId] = o.copyWith(linkedTeams: {...o.linkedTeams}..remove(teamId));
    _emit();
    return const Result.ok(null);
  }

  @override
  Stream<List<Team>> watchMyTeams(String uid) async* {
    List<Team> mine() =>
        teams.values.where((t) => t.members.containsKey(uid)).toList();
    yield mine();
    yield* _teamsController.stream.map((_) => mine());
  }

  @override
  Stream<Team?> watchTeam(String teamId) async* {
    yield teams[teamId];
    yield* _teamsController.stream.map((_) => teams[teamId]);
  }

  @override
  Future<Result<String>> createTeam(
    NewTeam team,
    AppUser owner, {
    String? id,
  }) async {
    lastCreateId = id;
    // A replay by the same person answers the same id and changes nothing.
    if (id != null && teams[id]?.ownerId == owner.uid) return Result.ok(id);
    if (_nameTaken(team.name, team.kind, team.division) case final e?) {
      return Result.error(e);
    }
    id ??= 't${teams.length + 1}';
    teams[id] = Team(
      id: id,
      name: team.name,
      division: team.division,
      level: team.level,
      city: team.city,
      ownerId: owner.uid,
      members: {owner.uid: TeamRole.owner},
      kind: team.kind,
      description: team.description,
      requiresApproval: team.requiresApproval,
      location: team.location,
      orgId: team.orgId,
      orgName: team.orgName,
      leagueId: team.leagueId,
      // As newTeamDocs: a new team starts with its optional sections off.
      sectionsOff: team.kind == TeamKind.team
          ? OptionalSection.values.toSet()
          : const {},
    );
    if (team.kind.isGroupLike) {
      listings[id] = team.listing(id);
    }
    _emit();
    return Result.ok(id);
  }

  /// teamId → pending join requests.
  final joinRequests = <String, List<GroupJoinRequest>>{};

  void _addMember(String teamId, String uid, String name) {
    final t = teams[teamId]!;
    teams[teamId] = t.copyWith(
      members: {...t.members, uid: TeamRole.player},
      memberNames: {...t.memberNames, uid: name},
    );
  }

  @override
  Future<Result<void>> joinGroup(String teamId, AppUser user) async {
    final t = teams[teamId];
    if (t == null || !t.isCommunity || t.requiresApproval) {
      return Result.error(Exception('permission-denied'));
    }
    _addMember(teamId, user.uid, user.label);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> requestToJoin(String teamId, AppUser user) async {
    (joinRequests[teamId] ??= []).add(
      GroupJoinRequest(uid: user.uid, name: user.label),
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> cancelJoinRequest(String teamId, String uid) =>
      declineJoinRequest(teamId, uid);

  @override
  Stream<bool> watchMyJoinRequest(String teamId, String uid) async* {
    bool mine() => (joinRequests[teamId] ?? []).any((r) => r.uid == uid);
    yield mine();
    yield* _teamsController.stream.map((_) => mine());
  }

  @override
  Stream<List<GroupJoinRequest>> watchJoinRequests(String teamId) async* {
    yield [...?joinRequests[teamId]];
    yield* _teamsController.stream.map((_) => [...?joinRequests[teamId]]);
  }

  @override
  Future<Result<void>> approveJoinRequest(
    String teamId,
    GroupJoinRequest request,
  ) async {
    _addMember(teamId, request.uid, request.name);
    joinRequests[teamId]?.removeWhere((r) => r.uid == request.uid);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> declineJoinRequest(String teamId, String uid) async {
    joinRequests[teamId]?.removeWhere((r) => r.uid == uid);
    _emit();
    return const Result.ok(null);
  }

  /// uid → pending invitations.
  final invites = <String, List<TeamInvite>>{};

  @override
  Future<Result<void>> inviteToTeam(Team team, String uid, AppUser from) async {
    final mine = invites[uid] ??= [];
    mine
      ..removeWhere((i) => i.teamId == team.id)
      ..insert(
        0,
        TeamInvite(
          teamId: team.id,
          teamName: team.name,
          kind: team.kind,
          invitedBy: from.uid,
          invitedByName: from.label,
        ),
      );
    _emit();
    return const Result.ok(null);
  }

  @override
  Stream<List<TeamInvite>> watchMyInvites(String uid) async* {
    List<TeamInvite> mine() => List.of(invites[uid] ?? const []);
    yield mine();
    yield* _teamsController.stream.map((_) => mine());
  }

  @override
  Future<Result<void>> acceptInvite(TeamInvite invite, AppUser user) async {
    if (joinError case final e?) return Result.error(e);
    if (!teams.containsKey(invite.teamId)) {
      return Result.error(Exception('Team not found'));
    }
    _addMember(invite.teamId, user.uid, user.label);
    invites[user.uid]?.removeWhere((i) => i.teamId == invite.teamId);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> declineInvite(String uid, String teamId) async {
    invites[uid]?.removeWhere((i) => i.teamId == teamId);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<String>> resolveInviteCode(String inviteCode) async =>
      _teamForCode(inviteCode);

  @override
  Future<Result<String>> joinTeam(String inviteCode, AppUser user) async {
    joinedCode = inviteCode;
    if (joinError case final e?) return Result.error(e);
    final found = _teamForCode(inviteCode);
    if (found case Error(:final error)) return Result.error(error);
    final team = teams[(found as Ok<String>).value];
    if (team == null) return Result.error(Exception('No team'));
    teams[team.id] = Team(
      id: team.id,
      name: team.name,
      division: team.division,
      level: team.level,
      ownerId: team.ownerId,
      members: {...team.members, user.uid: TeamRole.player},
    );
    _emit();
    return Result.ok(team.id);
  }

  @override
  Future<Result<void>> updateTeam(Team team) async {
    if (_nameTaken(team.name, team.kind, team.division, team.id)
        case final e?) {
      return Result.error(e);
    }
    teams[team.id] = team;
    listings[team.id] = TeamListing.of(team);
    _emit();
    return const Result.ok(null);
  }

  /// Every [setCoverPreset] call (team id, design id or null), in order,
  /// and an error for the next one, as the API refuses someone without
  /// manageTeam.
  final coverPicks = <(String, String?)>[];
  Exception? nextCoverError;

  /// Holds [setCoverPreset] until completed, to see the in-flight state.
  Completer<void>? coverGate;

  @override
  Future<Result<void>> setCoverPreset(Team team, String? id) async {
    coverPicks.add((team.id, id));
    await coverGate?.future;
    if (nextCoverError case final e?) {
      nextCoverError = null;
      return Result.error(e);
    }
    final t = teams[team.id] ?? team;
    teams[team.id] = t.copyWith(coverPreset: () => id);
    listings[team.id] = TeamListing.of(teams[team.id]!);
    _emit();
    return const Result.ok(null);
  }

  /// Every [setSections] call, in order.
  final sectionChanges = <Map<OptionalSection, bool>>[];

  @override
  Future<Result<void>> setSections(
    String teamId,
    Map<OptionalSection, bool> changes,
  ) async {
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No such team.'));
    sectionChanges.add(changes);
    teams[teamId] = t.copyWith(
      sectionsOff: {
        for (final s in OptionalSection.values)
          if (changes[s] == false ||
              (changes[s] == null && t.sectionsOff.contains(s)))
            s,
      },
    );
    _emit();
    return const Result.ok(null);
  }

  /// Every [setAllowJoinRequests] call, in order.
  final allowJoinRequestsChanges = <bool>[];

  @override
  Future<Result<void>> setAllowJoinRequests(String teamId, bool on) async {
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No such team.'));
    allowJoinRequestsChanges.add(on);
    teams[teamId] = t.copyWith(allowJoinRequests: on);
    if (listings.containsKey(teamId)) {
      listings[teamId] = TeamListing.of(teams[teamId]!);
    }
    _emit();
    return const Result.ok(null);
  }

  /// Every [setPublicPage] call, in order.
  final publicPageChanges = <bool>[];

  @override
  Future<Result<void>> setPublicPage(String teamId, bool on) async {
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No such team.'));
    publicPageChanges.add(on);
    teams[teamId] = t.copyWith(publicPage: on);
    if (listings.containsKey(teamId)) {
      listings[teamId] = TeamListing.of(teams[teamId]!);
    }
    _emit();
    return const Result.ok(null);
  }

  /// The public team directory; teams appear here only once listed.
  final listings = <String, TeamListing>{};

  /// As the Firebase repository: names are unique per kind (and division).
  TeamNameTakenException? _nameTaken(
    String name,
    TeamKind kind,
    Division division, [
    String? excludeId,
  ]) {
    // The real directory lists every team, not just groups.
    for (final l in teams.values.map(TeamListing.of)) {
      if (teamNameClashes(
        l,
        name: name,
        kind: kind,
        division: division,
        excludeId: excludeId,
      )) {
        return TeamNameTakenException(l.name, kind, division);
      }
    }
    return null;
  }

  /// Teams whose listing was (re)published.
  final published = <String>[];

  @override
  Future<Result<List<TeamListing>>> searchTeams(String query) async =>
      Result.ok([
        for (final l in listings.values)
          if (l.matches(query)) l,
      ]);

  @override
  Stream<TeamListing?> watchListing(String teamId) async* {
    yield listings[teamId];
    yield* _teamsController.stream.map((_) => listings[teamId]);
  }

  @override
  Future<Result<void>> publishListing(Team team) async {
    published.add(team.id);
    listings[team.id] = TeamListing.of(team);
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<InviteCode>> createInviteCode(String teamId, String uid) =>
      _mint(teamId, 'C${++_minted}$teamId', InviteCode.codeLifetime);

  @override
  Future<Result<InviteCode>> createInviteLink(
    String teamId,
    String uid,
    InviteLinkExpiry expiry,
  ) {
    final token = 'L${++_minted}$teamId';
    linkExpiries[token] = expiry;
    return _mint(teamId, token, expiry.duration);
  }

  @override
  Future<Result<void>> setMemberRole(
    String teamId,
    String uid,
    TeamRole role,
  ) async => const Result.ok(null);

  /// Every [setMemberPermissions] call, in order.
  final permissionCalls =
      <({String teamId, String uid, Set<TeamPermission> perms})>[];

  @override
  Future<Result<void>> setMemberPermissions(
    String teamId,
    String uid,
    Set<TeamPermission> permissions,
  ) async {
    permissionCalls.add((teamId: teamId, uid: uid, perms: permissions));
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No team'));
    final grants = {...t.memberGrants};
    if (permissions.isEmpty) {
      grants.remove(uid);
    } else {
      grants[uid] = permissions;
    }
    teams[teamId] = t.copyWith(
      memberGrants: grants,
      memberPerms: memberPermsFor(t.memberRoles, t.roles, grants),
      statKeepers: permissions.contains(TeamPermission.keepStats)
          ? t.statKeepers
          : ({...t.statKeepers}..remove(uid)),
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setStatKeeper(
    String teamId,
    String uid, {
    required bool on,
  }) async {
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No team'));
    teams[teamId] = Team(
      id: t.id,
      name: t.name,
      division: t.division,
      level: t.level,
      city: t.city,
      ownerId: t.ownerId,
      members: t.members,
      memberNames: t.memberNames,
      statKeepers: on
          ? {...t.statKeepers, uid}
          : ({...t.statKeepers}..remove(uid)),
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> transferOwnership(
    String teamId, {
    required String ownerUid,
    required String newOwnerUid,
  }) async {
    final t = teams[teamId];
    if (t == null) return Result.error(Exception('No team'));
    teams[teamId] = Team(
      id: t.id,
      name: t.name,
      division: t.division,
      level: t.level,
      city: t.city,
      ownerId: newOwnerUid,
      members: {
        ...t.members,
        newOwnerUid: TeamRole.owner,
        ownerUid: TeamRole.player,
      },
      memberNames: t.memberNames,
      statKeepers: t.statKeepers,
    );
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> removeMember(String teamId, String uid) async =>
      const Result.ok(null);

  int rolesSaved = 0;

  @override
  Future<Result<void>> saveRoles(
    Team team, {
    required Map<String, CustomRole> roles,
    required Map<String, Set<String>> memberRoles,
  }) async {
    final t = teams[team.id];
    if (t == null) return Result.error(Exception('No team'));
    final cleaned = cleanMemberRoles(memberRoles, roles, t.members.keys);
    teams[team.id] = t.copyWith(
      roles: roles,
      memberRoles: cleaned,
      memberPerms: memberPermsFor(cleaned, roles, t.memberGrants),
    );
    rolesSaved++;
    _emit();
    return const Result.ok(null);
  }

  int migrations = 0;

  @override
  Future<Result<void>> migrateTiersToRoles(Team team) async {
    final t = teams[team.id];
    if (t == null) return Result.error(Exception('No team'));
    final tierRoles = t.legacyTierRoles();
    final roles = {...t.roles, for (final r in tierRoles.values) r.id: r};
    final memberRoles = {
      ...t.memberRoles,
      for (final e in t.members.entries)
        if (tierRoles[e.value] case final r?)
          e.key: {...?t.memberRoles[e.key], r.id},
    };
    final cleaned = cleanMemberRoles(memberRoles, roles, t.members.keys);
    teams[team.id] = t.copyWith(
      roles: roles,
      memberRoles: cleaned,
      memberPerms: memberPermsFor(cleaned, roles, t.memberGrants),
      members: {
        for (final e in t.members.entries)
          e.key: tierRoles.containsKey(e.value) ? TeamRole.player : e.value,
      },
    );
    migrations++;
    _emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> deleteTeam(
    Team team, {
    required String name,
    void Function(DeleteProgress progress)? onProgress,
  }) async {
    deletedWithName = name;
    if (deleteError case final e?) return Result.error(e);
    for (var i = 0; i < 3; i++) {
      onProgress?.call((done: i, total: 3, step: 'Deleting step $i'));
      await deleteGate?.future;
    }
    teams.remove(team.id);
    _emit();
    return const Result.ok(null);
  }

  /// Holds deleteTeam at each step until completed, for tests that watch
  /// its progress.
  Completer<void>? deleteGate;

  /// What deleteTeam was last called with as the typed name.
  String? deletedWithName;

  /// deleteTeam fails with this (as the API refuses it) when set.
  Exception? deleteError;

  final _rosterChanges = StreamController<void>.broadcast();

  List<RosterPlayer> _rosterOf(String teamId, bool withStatus) => [
    for (final p in roster[teamId] ?? const <RosterPlayer>[])
      withStatus
          ? p
          : RosterPlayer(
              id: p.id,
              name: p.name,
              number: p.number,
              position: p.position,
              userId: p.userId,
              line: p.line,
            ),
  ];

  @override
  Stream<List<RosterPlayer>> watchRoster(
    String teamId, {
    bool withStatus = false,
  }) async* {
    yield _rosterOf(teamId, withStatus);
    yield* _rosterChanges.stream.map((_) => _rosterOf(teamId, withStatus));
  }

  /// (teamId, playerId, uid) for each [linkPlayer] call.
  final links = <(String, String, String?)>[];

  @override
  Future<Result<void>> linkPlayer(
    String teamId,
    String playerId,
    String? uid,
  ) async {
    links.add((teamId, playerId, uid));
    final list = roster[teamId] ?? const <RosterPlayer>[];
    roster[teamId] = [
      for (final p in list)
        p.id == playerId
            ? RosterPlayer(
                id: p.id,
                name: p.name,
                number: p.number,
                position: p.position,
                userId: uid,
                paid: p.paid,
                line: p.line,
              )
            : p,
    ];
    _rosterChanges.add(null);
    return const Result.ok(null);
  }

  @override
  Future<Result<String>> savePlayer(String teamId, RosterPlayer player) async {
    final list = roster[teamId] ?? const <RosterPlayer>[];
    final saved = player.id.isEmpty
        ? RosterPlayer(
            id: 'p${list.length + 1}',
            name: player.name,
            number: player.number,
            position: player.position,
            userId: player.userId,
            paid: player.paid,
            line: player.line,
          )
        : player;
    roster[teamId] = [
      for (final p in list)
        if (p.id != saved.id) p,
      saved,
    ];
    _rosterChanges.add(null);
    return Result.ok(saved.id);
  }

  @override
  Future<Result<void>> deletePlayer(String teamId, String playerId) async =>
      const Result.ok(null);

  /// Teams whose roster (and so staff) is private to members, as a private
  /// group's is.
  final privateRosters = <String>{};

  /// Every call to [teamStaff], by team id.
  final staffCalls = <String>[];

  @override
  Future<Result<List<CommunityOrganizer>>> teamStaff(String teamId) async {
    staffCalls.add(teamId);
    final t = teams[teamId];
    if (t == null || privateRosters.contains(teamId)) {
      return Result.error(Exception('Not allowed'));
    }
    return Result.ok(teamMessageStaff(t));
  }

  /// Every [setRosterLines] call's lines, in order.
  final lineChanges = <Map<String, RosterLine?>>[];

  @override
  Future<Result<void>> setRosterLines(
    String teamId,
    Map<String, RosterLine?> lines,
  ) async {
    lineChanges.add(lines);
    roster[teamId] = [
      for (final p in roster[teamId] ?? const <RosterPlayer>[])
        lines.containsKey(p.id)
            ? RosterPlayer(
                id: p.id,
                name: p.name,
                number: p.number,
                position: p.position,
                userId: p.userId,
                paid: p.paid,
                line: lines[p.id],
              )
            : p,
    ];
    _rosterChanges.add(null);
    return const Result.ok(null);
  }

  /// Pending invites by team, for [pendingInvites].
  final pending = <String, List<PendingInvite>>{};

  @override
  Future<Result<List<PendingInvite>>> pendingInvites(String teamId) async =>
      Result.ok([...?pending[teamId]]);

  @override
  Future<Result<void>> withdrawInvite(String teamId, String uid) async {
    pending[teamId] = [
      for (final i in pending[teamId] ?? const <PendingInvite>[])
        if (i.uid != uid) i,
    ];
    return const Result.ok(null);
  }
}

class FakePlayRepository implements PlayRepository {
  final plays = <String, Play>{};

  /// Per-team plays; teams not listed here see [plays].
  final byTeam = <String, List<Play>>{};
  int saves = 0;

  @override
  Stream<List<Play>> watchPlays(String teamId) =>
      Stream.value(byTeam[teamId] ?? plays.values.toList());

  @override
  Future<Result<Play>> getPlay(String teamId, String playId) async {
    final p = plays[playId];
    return p == null ? Result.error(Exception('missing')) : Result.ok(p);
  }

  @override
  Future<Result<String>> savePlay(String teamId, Play play, String uid) async {
    saves++;
    final id = play.isNew ? 'p${plays.length + 1}' : play.id;
    plays[id] = play.copyWith(id: id);
    return Result.ok(id);
  }

  @override
  Future<Result<void>> deletePlay(String teamId, String playId) async {
    plays.remove(playId);
    return const Result.ok(null);
  }
}

Team teamWith(
  Map<String, TeamRole> members, {
  String id = 't1',
  Set<String> statKeepers = const {},
}) => Team(
  id: id,
  statKeepers: statKeepers,
  name: 'Team',
  division: Division.mixed,
  level: CompetitionLevel.club,
  ownerId: members.entries.firstWhere((e) => e.value == TeamRole.owner).key,
  members: members,
);

class FakeEventRepository implements EventRepository {
  final events = <String, TeamEvent>{};

  /// Per-team events for multi-team tests; teams not listed here see
  /// [events].
  final byTeam = <String, Map<String, TeamEvent>>{};
  final _changes = StreamController<void>.broadcast();
  bool? lastClearVotes;

  /// The client id the last save carried.
  String? lastId;

  /// The repeat and scope of the last save or delete.
  Repeat? lastRepeat;
  SeriesScope? lastScope;

  /// [event] saved as [id], or with [repeat] as a series of events.
  static List<TeamEvent> _series(String id, TeamEvent event, Repeat? repeat) {
    if (repeat == null) return [event.copyWith(id: id)];
    final times = seriesTimes(event.startsAt, event.endsAt, repeat);
    return [
      for (final (i, (start, end)) in times.indexed)
        event.copyWith(
          id: occurrenceId(id, i),
          startsAt: start,
          endsAt: () => end,
          series: () => EventSeries(
            id: id,
            index: i,
            count: times.length,
            freq: repeat.freq,
            until: repeat.until,
          ),
        ),
    ];
  }

  /// [id] and, for [SeriesScope.following], its series' later events.
  static List<String> _withLater(
    Map<String, TeamEvent> events,
    String id,
    SeriesScope scope,
  ) => [
    id,
    if (scope == SeriesScope.following)
      ...?events[id]?.series?.laterIds.where(events.containsKey),
  ];

  void emit() => _changes.add(null);

  List<TeamEvent> _sorted(String teamId) =>
      (byTeam[teamId] ?? events).values.toList()
        ..sort((a, b) => a.startsAt.compareTo(b.startsAt));

  @override
  Stream<List<TeamEvent>> watchEvents(
    String teamId, {
    DateTime? since,
    Set<String>? audience,
  }) async* {
    sinceRequests.add(since);
    audienceRequests.add(audience);
    List<TeamEvent> seen() => [
      for (final e in _since(_sorted(teamId), since))
        if (audience == null || e.audience.any(audience.contains)) e,
    ];
    yield seen();
    yield* _changes.stream.map((_) => seen());
  }

  /// The `audience` each watchEvents call asked with.
  final audienceRequests = <Set<String>?>[];

  /// The `since` each watchEvents call asked for.
  final sinceRequests = <DateTime?>[];

  static List<TeamEvent> _since(List<TeamEvent> events, DateTime? since) =>
      since == null
      ? events
      : [
          for (final e in events)
            if (!e.startsAt.isBefore(
              DateTime(since.year, since.month, since.day),
            ))
              e,
        ];

  @override
  Stream<TeamEvent?> watchEvent(String teamId, String eventId) async* {
    yield events[eventId];
    yield* _changes.stream.map((_) => events[eventId]);
  }

  List<TeamEvent> _public(String teamId) => [
    for (final e in _sorted(teamId))
      if (e.isPublic)
        TeamEvent(
          id: e.id,
          title: e.title,
          type: e.type,
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          location: e.location,
          notes: e.notes,
          isPublic: true,
        ),
  ];

  @override
  Stream<List<TeamEvent>> watchPublicEvents(
    String teamId, {
    DateTime? since,
  }) async* {
    yield _since(_public(teamId), since);
    yield* _changes.stream.map((_) => _since(_public(teamId), since));
  }

  @override
  Future<Result<String>> saveEvent(
    String teamId,
    TeamEvent event,
    String uid, {
    bool clearVotes = false,
    Repeat? repeat,
    SeriesScope scope = SeriesScope.one,
    String? id,
  }) async {
    lastClearVotes = clearVotes;
    lastRepeat = repeat;
    lastScope = scope;
    lastId = id;
    id = event.isNew ? (id ?? 'e${events.length + 1}') : event.id;
    final saved = event.isNew
        ? _series(id, event, repeat)
        : [
            for (final l in _withLater(events, id, scope))
              event.copyWith(id: l, series: () => events[l]?.series),
          ];
    for (final e in saved) {
      events[e.id] = e;
    }
    emit();
    return Result.ok(saved.first.id);
  }

  @override
  Future<Result<void>> deleteEvent(
    String teamId,
    String eventId, {
    SeriesScope scope = SeriesScope.one,
  }) async {
    lastScope = scope;
    final list = byTeam[teamId] ?? events;
    _withLater(list, eventId, scope).forEach(list.remove);
    emit();
    return const Result.ok(null);
  }

  TeamEvent _with(
    String eventId, {
    Map<String, RsvpStatus>? rsvps,
    Map<String, String>? rsvpNotes,
    Map<String, Set<Reaction>>? reactions,
    Map<String, List<String>>? votes,
  }) {
    final e = events[eventId]!;
    return TeamEvent(
      id: e.id,
      title: e.title,
      type: e.type,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      location: e.location,
      notes: e.notes,
      poll: e.poll,
      rsvps: rsvps ?? e.rsvps,
      rsvpNotes: rsvpNotes ?? e.rsvpNotes,
      reactions: reactions ?? e.reactions,
      votes: votes ?? e.votes,
      createdBy: e.createdBy,
    );
  }

  @override
  Future<Result<void>> setRsvp(
    String teamId,
    String eventId,
    String uid,
    RsvpStatus? status,
  ) async {
    final e = events[eventId]!;
    final rsvps = {...e.rsvps};
    status == null ? rsvps.remove(uid) : rsvps[uid] = status;
    final going = status == RsvpStatus.going;
    events[eventId] = _with(
      eventId,
      rsvps: rsvps,
      rsvpNotes: status == null ? ({...e.rsvpNotes}..remove(uid)) : null,
      reactions: going ? null : ({...e.reactions}..remove(uid)),
      votes: going ? null : ({...e.votes}..remove(uid)),
    );
    emit();
    return const Result.ok(null);
  }

  /// Notes saved with [setRsvpNote], as (eventId, uid, note).
  final noteWrites = <(String, String, String)>[];

  /// When set, [setRsvpNote] fails as the rules would deny it.
  bool failNotes = false;

  @override
  Future<Result<void>> setRsvpNote(
    String teamId,
    String eventId,
    String uid,
    String note,
  ) async {
    if (failNotes) return Result.error(Exception('permission-denied'));
    noteWrites.add((eventId, uid, note));
    final e = events[eventId]!;
    final notes = {...e.rsvpNotes};
    note.isEmpty ? notes.remove(uid) : notes[uid] = note;
    events[eventId] = _with(eventId, rsvpNotes: notes);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setReaction(
    String teamId,
    String eventId,
    String uid,
    Reaction reaction, {
    required bool on,
  }) async {
    final reactions = {...events[eventId]!.reactions};
    final mine = {...?reactions[uid]};
    on ? mine.add(reaction) : mine.remove(reaction);
    reactions[uid] = mine;
    events[eventId] = _with(eventId, reactions: reactions);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setVotes(
    String teamId,
    String eventId,
    String uid,
    List<String> optionIds,
  ) async {
    final votes = {...events[eventId]!.votes};
    optionIds.isEmpty ? votes.remove(uid) : votes[uid] = optionIds;
    events[eventId] = _with(eventId, votes: votes);
    emit();
    return const Result.ok(null);
  }

  /// Personal events, keyed by uid then event id.
  final mine = <String, Map<String, TeamEvent>>{};

  List<TeamEvent> _mineSorted(String uid) =>
      (mine[uid] ?? const {}).values.toList()
        ..sort((a, b) => a.startsAt.compareTo(b.startsAt));

  @override
  Stream<List<TeamEvent>> watchMyEvents(String uid, {DateTime? since}) async* {
    yield _since(_mineSorted(uid), since);
    yield* _changes.stream.map((_) => _since(_mineSorted(uid), since));
  }

  @override
  Stream<TeamEvent?> watchMyEvent(String uid, String eventId) async* {
    yield mine[uid]?[eventId];
    yield* _changes.stream.map((_) => mine[uid]?[eventId]);
  }

  @override
  Future<Result<String>> saveMyEvent(
    String uid,
    TeamEvent event, {
    Repeat? repeat,
    SeriesScope scope = SeriesScope.one,
    String? id,
  }) async {
    lastRepeat = repeat;
    lastScope = scope;
    lastId = id;
    final events = mine[uid] ??= {};
    id = event.isNew ? (id ?? 'm${events.length + 1}') : event.id;
    final saved = event.isNew
        ? _series(id, event, repeat)
        : [
            for (final l in _withLater(events, id, scope))
              event.copyWith(id: l, series: () => events[l]?.series),
          ];
    for (final e in saved) {
      events[e.id] = e;
    }
    emit();
    return Result.ok(saved.first.id);
  }

  @override
  Future<Result<void>> deleteMyEvent(
    String uid,
    String eventId, {
    SeriesScope scope = SeriesScope.one,
  }) async {
    lastScope = scope;
    final events = mine[uid] ?? {};
    _withLater(events, eventId, scope).forEach(events.remove);
    emit();
    return const Result.ok(null);
  }
}

class FakeThemeRepository extends ThemeRepository {
  ThemeMode _mode = ThemeMode.light;

  @override
  ThemeMode get themeMode => _mode;

  @override
  Future<Result<void>> setThemeMode(ThemeMode mode) async {
    _mode = mode;
    notifyListeners();
    return const Result.ok(null);
  }
}

class FakeChatRepository implements ChatRepository {
  OutboxRepository? _outbox;
  var _queuedIds = 0;

  /// The queued sends tried, by message id, in order.
  final queuedSends = <String>[];

  /// Stands in for the server on a queued send, as
  /// [FakeDirectMessageRepository.onQueuedSend].
  Future<Result<void>> Function(OutboxJob job)? onQueuedSend;

  /// Sends [queueMessage]'s messages through [outbox].
  set outbox(OutboxRepository outbox) {
    _outbox = outbox;
    outbox.register(
      OutboxKind.teamChat,
      OutboxHandler(
        send: (job, files, author) async {
          queuedSends.add(job.id);
          final result = await onQueuedSend?.call(job);
          if (result is Error) return result;
          final roomId = job.payload['roomId'] as String;
          if (messages[roomId]?.any((m) => m.id == job.id) ?? false) {
            return const Result.ok(null);
          }
          _queuedAs = job.id;
          return sendMessage(
            job.payload['teamId'] as String,
            roomId,
            author: author,
            text: job.preview,
            attachments: files,
            replyTo: MessageReply.fromMap(job.payload['replyTo']),
          );
        },
        sent: (job) async =>
            messages[job.payload['roomId']]?.any((m) => m.id == job.id) ??
            false,
      ),
    );
  }

  /// The id the next [sendMessage] takes, for a queued one.
  String? _queuedAs;

  @override
  Result<String> queueMessage(
    String teamId,
    String roomId, {
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  }) {
    if (hasBlockedWords(text)) {
      return const Result.error(BlockedWordsException());
    }
    final messageId = 'q${++_queuedIds}';
    final taken = _outbox!.post(
      kind: OutboxKind.teamChat,
      id: messageId,
      target: teamChatTarget(teamId, roomId),
      label: 'Team chat message',
      payload: {
        'teamId': teamId,
        'roomId': roomId,
        'text': text,
        'replyTo': replyTo?.toMap(),
      },
      files: attachments,
    );
    return switch (taken) {
      Ok() => Result.ok(messageId),
      Error(:final error) => Result.error(error),
    };
  }

  final rooms = <String, ChatRoom>{};
  final folders = <String, ChatFolder>{};
  final messages = <String, List<ChatMessage>>{};
  final files = <String, Uint8List>{};
  int generalEnsured = 0;
  int voiceEnsured = 0;

  /// Whether ensureVoiceRooms adds the default voice channels.
  bool seedVoice = true;
  Exception? sendError;
  final _changes = StreamController<void>.broadcast();

  void emit() => _changes.add(null);

  /// Subscribes to changes before the first value, so changes made by a
  /// listener reacting to that value aren't lost.
  Stream<T> _watch<T>(T Function() read) {
    late StreamController<T> controller;
    StreamSubscription<void>? sub;
    controller = StreamController<T>(
      onListen: () {
        sub = _changes.stream.listen((_) => controller.add(read()));
        controller.add(read());
      },
      onCancel: () => sub?.cancel(),
    );
    return controller.stream;
  }

  /// Room ('r:id') and folder ('f:id') → the team it was saved to. Ones
  /// put straight into [rooms] and [folders] belong to every team.
  final teamOf = <String, String>{};
  var _made = 0;

  bool _on(String key, String teamId) => (teamOf[key] ?? teamId) == teamId;

  @override
  Stream<List<ChatRoom>> watchRooms(Team team, String uid) => _watch(
    () => sortRooms(
      rooms.values.where(
        (r) =>
            _on('r:${r.id}', team.id) &&
            (team.has(uid, TeamPermission.manageChats) ||
                r.accessFor(team, uid).canRead),
      ),
    ),
  );

  /// [teamId]'s rooms, whoever may read them.
  List<ChatRoom> roomsOf(String teamId) => [
    for (final r in rooms.values)
      if (_on('r:${r.id}', teamId)) r,
  ];

  @override
  Stream<List<ChatFolder>> watchFolders(String teamId) => _watch(
    () => sortFolders(folders.values.where((f) => _on('f:${f.id}', teamId))),
  );

  @override
  Future<Result<String>> saveFolder(
    String teamId,
    ChatFolder folder,
    String uid, {
    String? id,
  }) async {
    id = folder.isNew ? (id ?? 'folder${folders.length + 1}') : folder.id;
    folders[id] = ChatFolder.fromMap(id, folder.toMap());
    teamOf['f:$id'] = teamId;
    emit();
    return Result.ok(id);
  }

  @override
  Future<Result<void>> deleteFolder(
    String teamId,
    String folderId,
    List<ChatRoom> rooms,
  ) async {
    folders.remove(folderId);
    for (final r in [...this.rooms.values]) {
      if (r.folderId == folderId) this.rooms[r.id] = r.withFolder(null);
    }
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> arrange(
    String teamId, {
    List<ChatFolder> folders = const [],
    List<ChatRoom> rooms = const [],
  }) async {
    for (final f in folders) {
      this.folders[f.id] = this.folders[f.id]!.copyWith(position: f.position);
    }
    for (final r in rooms) {
      this.rooms[r.id] = this.rooms[r.id]!
          .withFolder(r.folderId)
          .withPosition(r.position);
    }
    emit();
    return const Result.ok(null);
  }

  @override
  Stream<ChatRoom?> watchRoom(String teamId, String roomId) =>
      _watch(() => rooms[roomId]);

  /// uid → team id → room id → when they last read it.
  final reads = <String, Map<String, Map<String, DateTime>>>{};

  /// The clock markRead stamps with.
  DateTime Function() now = DateTime.now;

  /// (teamId, roomId) for each markRead call.
  final marked = <(String, String)>[];

  /// uid → their @mentions (watchMentions).
  final mentions = <String, List<ChatMention>>{};

  @override
  Stream<List<ChatMention>> watchMentions(String uid) =>
      _watch(() => List.of(mentions[uid] ?? const <ChatMention>[]));

  @override
  Stream<Map<String, Map<String, DateTime>>> watchReads(String uid) => _watch(
    () => {
      for (final e in (reads[uid] ?? const {}).entries) e.key: Map.of(e.value),
    },
  );

  @override
  Future<Result<void>> markRead(
    String teamId,
    String roomId,
    String uid,
  ) async {
    marked.add((teamId, roomId));
    _read(uid, teamId, roomId, now());
    emit();
    return const Result.ok(null);
  }

  void _read(String uid, String teamId, String roomId, DateTime at) =>
      ((reads[uid] ??= {})[teamId] ??= {})[roomId] = at;

  /// [roomId] with its lastAt set to [at], as a sender stamps it.
  void stampRoom(String roomId, DateTime at) {
    final r = rooms[roomId];
    if (r == null) return;
    rooms[roomId] = ChatRoom(
      id: r.id,
      name: r.name,
      kind: r.kind,
      readRoles: r.readRoles,
      writeRoles: r.writeRoles,
      readUsers: r.readUsers,
      writeUsers: r.writeUsers,
      folderId: r.folderId,
      position: r.position,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      lastAt: at,
    );
  }

  @override
  Future<Result<String>> saveRoom(
    String teamId,
    ChatRoom room,
    String uid, {
    String? id,
  }) async {
    id = room.isNew ? (id ?? 'room${rooms.length + 1}_${_made++}') : room.id;
    rooms[id] = ChatRoom.fromMap(id, {...room.toMap(), 'createdBy': uid});
    teamOf['r:$id'] = teamId;
    emit();
    return Result.ok(id);
  }

  @override
  Future<Result<void>> deleteRoom(String teamId, String roomId) async {
    rooms.remove(roomId);
    messages.remove(roomId);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> ensureGeneralRoom(String teamId, String uid) async {
    generalEnsured++;
    rooms.putIfAbsent(ChatRoom.generalId, ChatRoom.general);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> ensureVoiceRooms(String teamId, String uid) async {
    voiceEnsured++;
    if (!seedVoice) return const Result.ok(null);
    final defaults = ChatRoom.defaultVoiceRooms();
    if (folders.containsKey(ChatRoom.voiceFolderId) ||
        defaults.any((r) => rooms.containsKey(r.id))) {
      return const Result.ok(null);
    }
    folders[ChatRoom.voiceFolderId] = ChatRoom.defaultVoiceFolder();
    for (final r in defaults) {
      rooms[r.id] = r;
    }
    emit();
    return const Result.ok(null);
  }

  @override
  Stream<List<ChatMessage>> watchMessages(
    String teamId,
    String roomId, {
    required int limit,
  }) => _watch(() {
    final all = messages[roomId] ?? const <ChatMessage>[];
    return all.skip(all.length > limit ? all.length - limit : 0).toList();
  });

  @override
  Future<Result<List<ChatMessage>>> fetchOlderMessages(
    String teamId,
    String roomId, {
    required ChatMessage before,
    required int limit,
  }) async => Result.ok(
    olderThan(messages[roomId] ?? const <ChatMessage>[], before, limit),
  );

  @override
  Future<Result<void>> sendMessage(
    String teamId,
    String roomId, {
    required AppUser author,
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  }) async {
    if (sendError case final e?) return Result.error(e);
    final list = messages.putIfAbsent(roomId, () => []);
    final id = _queuedAs ?? 'm${list.length + 1}';
    _queuedAs = null;
    list.add(
      ChatMessage(
        id: id,
        authorId: author.uid,
        authorName: author.label,
        text: text.trim(),
        createdAt: DateTime(2026, 10, 30, 12, list.length),
        replyTo: replyTo,
        attachments: [
          for (final (i, a) in attachments.indexed)
            ChatAttachment(
              path: '$roomId/$id/$i',
              name: a.name,
              contentType: a.contentType,
              size: a.size,
            ),
        ],
      ),
    );
    for (final (i, a) in attachments.indexed) {
      files['$roomId/$id/$i'] = a.bytes;
    }
    final at = list.last.createdAt!;
    stampRoom(roomId, at);
    _read(author.uid, teamId, roomId, at);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setReaction(
    String teamId,
    String roomId,
    String messageId,
    String uid,
    String? emoji,
  ) async {
    final list = messages[roomId];
    final i = list?.indexWhere((m) => m.id == messageId) ?? -1;
    if (i < 0) return Result.error(Exception('No such message'));
    list![i] = list[i].withReaction(uid, emoji);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> deleteMessage(
    String teamId,
    String roomId,
    ChatMessage message,
  ) async {
    messages[roomId]?.removeWhere((m) => m.id == message.id);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<Uint8List>> downloadAttachment(ChatAttachment a) async {
    final f = files[a.path];
    return f == null ? Result.error(Exception('missing')) : Result.ok(f);
  }

  @override
  Future<Result<String>> attachmentUrl(ChatAttachment a) async =>
      Result.ok('https://files.test/${a.path}');

  // Pins and event cards (redesign F2, F3), as the API keeps them.

  /// Whether this build "has the API"; pins and event shares need it.
  bool hasApi = true;

  @override
  bool get canUseChatExtras => hasApi;

  /// Room id → pinned message ids, newest first.
  final pinned = <String, List<String>>{};

  /// (roomId, eventId) for each shareEvent call.
  final shared = <(String, String)>[];

  @override
  Stream<List<ChatMessage>> watchPins(String teamId, String roomId) => _watch(
    () => [
      for (final id in pinned[roomId] ?? const <String>[])
        ?messages[roomId]?.where((m) => m.id == id).firstOrNull,
    ],
  );

  @override
  Future<Result<void>> pinMessage(
    String teamId,
    String roomId,
    String messageId, {
    String? unpin,
  }) async {
    final pins = (pinned[roomId] ?? const <String>[])
        .where((id) => id != messageId && id != unpin)
        .toList();
    if (pins.length >= chatPinsMax) {
      return Result.error(
        const ApiException('failed_precondition', 'Unpin one first.'),
      );
    }
    pinned[roomId] = [messageId, ...pins];
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> unpinMessage(
    String teamId,
    String roomId,
    String messageId,
  ) async {
    pinned[roomId]?.remove(messageId);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> shareEvent(
    String teamId,
    String roomId,
    String eventId, {
    String? id,
  }) async {
    if (id != null && (messages[roomId] ?? const []).any((m) => m.id == id)) {
      return const Result.ok(null);
    }
    shared.add((roomId, eventId));
    (messages[roomId] ??= []).add(
      ChatMessage(
        id: id ?? 'share${shared.length}',
        authorId: 'u1',
        authorName: 'Test User',
        createdAt: DateTime(2026, 11, 1),
        event: ChatEventRef(id: eventId, title: eventId),
      ),
    );
    emit();
    return const Result.ok(null);
  }

  // Polls (redesign F33), as the API keeps them.

  /// (roomId, poll) for each createPoll call.
  final polls = <(String, NewChatPoll)>[];

  /// (messageId, options) for each votePoll call.
  final votes = <(String, List<int>)>[];

  /// The uid votePoll and closePoll act as.
  String pollUid = 'u1';

  ChatMessage? _find(String roomId, String id) =>
      messages[roomId]?.where((m) => m.id == id).firstOrNull;

  void _replace(String roomId, ChatMessage m, ChatPoll poll) {
    final list = messages[roomId]!;
    list[list.indexOf(m)] = ChatMessage(
      id: m.id,
      authorId: m.authorId,
      authorName: m.authorName,
      text: m.text,
      createdAt: m.createdAt,
      reactions: m.reactions,
      poll: poll,
    );
    emit();
  }

  @override
  Future<Result<void>> createPoll(
    String teamId,
    String roomId,
    NewChatPoll poll, {
    String? id,
  }) async {
    if (id != null && (messages[roomId] ?? const []).any((m) => m.id == id)) {
      return const Result.ok(null);
    }
    polls.add((roomId, poll));
    (messages[roomId] ??= []).add(
      ChatMessage(
        id: id ?? 'poll${polls.length}',
        authorId: pollUid,
        authorName: 'Test User',
        createdAt: DateTime(2026, 11, 1),
        poll: ChatPoll(
          question: poll.question,
          options: poll.options,
          multiple: poll.multiple,
          closesAt: poll.closesAt,
        ),
      ),
    );
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> votePoll(
    String teamId,
    String roomId,
    String messageId,
    List<int> options,
  ) async {
    votes.add((messageId, options));
    final m = _find(roomId, messageId);
    final p = m?.poll;
    if (m == null || p == null) {
      return Result.error(const ApiException('not_found', 'Poll deleted.'));
    }
    _replace(
      roomId,
      m,
      ChatPoll(
        question: p.question,
        options: p.options,
        multiple: p.multiple,
        closesAt: p.closesAt,
        closedAt: p.closedAt,
        closedBy: p.closedBy,
        votes: {
          for (final e in p.votes.entries)
            if (e.key != pollUid) e.key: e.value,
          if (options.isNotEmpty) pollUid: options,
        },
      ),
    );
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> closePoll(
    String teamId,
    String roomId,
    String messageId,
  ) async {
    final m = _find(roomId, messageId);
    final p = m?.poll;
    if (m == null || p == null) return const Result.ok(null);
    _replace(
      roomId,
      m,
      ChatPoll(
        question: p.question,
        options: p.options,
        multiple: p.multiple,
        closesAt: p.closesAt,
        closedAt: DateTime(2026, 11, 2),
        closedBy: pollUid,
        votes: p.votes,
      ),
    );
    return const Result.ok(null);
  }

  @override
  Stream<ChatMessage?> watchMessage(
    String teamId,
    String roomId,
    String messageId,
  ) => _watch(() => _find(roomId, messageId));
}

class FakeFilePickerService implements FilePickerService {
  /// Returned by the next [pick].
  List<PickedFile> next = const [];
  final saved = <String>[];

  @override
  ImageCompressor compressor = const ImageCompressor();

  static PickedFile file(String name, int size) =>
      PickedFile(name: name, size: size, read: () async => Uint8List(size));

  @override
  Future<List<PickedFile>> pick({bool imagesOnly = false}) async => next;

  /// Returned by the next [pickVideo].
  PickedFile? nextVideo;

  @override
  Future<PickedFile?> pickVideo(List<String> extensions) async => nextVideo;

  @override
  bool canUseCamera = false;

  /// Whether video upload is open (meta/flags.videoUploads); open by default
  /// here so the video flows can be tested, closed in the #13 tests.
  @override
  bool videoUploads = true;

  /// Returned by the next [takePhoto] / [recordVideo].
  PickedFile? nextPhoto;
  PickedFile? nextRecording;

  @override
  Future<PickedFile?> takePhoto() async => nextPhoto;

  @override
  Future<PickedFile?> recordVideo() async => nextRecording;

  @override
  Future<bool> save(String fileName, Uint8List bytes, String mimeType) async {
    saved.add(fileName);
    return true;
  }
}

class FakeDirectMessageRepository implements DirectMessageRepository {
  final profiles = <UserProfile>[];
  final conversations = <String, Conversation>{};
  final messages = <String, List<ChatMessage>>{};
  final reads = <String>[];
  final _changes = StreamController<void>.broadcast();

  void emit() => _changes.add(null);

  Stream<T> _watch<T>(T Function() read) {
    late StreamController<T> controller;
    StreamSubscription<void>? sub;
    controller = StreamController<T>(
      onListen: () {
        sub = _changes.stream.listen((_) => controller.add(read()));
        controller.add(read());
      },
      onCancel: () => sub?.cancel(),
    );
    return controller.stream;
  }

  @override
  Future<Result<List<UserProfile>>> searchPeople(
    String query, {
    required String excludeUid,
  }) async => Result.ok([
    for (final p in profiles)
      if (p.uid != excludeUid && p.matches(query)) p,
  ]);

  @override
  Stream<List<Conversation>> watchConversations(String uid) => _watch(
    () => conversations.values
        .where((c) => c.participants.contains(uid) && c.listed)
        .map((c) => c.withMine(_private(c.id)))
        .toList(),
  );

  @override
  Stream<Conversation?> watchConversation(String id, {required String uid}) =>
      _watch(() => conversations[id]?.withMine(_private(id)));

  /// Archive and delete times by conversation id (one user's view).
  final archivedAt = <String, DateTime>{};
  final clearedAt = <String, DateTime>{};

  ConversationPrivate _private(String id) => ConversationPrivate(
    readAt: privateReads[id],
    archivedAt: archivedAt[id],
    clearedAt: clearedAt[id],
  );

  /// Message settings by uid; everyone unless set.
  final policies = <String, MessagePolicy>{};

  /// (follower, followed) pairs, for who may message whom.
  final follows = <(String, String)>{};

  /// A clock for archive and delete times.
  DateTime clock = DateTime(2026, 11, 1);

  var _groups = 0;

  /// As firestore.rules: [member] follows [me] and takes messages.
  bool _canAdd(String me, String member) =>
      follows.contains((member, me)) &&
      (policies[member] ?? MessagePolicy.everyone) != MessagePolicy.nobody;

  List<String> _addEach(String id, AppUser me, List<UserProfile> members) {
    final notAdded = <String>[];
    for (final m in members) {
      final c = conversations[id]!;
      if (c.participants.contains(m.uid)) continue;
      if (c.participants.length >= Conversation.maxGroupSize ||
          !_canAdd(me.uid, m.uid)) {
        notAdded.add(m.name);
        continue;
      }
      conversations[id] = c.copyWith(
        participants: [...c.participants, m.uid],
        names: {...c.names, m.uid: m.name},
      );
    }
    emit();
    return notAdded;
  }

  @override
  Future<Result<GroupAdded>> createGroup(
    AppUser me,
    String name,
    List<UserProfile> members,
  ) async {
    final id = 'g-group${++_groups}';
    conversations[id] = Conversation(
      id: id,
      participants: [me.uid],
      isGroup: true,
      name: name.trim(),
      createdBy: me.uid,
      names: {me.uid: me.label},
    );
    return Result.ok((id: id, notAdded: _addEach(id, me, members)));
  }

  @override
  Future<Result<GroupAdded>> addToGroup(
    String id,
    AppUser me,
    List<UserProfile> members,
  ) async => Result.ok((id: id, notAdded: _addEach(id, me, members)));

  @override
  Future<Result<void>> removeFromGroup(String id, String uid) async {
    final c = conversations[id]!;
    conversations[id] = c.copyWith(
      participants: [
        for (final p in c.participants)
          if (p != uid) p,
      ],
    );
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> renameGroup(String id, String name) async {
    conversations[id] = conversations[id]!.copyWith(name: name.trim());
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setArchived(
    String id,
    String uid, {
    required bool archived,
  }) async {
    if (archived) {
      archivedAt[id] = clock;
    } else {
      archivedAt.remove(id);
    }
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> clearConversation(String id, String uid) async {
    clearedAt[id] = clock;
    archivedAt.remove(id);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> answerRequest(
    String id,
    String uid, {
    required bool accept,
  }) async {
    final c = conversations[id]!;
    if (!c.isRequestFor(uid)) {
      return Result.error(Exception('Not a request to you'));
    }
    conversations[id] = c.copyWith(
      status: accept
          ? ConversationStatus.accepted
          : ConversationStatus.declined,
    );
    if (!accept) clearedAt[id] = clock;
    emit();
    return const Result.ok(null);
  }

  @override
  Stream<MessagePolicy> watchMessagePolicy(String uid) =>
      _watch(() => policies[uid] ?? MessagePolicy.everyone);

  @override
  Future<Result<void>> setMessagePolicy(
    String uid,
    MessagePolicy policy,
  ) async {
    policies[uid] = policy;
    emit();
    return const Result.ok(null);
  }

  /// Read receipts setting by uid; on unless set.
  final readReceipts = <String, bool>{};

  /// Private read times by conversation id.
  final privateReads = <String, DateTime>{};

  @override
  Stream<bool> watchReadReceipts(String uid) =>
      _watch(() => readReceipts[uid] ?? true);

  @override
  Future<Result<void>> setReadReceipts(String uid, {required bool on}) async {
    readReceipts[uid] = on;
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<String>> openConversation(AppUser me, UserProfile other) async {
    final id = Conversation.idFor(me.uid, other.uid);
    if (!conversations.containsKey(id)) {
      // As firestore.rules decides.
      final policy = policies[other.uid] ?? MessagePolicy.everyone;
      final theyFollowMe = follows.contains((other.uid, me.uid));
      final iFollowThem = follows.contains((me.uid, other.uid));
      final ConversationStatus status;
      if (policy == MessagePolicy.nobody) {
        return Result.error(MessagingNotAllowedException(other.name));
      } else if (theyFollowMe) {
        status = ConversationStatus.accepted;
      } else if (policy == MessagePolicy.everyone ||
          (policy == MessagePolicy.followers && iFollowThem)) {
        status = ConversationStatus.request;
      } else {
        return Result.error(MessagingNotAllowedException(other.name));
      }
      conversations[id] = Conversation(
        id: id,
        participants: id.split('_'),
        names: {me.uid: me.label, other.uid: other.name},
        status: status,
        requestedOf: status == ConversationStatus.request ? other.uid : null,
      );
    }
    emit();
    return Result.ok(id);
  }

  @override
  Stream<List<ChatMessage>> watchMessages(String id, {required int limit}) =>
      _watch(() => List.of(messages[id] ?? const <ChatMessage>[]));

  @override
  Future<Result<List<ChatMessage>>> fetchOlderMessages(
    String id, {
    required ChatMessage before,
    required int limit,
  }) async => Result.ok(
    olderThan(messages[id] ?? const <ChatMessage>[], before, limit),
  );

  OutboxRepository? _outbox;
  var _queuedIds = 0;

  /// The queued sends tried, by message id, in order.
  final queuedSends = <String>[];

  /// Stands in for the server on a queued send; an Error refuses or fails
  /// it, and a future that isn't done yet holds it in flight.
  Future<Result<void>> Function(OutboxJob job)? onQueuedSend;

  /// Off: a send is accepted but its message doesn't arrive yet.
  bool echoSends = true;

  /// Sends [queueMessage]'s messages through [outbox].
  set outbox(OutboxRepository outbox) {
    _outbox = outbox;
    outbox.register(
      OutboxKind.directMessage,
      OutboxHandler(
        send: (job, files, author) async {
          queuedSends.add(job.id);
          final result = await onQueuedSend?.call(job);
          if (result is Error) return result;
          // As the server's 409: one message per id.
          if (!echoSends ||
              (messages[job.target]?.any((m) => m.id == job.id) ?? false)) {
            return const Result.ok(null);
          }
          _append(
            job.target,
            job.id,
            author: author,
            text: job.preview,
            attachments: files,
            replyTo: MessageReply.fromMap(job.payload['replyTo']),
          );
          return const Result.ok(null);
        },
        sent: (job) async =>
            messages[job.target]?.any((m) => m.id == job.id) ?? false,
      ),
    );
  }

  @override
  Result<String> queueMessage(
    String id, {
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  }) {
    if (hasBlockedWords(text)) {
      return const Result.error(BlockedWordsException());
    }
    final messageId = 'q${++_queuedIds}';
    final taken = _outbox!.post(
      kind: OutboxKind.directMessage,
      id: messageId,
      target: id,
      label: 'Message',
      payload: {'text': text, 'replyTo': replyTo?.toMap()},
      files: attachments,
    );
    return switch (taken) {
      Ok() => Result.ok(messageId),
      Error(:final error) => Result.error(error),
    };
  }

  @override
  Future<Result<void>> sendMessage(
    String id, {
    required AppUser author,
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  }) async {
    final count = messages[id]?.length ?? 0;
    _append(
      id,
      'm${count + 1}',
      author: author,
      text: text,
      attachments: attachments,
      replyTo: replyTo,
    );
    return const Result.ok(null);
  }

  void _append(
    String id,
    String messageId, {
    required AppUser author,
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  }) {
    final list = messages.putIfAbsent(id, () => []);
    final at = DateTime(2026, 10, 30, 12, list.length);
    list.add(
      ChatMessage(
        id: messageId,
        authorId: author.uid,
        authorName: author.label,
        text: text.trim(),
        attachments: [
          for (final (i, a) in attachments.indexed)
            ChatAttachment(
              path: 'conversations/$id/${author.uid}/$messageId/$i-${a.name}',
              name: a.name,
              contentType: a.contentType,
              size: a.size,
            ),
        ],
        createdAt: at,
        replyTo: replyTo,
      ),
    );
    final c = conversations[id]!;
    conversations[id] = c.copyWith(
      lastMessage: messagePreview(text, attachments.length),
      lastMessageAt: at,
      lastSenderId: author.uid,
      readAt: {...c.readAt, author.uid: at},
    );
    emit();
  }

  @override
  Future<Result<void>> setReaction(
    String id,
    String messageId,
    String uid,
    String? emoji,
  ) async {
    final list = messages[id];
    final i = list?.indexWhere((m) => m.id == messageId) ?? -1;
    if (i < 0) return Result.error(Exception('No such message'));
    list![i] = list[i].withReaction(uid, emoji);
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> deleteMessage(String id, ChatMessage message) async {
    messages[id]?.removeWhere((m) => m.id == message.id);
    emit();
    return const Result.ok(null);
  }

  /// The conversations each user turned read receipts off for.
  final receiptsOff = <String, Set<String>>{};

  /// What [setConversationReadReceipts] does; an Error is a failed save,
  /// and a future that isn't done holds it.
  Future<Result<void>> Function()? onSetReceipts;

  @override
  Stream<Set<String>> watchReceiptsOff(String uid) =>
      _watch(() => Set.of(receiptsOff[uid] ?? const <String>{}));

  /// The signed-in user in tests.
  var me = testUser.uid;

  @override
  Future<Result<void>> setConversationReadReceipts(
    String id, {
    required bool on,
  }) async {
    final result = await onSetReceipts?.call();
    if (result is Error) return result;
    final off = receiptsOff[me] ??= {};
    on ? off.remove(id) : off.add(id);
    emit();
    return const Result.ok(null);
  }

  /// Every [markReceived], in order.
  final received = <String>[];
  Future<Result<void>> Function()? onReceived;

  @override
  Future<Result<void>> markReceived(String id) async {
    received.add(id);
    return await onReceived?.call() ?? const Result.ok(null);
  }

  /// As the server: it shares the read by the reader's settings, always in
  /// a group, never for a waiting request. [shareReceipt] overrides it,
  /// for standing in for the other person.
  @override
  Future<Result<void>> markRead(
    String id,
    String uid, {
    DateTime? upTo,
    bool? shareReceipt,
  }) async {
    reads.add(id);
    privateReads[id] = DateTime(2100);
    final conversation = conversations[id]!;
    final share =
        shareReceipt ??
        (!conversation.isRequestFor(uid) &&
            (conversation.isGroup ||
                ((readReceipts[uid] ?? true) &&
                    !(receiptsOff[uid]?.contains(id) ?? false))));
    if (!share) {
      emit();
      return const Result.ok(null);
    }
    final c = conversations[id]!;
    conversations[id] = c.copyWith(readAt: {...c.readAt, uid: DateTime(2100)});
    emit();
    return const Result.ok(null);
  }

  /// conversation id → uid → when they typed.
  final typing = <String, Map<String, DateTime?>>{};
  final _typingChanges = StreamController<void>.broadcast();
  final typingSent = <(String, bool)>[];

  void typed(String id, String uid, DateTime? at) {
    (typing[id] ??= {})[uid] = at;
    _typingChanges.add(null);
  }

  void stoppedTyping(String id, String uid) {
    typing[id]?.remove(uid);
    _typingChanges.add(null);
  }

  @override
  Stream<Map<String, DateTime?>> watchTyping(String id) async* {
    yield Map.of(typing[id] ?? const {});
    yield* _typingChanges.stream.map((_) => Map.of(typing[id] ?? const {}));
  }

  @override
  Future<void> setTyping(String id, String uid, {required bool typing}) async {
    typingSent.add((uid, typing));
  }

  @override
  Future<Result<Uint8List>> downloadAttachment(ChatAttachment a) async =>
      Result.error(Exception('missing'));

  @override
  Future<Result<String>> attachmentUrl(ChatAttachment a) async =>
      Result.ok('https://files.test/${a.path}');
}

class FakeNotificationRepository implements NotificationRepository {
  FakeNotificationRepository({
    this.prefs = const NotificationPreferences(),
    List<AppNotification> feed = const [],
    this.status = PushStatus.notDetermined,
    this.pushSupported = true,
    this.offerPush = false,
  }) : feed = [...feed];

  /// What [shouldOfferPush] answers; off so most tests see no offer.
  bool offerPush;
  var pushOfferDismissed = false;

  @override
  Future<bool> shouldOfferPush() async => offerPush && !pushOfferDismissed;

  @override
  Future<void> dismissPushOffer() async => pushOfferDismissed = true;

  NotificationPreferences prefs;
  final List<AppNotification> feed;
  PushStatus status;
  @override
  final bool pushSupported;
  final synced = <String>[];
  final unregistered = <String>[];
  final opened = StreamController<String>.broadcast();
  final _changes = StreamController<void>.broadcast();

  void emit() => _changes.add(null);

  Stream<T> _watch<T>(T Function() read) {
    late StreamController<T> controller;
    StreamSubscription<void>? sub;
    controller = StreamController<T>(
      onListen: () {
        sub = _changes.stream.listen((_) => controller.add(read()));
        controller.add(read());
      },
      onCancel: () => sub?.cancel(),
    );
    return controller.stream;
  }

  Future<Result<void>> _update(NotificationPreferences next) async {
    prefs = next;
    emit();
    return const Result.ok(null);
  }

  @override
  Stream<NotificationPreferences> watchPreferences(String uid) =>
      _watch(() => prefs);

  @override
  Future<Result<void>> setCategory(
    String uid,
    NotificationCategory category, {
    required bool on,
  }) => _update(
    NotificationPreferences(
      categories: {...prefs.categories, category: on},
      teams: prefs.teams,
      mutedRooms: prefs.mutedRooms,
    ),
  );

  @override
  Future<Result<void>> setTeamCategory(
    String uid,
    String teamId,
    NotificationCategory category, {
    required bool on,
  }) => _update(
    NotificationPreferences(
      categories: prefs.categories,
      teams: {
        ...prefs.teams,
        teamId: {...?prefs.teams[teamId], category: on},
      },
      mutedRooms: prefs.mutedRooms,
    ),
  );

  @override
  Future<Result<void>> resetTeam(String uid, String teamId) => _update(
    NotificationPreferences(
      categories: prefs.categories,
      teams: {...prefs.teams}..remove(teamId),
      mutedRooms: prefs.mutedRooms,
    ),
  );

  @override
  Future<Result<void>> setRoomMuted(
    String uid,
    String teamId,
    String roomId, {
    required bool muted,
  }) {
    final key = NotificationPreferences.roomKey(teamId, roomId);
    return _update(
      NotificationPreferences(
        categories: prefs.categories,
        teams: prefs.teams,
        mutedRooms: muted
            ? {...prefs.mutedRooms, key}
            : ({...prefs.mutedRooms}..remove(key)),
      ),
    );
  }

  @override
  Stream<List<AppNotification>> watchFeed(String uid) =>
      _watch(() => List.of(feed));

  final seen = <String>[];

  @override
  Future<void> markSeen(String uid, String collapseId) async {
    seen.add(collapseId);
    await markRead(uid, [
      for (final n in feed)
        if (n.id == collapseId) n.id,
    ]);
  }

  final clearedRoutes = <String>[];

  @override
  Future<void> clearRoute(String uid, String route) async {
    clearedRoutes.add(route);
    await markRead(uid, [
      for (final n in feed)
        if (n.route == route) n.id,
    ]);
  }

  @override
  Future<Result<void>> setConversationMuted(
    String uid,
    String conversationId, {
    required bool muted,
  }) async {
    final key = NotificationPreferences.conversationKey(conversationId);
    prefs = NotificationPreferences(
      categories: prefs.categories,
      teams: prefs.teams,
      mutedRooms: {
        for (final r in prefs.mutedRooms)
          if (r != key) r,
        if (muted) key,
      },
    );
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> markRead(String uid, Iterable<String> ids) async {
    final set = ids.toSet();
    for (var i = 0; i < feed.length; i++) {
      final n = feed[i];
      if (!set.contains(n.id)) continue;
      feed[i] = AppNotification(
        id: n.id,
        category: n.category,
        title: n.title,
        body: n.body,
        route: n.route,
        teamId: n.teamId,
        createdAt: n.createdAt,
        read: true,
        count: n.count,
        followBack: n.followBack,
      );
    }
    emit();
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> delete(String uid, Iterable<String> ids) async {
    final set = ids.toSet();
    feed.removeWhere((n) => set.contains(n.id));
    emit();
    return const Result.ok(null);
  }

  @override
  Future<PushStatus> pushStatus() async => status;

  @override
  Future<Result<PushStatus>> enablePush(String uid) async {
    if (status == PushStatus.notDetermined) status = PushStatus.enabled;
    return Result.ok(status);
  }

  /// What [registerDevice] fails with, if anything.
  Exception? registerError;
  final registered = <String>[];

  @override
  Future<Result<void>> registerDevice(String uid) async {
    if (registerError case final e?) return Result.error(e);
    registered.add(uid);
    return const Result.ok(null);
  }

  @override
  Future<void> syncDevice(String uid) async => synced.add(uid);

  @override
  Future<void> unregisterDevice(String uid) async => unregistered.add(uid);

  /// Times [finishUnregister] was asked for.
  int finished = 0;

  @override
  Future<void> finishUnregister() async => finished++;

  @override
  Stream<String> get openedRoutes => opened.stream;
}

class FakeTeamPostRepository implements TeamPostRepository {
  @override
  final FakeReactionBackend reactions = FakeReactionBackend();

  /// teamId → posts.
  final posts = <String, List<TeamPost>>{};
  final _changes = StreamController<void>.broadcast();

  /// Makes [watchTournamentPosts] fail (the host's news can't load).
  bool failTournamentPosts = false;

  /// Whether each watch asked for public posts only, in order.
  final watches = <bool>[];

  List<TeamPost> _of(String teamId, bool publicOnly) => [
    for (final p in posts[teamId] ?? const <TeamPost>[])
      if (!publicOnly || p.isPublic) p,
  ]..sort(TeamPost.newestFirst);

  @override
  Stream<List<TeamPost>> watchPosts(
    String teamId, {
    bool publicOnly = false,
    int? limit,
  }) async* {
    watches.add(publicOnly);
    List<TeamPost> page() {
      final all = _of(teamId, publicOnly);
      return limit == null ? all : all.take(limit).toList();
    }

    yield page();
    yield* _changes.stream.map((_) => page());
  }

  /// Post ids [watchPostById] fails for (the rules say no).
  final unreadable = <String>{};

  /// Tells watchers that [posts] changed (after editing it directly).
  void changed() => _changes.add(null);

  @override
  Stream<TeamPost?> watchPostById(String teamId, String postId) async* {
    TeamPost? now() {
      if (unreadable.contains('$teamId/$postId')) return null;
      for (final p in posts[teamId] ?? const <TeamPost>[]) {
        if (p.id == postId) return p;
      }
      return null;
    }

    yield now();
    yield* _changes.stream.map((_) => now());
  }

  @override
  Future<Result<List<TeamPost>>> fetchPostsBefore(
    String teamId, {
    bool publicOnly = false,
    required DateTime before,
    int limit = 20,
  }) async => Result.ok(
    _of(teamId, publicOnly)
        .where((p) => p.createdAt != null && p.createdAt!.isBefore(before))
        .take(limit)
        .toList(),
  );

  @override
  Stream<List<TeamPost>> watchTournamentPosts(
    String groupId,
    String tournamentKey,
  ) async* {
    if (failTournamentPosts) throw Exception('posts unavailable');
    List<TeamPost> of() => [
      for (final p in _of(groupId, true))
        if (p.tournamentKey == tournamentKey) p,
    ];
    yield of();
    yield* _changes.stream.map((_) => of());
  }

  /// Photos uploaded by [savePost], by name.
  final uploaded = <String>[];

  @override
  Future<Result<void>> savePost(
    String teamId,
    PostDraft draft,
    AppUser author,
  ) async {
    final post = draft.post;
    final list = posts.putIfAbsent(teamId, () => []);
    final images = [
      ...post.images,
      for (final a in draft.newImages)
        ChatAttachment(
          path: 'teams/$teamId/posts/${a.name}',
          name: a.name,
          contentType: a.contentType,
          size: a.size,
        ),
    ];
    uploaded.addAll(draft.newImages.map((a) => a.name));
    if (post.isNew) {
      list.add(
        TeamPost(
          id: 'p${list.length + 1}',
          title: post.title,
          body: post.body,
          location: post.location,
          links: post.links,
          images: images,
          isPublic: post.isPublic,
          tournamentKey: post.tournamentKey,
          authorId: author.uid,
          authorName: author.label,
          createdAt: DateTime.now(),
        ),
      );
    } else {
      final i = list.indexWhere((p) => p.id == post.id);
      if (i < 0) return Result.error(Exception('No post'));
      list[i] = post.copyWith(images: images);
    }
    _changes.add(null);
    return const Result.ok(null);
  }

  @override
  Future<Result<Uint8List>> downloadImage(ChatAttachment image) async =>
      Result.ok(Uint8List.fromList(_png));

  @override
  Future<Result<void>> deletePost(String teamId, String postId) async {
    posts[teamId]?.removeWhere((p) => p.id == postId);
    comments.remove('$teamId/$postId');
    _changes.add(null);
    return const Result.ok(null);
  }

  // Pins and comments (redesign F24), held as the API holds them.

  @override
  bool canUseFeedExtras = true;

  /// Pin calls, as "pin p1", "pin p4 unpin p2" or "unpin p1".
  final pinCalls = <String>[];

  /// "teamId/postId" → comments, oldest first.
  final comments = <String, List<TeamPostComment>>{};

  /// The signed-in user comments as this uid.
  String commenter = 'u1';

  TeamPost _withPin(TeamPost p, DateTime? at) => TeamPost(
    id: p.id,
    title: p.title,
    body: p.body,
    location: p.location,
    links: p.links,
    images: p.images,
    isPublic: p.isPublic,
    tournamentKey: p.tournamentKey,
    authorId: p.authorId,
    authorName: p.authorName,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    pinnedAt: at,
    commentCount: p.commentCount,
  );

  void _setPin(String teamId, String postId, DateTime? at) {
    final list = posts[teamId] ?? [];
    final i = list.indexWhere((p) => p.id == postId);
    if (i >= 0) list[i] = _withPin(list[i], at);
  }

  @override
  Stream<List<TeamPost>> watchPinnedPosts(
    String teamId, {
    bool publicOnly = false,
  }) async* {
    List<TeamPost> pinned() =>
        _of(teamId, publicOnly).where((p) => p.isPinned).toList()
          ..sort((a, b) => b.pinnedAt!.compareTo(a.pinnedAt!));
    yield pinned().take(TeamPost.pinsMax).toList();
    yield* _changes.stream.map((_) => pinned().take(TeamPost.pinsMax).toList());
  }

  @override
  Future<Result<void>> pinPost(
    String teamId,
    String postId, {
    String? unpin,
  }) async {
    pinCalls.add(['pin $postId', if (unpin != null) 'unpin $unpin'].join(' '));
    if (unpin != null) _setPin(teamId, unpin, null);
    final pinned = _of(
      teamId,
      false,
    ).where((p) => p.isPinned && p.id != postId);
    if (pinned.length >= TeamPost.pinsMax) {
      return Result.error(
        const ApiException('failed_precondition', 'Unpin one first.'),
      );
    }
    _setPin(teamId, postId, DateTime.now());
    _changes.add(null);
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> unpinPost(String teamId, String postId) async {
    pinCalls.add('unpin $postId');
    _setPin(teamId, postId, null);
    _changes.add(null);
    return const Result.ok(null);
  }

  @override
  Stream<List<TeamPostComment>> watchComments(
    String teamId,
    String postId,
  ) async* {
    List<TeamPostComment> of() => [...?comments['$teamId/$postId']];
    yield of();
    yield* _changes.stream.map((_) => of());
  }

  @override
  Future<Result<void>> addComment(
    String teamId,
    String postId,
    String body, {
    String? id,
  }) async {
    final list = comments.putIfAbsent('$teamId/$postId', () => []);
    if (id != null && list.any((c) => c.id == id)) {
      return const Result.ok(null);
    }
    list.add(
      TeamPostComment(
        id: id ?? 'c${list.length + 1}',
        authorId: commenter,
        authorName: 'Me',
        body: body.trim(),
        createdAt: DateTime.now(),
      ),
    );
    _changes.add(null);
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> deleteComment(
    String teamId,
    String postId,
    String commentId,
  ) async {
    comments['$teamId/$postId']?.removeWhere((c) => c.id == commentId);
    _changes.add(null);
    return const Result.ok(null);
  }
}

/// A 1×1 PNG, for image widgets in tests.
const _png = <int>[
  0x89,
  0x50,
  0x4E,
  0x47,
  0x0D,
  0x0A,
  0x1A,
  0x0A,
  0x00,
  0x00,
  0x00,
  0x0D,
  0x49,
  0x48,
  0x44,
  0x52,
  0x00,
  0x00,
  0x00,
  0x01,
  0x00,
  0x00,
  0x00,
  0x01,
  0x08,
  0x06,
  0x00,
  0x00,
  0x00,
  0x1F,
  0x15,
  0xC4,
  0x89,
  0x00,
  0x00,
  0x00,
  0x0D,
  0x49,
  0x44,
  0x41,
  0x54,
  0x78,
  0x9C,
  0x63,
  0x00,
  0x01,
  0x00,
  0x00,
  0x05,
  0x00,
  0x01,
  0x0D,
  0x0A,
  0x2D,
  0xB4,
  0x00,
  0x00,
  0x00,
  0x00,
  0x49,
  0x45,
  0x4E,
  0x44,
  0xAE,
  0x42,
  0x60,
  0x82,
];

/// Profiles kept in memory. Records what was published.
class FakeProfileRepository implements ProfileRepository {
  final profiles = <String, PlayerProfile>{};
  final published = <ProfileSummary>[];
  final _changes = StreamController<String>.broadcast();

  @override
  Stream<PlayerProfile?> watchProfile(String uid) async* {
    yield _asSeen(uid);
    yield* _changes.stream.where((id) => id == uid).map((_) => _asSeen(uid));
  }

  void put(PlayerProfile p) {
    profiles[p.uid] = p;
    _changes.add(p.uid);
  }

  /// Who's looking, and whose private profiles they may see (accepted
  /// follows); others come back locked, like the rules make them.
  String? viewer;
  final allowed = <String>{};

  /// Header photos set with [setHeader], kept apart so the other fake
  /// writes don't drop them.
  final headers = <String, String>{};

  /// The cover (photo and design) a profile holds once [setHeader] or
  /// [setCoverPreset] changed it; they follow the server's rules: a design
  /// clears the photo, a photo clears the design, removing the photo keeps
  /// the design, and clearing the design keeps the photo.
  final _covers = <String, ({String? header, String? design})>{};

  /// The cover designs picked, in order (uid, id or null), and an error for
  /// the next [setCoverPreset].
  final coverPicks = <(String, String?)>[];
  Exception? nextCoverError;

  /// Holds [setCoverPreset] until completed, to see the in-flight state.
  Completer<void>? coverGate;

  /// The cover [uid] holds now.
  ({String? header, String? design}) coverOf(String uid) =>
      _covers[uid] ??
      (
        header: headers[uid] ?? profiles[uid]?.headerUrl,
        design: profiles[uid]?.coverPreset,
      );

  final uploads = <(ProfileImage, String)>[];
  final deleted = <String>[];

  /// How many times [saveDetails] was called, and an error for the next.
  var detailsSaves = 0;
  Exception? nextSaveError;

  @override
  Future<Result<String>> uploadImage(
    AppUser user,
    ProfileImage kind,
    NewAttachment image,
  ) async {
    uploads.add((kind, image.name));
    return Result.ok(
      'https://img.test/${user.uid}/${kind.name}-${uploads.length}',
    );
  }

  @override
  Future<Result<void>> setHeader(AppUser user, String? url) async {
    final now = coverOf(user.uid);
    // A photo replaces the design; removing the photo leaves it.
    _covers[user.uid] = (header: url, design: url != null ? null : now.design);
    if (url == null) {
      headers.remove(user.uid);
    } else {
      headers[user.uid] = url;
    }
    _changes.add(user.uid);
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setCoverPreset(AppUser user, String? id) async {
    coverPicks.add((user.uid, id));
    await coverGate?.future;
    if (nextCoverError case final e?) {
      nextCoverError = null;
      return Result.error(e);
    }
    final now = coverOf(user.uid);
    // A design replaces the photo; clearing the design leaves it.
    _covers[user.uid] = (header: id != null ? null : now.header, design: id);
    if (id != null) headers.remove(user.uid);
    _changes.add(user.uid);
    return const Result.ok(null);
  }

  @override
  Future<void> deleteImage(String url) async => deleted.add(url);

  PlayerProfile? _asSeen(String uid) => switch (_seen(uid)) {
    final p? when _covers.containsKey(uid) || headers[uid] != null =>
      PlayerProfile(
        uid: p.uid,
        name: p.name,
        photoUrl: p.photoUrl,
        headerUrl: coverOf(uid).header,
        coverPreset: coverOf(uid).design,
        username: p.username,
        details: p.details,
        summary: p.summary,
        isPrivate: p.isPrivate,
        locked: p.locked,
      ),
    final p => p,
  };

  PlayerProfile? _seen(String uid) {
    final p = profiles[uid];
    if (p == null || !p.isPrivate || uid == viewer || allowed.contains(uid)) {
      return p;
    }
    return PlayerProfile(
      uid: p.uid,
      name: p.name,
      photoUrl: p.photoUrl,
      username: p.username,
      isPrivate: true,
      locked: true,
    );
  }

  /// Lets [viewer] see [uid]'s private profile, as accepting them does.
  void allow(String uid) {
    allowed.add(uid);
    _changes.add(uid);
  }

  @override
  Future<Result<void>> saveVisibility(AppUser user, ProfileVisibility v) async {
    final p =
        profiles[user.uid] ?? PlayerProfile(uid: user.uid, name: user.label);
    final d = p.details;
    final s = p.summary;
    put(
      PlayerProfile(
        uid: p.uid,
        name: p.name,
        photoUrl: p.photoUrl,
        username: p.username,
        isPrivate: p.isPrivate,
        details: ProfileDetails(
          bio: d.bio,
          pronouns: d.pronouns,
          hometown: d.hometown,
          school: d.school,
          throwingHand: d.throwingHand,
          playingSince: d.playingSince,
          visibility: v,
        ),
        summary: ProfileSummary(
          teams: v.teams ? s.teams : const [],
          seasons: v.stats ? s.seasons : const {},
          games: v.games ? s.games : const [],
          updatedAt: s.updatedAt,
        ),
      ),
    );
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> setPrivate(AppUser user, bool private) async {
    final p =
        profiles[user.uid] ?? PlayerProfile(uid: user.uid, name: user.label);
    put(
      PlayerProfile(
        uid: p.uid,
        name: p.name,
        photoUrl: p.photoUrl,
        username: p.username,
        details: p.details,
        summary: p.summary,
        isPrivate: private,
      ),
    );
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> saveDetails(
    AppUser user,
    ProfileDetails details, {
    required List<String> tags,
  }) async {
    detailsSaves++;
    if (nextSaveError case final e?) {
      nextSaveError = null;
      return Result.error(e);
    }
    final old = profiles[user.uid];
    put(
      PlayerProfile(
        uid: user.uid,
        name: user.label,
        details: details,
        summary: old?.summary ?? const ProfileSummary(),
        isPrivate: old?.isPrivate ?? false,
      ),
    );
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> publishSummary(
    AppUser user,
    ProfileSummary summary, {
    required List<String> tags,
  }) async {
    published.add(summary);
    final old = profiles[user.uid];
    put(
      PlayerProfile(
        uid: user.uid,
        name: user.label,
        details: old?.details ?? const ProfileDetails(),
        summary: summary,
        isPrivate: old?.isPrivate ?? false,
      ),
    );
    return const Result.ok(null);
  }

  @override
  Future<Result<List<PlayerProfile>>> searchPlayers(String query) async =>
      Result.ok([
        for (final p in profiles.values)
          if (p.matches(query)) p,
      ]);
}

/// Tracked games kept in memory, by team.
class FakeStatsRepository implements StatsRepository {
  final games = <String, List<StatsGame>>{};

  @override
  Stream<List<StatsGame>> watchGames(String teamId) async* {
    yield games[teamId] ?? const [];
  }

  @override
  Stream<List<RosterPlayer>> watchPlayers(String teamId) async* {
    yield const [];
  }

  @override
  Stream<List<StatsTournament>> watchTournaments(String teamId) async* {
    yield const [];
  }

  @override
  Future<Result<String>> saveTournament(String teamId, StatsTournament t) =>
      throw UnimplementedError();

  @override
  Future<Result<String>> saveGame(String teamId, StatsGame game) =>
      throw UnimplementedError();

  @override
  Future<Result<void>> deleteGame(String teamId, String gameId) =>
      throw UnimplementedError();

  @override
  Future<Result<void>> deleteTournament(String teamId, String tournamentId) =>
      throw UnimplementedError();
}

/// Messages before [before] in [all] (oldest first), at most [limit].
List<ChatMessage> olderThan(
  List<ChatMessage> all,
  ChatMessage before,
  int limit,
) {
  final i = all.indexWhere((m) => m.id == before.id);
  final older = i < 0 ? const <ChatMessage>[] : all.sublist(0, i);
  return older.skip(older.length > limit ? older.length - limit : 0).toList();
}

/// Agreed unless told otherwise, so most tests aren't stopped by the step.
class FakeAgreementRepository extends AgreementRepository {
  FakeAgreementRepository({this.agreed = true});

  @override
  bool? agreed;

  int agreeCalls = 0;
  bool failAgree = false;

  /// The last check failed (see [AgreementRepository.checkFailed]).
  @override
  bool checkFailed = false;

  /// What the next [refresh] finds: true makes it fail again.
  bool refreshFails = false;
  int refreshCalls = 0;

  void setAgreed(bool? value) {
    agreed = value;
    notifyListeners();
  }

  @override
  Future<void> refresh() async {
    refreshCalls++;
    if (refreshFails) {
      checkFailed = true;
    } else {
      checkFailed = false;
    }
    notifyListeners();
  }

  @override
  Future<Result<void>> agree() async {
    agreeCalls++;
    if (failAgree) return Result.error(Exception('offline'));
    setAgreed(true);
    return const Result.ok(null);
  }
}

class FakePersonalDetailsRepository extends PersonalDetailsRepository {
  FakePersonalDetailsRepository({this.status});

  @override
  PersonalDetailsStatus? status;

  /// The last check failed (see [PersonalDetailsRepository.checkFailed]).
  @override
  bool checkFailed = false;

  /// What the next [refreshStatus] finds: true makes it fail again.
  bool refreshFails = false;
  int refreshCalls = 0;

  PersonalDetails? details;
  String? email = 'pat@example.com';
  final saved = <PersonalDetails>[];

  /// Makes the next save fail as the API does for someone under 13.
  bool refuseTooYoung = false;

  /// Makes the next save fail as the API does for a different birth date
  /// than the saved one.
  bool refuseLocked = false;

  /// Makes [saveSignUpBirthDate] fail with this (offline, say).
  Exception? saveBirthDateError;
  DateTime? _birth;

  void setStatus(PersonalDetailsStatus? s) {
    status = s;
    notifyListeners();
  }

  @override
  Future<void> refreshStatus() async {
    refreshCalls++;
    if (refreshFails) {
      checkFailed = true;
    } else {
      checkFailed = false;
    }
    notifyListeners();
  }

  @override
  Future<Result<PersonalDetailsLoad>> load() async {
    if (failLoad) return Result.error(Exception('offline'));
    return Result.ok((
      details: details,
      email: email,
      signUpBirthDate: details == null ? savedSignUpBirthDate : null,
    ));
  }

  /// The birthday kept by [saveSignUpBirthDate], as the API holds it.
  DateTime? savedSignUpBirthDate;

  /// Makes [load] fail, as offline.
  bool failLoad = false;

  @override
  Future<Result<void>> saveSignUpBirthDate(DateTime birthDate) async {
    if (refuseTooYoung) return const Result.error(TooYoungException());
    if (saveBirthDateError case final e?) return Result.error(e);
    if (details != null) {
      return Result.error(Exception('Your details are already saved.'));
    }
    savedSignUpBirthDate = birthDate;
    return const Result.ok(null);
  }

  @override
  Future<Result<void>> save(PersonalDetails d) async {
    if (refuseTooYoung) return const Result.error(TooYoungException());
    if (refuseLocked) return const Result.error(BirthDateLockedException());
    saved.add(d);
    details = d;
    setStatus(
      PersonalDetailsStatus(
        complete: true,
        required: status?.required ?? false,
      ),
    );
    return const Result.ok(null);
  }

  @override
  DateTime? takeSignUpBirthDate() {
    final d = _birth;
    _birth = null;
    return d;
  }

  @override
  set signUpBirthDate(DateTime? value) => _birth = value;

  ({String first, String last})? _name;

  @override
  ({String first, String last})? takeSignUpName() {
    final n = _name;
    _name = null;
    return n;
  }

  @override
  set signUpName(({String first, String last})? value) => _name = value;
}

/// Calendars in memory, like the API: [calendarList] the user is on (their
/// role on each), [eventsBy] calendar id, [inviteList] waiting for them.
/// Records [saved] and [deleted] events and every [calls] made.
class FakeCalendarRepository implements CalendarRepository {
  final _madeByClientId = <String, CalendarInfo>{};

  /// The client id the last create carried.
  String? lastCreateId;

  FakeCalendarRepository({this.enabled = true});

  @override
  final bool enabled;

  List<CalendarInfo> calendarList = [];
  final eventsBy = <String, List<TeamEvent>>{};
  List<CalendarInvite> inviteList = [];
  CalendarFeed feedLink = const CalendarFeed();
  final saved = <(String, TeamEvent)>[];
  final deleted = <(String, String)>[];
  final calls = <String>[];
  int eventLoads = 0;
  bool fail = false;
  var _ids = 0;

  Result<T> _ok<T>(String call, T value) {
    calls.add(call);
    return fail ? Result.error(Exception('offline')) : Result.ok(value);
  }

  @override
  Future<Result<List<CalendarInfo>>> calendars() async =>
      _ok('calendars', List.of(calendarList));

  @override
  Future<Result<CalendarInfo>> create(
    String name,
    CalendarColor color, {
    String? id,
  }) async {
    // The same client id is the same calendar (the API's 409 replay).
    lastCreateId = id;
    final made = id == null ? null : _madeByClientId[id];
    if (made != null) return _ok('create $name', made);
    final c = CalendarInfo(
      id: 'cal${++_ids}',
      name: name,
      color: color,
      owner: const CalendarPerson(uid: 'u1', name: 'Me'),
      role: CalendarRole.owner,
    );
    if (!fail) {
      calendarList = [...calendarList, c];
      if (id != null) _madeByClientId[id] = c;
    }
    return _ok('create $name', c);
  }

  @override
  Future<Result<void>> update(
    String calendarId, {
    String? name,
    CalendarColor? color,
  }) async =>
      _ok('update $calendarId ${name ?? ''} ${color?.name ?? ''}', null);

  @override
  Future<Result<void>> delete(String calendarId) async {
    if (!fail) {
      calendarList = [
        for (final c in calendarList)
          if (c.id != calendarId) c,
      ];
    }
    return _ok('delete $calendarId', null);
  }

  @override
  Future<Result<void>> invite(
    String calendarId,
    String uid,
    CalendarRole role,
  ) async => _ok('invite $calendarId $uid ${role.name}', null);

  @override
  Future<Result<void>> cancelInvite(String calendarId, String uid) async =>
      _ok('cancel $calendarId $uid', null);

  @override
  Future<Result<void>> setRole(
    String calendarId,
    String uid,
    CalendarRole role,
  ) async => _ok('role $calendarId $uid ${role.name}', null);

  @override
  Future<Result<void>> removeMember(String calendarId, String uid) async =>
      _ok('remove $calendarId $uid', null);

  @override
  Future<Result<List<CalendarInvite>>> invites() async =>
      _ok('invites', List.of(inviteList));

  @override
  Future<Result<void>> accept(String calendarId) async {
    if (!fail) {
      inviteList = [
        for (final i in inviteList)
          if (i.calendarId != calendarId) i,
      ];
    }
    return _ok('accept $calendarId', null);
  }

  @override
  Future<Result<void>> decline(String calendarId) async {
    if (!fail) {
      inviteList = [
        for (final i in inviteList)
          if (i.calendarId != calendarId) i,
      ];
    }
    return _ok('decline $calendarId', null);
  }

  @override
  Future<Result<List<CalendarEntry>>> events(DateTime from, DateTime to) async {
    eventLoads++;
    return _ok('events', [
      for (final MapEntry(key: id, value: list) in eventsBy.entries)
        for (final e in list)
          if (!e.startsAt.isBefore(from) && e.startsAt.isBefore(to))
            CalendarEntry(calendarId: id, event: e),
    ]);
  }

  @override
  Future<Result<TeamEvent>> event(String calendarId, String eventId) async {
    final e = eventsBy[calendarId]?.where((e) => e.id == eventId).firstOrNull;
    calls.add('event $calendarId $eventId');
    return e == null
        ? Result.error(Exception('This event was deleted.'))
        : Result.ok(e);
  }

  @override
  Future<Result<String>> saveEvent(
    String calendarId,
    TeamEvent event, {
    Repeat? repeat,
    SeriesScope scope = SeriesScope.one,
    String? id,
  }) async {
    lastRepeat = repeat;
    lastScope = scope;
    lastId = id;
    id = event.id.isEmpty ? (id ?? 'ev${++_ids}') : event.id;
    if (!fail) saved.add((calendarId, event.copyWith(id: id)));
    return _ok('save $calendarId', id);
  }

  /// The client id the last save carried.
  String? lastId;

  /// The repeat and scope of the last save or delete.
  Repeat? lastRepeat;
  SeriesScope? lastScope;

  @override
  Future<Result<void>> deleteEvent(
    String calendarId,
    String eventId, {
    SeriesScope scope = SeriesScope.one,
  }) async {
    lastScope = scope;
    if (!fail) {
      deleted.add((calendarId, eventId));
      eventsBy[calendarId]?.removeWhere((e) => e.id == eventId);
    }
    return _ok('deleteEvent $calendarId $eventId', null);
  }

  @override
  Future<Result<CalendarFeed>> feed() async => _ok('feed', feedLink);

  @override
  Future<Result<CalendarFeed>> resetFeed() async {
    if (!fail) {
      feedLink = CalendarFeed(
        url: 'https://api.test/v1/ical/t${++_ids}.ics',
        webcal: 'webcal://api.test/v1/ical/t$_ids.ics',
      );
    }
    return _ok('resetFeed', feedLink);
  }

  @override
  Future<Result<void>> stopFeed() async {
    if (!fail) feedLink = const CalendarFeed();
    return _ok('stopFeed', null);
  }
}
