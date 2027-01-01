import 'package:flutter/material.dart';

import '../../../data/services/api_client.dart';
import '../../../utils/result.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/error_message.dart';
import '../view_models/suggest_nearby_viewmodel.dart';
import 'settings_widgets.dart';

/// Settings > Privacy > "Suggest me to players nearby", next to read
/// receipts.
class SuggestNearbyGroup extends StatefulWidget {
  const SuggestNearbyGroup({super.key, required this.viewModel});

  final SuggestNearbyViewModel viewModel;

  static const explanation =
      'Other players near your city can find and follow you in Discover. '
      'They see your name, photo and city, never your exact location or how '
      'far away you are.';

  @override
  State<SuggestNearbyGroup> createState() => _SuggestNearbyGroupState();
}

class _SuggestNearbyGroupState extends State<SuggestNearbyGroup> {
  SuggestNearbyViewModel get vm => widget.viewModel;

  @override
  void initState() {
    super.initState();
    vm.set.addListener(_onSet);
  }

  @override
  void dispose() {
    vm.set.removeListener(_onSet);
    super.dispose();
  }

  void _onSet() {
    if (vm.set.result case final Error<void> failed) {
      vm.set.clearResult();
      final error = failed.error;
      showSnackBar(
        context,
        error is ApiException ? error.message : "Couldn't save. Try again.",
      );
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([vm, vm.set]),
    builder: (context, _) {
      final c = AppColors.of(context);
      return SettingsGroup(
        title: 'Discover',
        footer: SuggestNearbyGroup.explanation,
        children: [
          if (vm.loadError != null) ...[
            const ListTile(
              leading: SettingsIcon(Icons.place_outlined),
              title: Text('Suggest me to players nearby'),
              subtitle: Text("Couldn't check whether you're being suggested."),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
              child: OverflowBar(
                alignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: vm.set.running
                        ? null
                        : () => vm.set.execute(false),
                    child: const Text('Turn off'),
                  ),
                  TextButton(onPressed: vm.retry, child: const Text('Retry')),
                ],
              ),
            ),
          ] else
            SwitchListTile(
              secondary: const SettingsIcon(Icons.place_outlined),
              title: const Text('Suggest me to players nearby'),
              value: vm.on ?? false,
              onChanged: vm.on == null || vm.set.running
                  ? null
                  : vm.set.execute,
            ),
          if (vm.shownAs case final line?)
            ListTile(
              leading: ExcludeSemantics(
                child: SizedBox(
                  width: 32,
                  child: Icon(Icons.place_outlined, size: 18, color: c.accent),
                ),
              ),
              title: Text(line),
            ),
        ],
      );
    },
  );
}
