import 'model_utils.dart';
import 'team_role.dart';

export 'team_role.dart';

/// Member tiers, most access first. Teams and groups have only an owner
/// and players (members, in a group); anything more comes from the owner's
/// custom roles ([Team.roles]). Coach and captain are tiers from before
/// custom roles: the owner's app moves them into roles of the same name
/// ([Team.needsRoleMigration]). A player can also be given stats access
/// ([Team.statKeepers]). firestore.rules enforces the same permissions;
/// keep the two in step.
enum TeamRole {
  /// Everything, including roles and ownership.
  owner,

  /// Team admin and stats, including invite codes and links.
  coach,

  /// Same as coach.
  captain,

  /// Read only, unless given stats access.
  player;

  /// Team details, roster, schedule and playbook.
  bool get canEdit => this == owner || this == coach || this == captain;

  /// Stats come with every role but player.
  bool get canKeepStats => canEdit;

  bool get canSetRoles => this == owner;

  bool get canShareCode => canEdit;

  /// Whether this role may remove a member with role [target]. Anyone may
  /// leave on their own; the owner can't be removed.
  bool canRemove(TeamRole target) => switch (this) {
    owner => target != owner,
    coach || captain => target == player,
    player => false,
  };

  String get label => switch (this) {
    owner => 'Owner',
    coach => 'Coach',
    captain => 'Captain',
    player => 'Player',
  };

  String get pluralLabel => switch (this) {
    owner => 'Owners',
    coach => 'Coaches',
    captain => 'Captains',
    player => 'Players',
  };

  /// Community groups call players members. Captains in a group are
  /// organizers from before custom roles, until the owner's app moves them
  /// into an "Organizer" role ([Team.needsOrganizerMigration]).
  String labelFor(TeamKind kind) => switch ((kind.isGroupLike, this)) {
    (true, captain) => 'Organizer',
    (true, player) => 'Member',
    _ => label,
  };

  String pluralLabelFor(TeamKind kind) => switch ((kind.isGroupLike, this)) {
    (true, captain) => 'Organizers',
    (true, player) => 'Members',
    _ => pluralLabel,
  };

  String summaryFor(TeamKind kind) => switch ((kind, this)) {
    (TeamKind.organization, owner) => 'Everything, including roles and teams',
    (TeamKind.organization, player) =>
      'Roles decide which teams, chats and events they get',
    (TeamKind.community || TeamKind.organization, owner) =>
      'Everything, including roles',
    (TeamKind.community || TeamKind.organization, captain) =>
      'Manage events, tournaments and join requests',
    (TeamKind.community, player) => 'Join events; roles can grant more',
    (TeamKind.team, player) => 'View the team; roles can grant more',
    _ => summary,
  };

  /// Tiers a member can be given: the owner and everyone else. Custom
  /// roles do the rest.
  static List<TeamRole> rolesFor(TeamKind kind) => const [owner, player];

  /// What the role can do, for the role picker.
  String get summary => switch (this) {
    owner => 'Everything, including roles and ownership',
    coach => 'Manage the team and keep stats',
    captain => 'Manage the team and keep stats',
    player => 'View only, unless given stats access',
  };
}

/// A closed team (invite code, roster, stats), an open community group
/// anyone can join, with pickup events and tournaments instead, or a
/// school or club community: members, roles, chats and events like a
/// group, plus the teams it links (each still a full team), which members
/// join by holding the roles each team asks for.
enum TeamKind {
  team('Team', 'team'),
  community('Pickup community', 'community'),
  organization('School or club', 'community');

  const TeamKind(this.label, this.noun);
  final String label;

  /// What the app calls one in a sentence: "team" or "community".
  final String noun;

  /// Joined like a group (openly or with approval) and has a description
  /// and location, no roster or stats of its own.
  bool get isGroupLike => this != team;
}

/// Where a community group plays, shown on a map on its home page.
class GroupLocation {
  const GroupLocation({
    required this.address,
    required this.latitude,
    required this.longitude,
  });

  final String address;
  final double latitude;
  final double longitude;

  static GroupLocation? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final lat = raw['lat'];
    final lng = raw['lng'];
    if (lat is! num || lng is! num) return null;
    return GroupLocation(
      address: '${raw['address'] ?? ''}',
      latitude: lat.toDouble(),
      longitude: lng.toDouble(),
    );
  }

  Map<String, dynamic> toMap() => {
    'address': address,
    'lat': latitude,
    'lng': longitude,
  };

  @override
  bool operator ==(Object other) =>
      other is GroupLocation &&
      other.address == address &&
      other.latitude == latitude &&
      other.longitude == longitude;

  @override
  int get hashCode => Object.hash(address, latitude, longitude);
}

