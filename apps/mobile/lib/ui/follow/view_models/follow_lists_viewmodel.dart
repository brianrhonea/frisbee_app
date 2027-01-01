import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../data/repositories/auth/auth_repository.dart';
import '../../../data/repositories/follow/follow_repository.dart';
import '../../../data/repositories/notification/notification_repository.dart';
import '../../../data/repositories/profile/profile_repository.dart';
import '../../../domain/models/follow.dart';
import '../../../domain/models/follow_list.dart';
import '../../../domain/models/player_profile.dart';
import '../../people/view_models/following_viewmodel.dart';
import 'follow_list_viewmodel.dart';

/// The list page: whose it is, the headline counts on its tabs, and the two
/// lists. On the member's own page the Following tab is everything they
/// follow ([myFollowing]), teams and tournaments included.
class FollowListsViewModel extends ChangeNotifier {
  FollowListsViewModel({
    required this.uid,
    required FollowRepository followRepository,
    required ProfileRepository profileRepository,
    required AuthRepository authRepository,
    NotificationRepository? notificationRepository,
  }) : _auth = authRepository {
    final me = authRepository.currentUser?.uid ?? '';
    isMe = uid == me;
    FollowListViewModel list(FollowListKind kind) => FollowListViewModel(
      uid: uid,
      kind: kind,
      me: me,
      followRepository: followRepository,
    );
    followers = list(FollowListKind.followers);
    following = list(FollowListKind.following);
    myFollowing = isMe && notificationRepository != null
        ? FollowingViewModel(
            followRepository: followRepository,
            notificationRepository: notificationRepository,
            authRepository: authRepository,
          )
        : null;
    _subs.add(
      followRepository.watchCounts(FollowTarget.userKey(uid)).listen((c) {
        _counts = c;
        notifyListeners();
      }, onError: (Object _) {}),
    );
    _subs.add(
      profileRepository.watchProfile(uid).listen((p) {
        _profile = p;
        notifyListeners();
      }, onError: (Object _) {}),
    );
  }

  final String uid;
  final AuthRepository _auth;
  late final bool isMe;
  late final FollowListViewModel followers;
  late final FollowListViewModel following;
  late final FollowingViewModel? myFollowing;
  final List<StreamSubscription<Object?>> _subs = [];

  FollowCounts? _counts;
  PlayerProfile? _profile;

  /// Null until they've been read.
  FollowCounts? get counts => _counts;

  /// Their name; empty until the profile has loaded.
  String get name =>
      isMe ? (_auth.currentUser?.label ?? '') : (_profile?.name ?? '');

  /// Whether their profile is private; false until it has loaded.
  bool get isPrivate => _profile?.isPrivate ?? false;

  String? get username =>
      isMe ? _auth.currentUser?.username : _profile?.username;

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    followers.dispose();
    following.dispose();
    myFollowing?.dispose();
    super.dispose();
  }
}
