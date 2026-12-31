import 'package:flutter/material.dart';

import '../../../domain/models/personal_details.dart';
import '../../../domain/models/team.dart';
import '../../../routing/routes.dart';
import '../../../routing/push_team_route.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../core/ui/error_message.dart';
import '../../core/ui/layout.dart' show Tag, TeamBadge;
import '../../core/ui/status_views.dart';
import '../view_models/community_teams_viewmodel.dart';
import 'invite_members_dialog.dart';

/// A school or club community's teams. Members see which ones their roles
/// put them on; admins add teams, answer teams asking to join, and choose
/// which roles get on each.
class CommunityTeamsTab extends StatefulWidget {
  const CommunityTeamsTab({super.key, required this.viewModel});

  final CommunityTeamsViewModel viewModel;

  @override
  State<CommunityTeamsTab> createState() => _CommunityTeamsTabState();
}

class _CommunityTeamsTabState extends State<CommunityTeamsTab> {
  CommunityTeamsViewModel get vm => widget.viewModel;

  late final List<Command<void>> _commands = [
    vm.accept,
    vm.decline,
    vm.saveAccess,
    vm.unlink,
  ];

  @override
  void initState() {
    super.initState();
    for (final c in _commands) {
      c.addListener(_onCommand);
    }
    vm.createTeam.addListener(_onCreated);
  }

  @override
  void dispose() {
    for (final c in _commands) {
      c.removeListener(_onCommand);
    }
    vm.createTeam.removeListener(_onCreated);
    super.dispose();
  }

  void _onCommand() {
    for (final c in _commands) {
      if (c.error) {
        showErrorSnackBar(context, c.result);
        c.clearResult();
      }
    }
  }

  void _onCreated() {
    final cmd = vm.createTeam;
    switch (cmd.result) {
      case Ok<String>(:final value):
        cmd.clearResult();
        pushTeamRoute(context, Routes.team(value));
      case Error<String>():
        showErrorSnackBar(context, cmd.result);
        cmd.clearResult();
      case null:
        break;
    }
  }

  Future<void> _newTeam() async {
    final made = await showDialog<NewCommunityTeam>(
      context: context,
      animationStyle: AppMotion.dialogStyle(context),
      builder: (_) => _NewTeamDialog(viewModel: vm),
    );
    if (made != null) vm.createTeam.execute(made);
  }

  Future<void> _accept(TeamLinkRequest r) async {
    final access = await pickTeamAccess(
      context,
      viewModel: vm,
      teamName: r.teamName,
      title: 'Add ${r.teamName}',
      confirmLabel: 'Add team',
    );
    if (access != null) vm.accept.execute((request: r, access: access));
  }

  Future<void> _editAccess(LinkedTeam t) async {
    final access = await pickTeamAccess(
      context,
      viewModel: vm,
      teamName: t.name,
      initial: t.roles,
      title: 'Who gets on ${t.name}',
      confirmLabel: 'Save',
    );
    if (access != null) vm.saveAccess.execute((t, access));
  }