/// The extra details a community group stores on its team doc and
/// directory listing. Teams store none of them, so their docs don't change.
Map<String, dynamic> communityFields({
  required TeamKind kind,
  required String description,
  required bool requiresApproval,
  required GroupLocation? location,
}) => kind.isGroupLike
    ? {
        'kind': kind.name,
        'description': description,
        'requiresApproval': requiresApproval,
        'location': location?.toMap(),
      }
    : {};

/// A team's sections its owner switches on or off (`sections` on the team
/// doc; optionalTeamSections in packages/shared/src/team.ts). Feed,
/// Schedule, Chat and Roster are always there. Teams made before the
/// switches store nothing, which reads as on; new teams start with every
/// one off ([newTeamSections]). Communities store none.
enum OptionalSection {
  playbook('Playbook', 'Plays drawn on a field for the team to study'),
  videos('Videos', 'Game film and highlights, in folders'),
  stats('Stats', 'Keep stats point by point, with season totals'),
  meetings('Meetings', 'Video calls for the team, or some of it');

  const OptionalSection(this.label, this.description);
  final String label;

  /// One line for the switch in Settings › Sections.
  final String description;

  /// "Playbook, Videos, Stats or Meetings".
  static String get listed {
    final names = [for (final s in values) s.label];
    return '${names.sublist(0, names.length - 1).join(', ')} or ${names.last}';
  }
}

/// What a new team (not a community) stores: every optional section off.
Map<String, bool> newTeamSections() => {
  for (final s in OptionalSection.values) s.name: false,
};

/// The sections stored as off in a team doc's `sections` map.
Set<OptionalSection> sectionsOffIn(Object? raw) => {
  if (raw is Map)
    for (final s in OptionalSection.values)
      if (raw[s.name] == false) s,
};

enum Division {
  mixed('Mixed'),
  open('Open'),
  women('Women'),
  masters('Masters');

  const Division(this.label);
  final String label;
}

enum CompetitionLevel {
  club('Club'),
  college('College'),
  youth('Youth'),
  league('League'),
  pickup('Pickup');

  const CompetitionLevel(this.label);
  final String label;
}

class Team {
  const Team({
    required this.id,
    required this.name,
    required this.division,
    required this.level,
    required this.ownerId,
    required this.members,
    this.memberNames = const {},
    this.statKeepers = const {},
    this.city = '',
    this.createdAt,
    this.kind = TeamKind.team,
    this.description = '',
    this.requiresApproval = false,
    this.location,
    this.roles = const {},
    this.memberRoles = const {},
    this.memberPerms = const {},
    this.memberGrants = const {},
    this.linkedTeams = const {},
    this.orgId,
    this.orgName = '',
    this.orgLinked = false,
    this.orgMembers = const {},
    this.orgRoles = const {},
    this.official = false,
    this.hidden = false,
    this.leagueId,
    this.sectionsOff = const {},
    this.publicPage = true,
    this.allowJoinRequests = false,
    this.coverPreset,
  });

  /// The chosen ready-made cover design (`coverPreset`, an id in
  /// cover_presets.dart); null for none, which draws the default design.
  /// Teams, groups and clubs have no cover photo.
  final String? coverPreset;

  /// The "Allow join requests" switch (`allowJoinRequests`, teams only):
  /// off unless stored as true, so a team takes members by invite only
  /// until its admins (manageTeam) turn it on through the API. Groups use
  /// [requiresApproval] instead.
  final bool allowJoinRequests;

  /// The "Public team page" switch (`publicPage`, publicPageOn in
  /// packages/shared): on unless stored as false. Off, people outside the
  /// team see only its card (name, division, level and city), as a private
  /// group's. Admins (manageTeam) switch it through the API.
  final bool publicPage;

  /// Optional sections the owner has turned off. Empty for teams made
  /// before the switches (everything on) and for communities.
  final Set<OptionalSection> sectionsOff;

  /// Whether the team shows [section] ([OptionalSection]).
  bool hasSection(OptionalSection section) => !sectionsOff.contains(section);

