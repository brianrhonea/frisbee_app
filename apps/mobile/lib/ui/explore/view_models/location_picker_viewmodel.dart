import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/nearby/nearby_repository.dart';
import '../../../data/services/api_client.dart';
import '../../../domain/models/nearby.dart';
import '../../../utils/result.dart';

/// "Choose a location": the city or ZIP code search, the city picked and
/// how far to look. Nothing is applied until "Show what's nearby".
class LocationPickerViewModel extends ChangeNotifier {
  LocationPickerViewModel({
    required NearbyRepository nearbyRepository,
    int miles = defaultNearbyMiles,
    this.onMissing,
  }) : _nearby = nearbyRepository,
       _miles = miles;

  /// Typing has to stop this long before a search is sent.
  static const searchDelay = Duration(milliseconds: 300);

  final NearbyRepository _nearby;

  /// The server has no place search (404): "Near you" goes.
  final void Function(Object error)? onMissing;
  Timer? _debounce;
  int _generation = 0;
  bool _disposed = false;

  String _query = '';
  List<PlaceMatch> _results = const [];
  bool _searching = false;
  Object? _error;
  Place? _picked;
  int _miles;

  List<PlaceMatch> get results => _results;
  bool get searching => _searching;
  Object? get error => _error;
  Place? get picked => _picked;
  int get miles => _miles;

  /// Text in the box with no city picked for it: it would be dropped.
  bool get typedWithoutPick => _query.isNotEmpty && _picked == null;

  /// The keyboard's Search came before the answer.
  bool _pickFirst = false;

  /// The keyboard's Search key: the first result, now or when it arrives.
  /// A failed search is sent again.
  void submit() {
    if (_picked != null || !canSearchPlaces(_query)) return;
    if (_results.isNotEmpty && !_searching) return pick(_results.first.place);
    _pickFirst = true;
    retry();
  }

  /// The search for the text typed answered with nothing.
  bool get noMatches =>
      canSearchPlaces(_query) &&
      !_searching &&
      _error == null &&
      _results.isEmpty;

  void setMiles(int miles) {
    _miles = miles;
    notifyListeners();
  }

  void pick(Place place) {
    _picked = place;
    notifyListeners();
  }

  void search(String text) {
    _debounce?.cancel();
    final q = text.trim();
    if (q == _query) return;
    _query = q;
    _picked = null;
    _pickFirst = false;
    final generation = ++_generation;
    _error = null;
    if (!canSearchPlaces(q)) {
      _results = const [];
      _searching = false;
      notifyListeners();
      return;
    }
    _searching = true;
    notifyListeners();
    _debounce = Timer(searchDelay, () => unawaited(_search(q, generation)));
  }

  /// Sends the same text again after a failure.
  void retry() {
    if (_error == null) return;
    _error = null;
    _searching = true;
    notifyListeners();
    unawaited(_search(_query, _generation));
  }

  Future<void> _search(String q, int generation) async {
    final result = await _nearby.searchPlaces(q);
    if (_disposed || generation != _generation) return;
    _searching = false;
    switch (result) {
      case Ok(:final value):
        _results = value;
        if (_pickFirst && value.isNotEmpty) _picked = value.first.place;
        _pickFirst = false;
      case Error(:final error):
        _results = const [];
        final missing = error is ApiException && error.code == 'not_found';
        if (onMissing case final gone? when missing) {
          gone(error);
        } else {
          _error = error;
        }
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _debounce?.cancel();
    super.dispose();
  }
}
