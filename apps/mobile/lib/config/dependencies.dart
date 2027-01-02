import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import '../ui/posts/view_models/post_routes_viewmodel.dart';

import '../data/repositories/account_gate/account_gate.dart';
import '../data/repositories/calendar/calendar_repository.dart';
import '../data/repositories/calendar/calendar_repository_api.dart';
import '../data/repositories/discord/discord_import_repository.dart';
import '../data/repositories/discord/discord_import_repository_firebase.dart';
import '../data/repositories/voice/voice_repository.dart';
import '../data/repositories/voice/voice_repository_livekit.dart';
import '../data/services/device_calendar_service.dart';
import '../data/services/payment_sheet_service.dart';
import '../data/services/device_permissions.dart';
import '../data/services/callable_client.dart';
import '../data/repositories/auth/auth_repository.dart';
import '../data/repositories/auth/auth_repository_firebase.dart';
import '../data/repositories/agreement/agreement_repository.dart';
import '../data/repositories/team_share/team_share_repository.dart';
import '../data/repositories/personal/personal_repository.dart';
import '../data/repositories/payment/payment_repository.dart';
import '../data/repositories/payment/payment_repository_api.dart';
import '../data/repositories/personal/personal_repository_api.dart';
import '../data/repositories/chat/chat_repository.dart';
import '../data/repositories/chat/chat_repository_firebase.dart';
import '../data/repositories/direct_message/direct_message_repository.dart';
import '../data/repositories/direct_message/direct_message_repository_firebase.dart';
import '../data/repositories/event/event_repository.dart';
import '../data/repositories/event/event_repository_firebase.dart';
import '../data/repositories/follow/follow_repository.dart';
import '../data/repositories/follow/follow_repository_firebase.dart';
import '../data/repositories/group_tournament/group_tournament_repository.dart';
import '../data/repositories/group_tournament/group_tournament_repository_firebase.dart';
import '../data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import '../data/repositories/hosted_tournament/hosted_tournament_repository_firebase.dart';
import '../data/repositories/ranking/ranking_repository.dart';
import '../data/repositories/ranking/ranking_repository_firebase.dart';
import '../data/repositories/meeting/meeting_repository.dart';
import '../data/repositories/meeting/meeting_repository_firebase.dart';
import '../data/repositories/meeting/meeting_settings_repository.dart';
import '../data/repositories/schedule/schedule_settings_repository.dart';
import '../data/repositories/team/team_hints_repository.dart';
import '../data/repositories/team_history/team_history_repository.dart';
import '../data/repositories/discover/discover_repository.dart';
import '../data/repositories/nearby/nearby_repository.dart';
import '../data/repositories/learn/learn_progress_repository.dart';
import '../data/repositories/notification/notification_repository.dart';
import '../data/repositories/notification/notification_repository_firebase.dart';
import '../data/repositories/draft/message_draft_repository.dart';
import '../data/repositories/people/people_repository.dart';
import '../data/repositories/people/people_repository_firebase.dart';
import '../data/repositories/post_comment/post_comment_repository.dart';
import '../data/repositories/post_comment/post_comment_repository_firebase.dart';
import '../data/repositories/profile/profile_repository.dart';
import '../data/repositories/profile/profile_repository_firebase.dart';
import '../data/repositories/route_privacy/route_privacy_repository.dart';
import '../data/repositories/playbook/play_repository.dart';
import '../data/repositories/playbook/play_repository_firebase.dart';
import '../data/repositories/stats/stats_repository.dart';
import '../data/repositories/stats/stats_repository_firebase.dart';
import '../data/repositories/team/team_repository.dart';
import '../data/repositories/team/team_repository_firebase.dart';
import '../data/repositories/team_post/team_post_repository.dart';
import '../data/repositories/team_post/team_post_repository_firebase.dart';
import '../data/repositories/video/video_repository.dart';
import '../data/repositories/video/video_repository_firebase.dart';
import '../data/services/account_service.dart';
import '../data/repositories/user_post/user_post_repository.dart';
import '../data/repositories/user_post/user_post_repository_firebase.dart';
import '../data/services/attachment_storage.dart';
import '../data/services/auth_service.dart';
import '../data/repositories/outbox/outbox_repository.dart';
import '../data/services/api_client.dart';
import '../data/services/connectivity_service.dart';
import '../data/services/outbox_store.dart';
import '../data/services/api_search.dart';
import '../data/services/feature_flags.dart';
import '../data/services/file_picker_service.dart';
import '../data/services/geocoding_service.dart';
import '../data/services/location_service.dart';
import '../data/repositories/workout_recorder/workout_recorder.dart';
import '../data/services/meeting_call.dart';
import '../data/services/meeting_call_livekit.dart';
import '../data/services/meeting_presence.dart';
import '../data/services/meeting_token_service.dart';
import '../data/services/push_service.dart';
import '../data/services/shared_preferences_service.dart';
import '../data/services/youtube_info_service.dart';
import '../data/services/json_cache.dart';
import '../firebase_options.dart';
import '../data/repositories/moderation/moderation_repository.dart';
import '../data/repositories/moderation/moderation_repository_api.dart';
import '../data/repositories/tournament_chat/tournament_chat_repository.dart';
import '../data/repositories/meta_flags/meta_flags_repository.dart';
import '../data/repositories/meta_flags/meta_flags_repository_firebase.dart';
import '../ui/core/ui/cover_art.dart' show CoverBucket;