  /// The league (a hosted event's id) this team was made for: drafted by
  /// the league, or started to reserve a spot in it. A league team is just
  /// a chat and its members; the league runs its games.
  final String? leagueId;

  bool get isLeagueTeam => leagueId != null;

  /// An official organizer, e.g. Stall 10: its events carry a verified
  /// badge. Set only from the Firebase console or admin tools; the rules
  /// never let the app write it.
  final bool official;

  /// The hidden official organization (`teams/{id}.hidden`): it never shows
  /// in a public profile's teams or search tags. The member's own Teams tab
  /// still lists it, as they host from it. Read only; the app never writes it.
  final bool hidden;

  /// Team roles that copy a community role (team role id → community role
  /// id), e.g. Woof Captain. Who has them follows the community: the
  /// communities Cloud Functions give and take them away.
  final Map<String, String> orgRoles;

  final String id;
  final String name;
  final Division division;
  final CompetitionLevel level;
  final String city;
  final String ownerId;
  final TeamKind kind;

  /// A community's teams, by team id (organizations only). Its admins
  /// write them; a team is only really in the community once its own
  /// admins asked to be ([orgId]).
  final Map<String, LinkedTeam> linkedTeams;

  /// The community this team asked to join or is part of, if any. Team
  /// admins set it; the community accepts by listing the team.
  final String? orgId;
  final String orgName;

  /// Whether the community accepted the team. Cloud Functions set it,
  /// along with [orgMembers].
  final bool orgLinked;

  /// Members the community added because they hold one of the team's
  /// roles there. They leave again when they lose it; members added on the
  /// team itself never do. Cloud Functions keep it.
  final Set<String> orgMembers;

  bool get isOrganization => kind == TeamKind.organization;

  /// Part of a community that accepted it.
  bool get inCommunity => orgLinked && orgId != null;

  /// Asked to join a community that hasn't answered yet.
  bool get communityPending => orgId != null && !orgLinked;

