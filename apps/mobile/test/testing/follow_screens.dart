// The profile and the list page over fakes, shared by their widget tests,
// goldens and screenshots.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/moderation/moderation_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/follow_list.dart';
import 'package:frisbee_app/domain/models/moderation.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/ui/follow/view_models/follow_lists_viewmodel.dart';
import 'package:frisbee_app/ui/follow/widgets/follow_lists_screen.dart';
import 'package:frisbee_app/ui/profile/view_models/player_profile_viewmodel.dart';
import 'package:frisbee_app/ui/profile/widgets/profile_screen.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';
import 'follow_list_fakes.dart';
import 'moderation_fakes.dart';
import 'social_fakes.dart';

/// Who is looking at whose profile.
enum ProfileCase { public, privateLocked, privateRequested, privateApproved }

/// The member (u1, "Alex") with Maya (public) and Dev (private), and the
/// mock-ups' lists and "Followed by".
class FollowWorld {
  FollowWorld() {
    profiles
      ..viewer = 'u1'
      ..put(_maya)
      ..put(_dev(locked: true));
    follows
      ..counts[FollowTarget.userKey('maya')] = const FollowCounts(
        followers: 214,
        following: 167,
      )
      ..counts[FollowTarget.userKey('dev')] = const FollowCounts(
        followers: 86,
        following: 91,
      )
      ..counts[FollowTarget.userKey('u1')] = const FollowCounts(
        followers: 52,
        following: 61,
      )
      ..followedByAnswers['maya'] = followedBy([
        'samortiz',
        'jopark',
        'alexkim',
      ], count: 8)
      ..followedByAnswers['dev'] = followedBy(['jopark', 'alexkim'], posts: 23)
      ..onList = (uid, kind, _, _) async => switch (kind) {
        FollowListKind.following => followingPage(),
        FollowListKind.followers =>
          uid == 'u1' ? ownFollowersPage() : followersPage(),
      };
  }

  final auth = FakeAuthRepository(user: testUser);
  final follows = FakeFollowRepository();
  final profiles = FakeProfileRepository();
  final teams = FakeTeamRepository();
  final notifications = FakeNotificationRepository();
  BlockList blocks = BlockList.empty;

  static const _maya = PlayerProfile(
    uid: 'maya',
    name: 'Maya Torres',
    username: 'mayatorres',
    details: ProfileDetails(
      hometown: 'Austin, TX',
      pronouns: 'she/her',
      playingSince: 2016,
    ),
  );

  static PlayerProfile _dev({required bool locked}) => PlayerProfile(
    uid: 'dev',
    name: 'Dev Nair',
    username: 'devnair',
    isPrivate: true,
    locked: locked,
  );

  /// Puts Dev the way [which] sees them; returns whose profile to open.
  Future<String> set(ProfileCase which) async {
    if (which == ProfileCase.public) return 'maya';
    profiles.put(_dev(locked: which != ProfileCase.privateApproved));
    if (which == ProfileCase.privateApproved) {
      profiles.allowed.add('dev');
      await follows.follow('u1', const FollowTarget.user('dev', 'Dev Nair'));
    }
    if (which == ProfileCase.privateRequested) {
      await follows.requestFollow(testUser, 'dev');
    }
    return 'dev';
  }

  PlayerProfileViewModel profileViewModel(String uid) {
    final vm = PlayerProfileViewModel(
      uid: uid,
      profileRepository: profiles,
      authRepository: auth,
      teamRepository: teams,
      statsRepository: FakeStatsRepository(),
      directMessageRepository: FakeDirectMessageRepository(),
      followRepository: follows,
      userPostRepository: FakeUserPostRepository(),
      notificationRepository: notifications,
    );
    addTearDown(vm.dispose);
    return vm;
  }

  Widget _provide(Widget child) => MultiProvider(
    providers: [
      Provider<UserPostRepository>.value(value: FakeUserPostRepository()),
      Provider<FollowRepository>.value(value: follows),
      Provider<TeamRepository>.value(value: teams),
      ChangeNotifierProvider<AuthRepository>.value(value: auth),
      ChangeNotifierProvider<ModerationRepository>(
        create: (_) => FakeModerationRepository(blocks: blocks),
      ),
    ],
    child: child,
  );

  Widget profile(String uid) =>
      _provide(PlayerProfileScreen(viewModel: profileViewModel(uid)));

  Widget lists(
    String uid, {
    FollowListKind initial = FollowListKind.followers,
    ConnectivityService? connectivity,
  }) {
    final vm = FollowListsViewModel(
      uid: uid,
      followRepository: follows,
      profileRepository: profiles,
      authRepository: auth,
      notificationRepository: notifications,
    );
    addTearDown(vm.dispose);
    return _provide(
      FollowListsScreen(
        viewModel: vm,
        initial: initial,
        connectivity: connectivity,
      ),
    );
  }
}