/// Services and repositories backed by Firebase.
List<SingleChildWidget> get firebaseProviders => [
  ChangeNotifierProvider(create: (_) => FeatureFlags()..start()),
  // meta/flags before sign-in: the minimum-build gate.
  Provider<MetaFlagsRepository>(create: (_) => MetaFlagsRepositoryFirebase()),
  // Last good answers kept on the device (show first, refresh behind).
  Provider<JsonCache>(create: (_) => JsonCache()),
  // The Stall 10 API (apps/api); null when the build has no API_BASE_URL.
  Provider<ApiClient?>(create: (_) => ApiClient.fromEnvironment()),
  Provider(
    create: (context) => CallableClient(
      projectId: DefaultFirebaseOptions.currentPlatform.projectId,
      api: context.read<ApiClient?>(),
    ),
  ),
  Provider(
    create: (context) => ApiSearch(
      functions: context.read<CallableClient>(),
      flags: context.read<FeatureFlags>(),
    ),
  ),
  Provider(create: (_) => AuthService()),
  Provider(
    create: (_) => AccountService(
      projectId: DefaultFirebaseOptions.currentPlatform.projectId,
    ),
  ),
  // Above the auth repository: a provider only finds the ones before it,
  // and signing out stops this phone's notifications.
  Provider(create: (_) => PushService()),
  Provider<NotificationRepository>(
    create: (context) =>
        NotificationRepositoryFirebase(push: context.read<PushService>()),
  ),
  ChangeNotifierProvider<AuthRepository>(
    create: (context) => AuthRepositoryFirebase(
      authService: context.read<AuthService>(),
      accountService: context.read<AccountService>(),
      api: context.read<ApiClient?>(),
      flags: context.read<FeatureFlags>(),
      beforeSignOut: (uid) =>
          context.read<NotificationRepository>().unregisterDevice(uid),
    ),
  ),
  // Reports and blocks; the block list is live for the signed-in user.
  ChangeNotifierProvider<ModerationRepository>(
    create: (context) => ModerationRepositoryApi(
      api: context.read<ApiClient?>(),
      auth: context.read<AuthRepository>(),
    ),
  ),
  // Whether Stall 10 can be reached, and what waits to go out until it can.
  ChangeNotifierProvider<ConnectivityService>(
    create: (context) {
      final api = context.read<ApiClient?>();
      return ConnectivityService.device(api, onResumed: api?.resetConnections);
    },
  ),
  ChangeNotifierProvider<OutboxRepository>(
    lazy: false,
    create: (context) => OutboxRepository(
      store: FileOutboxStore(),
      connectivity: context.read<ConnectivityService>(),
      auth: context.read<AuthRepository>(),
    ),
  ),
  Provider<CalendarRepository>(
    create: (context) => CalendarRepositoryApi(api: context.read<ApiClient?>()),
  ),
  Provider<TournamentChatRepository>(
    create: (context) =>
        TournamentChatRepositoryApi(api: context.read<ApiClient?>()),
  ),
  Provider<PaymentRepository>(
    create: (context) => PaymentRepositoryApi(api: context.read<ApiClient?>()),
  ),
  // The app's own checkout (Stripe's payment sheet); off without a key.
  Provider<PaymentSheetService?>(create: (_) => StripePaymentSheetService()),
  // Nullable, as TeamShareCard reads it (pages built without it skip the card).
  Provider<TeamShareRepository?>(
    create: (context) =>
        TeamShareRepositoryApi(api: context.read<ApiClient?>()),
  ),
  // What the account gate says is missing (verify email, birth date,
  // Terms) and the under-18 dead end. Made at start so a refused write
  // anywhere reaches it: the API client reports into it.
  ChangeNotifierProvider<AccountGate>(
    lazy: false,
    create: (context) {
      final gate = AccountGate(auth: context.read<AuthRepository>());
      context.read<ApiClient?>()?.onAccountIncomplete = (fields) =>
          gate.report(fields.keys);
      return gate;
    },
  ),
  ChangeNotifierProvider<AgreementRepository>(
    create: (context) => AgreementRepositoryApi(
      api: context.read<ApiClient?>(),
      auth: context.read<AuthRepository>(),
      gate: context.read<AccountGate>(),
    ),
  ),
  ChangeNotifierProvider<PersonalDetailsRepository>(
    create: (context) => PersonalDetailsRepositoryApi(
      api: context.read<ApiClient?>(),
      auth: context.read<AuthRepository>(),
      gate: context.read<AccountGate>(),
    ),
  ),
  Provider(create: (_) => AttachmentStorage()),
  // Where the ready-made cover designs are hosted (covers/v1/ in Storage).
  Provider<CoverBucket?>(
    create: (_) =>
        switch (DefaultFirebaseOptions.currentPlatform.storageBucket) {
          final b? when b.isNotEmpty => CoverBucket(b),
          _ => null,
        },
  ),
  Provider<TeamRepository>(
    create: (context) => TeamRepositoryFirebase(
      attachments: context.read<AttachmentStorage>(),
      search: context.read<ApiSearch>(),
      api: context.read<ApiClient?>(),
      flags: context.read<FeatureFlags>(),
    ),
  ),
  Provider<PlayRepository>(create: (_) => PlayRepositoryFirebase()),
  Provider<ProfileRepository>(
    create: (context) => ProfileRepositoryFirebase(
      search: context.read<ApiSearch>(),
      attachments: context.read<AttachmentStorage>(),
      api: context.read<ApiClient?>(),
      flags: context.read<FeatureFlags>(),
    ),
  ),
  Provider<EventRepository>(
    create: (context) =>
        EventRepositoryFirebase(api: context.read<ApiClient?>()),
  ),
  Provider<TeamPostRepository>(
    // Made at start (as are the other four the offline queue sends
    // through), so queued items go out without opening their screens.
    lazy: false,
    create: (context) => TeamPostRepositoryFirebase(
      attachments: context.read<AttachmentStorage>(),
      outbox: context.read<OutboxRepository>(),
      api: context.read<ApiClient?>(),
    ),
  ),
  Provider<UserPostRepository>(
    lazy: false,
    create: (context) => UserPostRepositoryFirebase(
      attachments: context.read<AttachmentStorage>(),
      api: context.read<ApiClient?>(),
      outbox: context.read<OutboxRepository>(),
    ),
  ),
  // Workout routes kept apart from their posts, read as cards are shown and
  // forgotten when the account changes.
  ChangeNotifierProvider(
    create: (context) => PostRoutesViewModel(
      userPostRepository: context.read<UserPostRepository>(),
      authRepository: context.read<AuthRepository>(),
    ),
  ),
  Provider<PostCommentRepository>(
    lazy: false,
    create: (context) => PostCommentRepositoryFirebase(
      api: context.read<ApiClient?>(),
      outbox: context.read<OutboxRepository>(),
    ),
  ),
  // Drafts belong to whoever is signed in, and go when they sign out.
  // Made at start (not lazily on the first chat), so it sees every sign-out.
  Provider<MessageDraftRepository>(
    lazy: false,
    create: (context) => MessageDraftRepositoryPrefs(
      SharedPreferencesService(),
      auth: context.read<AuthRepository>(),
    ),
    dispose: (_, drafts) {
      if (drafts is MessageDraftRepositoryPrefs) drafts.dispose();
    },
  ),
  ChangeNotifierProvider<PeopleRepository>(
    create: (_) => PeopleRepositoryFirebase(),
  ),
  Provider(create: (_) => const DevicePermissions()),
  Provider(create: (_) => const DeviceCalendarService()),
  Provider<FollowRepository>(
    create: (context) =>
        FollowRepositoryFirebase(api: context.read<ApiClient?>()),
  ),
  Provider<VideoRepository>(
    create: (context) =>
        VideoRepositoryFirebase(api: context.read<ApiClient?>()),
  ),
  Provider<YouTubeInfoService>(create: (_) => YouTubeInfoService()),
  Provider<GeocodingService>(create: (_) => GeocodingService()),
  Provider<LocationService>(create: (_) => GeolocatorLocationService()),
  // Places the hidden circles around a posted route's start and finish.
  Provider(create: (_) => RoutePrivacyRepository(SharedPreferencesService())),
  // App-wide so a recording keeps going while the user browses.
  ChangeNotifierProvider(
    create: (context) => WorkoutRecorder(
      location: context.read<LocationService>(),
      // Throws the recording away when the account changes.
      auth: context.read<AuthRepository>(),
    ),
  ),
  Provider<GroupTournamentRepository>(
    create: (_) => GroupTournamentRepositoryFirebase(),
  ),
  Provider<HostedTournamentRepository>(
    create: (context) => HostedTournamentRepositoryFirebase(
      functions: context.read<CallableClient>(),
      api: context.read<ApiClient?>(),
      flags: context.read<FeatureFlags>(),
    ),
  ),
  Provider<RankingRepository>(create: (_) => RankingRepositoryFirebase()),
  Provider<ChatRepository>(
    lazy: false,
    create: (context) => ChatRepositoryFirebase(
      attachments: context.read<AttachmentStorage>(),
      outbox: context.read<OutboxRepository>(),
      api: context.read<ApiClient?>(),
    ),
  ),
  Provider<DirectMessageRepository>(
    lazy: false,
    create: (context) => DirectMessageRepositoryFirebase(
      attachments: context.read<AttachmentStorage>(),
      search: context.read<ApiSearch>(),
      outbox: context.read<OutboxRepository>(),
      api: context.read<ApiClient?>(),
    ),
  ),
  Provider(
    create: (context) => FilePickerService(flags: context.read<FeatureFlags>()),
  ),
  Provider(
    create: (context) => MeetingTokenService(
      projectId: DefaultFirebaseOptions.currentPlatform.projectId,
      api: context.read<ApiClient?>(),
    ),
  ),
  Provider<MeetingRepository>(
    create: (context) =>
        MeetingRepositoryFirebase(tokens: context.read<MeetingTokenService>()),
  ),
  Provider<DiscordImportRepository>(
    create: (context) => DiscordImportRepositoryFirebase(
      functions: context.read<CallableClient>(),
    ),
  ),
  Provider<MeetingMediaService>(create: (_) => LiveKitMediaService()),
  Provider(create: (_) => MeetingPresence()),
  Provider<TeamHintsRepository>(create: (_) => TeamHintsRepositoryPrefs()),
  Provider<LearnProgressRepository>(
    create: (_) => LearnProgressRepositoryPrefs(),
  ),
  Provider<NearbyRepository>(
    create: (context) => NearbyRepositoryApi(
      api: context.read<ApiClient?>(),
      // The same folder as the shared cache, so sign-out clears it, but
      // kept until changed rather than for a week.
      cache: JsonCache(
        maxAge: const Duration(days: 3650),
        shareWith: context.read<JsonCache>(),
      ),
      prefs: SharedPreferencesService(),
    ),
  ),
  Provider<DiscoverRepository>(
    create: (context) => DiscoverRepositoryApi(
      api: context.read<ApiClient?>(),
      cache: context.read<JsonCache>(),
    ),
  ),
  Provider<TeamHistoryRepository>(
    create: (context) =>
        TeamHistoryRepositoryApi(api: context.read<ApiClient?>()),
  ),
  Provider<ScheduleSettingsRepository>(
    create: (_) => ScheduleSettingsRepositoryPrefs(),
  ),
  Provider<MeetingSettingsRepository>(
    create: (_) => MeetingSettingsRepositoryPrefs(SharedPreferencesService()),
  ),
  ChangeNotifierProvider<VoiceRepository>(
    create: (context) => VoiceRepositoryLiveKit(
      functions: context.read(),
      media: context.read(),
      settings: context.read(),
      teams: context.read(),
      chats: context.read(),
      auth: context.read(),
    ),
  ),
  Provider<StatsRepository>(
    create: (context) =>
        StatsRepositoryFirebase(teamRepository: context.read<TeamRepository>()),
  ),
];