  /// Linked teams, by name.
  List<LinkedTeam> get sortedLinkedTeams =>
      linkedTeams.values.toList()
        ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));

  /// The linked teams [uid]'s roles let into.
  Set<String> teamsFor(String uid) {
    final mine = memberRoles[uid] ?? const <String>{};
    return {
      for (final t in linkedTeams.values)
        if (t.roles.any(mine.contains)) t.id,
    };
  }

  /// Custom roles by id. Only the owner edits them.
  final Map<String, CustomRole> roles;

  /// uid → ids of the custom roles they have.
  final Map<String, Set<String>> memberRoles;

  /// uid → the permissions their custom roles grant, denormalized by the
  /// owner whenever roles change, so firestore.rules can check them
  /// without reading every role.
  final Map<String, Set<TeamPermission>> memberPerms;

  /// uid → the permissions the owner gave them of their own (the
  /// per-person switches, starting from a [RolePreset]), on top of their
  /// roles. Only the API writes it; [memberPerms] counts it.
  final Map<String, Set<TeamPermission>> memberGrants;

  /// What the group is about, on its home page. Groups only.
  final String description;

  /// Whether organizers approve each join request. Groups only; teams are
  /// joined by invite code.
  final bool requiresApproval;

  /// Where the group plays. Groups only.
  final GroupLocation? location;

  /// A community group or a school or club community: joined openly or
  /// with approval, no roster or stats of its own.
  bool get isCommunity => kind.isGroupLike;

  /// Teams have a division and level; pickup communities and schools/clubs
  /// don't (their teams each have their own). hasDivision in
  /// packages/shared/src/team.ts.
  bool get hasDivision => !kind.isGroupLike;

  /// A club team: a team at the club level, for players 16 and over
  /// (clubMinimumAge). Groups and other levels are open to everyone.
  bool get isClubTeam =>
      kind == TeamKind.team && level == CompetitionLevel.club;

  /// A group that needs approval to join. Its location, posts and events are
  /// for members only; search shows just its name, city and description.
  bool get isPrivateGroup => isCommunity && requiresApproval;

  /// Who [uid] counts as when an event or room lists who sees it, or null
  /// if they see everything: on a team or group, and for a community's
  /// owner and event managers.
  Set<String>? eventAudienceOf(String uid) {
    if (!isOrganization || has(uid, TeamPermission.manageEvents)) return null;
    final role = roleOf(uid);
    if (role == null) return const {};
    return {'everyone', role.name, ...?memberRoles[uid]};
  }

  /// uid → role.
  final Map<String, TeamRole> members;

  /// uid → display name, denormalized at join time for member lists.
  final Map<String, String> memberNames;

  /// Players the owner gave stats access to.
  final Set<String> statKeepers;

  final DateTime? createdAt;

  TeamRole? roleOf(String uid) => members[uid];

  /// Whether member [uid] may do [permission]: the owner, coaches and
  /// captains always; others when a custom role (or, for stats, stats
  /// access) grants it.
  bool has(String uid, TeamPermission permission) => switch (roleOf(uid)) {
    null => false,
    final role when role.canEdit => true,
    _ =>
      (permission == TeamPermission.keepStats && statKeepers.contains(uid)) ||
          (memberPerms[uid]?.contains(permission) ?? false),
  };

  /// The permissions [uid]'s custom roles give them.
  Set<TeamPermission> rolePermissionsOf(String uid) => {
    for (final id in memberRoles[uid] ?? const <String>{})
      ...?roles[id]?.permissions,
  };

  /// [uid]'s own permissions (the owner's per-person switches): their
  /// [memberGrants], with stats access counted as Keep stats.
  Set<TeamPermission> ownPermissionsOf(String uid) => {
    ...?memberGrants[uid],
    if (statKeepers.contains(uid)) TeamPermission.keepStats,
  };

  /// Team details, roster, playbook, posts and videos.
  bool canEdit(String uid) => has(uid, TeamPermission.manageTeam);

  bool canKeepStats(String uid) => has(uid, TeamPermission.keepStats);

  /// Whether [by] may remove [target]. Anyone may leave; nobody removes
  /// the owner. The owner removes anyone; coaches, captains and members
  /// with Manage members remove plain members, but not other admins.
  bool canRemove(String by, String target) {
    final me = roleOf(by);
    final them = roleOf(target);
    if (me == null || them == null || them == TeamRole.owner) return false;
    if (by == target || me == TeamRole.owner) return true;
    return has(by, TeamPermission.manageMembers) &&
        them == TeamRole.player &&
        (memberPerms[target]?.isEmpty ?? true);
  }

  /// Custom roles, top of the list first.
  List<CustomRole> get sortedRoles => roles.values.toList()
    ..sort(
      (a, b) => a.position != b.position
          ? a.position.compareTo(b.position)
          : a.name.toLowerCase().compareTo(b.name.toLowerCase()),
    );

  /// [uid]'s custom roles, top first.
  List<CustomRole> rolesOf(String uid) {
    final ids = memberRoles[uid] ?? const {};
    return [
      for (final r in sortedRoles)
        if (ids.contains(r.id)) r,
    ];
  }

  /// What roles [roleIds] grant together, from [roles] (or this team's).
  Set<TeamPermission> permissionsOf(
    Iterable<String> roleIds, [
    Map<String, CustomRole>? roles,
  ]) => {for (final id in roleIds) ...?(roles ?? this.roles)[id]?.permissions};

  /// Members still on the coach or captain tier, from before custom roles.
  /// The owner's app moves them into roles with the same powers
  /// ([legacyTierRoles]).
  bool get needsRoleMigration =>
      members.values.any((r) => r == TeamRole.coach || r == TeamRole.captain);

  /// The custom role each legacy tier in use becomes: "Coach" and
  /// "Captain" with every permission on a team, "Organizer" in a group.
  /// Reuses a role of the same name if the team already has one.
  Map<TeamRole, CustomRole> legacyTierRoles() {
    final inUse = {
      for (final r in members.values)
        if (r == TeamRole.coach || r == TeamRole.captain) r,
    };
    var position = roles.length;
    final made = <String, CustomRole>{};
    CustomRole named(String name, int color, Set<TeamPermission> perms) =>
        made[name] ??=
            roles.values.where((r) => r.name == name).firstOrNull ??
            CustomRole(
              id: newRoleId(),
              name: name,
              color: color,
              position: position++,
              permissions: perms,
            );
    return {
      for (final tier in TeamRole.values)
        if (inUse.contains(tier))
          tier: isCommunity
              ? named('Organizer', 0xFF1E88E5, const {
                  TeamPermission.manageTeam,
                  TeamPermission.manageMembers,
                  TeamPermission.manageChats,
                  TeamPermission.manageEvents,
                })
              : tier == TeamRole.coach
              ? named('Coach', 0xFF2E7D32, TeamPermission.values.toSet())
              : named('Captain', 0xFF1E88E5, TeamPermission.values.toSet()),
    };
  }

  /// A player with stats access.
  bool isStatKeeper(String uid) =>
      roleOf(uid) == TeamRole.player && statKeepers.contains(uid);

  String nameOf(String uid) => memberNames[uid] ?? 'Member';

  /// [role]'s label here, e.g. "Organizer" in a group.
  String roleLabel(TeamRole role) => role.labelFor(kind);

  factory Team.fromMap(String id, Map<String, dynamic> map) {
    final rawMembers = (map['members'] as Map?) ?? const {};
    final rawNames = (map['memberNames'] as Map?) ?? const {};
    // "stats" was briefly a role; it now means a player with stats access.
    final legacyStats = [
      for (final e in rawMembers.entries)
        if (e.value == 'stats') '${e.key}',
    ];
    return Team(
      id: id,
      name: map['name'] as String? ?? '',
      division: enumByName(Division.values, map['division'], Division.mixed),
      level: enumByName(
        CompetitionLevel.values,
        map['level'],
        CompetitionLevel.club,
      ),
      city: map['city'] as String? ?? '',
      ownerId: map['ownerId'] as String? ?? '',
      members: {
        for (final e in rawMembers.entries)
          e.key as String: enumByName(
            TeamRole.values,
            e.value,
            TeamRole.player,
          ),
      },
      memberNames: {
        for (final e in rawNames.entries) e.key as String: '${e.value}',
      },
      statKeepers: {
        for (final id in (map['statKeepers'] as List?) ?? const []) '$id',
        ...legacyStats,
      },
      createdAt: parseDate(map['createdAt']),
      kind: enumByName(TeamKind.values, map['kind'], TeamKind.team),
      description: map['description'] as String? ?? '',
      requiresApproval: map['requiresApproval'] as bool? ?? false,
      location: GroupLocation.fromMap(map['location']),
      roles: parseCustomRoles(map['roles']),
      memberRoles: parseMemberLists(map['memberRoles'], (s) => s),
      memberPerms: parseMemberLists(map['memberPerms'], permissionByName),
      memberGrants: parseMemberLists(map['memberGrants'], permissionByName),
      linkedTeams: LinkedTeam.parse(map['linkedTeams']),
      orgId: map['orgId'] as String?,
      orgName: map['orgName'] as String? ?? '',
      orgLinked: map['orgLinked'] == true,
      orgMembers: {
        for (final u in (map['orgMembers'] as List?) ?? const []) '$u',
      },
      orgRoles: {
        if (map['orgRoles'] case final Map m)
          for (final e in m.entries) '${e.key}': '${e.value}',
      },
      official: map['official'] == true,
      hidden: map['hidden'] == true,
      leagueId: map['leagueId'] as String?,
      sectionsOff: sectionsOffIn(map['sections']),
      publicPage: map['publicPage'] != false,
      allowJoinRequests: map['allowJoinRequests'] == true,
      coverPreset: map['coverPreset'] as String?,
    );
  }

  /// Editable fields only; membership changes go through dedicated
  /// repository methods so security rules can validate them. The kind is
  /// set at creation and never changes.
  Map<String, dynamic> toEditableMap() => {
    'name': name,
    // Groups have no division or level (hasDivision).
    if (hasDivision) ...{'division': division.name, 'level': level.name},
    'city': city,
    ...communityFields(
      kind: kind,
      description: description,
      requiresApproval: requiresApproval,
      location: location,
    )..remove('kind'),
  };

  Team copyWith({
    String? name,
    Division? division,
    CompetitionLevel? level,
    String? city,
    Map<String, TeamRole>? members,
    Map<String, String>? memberNames,
    Set<String>? statKeepers,
    String? description,
    bool? requiresApproval,
    GroupLocation? Function()? location,
    Map<String, CustomRole>? roles,
    Map<String, Set<String>>? memberRoles,
    Map<String, Set<TeamPermission>>? memberPerms,
    Map<String, Set<TeamPermission>>? memberGrants,
    Map<String, LinkedTeam>? linkedTeams,
    String? Function()? orgId,
    String? orgName,
    bool? orgLinked,
    Set<String>? orgMembers,
    Map<String, String>? orgRoles,
    Set<OptionalSection>? sectionsOff,
    bool? publicPage,
    bool? allowJoinRequests,
    String? Function()? coverPreset,
  }) => Team(
    id: id,
    name: name ?? this.name,
    division: division ?? this.division,
    level: level ?? this.level,
    city: city ?? this.city,
    ownerId: ownerId,
    members: members ?? this.members,
    memberNames: memberNames ?? this.memberNames,
    statKeepers: statKeepers ?? this.statKeepers,
    createdAt: createdAt,
    kind: kind,
    description: description ?? this.description,
    requiresApproval: requiresApproval ?? this.requiresApproval,
    location: location != null ? location() : this.location,
    roles: roles ?? this.roles,
    memberRoles: memberRoles ?? this.memberRoles,
    memberPerms: memberPerms ?? this.memberPerms,
    memberGrants: memberGrants ?? this.memberGrants,
    linkedTeams: linkedTeams ?? this.linkedTeams,
    orgId: orgId != null ? orgId() : this.orgId,
    orgName: orgName ?? this.orgName,
    orgLinked: orgLinked ?? this.orgLinked,
    orgMembers: orgMembers ?? this.orgMembers,
    orgRoles: orgRoles ?? this.orgRoles,
    official: official,
    hidden: hidden,
    leagueId: leagueId,
    sectionsOff: sectionsOff ?? this.sectionsOff,
    publicPage: publicPage ?? this.publicPage,
    allowJoinRequests: allowJoinRequests ?? this.allowJoinRequests,
    coverPreset: coverPreset != null ? coverPreset() : this.coverPreset,
  );
}

