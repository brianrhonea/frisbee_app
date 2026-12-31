import 'package:flutter/material.dart';

import '../../../domain/models/personal_details.dart';
import '../../../domain/models/team.dart';
import '../../core/ui/confirm_dialog.dart';
import '../../groups/widgets/location_picker_dialog.dart';

/// Fields shared by create and edit. Teams have name, division, level and
/// city; community groups have name, city, description, a location and
/// whether joining needs approval.
class TeamForm extends StatefulWidget {
  const TeamForm({
    super.key,
    required this.onSubmit,
    required this.submitLabel,
    this.initial,
    this.kind = TeamKind.team,
    this.busy = false,
  });

  final NewTeam? initial;

  /// Used when [initial] is null; otherwise the initial's kind wins.
  final TeamKind kind;
  final ValueChanged<NewTeam> onSubmit;
  final String submitLabel;
  final bool busy;

  @override
  State<TeamForm> createState() => _TeamFormState();
}

class _TeamFormState extends State<TeamForm> {
  final _formKey = GlobalKey<FormState>();
  late final TeamKind _kind = widget.initial?.kind ?? widget.kind;
  late final _name = TextEditingController(text: widget.initial?.name);
  late final _city = TextEditingController(text: widget.initial?.city);
  late final _description = TextEditingController(
    text: widget.initial?.description,
  );
  late Division _division = widget.initial?.division ?? Division.mixed;
  late CompetitionLevel _level =
      widget.initial?.level ??
      (_isGroup ? CompetitionLevel.pickup : CompetitionLevel.club);
  late bool _requiresApproval = widget.initial?.requiresApproval ?? false;
  late GroupLocation? _location = widget.initial?.location;

  bool get _isGroup => _kind.isGroupLike;

  /// The club age rule, under Level while club is picked (creating; a
  /// team's level is fixed once it exists).
  String? get _clubNotice =>
      _isGroup || _editing || _level != CompetitionLevel.club
      ? null
      : clubTooYoungMessage;

  bool get _isOrg => _kind == TeamKind.organization;

  @override
  void dispose() {
    _name.dispose();
    _city.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickLocation() async {
    final picked = await pickGroupLocation(context, initial: _location);
    if (picked != null) setState(() => _location = picked);
  }

  /// Editing an existing team: its division and level are fixed.
  bool get _editing => widget.initial != null;

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    // A team's division and level can't be changed once it's made.
    if (!_editing && !_isGroup) {
      final ok = await confirmDialog(
        context,
        title: 'Is ${_division.label} the right division?',
        message:
            "You won't be able to change the division or the level "
            '(${_level.label}) after the team is created; that takes a '
            "request to support. Please confirm they're correct before "
            'submitting.',
        confirmLabel: 'Create in ${_division.label}',
      );
      if (!ok || !mounted) return;
    }
    widget.onSubmit(
      NewTeam(
        name: _name.text.trim(),
        division: _division,
        level: _level,
        city: _city.text.trim(),
        kind: _kind,
        description: _isGroup ? _description.text.trim() : '',
        requiresApproval: _isGroup && _requiresApproval,
        location: _isGroup ? _location : null,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final noun = _kind.noun;
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextFormField(
            controller: _name,
            decoration: InputDecoration(
              labelText: _isOrg
                  ? 'School or club name'
                  : _isGroup
                  ? 'Community name'
                  : 'Team name',
            ),
            textCapitalization: TextCapitalization.words,
            maxLength: 80,
            validator: (v) =>
                (v == null || v.trim().isEmpty) ? 'Enter a $noun name' : null,
          ),
          const SizedBox(height: 8),
          if (_isGroup) ...[
            TextFormField(
              controller: _description,
              decoration: InputDecoration(
                labelText: 'About the $noun (optional)',
                hintText: _isOrg
                    ? 'Who it is for, how to get on a team, tryouts'
                    : 'When and where you play, skill level, what to bring',
              ),
              minLines: 2,
              maxLines: 5,
              maxLength: 1000,
            ),
            const SizedBox(height: 8),
          ] else ...[
            if (_editing) ...[
              // Fixed once the team exists: read-only values stay readable
              // (a disabled dropdown fades below the contrast minimum).
              TextFormField(
                key: const Key('team-division-locked'),
                initialValue: _division.label,
                readOnly: true,
                decoration: const InputDecoration(
                  labelText: 'Division',
                  helperText: 'To change the division, contact support.',
                  helperMaxLines: 2,
                  suffixIcon: Icon(Icons.lock_outline),
                ),
              ),
              const SizedBox(height: 16),
              TextFormField(
                key: const Key('team-level-locked'),
                initialValue: _level.label,
                readOnly: true,
                decoration: const InputDecoration(
                  labelText: 'Level',
                  helperText: 'To change the level, contact support.',
                  helperMaxLines: 2,
                  suffixIcon: Icon(Icons.lock_outline),
                ),
              ),
            ] else ...[
              DropdownButtonFormField<Division>(
                initialValue: _division,
                decoration: const InputDecoration(labelText: 'Division'),
                items: [
                  for (final d in Division.values)
                    DropdownMenuItem(value: d, child: Text(d.label)),
                ],
                onChanged: (v) => setState(() => _division = v!),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<CompetitionLevel>(
                initialValue: _level,
                decoration: InputDecoration(
                  labelText: 'Level',
                  helperText: _clubNotice,
                  helperMaxLines: 2,
                ),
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
            ],
            const SizedBox(height: 16),
          ],
          TextFormField(
            controller: _city,
            decoration: const InputDecoration(labelText: 'City (optional)'),
            textCapitalization: TextCapitalization.words,
          ),
          if (_isGroup) ...[
            const SizedBox(height: 16),
            _LocationField(
              noun: noun,
              location: _location,
              onPick: _pickLocation,
              onClear: () => setState(() => _location = null),
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Approve new members'),
              subtitle: Text(
                _requiresApproval
                    ? 'People ask to join; the owner, or a role with Manage members, approves them.'
                    : 'Anyone can join from the $noun page.',
              ),
              value: _requiresApproval,
              onChanged: (v) => setState(() => _requiresApproval = v),
            ),
          ],
          const SizedBox(height: 24),
          FilledButton(
            onPressed: widget.busy ? null : _submit,
            child: widget.busy
                ? const SizedBox.square(
                    dimension: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(widget.submitLabel),
          ),
        ],
      ),
    );
  }
}

class _LocationField extends StatelessWidget {
  const _LocationField({
    required this.noun,
    required this.location,
    required this.onPick,
    required this.onClear,
  });

  final String noun;
  final GroupLocation? location;
  final VoidCallback onPick;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final l = location;
    return InputDecorator(
      decoration: InputDecoration(
        labelText: 'Location (optional)',
        helperText: 'Shown on a map on the $noun page',
      ),
      child: Row(
        children: [
          const Icon(Icons.place_outlined),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              l == null
                  ? 'No location set'
                  : (l.address.isEmpty ? 'Pin on the map' : l.address),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          TextButton(
            onPressed: onPick,
            child: Text(l == null ? 'Set' : 'Change'),
          ),
          if (l != null)
            IconButton(
              tooltip: 'Remove location',
              icon: const Icon(Icons.close),
              onPressed: onClear,
            ),
        ],
      ),
    );
  }
}
