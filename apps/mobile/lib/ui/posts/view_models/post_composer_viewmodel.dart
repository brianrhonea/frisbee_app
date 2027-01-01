import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/route_privacy/route_privacy_repository.dart';
import '../../../data/repositories/user_post/user_post_repository.dart';
import '../../../data/services/file_picker_service.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/route_privacy.dart';
import '../../../domain/models/user_post.dart';
import '../../../domain/models/workout.dart';
import '../../../domain/models/workout_route.dart';
import '../../../utils/command.dart';
import '../../../utils/result.dart';
import '../../teams/view_models/team_home_viewmodel.dart' show pickPostImages;
import '../../workouts/view_models/exercises_viewmodel.dart';

/// Writes a new post or workout, or edits [postId].
class PostComposerViewModel extends ChangeNotifier {
  PostComposerViewModel({
    this.postId,
    this.startWithWorkout = false,
    this.recorded,
    required UserPostRepository userPostRepository,
    required FollowRepository followRepository,
    required AuthRepository authRepository,
    required FilePickerService filePicker,
    RoutePrivacyRepository? routePrivacy,
  }) : _posts = userPostRepository,
       _auth = authRepository,
       _picker = filePicker {
    save = Command1<String, UserPostDraft>(_save);
    final uid = _auth.currentUser?.uid;
    _openedBy = uid;
    if (recorded?.route case final route? when isNew) {
      unawaited(_hide(route, uid, routePrivacy));
    }
    if (uid != null) {
      _subs.add(
        followRepository.watchFollows(uid).listen((f) {
          _setTournaments([
            for (final x in f)
              if (x.type == FollowType.tournament) x.target,
          ]);
        }, onError: (Object _) {}),
      );
    }
    final id = postId;
    if (id == null) {
      _loaded = true;
    } else {
      _subs.add(
        _posts
            .watchPost(id)
            .listen(
              (p) {
                // Keep the first copy; the form owns the edits from there.
                if (_loaded) return;
                _initial = p;
                _loaded = true;
                notifyListeners();
              },
              onError: (Object e) {
                _loadError = e;
                _loaded = true;
                notifyListeners();
              },
            ),
      );
    }
  }

  /// Exercise names from the user's own posts, for suggestions.
  Future<List<String>> recentExercises() =>
      recentExerciseNames(_posts, _auth.currentUser?.uid);

  final String? postId;

  /// Open on the Workout tab.
  final bool startWithWorkout;

  /// A workout just recorded with GPS, to share.
  final Workout? recorded;
  final UserPostRepository _posts;
  final AuthRepository _auth;

  /// Whose composer this is.
  late final String? _openedBy;
  final FilePickerService _picker;
  final List<StreamSubscription<Object?>> _subs = [];
  final _downloads = <String, Future<Result<Uint8List>>>{};

  bool _loaded = false;
  Object? _loadError;
  UserPost? _initial;
  List<FollowTarget> _tournaments = const [];

  /// Works out [hiddenRoute], once, so the preview and the post are the
  /// same route.
  Future<void> _hide(
    WorkoutRoute route,
    String? uid,
    RoutePrivacyRepository? privacy,
  ) async {
    final secret = privacy == null || uid == null
        ? RoutePrivacyRepository.fresh()
        : await privacy.secretFor(uid);
    _hiddenRoute = hideEnds(route, secret);
    _routeHidden = true;
    if (!_disposed) notifyListeners();
  }

  WorkoutRoute? _hiddenRoute;
  bool _routeHidden = false;

  /// Whether [hiddenRoute] has been worked out.
  bool get routeHidden => _routeHidden;

  /// The [recorded] route with its start and finish hidden; null when too
  /// little of it would be left.
  WorkoutRoute? get hiddenRoute => _hiddenRoute;

  /// Followed tournaments from a week before they start to their last day
  /// (the API's list); a build without it offers them all. An edited
  /// post's own tag stays on offer (the screen adds it).
  Future<void> _setTournaments(List<FollowTarget> followed) async {
    if (!_posts.hasTagTournaments) {
      _tournaments = followed;
    } else {
      final r = await _posts.tagTournaments();
      _tournaments = r is Ok<List<FollowTarget>> ? r.value : const [];
    }
    if (!_disposed) notifyListeners();
  }

  bool get isNew => postId == null;
  bool get loaded => _loaded;
  Object? get loadError => _loadError;

  /// The post being edited; null for a new one or when it's gone.
  UserPost? get initial => _initial;

  /// Whether the user may edit it: their own post, still there.
  bool get canEdit =>
      isNew ||
      (_initial != null && _initial!.authorId == _auth.currentUser?.uid);

  /// Tournaments and events the user follows, to tag the post with.
  List<FollowTarget> get tournaments => _tournaments;

  /// Saves; the result is the post id.
  late final Command1<String, UserPostDraft> save;

  Future<Result<String>> _save(UserPostDraft draft) async {
    final me = _auth.currentUser;
    if (me == null) return Result.error(Exception('Not signed in'));
    // A recording is never posted by another account.
    if (recorded != null && me.uid != _openedBy) {
      return Result.error(Exception('This recording was thrown away'));
    }
    final post = draft.post;
    // An edit doesn't send the workout, so an older one can't stop it.
    if (post.workout case final w? when post.isNew && !w.isValid) {
      return Result.error(Exception(w.problem));
    }
    if (!post.hasContent && draft.newImages.isEmpty) {
      return Result.error(Exception('Write something or add a photo'));
    }
    return _posts.savePost(draft, me);
  }

  Future<Result<List<NewAttachment>>> pickImages({bool camera = false}) =>
      pickPostImages(_picker, camera: camera);

  /// Whether the composer can take a photo with the camera here.
  bool get canUseCamera => _picker.canUseCamera;

  Future<Result<Uint8List>> imageData(ChatAttachment image) =>
      _downloads[image.path] ??= _posts.downloadImage(image).then((r) {
        if (r is Error) _downloads.remove(image.path);
        return r;
      });

  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    for (final s in _subs) {
      s.cancel();
    }
    save.dispose();
    super.dispose();
  }
}