/// A team in a school or club community (`linkedTeams.{teamId}` on the
/// community's doc): its name for the community's Teams list, and the
/// community roles that make someone a member of it.
class LinkedTeam {
  const LinkedTeam({
    required this.id,
    required this.name,
    this.division = Division.mixed,
    this.roles = const {},
  });

  /// Most teams a community links; firestore.rules agrees.
  static const max = 20;

  final String id;
  final String name;
  final Division division;

  /// Community role ids; holding any of them puts you on the team.
  final Set<String> roles;

  static Map<String, LinkedTeam> parse(Object? raw) => {
    if (raw is Map)
      for (final e in raw.entries)
        if (e.value is Map)
          '${e.key}': LinkedTeam.fromMap(
            '${e.key}',
            Map<String, dynamic>.from(e.value as Map),
          ),
  };

  factory LinkedTeam.fromMap(String id, Map<String, dynamic> map) => LinkedTeam(
    id: id,
    name: map['name'] as String? ?? '',
    division: enumByName(Division.values, map['division'], Division.mixed),
    roles: {for (final r in (map['roles'] as List?) ?? const []) '$r'},
  );

  Map<String, dynamic> toMap() => {
    'name': name,
    'division': division.name,
    'roles': roles.toList()..sort(),
  };

  LinkedTeam copyWith({String? name, Set<String>? roles}) => LinkedTeam(
    id: id,
    name: name ?? this.name,
    division: division,
    roles: roles ?? this.roles,
  );
}

