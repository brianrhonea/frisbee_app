import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../domain/models/nearby.dart';
import '../../core/themes/theme.dart';
import '../view_models/location_picker_viewmodel.dart';
import '../view_models/nearby_viewmodel.dart';

const locationPrivacyNote =
    'We only keep the city. Your exact location is never saved or shown to '
    'anyone.';
const locationOffMessage =
    'Location is off for Hylite. Turn it on in Settings, or type a city.';
const locationFailedMessage =
    "We couldn't get your location. Try again, or type a city.";
const locationNoCityMessage = "We couldn't find a city near you. Type a city.";
final geonamesUri = Uri.parse('https://www.geonames.org');

Future<void> showChooseLocation(
  BuildContext context,
  NearbyViewModel viewModel, {
  bool focusSearch = false,
}) => showModalBottomSheet<void>(
  context: context,
  useRootNavigator: true,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  sheetAnimationStyle: AppMotion.sheetStyle(context),
  builder: (_) =>
      ChooseLocationSheet(viewModel: viewModel, focusSearch: focusSearch),
);

/// "Use my current location", and what stopped it when it couldn't: location
/// off (with a Settings button) or no city found.
class UseCurrentLocation extends StatefulWidget {
  const UseCurrentLocation({
    super.key,
    required this.viewModel,
    required this.miles,
    this.onFound,
  });

  final NearbyViewModel viewModel;
  final int Function() miles;
  final VoidCallback? onFound;

  @override
  State<UseCurrentLocation> createState() => _UseCurrentLocationState();
}

class _UseCurrentLocationState extends State<UseCurrentLocation> {
  bool _running = false;
  LocateOutcome? _outcome;

  Future<void> _use() async {
    setState(() {
      _running = true;
      _outcome = null;
    });
    final outcome = await widget.viewModel.useCurrentLocation(widget.miles());
    if (!mounted) return;
    setState(() {
      _running = false;
      _outcome = outcome;
    });
    if (outcome == LocateOutcome.found) widget.onFound?.call();
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final message = switch (_outcome) {
      LocateOutcome.off => locationOffMessage,
      LocateOutcome.failed => locationFailedMessage,
      LocateOutcome.noCity => locationNoCityMessage,
      _ => null,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: _running ? null : _use,
          icon: _running
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    semanticsLabel: 'Finding your location…',
                  ),
                )
              : const Icon(Icons.my_location, size: 18),
          label: const Text(
            'Use my current location',
            textAlign: TextAlign.center,
          ),
        ),
        if (message != null) ...[
          const SizedBox(height: AppSpace.sm),
          Semantics(
            liveRegion: true,
            child: Text(
              message,
              style: AppText.secondary.copyWith(color: c.ink2),
            ),
          ),
          if (_outcome == LocateOutcome.off)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: widget.viewModel.openLocationSettings,
                child: const Text('Settings'),
              ),
            ),
        ],
      ],
    );
  }
}

/// "Choose a location": a city or ZIP code, or the device's; how far; and
/// "Show what's nearby".
class ChooseLocationSheet extends StatefulWidget {
  const ChooseLocationSheet({
    super.key,
    required this.viewModel,
    this.openLink,
    this.focusSearch = false,
  });

  final NearbyViewModel viewModel;

  /// Opens with the box ready to type in.
  final bool focusSearch;

  /// Opens the GeoNames credit; a parameter for tests.
  final Future<bool> Function(Uri url)? openLink;

  @override
  State<ChooseLocationSheet> createState() => _ChooseLocationSheetState();
}

class _ChooseLocationSheetState extends State<ChooseLocationSheet> {
  late final LocationPickerViewModel _picker = widget.viewModel.newPicker();
  final _text = TextEditingController();

  @override
  void initState() {
    super.initState();
    widget.viewModel.addListener(_closeIfHidden);
  }

  bool _closed = false;

  /// The server turned out to have no "Near you": the sheet goes with the
  /// section.
  void _closeIfHidden() {
    if (_closed || widget.viewModel.status != NearbyStatus.hidden) return;
    final route = ModalRoute.of(context);
    if (route == null || route.isFirst || !route.isActive) return;
    _closed = true;
    final navigator = Navigator.of(context);
    route.isCurrent ? navigator.pop() : navigator.removeRoute(route);
  }

  @override
  void dispose() {
    widget.viewModel.removeListener(_closeIfHidden);
    _picker.dispose();
    _text.dispose();
    super.dispose();
  }