  Future<void> _unlink(LinkedTeam t) async {
    final ok = await confirmDialog(
      context,
      title: 'Remove ${t.name}?',
      message:
          "It stays a team, but it's no longer part of "
          '${vm.org?.name ?? 'the community'}. People who got on it '
          'through a role here leave it; people its own admins added stay.',
      confirmLabel: 'Remove',
      destructive: true,
    );
    if (ok) vm.unlink.execute(t.id);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([vm, vm.createTeam]),
    builder: (context, _) {
      if (!vm.loaded) return const LoadingState();
      final org = vm.org;
      if (org == null) return ErrorState(error: vm.error);
      final theme = Theme.of(context);
      final teams = vm.teams;
      return ConstrainedContent(
        child: ListView(
          padding: const EdgeInsets.all(AppSpace.lg),
          children: [
            Text(
              vm.canManage
                  ? 'Each team here is a full team with its own roster, '
                        'playbook, stats, events and chat. Members with a '
                        "team's roles join it automatically, and leave it "
                        'when they lose them.'
                  : 'Your roles here decide which teams you are on. Ask an '
                        "admin for a team's role to join it.",
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            if (vm.canManage) ...[
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerLeft,
                child: FilledButton.icon(
                  onPressed: vm.full || vm.createTeam.running ? null : _newTeam,
                  icon: const Icon(Icons.add),
                  label: const Text('New team'),
                ),
              ),
            ],
            if (vm.requests.isNotEmpty) ...[
              const SizedBox(height: 16),
              _Requests(
                requests: vm.requests,
                onAccept: _accept,
                onDecline: (r) => vm.decline.execute(r.teamId),
              ),
            ],
            const SizedBox(height: 16),
            if (teams.isEmpty)
              EmptyState(
                icon: Icons.shield_outlined,
                title: 'No teams yet',
                message: vm.canManage
                    ? 'Make a team here, or have an existing team ask to '
                          'join from its own menu (Community).'
                    : "When the community's admins add teams, they show "
                          'up here.',
              )
            else ...[
              Padding(
                padding: const EdgeInsets.only(left: 2, bottom: 8),
                child: Text(
                  '${teams.length} team${teams.length == 1 ? '' : 's'}',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.2,
                    color: AppColors.of(context).ink,
                  ),
                ),
              ),
              Card(
                margin: EdgeInsets.zero,
                clipBehavior: Clip.antiAlias,
                child: Column(
                  children: [
                    for (final (i, t) in teams.indexed) ...[
                      if (i > 0) const Divider(height: 1),
                      _TeamTile(
                        team: t,
                        on: vm.isOn(t),
                        joining: vm.isJoining(t),
                        roleNames: vm.roleNames(t),
                        onOpen: () => pushTeamRoute(context, Routes.team(t.id)),
                        onInvite: vm.canInvite
                            ? () => showInviteMembers(
                                context,
                                vm.inviteTarget(t),
                                withLink: false,
                              )
                            : null,
                        onEditAccess: vm.canManage
                            ? () => _editAccess(t)
                            : null,
                        onUnlink: vm.canManage ? () => _unlink(t) : null,
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ],
        ),
      );
    },
  );
}

class _TeamTile extends StatelessWidget {
  const _TeamTile({
    required this.team,
    required this.on,
    required this.joining,
    required this.roleNames,
    required this.onOpen,
    this.onInvite,
    this.onEditAccess,
    this.onUnlink,
  });

  final LinkedTeam team;
  final bool on;
  final bool joining;
  final List<String> roleNames;
  final VoidCallback onOpen;
  final VoidCallback? onInvite;
  final VoidCallback? onEditAccess;
  final VoidCallback? onUnlink;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final who = roleNames.isEmpty
        ? 'No role gets on it yet'
        : 'For ${roleNames.join(', ')}';
    return ListTile(
      onTap: onOpen,
      contentPadding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
      leading: const TeamBadge(size: 38),
      title: Text(
        team.name,
        style: TextStyle(
          fontWeight: FontWeight.w700,
          fontSize: 15,
          color: c.ink,
        ),
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${team.division.label} · $who',
            style: TextStyle(fontSize: 12.5, color: c.muted),
          ),
          if (on || joining)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Tag(on ? "You're on it" : 'Joining…', success: on),
            ),
        ],
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (onInvite != null || onEditAccess != null)
            PopupMenuButton<String>(
              tooltip: 'Team options',
              onSelected: (v) => switch (v) {
                'invite' => onInvite,
                'access' => onEditAccess,
                _ => onUnlink,
              }?.call(),
              itemBuilder: (_) => [
                if (onInvite != null)
                  const PopupMenuItem(
                    value: 'invite',
                    child: Text('Invite people'),
                  ),
                if (onEditAccess != null)
                  const PopupMenuItem(
                    value: 'access',
                    child: Text('Who gets on it'),
                  ),
                if (onUnlink != null)
                  const PopupMenuItem(
                    value: 'unlink',
                    child: Text('Remove from community'),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _Requests extends StatelessWidget {
  const _Requests({
    required this.requests,
    required this.onAccept,
    required this.onDecline,
  });

  final List<TeamLinkRequest> requests;
  final ValueChanged<TeamLinkRequest> onAccept;
  final ValueChanged<TeamLinkRequest> onDecline;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    // Teams asking in wait on the admins: amber, the tab's only "needs you".
    return Container(
      decoration: BoxDecoration(
        color: c.highlightSoft,
        border: Border.all(color: c.highlight.withValues(alpha: 0.45)),
        borderRadius: BorderRadius.circular(cardRadius),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 8, 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              requests.length == 1
                  ? '1 team wants to join'
                  : '${requests.length} teams want to join',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.4,
                color: c.highlightInk,
              ),
            ),
            for (final r in requests)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(
                  r.teamName,
                  style: TextStyle(fontWeight: FontWeight.w700, color: c.ink),
                ),
                subtitle: Text(
                  [
                    r.division.label,
                    if (r.requestedByName.isNotEmpty)
                      'asked by ${r.requestedByName}',
                  ].join(' · '),
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextButton(
                      style: TextButton.styleFrom(
                        visualDensity: const VisualDensity(horizontal: -2),
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        minimumSize: const Size(0, 48),
                      ),
                      onPressed: () => onDecline(r),
                      child: const Text('Decline'),
                    ),
                    FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: c.highlight,
                        foregroundColor: c.onHighlight,
                        visualDensity: const VisualDensity(horizontal: -2),
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        minimumSize: const Size(0, 48),
                      ),
                      onPressed: () => onAccept(r),
                      child: const Text('Add'),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Asks which community roles get on [teamName]; null if cancelled.
Future<TeamAccess?> pickTeamAccess(
  BuildContext context, {
  required CommunityTeamsViewModel viewModel,
  required String teamName,
  required String title,
  required String confirmLabel,
  Set<String> initial = const {},
}) => showDialog<TeamAccess>(
  context: context,
  animationStyle: AppMotion.dialogStyle(context),
  builder: (_) => AlertDialog(
    title: Text(title),
    content: SizedBox(
      width: 420,
      child: _AccessPicker(
        viewModel: viewModel,
        teamName: teamName,
        initial: initial,
        confirmLabel: confirmLabel,
      ),
    ),
  ),
);

/// Role checkboxes, and for the owner a new role (named after the team
/// when no role is), then Cancel and [confirmLabel], which pop the choice.
class _AccessPicker extends StatefulWidget {
  const _AccessPicker({
    required this.viewModel,
    required this.teamName,
    required this.initial,
    required this.confirmLabel,
    this.onDone,
  });

  final CommunityTeamsViewModel viewModel;
  final String teamName;
  final Set<String> initial;
  final String confirmLabel;

  /// Instead of popping, e.g. inside the new team dialog.
  final ValueChanged<TeamAccess>? onDone;

  @override
  State<_AccessPicker> createState() => _AccessPickerState();
}

class _AccessPickerState extends State<_AccessPicker> {
  late final Set<String> _picked = {...widget.initial};
  late final bool _named = widget.viewModel.roles.any(
    (r) => r.name.toLowerCase() == widget.teamName.trim().toLowerCase(),
  );
  late bool _makeRole =
      widget.viewModel.canMakeRoles && !_named && widget.initial.isEmpty;
  late final _newRole = TextEditingController(text: widget.teamName.trim());

  @override
  void dispose() {
    _newRole.dispose();
    super.dispose();
  }

  TeamAccess get _access => (
    roles: _picked,
    newRole: _makeRole && _newRole.text.trim().isNotEmpty
        ? _newRole.text.trim()
        : null,
  );

  @override
  Widget build(BuildContext context) {
    final vm = widget.viewModel;
    final theme = Theme.of(context);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Members with any of these roles join the team. Give out roles '
          'from Members. $clubRolesNotice',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 8),
        Flexible(
          child: ListView(
            shrinkWrap: true,
            children: [
              for (final r in vm.roles)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(r.name),
                  value: _picked.contains(r.id),
                  onChanged: (v) => setState(
                    () => v! ? _picked.add(r.id) : _picked.remove(r.id),
                  ),
                ),
              if (vm.canMakeRoles) ...[
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('A new role'),
                  value: _makeRole,
                  onChanged: (v) => setState(() => _makeRole = v!),
                ),
                if (_makeRole)
                  TextField(
                    controller: _newRole,
                    maxLength: CustomRole.maxNameLength,
                    decoration: const InputDecoration(labelText: 'Role name'),
                  ),
              ] else if (vm.roles.isEmpty)
                Text(
                  'There are no roles yet. The owner makes them in Members '
                  '→ Roles.',
                  style: theme.textTheme.bodySmall,
                ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: () {
                final done = widget.onDone;
                if (done != null) {
                  done(_access);
                } else {
                  Navigator.pop(context, _access);
                }
              },
              child: Text(widget.confirmLabel),
            ),
          ],
        ),
      ],
    );
  }
}

class _NewTeamDialog extends StatefulWidget {
  const _NewTeamDialog({required this.viewModel});

  final CommunityTeamsViewModel viewModel;

  @override
  State<_NewTeamDialog> createState() => _NewTeamDialogState();
}

class _NewTeamDialogState extends State<_NewTeamDialog> {
  final _name = TextEditingController();
  Division _division = Division.open;
  // The school or club has no level of its own: each team picks one.
  CompetitionLevel _level = CompetitionLevel.college;
  String? _nameError;

  /// Past the name, to pick who gets on it.
  bool _naming = true;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _next() async {
    if (_name.text.trim().isEmpty) {
      setState(() => _nameError = 'Enter a team name');
      return;
    }
    // As TeamForm: a team's division can't be changed once it's made.
    final ok = await confirmDialog(
      context,
      title: 'Is ${_division.label} the right division?',
      message:
          "You won't be able to change the division or the level "
          '(${_level.label}) after the team is created; that takes a '
          "request to support. Please confirm they're correct before "
          'submitting.',
      confirmLabel: 'Yes, ${_division.label}',
    );
    if (!ok || !mounted) return;
    setState(() => _naming = false);
  }

  @override
  Widget build(BuildContext context) {
    final org = widget.viewModel.org;
    return AlertDialog(
      title: Text(_naming ? 'New team' : 'Who gets on ${_name.text.trim()}'),
      content: SizedBox(
        width: 420,
        child: _naming
            ? Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: _name,
                    autofocus: true,
                    maxLength: 80,
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(
                      labelText: 'Team name',
                      hintText: 'e.g. Woof',
                      errorText: _nameError,
                    ),
                    onSubmitted: (_) => _next(),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<Division>(
                    initialValue: _division,
                    decoration: const InputDecoration(labelText: 'Division'),
                    items: [
                      for (final d in Division.values)
                        DropdownMenuItem(value: d, child: Text(d.label)),
                    ],
                    onChanged: (v) => setState(() => _division = v!),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<CompetitionLevel>(
                    key: const Key('community-team-level'),
                    initialValue: _level,
                    decoration: const InputDecoration(labelText: 'Level'),
                    items: [
                      for (final l in CompetitionLevel.values)
                        DropdownMenuItem(value: l, child: Text(l.label)),
                    ],
                    onChanged: (v) => setState(() => _level = v!),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      "Division and level can't be changed later.",
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                  if (_level == CompetitionLevel.club) ...[
                    const SizedBox(height: 8),
                    Text(
                      clubTooYoungMessage,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ],
              )
            : _AccessPicker(
                viewModel: widget.viewModel,
                teamName: _name.text,
                initial: const {},
                confirmLabel: 'Create team',
                onDone: (access) => Navigator.pop(context, (
                  team: NewTeam(
                    name: _name.text.trim(),
                    division: _division,
                    level: _level,
                    city: org?.city ?? '',
                  ),
                  access: access,
                )),
              ),
      ),
      actions: _naming
          ? [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Cancel'),
              ),
              FilledButton(onPressed: _next, child: const Text('Next')),
            ]
          : null,
    );
  }
}