/// A team asking to join a school or club community
/// (`teams/{orgId}/linkRequests/{teamId}`). The community's admins accept
/// it (choosing which roles get on the team) or decline it.
class TeamLinkRequest {
  const TeamLinkRequest({
    required this.teamId,
    required this.teamName,
    this.division = Division.mixed,
    this.requestedBy = '',
    this.requestedByName = '',
    this.createdAt,
  });

  final String teamId;
  final String teamName;
  final Division division;
  final String requestedBy;
  final String requestedByName;
  final DateTime? createdAt;

  factory TeamLinkRequest.fromMap(String teamId, Map<String, dynamic> map) =>
      TeamLinkRequest(
        teamId: teamId,
        teamName: map['teamName'] as String? ?? '',
        division: enumByName(Division.values, map['division'], Division.mixed),
        requestedBy: map['requestedBy'] as String? ?? '',
        requestedByName: map['requestedByName'] as String? ?? '',
        createdAt: parseDate(map['createdAt']),
      );
}

/// Input for creating a team or community group.
class NewTeam {
  const NewTeam({
    required this.name,
    required this.division,
    required this.level,
    this.city = '',
    this.kind = TeamKind.team,
    this.description = '',
    this.requiresApproval = false,
    this.location,
    this.orgId,
    this.orgName = '',
    this.leagueId,
  });