  void _show() {
    final place = _picker.picked;
    if (place != null) {
      widget.viewModel.choose(place, _picker.miles);
    } else {
      widget.viewModel.setMiles(_picker.miles);
    }
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final heading = AppText.label.copyWith(color: c.ink);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpace.lg,
          0,
          AppSpace.lg,
          AppSpace.lg,
        ),
        child: ListenableBuilder(
          listenable: _picker,
          builder: (context, _) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        'Choose a location',
                        style: AppText.section.copyWith(color: c.ink),
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: AppSpace.md),
              ExcludeSemantics(child: Text('City or ZIP code', style: heading)),
              const SizedBox(height: AppSpace.sm),
              Semantics(
                label: 'City or ZIP code',
                child: TextField(
                  controller: _text,
                  autofocus: widget.focusSearch,
                  onChanged: _picker.search,
                  onSubmitted: (_) => _picker.submit(),
                  textInputAction: TextInputAction.search,
                  autocorrect: false,
                  maxLength: placeQueryMax,
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    counterText: '',
                  ),
                ),
              ),
              if (_picker.searching)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: AppSpace.md),
                  child: LinearProgressIndicator(semanticsLabel: 'Searching…'),
                )
              else if (_picker.error case final error?) ...[
                _note(
                  context,
                  nearbyProblem(error, "Couldn't search. Try again."),
                ),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: _picker.retry,
                    child: const Text('Retry'),
                  ),
                ),
              ] else if (_picker.noMatches)
                _note(context, 'No places found.')
              else if (_picker.results.isNotEmpty)
                // Said by screen readers; the list shows it to the eye.
                Semantics(
                  container: true,
                  liveRegion: true,
                  label: _picker.results.length == 1
                      ? '1 place found.'
                      : '${_picker.results.length} places found.',
                  child: const SizedBox(height: 1),
                ),
              for (final (i, m) in _picker.results.indexed) ...[
                if (i > 0) const Divider(height: 1),
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: AppSpace.sm,
                  ),
                  leading: Icon(Icons.place_outlined, color: c.muted),
                  title: Text(
                    m.place.label,
                    style: AppText.bodyStrong.copyWith(color: c.ink),
                  ),
                  subtitle: m.detail.isEmpty ? null : Text(m.detail),
                  selected: _picker.picked == m.place,
                  trailing: _picker.picked == m.place
                      ? Icon(Icons.check, color: c.accent)
                      : null,
                  onTap: () {
                    FocusScope.of(context).unfocus();
                    _picker.pick(m.place);
                  },
                ),
              ],
              const SizedBox(height: AppSpace.md),
              UseCurrentLocation(
                viewModel: widget.viewModel,
                miles: () => _picker.miles,
                onFound: () => Navigator.pop(context),
              ),
              const SizedBox(height: AppSpace.lg),
              Text('How far', style: heading),
              const SizedBox(height: AppSpace.sm),
              Wrap(
                spacing: AppSpace.sm,
                runSpacing: AppSpace.sm,
                children: [
                  for (final miles in nearbyMiles)
                    _DistanceChip(
                      miles: miles,
                      selected: _picker.miles == miles,
                      onSelected: () => _picker.setMiles(miles),
                    ),
                ],
              ),
              const SizedBox(height: AppSpace.md),
              FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                // Needs a place: one picked here, or the one showing. Not
                // while typed text waits for a pick, which it would drop.
                onPressed:
                    !_picker.typedWithoutPick &&
                        (_picker.picked != null ||
                            widget.viewModel.place != null)
                    ? _show
                    : null,
                child: const Text(
                  "Show what's nearby",
                  textAlign: TextAlign.center,
                ),
              ),
              const SizedBox(height: AppSpace.md),
              Text(
                locationPrivacyNote,
                style: AppText.caption.copyWith(color: c.muted),
              ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: EdgeInsets.zero,
                    textStyle: AppText.caption,
                    foregroundColor: c.accent,
                  ),
                  onPressed: () =>
                      (widget.openLink ??
                      (u) => launchUrl(
                        u,
                        mode: LaunchMode.externalApplication,
                      ))(geonamesUri),
                  child: const Text('Place data from GeoNames'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _note(BuildContext context, String text) => Padding(
    padding: const EdgeInsets.symmetric(vertical: AppSpace.md),
    child: Semantics(
      liveRegion: true,
      child: Text(
        text,
        style: AppText.secondary.copyWith(color: AppColors.of(context).ink2),
      ),
    ),
  );
}

/// A filter chip without the check mark: with it the four distances don't
/// fit on one line of a small phone.
class _DistanceChip extends StatelessWidget {
  const _DistanceChip({
    required this.miles,
    required this.selected,
    required this.onSelected,
  });

  final int miles;
  final bool selected;
  final VoidCallback onSelected;

  @override
  Widget build(BuildContext context) => Semantics(
    label: '$miles miles',
    button: true,
    selected: selected,
    onTap: onSelected,
    excludeSemantics: true,
    child: ChoiceChip(
      showCheckmark: false,
      label: Text('$miles mi'),
      selected: selected,
      onSelected: (_) => onSelected(),
    ),
  );
}