  final String name;
  final Division division;
  final CompetitionLevel level;
  final String city;
  final TeamKind kind;
  final String description;
  final bool requiresApproval;
  final GroupLocation? location;

  /// The league it's started for, to reserve a spot ([Team.leagueId]).
  final String? leagueId;

  /// The community it's made in, if any (a team only).
  final String? orgId;
  final String orgName;

  Map<String, dynamic> toMap() => {
    'name': name,
    // Groups have no division or level (hasDivision).
    if (kind == TeamKind.team) ...{
      'division': division.name,
      'level': level.name,
    },
    'city': city,
    ...communityFields(
      kind: kind,
      description: description,
      requiresApproval: requiresApproval,
      location: location,
    ),
    if (orgId case final id?) ...{'orgId': id, 'orgName': orgName},
    'leagueId': ?leagueId,
  };

  /// The body of the API's `POST /v1/teams` (CreateTeamRequest in
  /// packages/shared/src/team.ts). A team in a community isn't made
  /// through the API yet.
  Map<String, Object?> toRequest() => {
    'name': name,
    if (kind == TeamKind.team) ...{
      'division': division.name,
      'level': level.name,
    },
    'city': city,
    'kind': kind.name,
    'description': description,
    'requiresApproval': requiresApproval,
    'location': location?.toMap(),
    'leagueId': ?leagueId,
  };

  NewTeam inCommunity(Team org) => NewTeam(
    name: name,
    division: division,
    level: level,
    city: city,
    orgId: org.id,
    orgName: org.name,
  );

  /// The directory listing for the new team, once it has [id].
  TeamListing listing(String id) => TeamListing(
    id: id,
    name: name,
    division: division,
    level: level,
    city: city,
    kind: kind,
    description: description,
    requiresApproval: requiresApproval,
    location: location,
  );
}

/// A team's entry in the public team directory (`teamDirectory/{teamId}`):
/// what anyone signed in sees when searching, without members or invite
/// code. Mirrors the team's editable fields.
class TeamListing {
  const TeamListing({
    required this.id,
    required this.name,
    required this.division,
    required this.level,
    this.city = '',
    this.kind = TeamKind.team,
    this.description = '',
    this.requiresApproval = false,
    this.location,
    this.official = false,
    this.publicPage = true,
    this.allowJoinRequests = false,
    this.coverPreset,
  });

  factory TeamListing.of(Team team) => TeamListing(
    id: team.id,
    name: team.name,
    division: team.division,
    level: team.level,
    city: team.city,
    kind: team.kind,
    description: team.description,
    requiresApproval: team.requiresApproval,
    location: team.location,
    official: team.official,
    publicPage: team.publicPage,
    allowJoinRequests:
        team.kind == TeamKind.team &&
        team.allowJoinRequests &&
        !team.isLeagueTeam,
    coverPreset: team.coverPreset,
  );

  /// Copied from [Team.coverPreset]: the chosen cover design, or null.
  final String? coverPreset;

  /// Copied from [Team.publicPage]: false when outsiders see only this.
  final bool publicPage;

  /// Copied from [Team.allowJoinRequests] (teams only): signed-in outsiders
  /// may ask to join from the team's page.
  final bool allowJoinRequests;

  /// Whether outsiders may ask to join: a group that approves who joins,
  /// or a team that allows requests (takesJoinRequests in packages/shared).
  bool get takesRequests => isCommunity ? requiresApproval : allowJoinRequests;

  final String id;
  final String name;
  final Division division;
  final CompetitionLevel level;
  final String city;
  final TeamKind kind;
  final String description;
  final bool requiresApproval;
  final GroupLocation? location;

  /// Copied from [Team.official].
  final bool official;

  bool get isCommunity => kind.isGroupLike;

  /// A club team: a team at the club level, for players 16 and over
  /// (clubMinimumAge). Groups and other levels are open to everyone.
  bool get isClubTeam =>
      kind == TeamKind.team && level == CompetitionLevel.club;

  bool get isOrganization => kind == TeamKind.organization;

  /// A group that needs approval to join. Its location, posts and events are
  /// for members only; search shows just its name, city and description.
  bool get isPrivateGroup => isCommunity && requiresApproval;

  /// "Mixed · Club · Denver", or "Community group · Denver".
  String get subtitle => [details, if (city.isNotEmpty) city].join(' · ');

  /// [subtitle] without the city: "Mixed · Club", or "Pickup community".
  String get details =>
      isCommunity ? kind.label : '${division.label} · ${level.label}';

  /// Whether every word of [query] starts a word of the name or city.
  bool matches(String query) => matchesSearch('$name $city', query);

  /// Whether this still matches [team], or needs republishing.
  bool sameAs(Team team) =>
      id == team.id &&
      name == team.name &&
      // Groups have no division or level (hasDivision).
      (team.isCommunity ||
          (division == team.division && level == team.level)) &&
      city == team.city &&
      kind == team.kind &&
      description == team.description &&
      requiresApproval == team.requiresApproval &&
      official == team.official &&
      publicPage == team.publicPage &&
      allowJoinRequests == TeamListing.of(team).allowJoinRequests &&
      coverPreset == team.coverPreset &&
      location == (team.isPrivateGroup ? null : team.location);

  factory TeamListing.fromMap(String id, Map<String, dynamic> map) =>
      TeamListing(
        id: id,
        name: map['name'] as String? ?? '',
        division: enumByName(Division.values, map['division'], Division.mixed),
        level: enumByName(
          CompetitionLevel.values,
          map['level'],
          CompetitionLevel.club,
        ),
        city: map['city'] as String? ?? '',
        kind: enumByName(TeamKind.values, map['kind'], TeamKind.team),
        description: map['description'] as String? ?? '',
        requiresApproval: map['requiresApproval'] as bool? ?? false,
        location: GroupLocation.fromMap(map['location']),
        official: map['official'] == true,
        publicPage: map['publicPage'] != false,
        allowJoinRequests: map['allowJoinRequests'] == true,
        coverPreset: map['coverPreset'] as String?,
      );

  Map<String, dynamic> toMap() => {
    'name': name,
    // Groups have no division or level (hasDivision).
    if (kind == TeamKind.team) ...{
      'division': division.name,
      'level': level.name,
    },
    'city': city,
    ...communityFields(
      kind: kind,
      description: description,
      requiresApproval: requiresApproval,
      // A private group's location is for members only.
      location: isPrivateGroup ? null : location,
    ),
    if (official) 'official': true,
    // Only when off, as the API's listingFor writes it.
    if (!publicPage && kind == TeamKind.team) 'publicPage': false,
    // Only when on, as the API's listingFor writes it.
    if (allowJoinRequests && kind == TeamKind.team) 'allowJoinRequests': true,
    // Only when chosen, as the API's listingFor writes it; the rules need
    // the listing's to equal the team's.
    if (coverPreset != null) 'coverPreset': coverPreset,
    'keywords': searchKeywords('$name $city'),
  };

  /// Outsiders see only this card: a private group, or a team whose
  /// public page is off. Its location, events, posts and roster are for
  /// members.
  bool get hidesPage => isPrivateGroup || !publicPage;
}

/// Someone asking to join a group that requires approval
/// (`teams/{id}/joinRequests/{uid}`). Organizers approve or decline it.
class GroupJoinRequest {
  const GroupJoinRequest({
    required this.uid,
    required this.name,
    this.createdAt,
  });

  final String uid;
  final String name;
  final DateTime? createdAt;

  factory GroupJoinRequest.fromMap(String uid, Map<String, dynamic> map) =>
      GroupJoinRequest(
        uid: uid,
        name: map['name'] as String? ?? '',
        createdAt: parseDate(map['createdAt']),
      );
}

/// An invitation to join a team or group
/// (`users/{uid}/teamInvites/{teamId}`), sent by an owner or organizer who
/// found the user in the people directory. Accepting joins without a code.
class TeamInvite {
  const TeamInvite({
    required this.teamId,
    required this.teamName,
    this.kind = TeamKind.team,
    this.invitedBy = '',
    this.invitedByName = '',
    this.createdAt,
  });

  final String teamId;
  final String teamName;
  final TeamKind kind;
  final String invitedBy;
  final String invitedByName;
  final DateTime? createdAt;

  bool get isCommunity => kind.isGroupLike;

  factory TeamInvite.fromMap(String teamId, Map<String, dynamic> map) =>
      TeamInvite(
        teamId: teamId,
        teamName: map['teamName'] as String? ?? '',
        kind: enumByName(TeamKind.values, map['kind'], TeamKind.team),
        invitedBy: map['invitedBy'] as String? ?? '',
        invitedByName: map['invitedByName'] as String? ?? '',
        createdAt: parseDate(map['createdAt']),
      );
}
