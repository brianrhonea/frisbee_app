import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { registerWriteLimits } from "./limits/writes.js";
import { accountRoutes } from "./account/routes.js";
import { AccountGate } from "./account/gate.js";
import { AccountService } from "./account/service.js";
import { TeamDeletion, teamDeletionRoutes } from "./teams/deletion.js";
import { ChatAdmin, chatAdminRoutes } from "./hub/rooms.js";
import { DiscordService, discordRoutes } from "./discord/service.js";
import { PlaybookService, playbookRoutes } from "./playbook/service.js";
import { MeetingService, meetingRoutes } from "./meetings/service.js";
import { type JobVerifier, paymentJobRoutes } from "./payments/jobs.js";
import { PaymentService, type PaymentsConfig, paymentRoutes } from "./payments/service.js";
import { tournamentChatRoutes } from "./tournament_chats/routes.js";
import { TournamentChatService } from "./tournament_chats/service.js";
import type { LiveKitSigner } from "./meetings/signer.js";
import { VideoService, videoRoutes } from "./videos/service.js";
import { VideoExtrasService, videoExtrasRoutes } from "./videos/extras.js";
import { type DraftQueries, listDraftQueries } from "./drafts/repository.js";
import { type DocQueries, listDocQueries } from "./queries.js";
import { draftRoutes } from "./drafts/routes.js";
import { DraftService } from "./drafts/service.js";
import { statsRoutes } from "./stats/routes.js";
import { StatsService } from "./stats/service.js";
import { GroupTournamentService, groupTournamentRoutes } from "./group_tournaments/service.js";
import { tournamentRoutes } from "./tournaments/routes.js";
import { TournamentService } from "./tournaments/service.js";
import type { PublicRankingRepository } from "./rankings/public_repository.js";
import { publicRankingRoutes } from "./rankings/public_routes.js";
import { PublicRankingService } from "./rankings/public_service.js";
import type { PublicTournamentRepository } from "./tournaments/public_repository.js";
import { publicTournamentRoutes } from "./tournaments/public_routes.js";
import { PublicTournamentService } from "./tournaments/public_service.js";
import { AdultVisibility } from "./account/adult_visibility.js";
import { type AccountGateMode, registerAuth, type TokenVerifier, type UserLookup } from "./auth.js";
import { type ClientErrorOptions, clientErrorRoutes } from "./client_errors/routes.js";
import { registerCors } from "./cors.js";
import { errorHandler } from "./errors.js";
import type { BrowseRepository } from "./browse/repository.js";
import type { CalendarRepository } from "./calendar/repository.js";
import { calendarRoutes } from "./calendar/routes.js";
import { CalendarService } from "./calendar/service.js";
import { browseRoutes } from "./browse/routes.js";
import { BrowseService } from "./browse/service.js";
import type { MeRepository } from "./me/repository.js";
import { meRoutes } from "./me/routes.js";
import { MeService } from "./me/service.js";
import { type SuggestedQueries, SuggestedService } from "./me/suggested.js";
import type { ExportRepository } from "./export/repository.js";
import { exportRoutes } from "./export/routes.js";
import { ExportService } from "./export/service.js";
import type { RateLimiter } from "./limits/limiter.js";
import { type LoggerOptions, traceLoggerFactory } from "./logging.js";
import type { HeicDecoder } from "./media/image.js";
import { uploadRoutes } from "./media/routes.js";
import { type TranscodeQueue, UploadService } from "./media/service.js";
import type { ImageChecker } from "./media/vision.js";
import type { MediaStorage } from "./media/storage.js";
import { followListRoutes } from "./follows/list_routes.js";
import type { FollowerQueries } from "./follows/list_queries.js";
import { FollowListService } from "./follows/lists.js";
import { followRoutes } from "./follows/routes.js";
import { ServiceRemover } from "./moderation/remover.js";
import { moderationRoutes } from "./moderation/routes.js";
import { ModerationService } from "./moderation/service.js";
import { ChatExtrasService } from "./hub/chat_extras.js";
import { chatExtrasRoutes } from "./hub/chat_extras_routes.js";
import { TeamPostExtrasService, teamPostExtrasRoutes } from "./hub/team_post_extras.js";
import { hubRoutes } from "./hub/routes.js";
import { HubService } from "./hub/service.js";
import { MemoryRateLimiter } from "./limits/memory.js";
import { nearbyPaths, nearbyRoutes } from "./nearby/routes.js";
import { NearbyService } from "./nearby/service.js";
import { conversationRoutes } from "./messages/routes.js";
import { ConversationService } from "./messages/service.js";
import { FollowService } from "./follows/service.js";
import { PostEditor } from "./posts/editor.js";
import { postEditorRoutes, postRoutes } from "./posts/routes.js";
import { TeamReactionService } from "./hub/team_reactions.js";
import { listReactorQueries } from "./reactions/reactor_queries.js";
import { BlockLookup } from "./moderation/block_lookup.js";
import { CursorCodec } from "./reactions/cursor.js";
import { type ReactorQueries, ReactorService } from "./reactions/reactors.js";
import { reactionRoutes } from "./reactions/routes.js";
import { PostService } from "./posts/service.js";
import type { PersonalCipher } from "./personal/cipher.js";
import { personalRoutes } from "./personal/routes.js";
import { PersonalService, refusalPath } from "./personal/service.js";
import { profileRoutes } from "./profiles/routes.js";
import { ProfileService } from "./profiles/service.js";
import type { DocStore } from "./store.js";
import { ClubAgeGate } from "./teams/club_age.js";
import { MembershipService } from "./teams/membership.js";
import { membershipRoutes } from "./teams/membership_routes.js";
import type { TeamRepository } from "./teams/repository.js";
import { RosterService } from "./teams/roster.js";
import { rosterRoutes, teamHistoryRoutes, teamRoutes } from "./teams/routes.js";
import { TeamHistoryService } from "./teams/history.js";
import { TeamShareService, teamShareRoutes } from "./teams/share.js";
import { TeamService } from "./teams/service.js";
import { apiVersion, versionHeader } from "./version.js";
import { noRevalidate, type Revalidate } from "./web/revalidate.js";

export interface AppDeps {
  verifier: TokenVerifier;
  users: UserLookup;
  teams: TeamRepository;
  /** The website's public reads (`/v1/public/*`); off when not given. */
  /** The signed-in member's dashboard (`/v1/me/home`); off when not given. */
  /** The ordered read behind "who reacted"; with [store], else it lists the documents (tests). */
  reactorQueries?: ReactorQueries;
  /** A secret every instance shares (WEB_SERVER_KEY): seals the "who reacted" page markers. Without one, each process has its own key. */
  cursorSecret?: string;
  me?: { repo: MeRepository; imageUrl: (path: string) => string; /** With [store], enables `GET /v1/me/suggested`. */ suggested?: SuggestedQueries; /** With [store], enables `GET /v1/players/:uid/followers`, `/following` and `/followed-by`. */ followers?: FollowerQueries };
  /** "Download your data" (`GET /v1/me/export`); with [store], else off. */
  exports?: ExportRepository;
  browse?: {
    repo: BrowseRepository;
    limiter: RateLimiter;
    imageUrl: (path: string) => string;
    webServerKey?: string;
    /** Buckets visitors may load profile photos from (photoBuckets); none: Google account photos only. */
    photoBuckets?: string[];
  };
  /** Visitors' tournament pages (`/v1/public/tournaments*`), limited by [browse]'s limiter; off without both. */
  publicTournaments?: PublicTournamentRepository;
  /** Visitors' team rankings (`/v1/public/rankings`), limited by [browse]'s limiter; off without both. */
  publicRankings?: PublicRankingRepository;
  /** Transactional document access; enables the membership, profile and post routes. */
  store?: DocStore;
  /** The draft operations' queries; with [store], else they list documents (tests). */
  draftQueries?: DraftQueries;
  /** Id-only and few-field queries (stats, videos, tournaments); with [store], else they list documents (tests). */
  queries?: DocQueries;
  /** Calendars' queries; with [store], enables the calendar routes (the feed also needs [browse]'s limiter). */
  calendar?: CalendarRepository;
  /** The API's public address, for calendar subscription links (PUBLIC_API_URL). */
  publicUrl?: string;
  /** The website's error reports (`POST /v1/client-errors`); tests pass a sink. */
  clientErrors?: ClientErrorOptions;
  /** Encrypts personal details; with [store], enables /v1/me/personal. Off without one: never stored in the clear. */
  personal?: PersonalCipher;
  /** Cloud Storage; with [store], enables /v1/uploads. */
  media?: MediaStorage;
  heic?: HeicDecoder;
  transcodeQueue?: TranscodeQueue;
  /** SafeSearch on uploaded photos (Cloud Vision); none in tests and with the emulators. */
  images?: ImageChecker;
  enforceAppCheck?: boolean;
  /** "report": the account gate logs account_incomplete and lets writes through. buildApp itself defaults to "enforce"; server.ts passes ACCOUNT_GATE_MODE (startup_env.ts: report only locally when unset, required when deployed). */
  accountGateMode?: AccountGateMode;
  /** true for Fastify's default logger, or pino options (cloudLoggingOptions). */
  logger?: boolean | LoggerOptions;
  now?: () => number;
  /** Checks Cloud Scheduler's calls to the payment jobs (payments/jobs.ts); without it they're off. */
  jobs?: JobVerifier;
  /** Per-caller write limits (registerWriteLimits); off only in tests that make many writes as one caller. */
  writeLimits?: boolean;
  /** Origins browsers may call from (CORS_ORIGINS); none when omitted. */
  corsOrigins?: string[];
  /** Fastify's trustProxy; on Cloud Run, [trustHops] (server.ts). */
  trustProxy?: FastifyServerOptions["trustProxy"];
  /** Throws while the instance can't serve; GET /ready then answers 503. */
  ready?: () => Promise<void>;
  /** Groups request logs by Cloud Trace (X-Cloud-Trace-Context) when set. */
  traceProjectId?: string;
  /** Expires the website's cached public pages after a change (WEB_SITE_URL); off when not given. */
  revalidate?: Revalidate;
  /** Signs meeting and voice tokens (LIVEKIT_*); without it the token routes answer 412. */
  livekit?: LiveKitSigner;
  /** Stripe and Hylite's fee (STRIPE_*, PLATFORM_FEE_*); without it the payment routes say they aren't set up. */
  payments?: PaymentsConfig;
}

/**
 * Trusts the last [hops] entries of X-Forwarded-For. Fastify's own
 * hop-count setting trusts nothing (it can't check the peer), but a Cloud
 * Run instance is only reachable through Google's front end, which appends
 * the caller's address: one hop. Anything left of it came from the client.
 */
export function trustHops(hops: number): (address: string, hop: number) => boolean {
  return (_address, hop) => hop < hops;
}

/** Builds the API. server.ts wires Firebase in; tests pass fakes. */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger: deps.logger ?? false,
    trustProxy: deps.trustProxy ?? false,
    ...(deps.traceProjectId && { childLoggerFactory: traceLoggerFactory(deps.traceProjectId) }),
    // Requests are small JSON; media goes straight to Storage (signed URLs).
    bodyLimit: 64 * 1024,
  });
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "No such endpoint." } }),
  );

  // onRequest hooks run in the order they're added, and one that answers
  // ends the request: readiness probes and CORS preflights never reach auth.
  app.addHook("onRequest", async (req, reply) => {
    if (req.method !== "GET" || req.url !== "/ready") return;
    try {
      await deps.ready?.();
      return reply.send({ ok: true });
    } catch (err) {
      req.log.warn({ err }, "not ready");
      return reply.status(503).send({ ok: false });
    }
  });
  registerCors(app, deps.corsOrigins ?? []);
  registerAuth(app, deps.verifier, deps.enforceAppCheck ?? false, deps.accountGateMode ?? "enforce");
  const writes = new MemoryRateLimiter(deps.now);
  if (deps.writeLimits !== false) registerWriteLimits(app, writes);

  // Every answer says which API version gave it, for tracking changes.
  app.addHook("onSend", async (req, reply) => {
    reply.header(versionHeader, apiVersion);
    // "Near you": refusals too, whichever hook or handler made them.
    if (nearbyPaths.has(req.routeOptions.url ?? "")) reply.header("cache-control", "private, no-store");
  });
  app.get("/health", async () => ({ ok: true, version: apiVersion }));
  clientErrorRoutes(app, { now: deps.now, ...deps.clientErrors });
  const revalidate = deps.revalidate ?? noRevalidate;
  // Club teams' age rule reads birth dates from personal details: none
  // without the key, so club joins are refused rather than unchecked.
  const personal = deps.store && deps.personal ? new PersonalService(deps.store, deps.users, deps.personal, deps.now) : undefined;
  const clubAges = new ClubAgeGate(personal, deps.now);
  // D-1317: legacy accounts without `ageOk` are left out of public results and DMs when enforcing.
  const adults = new AdultVisibility(deps.users, deps.accountGateMode ?? "enforce", deps.now);
  teamRoutes(app, new TeamService(deps.teams, deps.users, deps.now, clubAges));
  // Who the member has blocked, asked about one person at a time and kept for a minute (reactors, suggestions).
  const blockLookup = deps.store ? new BlockLookup(deps.store, undefined, undefined, deps.now) : undefined;
  if (deps.me) {
    const suggested =
      deps.me.suggested && deps.store ? new SuggestedService(deps.store, deps.me.suggested, adults, deps.me.imageUrl, deps.now, blockLookup) : undefined;
    const me = new MeService(deps.me.repo, deps.me.imageUrl, deps.now, blockLookup);
    meRoutes(app, me, deps.writeLimits !== false ? writes : undefined, suggested);
    if (deps.me.followers && deps.store && blockLookup) {
      const queries = deps.queries ?? listDocQueries(deps.store);
      const lists = new FollowListService(deps.store, me, deps.me.repo, queries, deps.me.followers, adults, blockLookup, deps.now);
      followListRoutes(app, lists, deps.writeLimits !== false ? writes : undefined);
    }
  }
  if (deps.browse) {
    const buckets = deps.browse.photoBuckets ?? [];
    const roster = deps.store ? new RosterService(deps.store, buckets, adults) : undefined;
    browseRoutes(app, new BrowseService(deps.browse.repo, deps.browse.imageUrl, deps.now, buckets, adults, blockLookup), { ...deps.browse, roster });
  }
  if (deps.browse && deps.publicTournaments) {
    publicTournamentRoutes(app, new PublicTournamentService(deps.publicTournaments, deps.now), deps.browse);
  }
  if (deps.browse && deps.publicRankings) {
    publicRankingRoutes(app, new PublicRankingService(deps.publicRankings, deps.now), deps.browse);
  }
  if (deps.store) {
    membershipRoutes(app, new MembershipService(deps.store, deps.users, deps.teams, deps.now, undefined, clubAges, deps.queries));
    profileRoutes(app, new ProfileService(deps.store, deps.users), revalidate);
    // Sets the account gate's claims (ageOk, terms) as the records earn them.
    const gate = new AccountGate(deps.store, deps.users, personal, deps.now);
    accountRoutes(app, new AccountService(deps.store, deps.users, deps.media), revalidate, gate);
    const queries = deps.queries ?? listDocQueries(deps.store);
    teamDeletionRoutes(app, new TeamDeletion(deps.store, deps.teams, deps.media, queries));
    if (personal) personalRoutes(app, personal, gate, deps.writeLimits !== false ? writes : undefined);
    if (deps.exports) exportRoutes(app, new ExportService(deps.exports, deps.store, deps.users, personal, deps.now));
    const reads = deps.writeLimits !== false ? writes : undefined;
    nearbyRoutes(app, new NearbyService(deps.store, queries, adults, deps.now), reads);
    const rosterService = new RosterService(deps.store, deps.browse?.photoBuckets ?? [], adults);
    rosterRoutes(app, rosterService, reads);
    teamHistoryRoutes(app, new TeamHistoryService(deps.store, queries, rosterService, adults), reads);
    teamShareRoutes(app, new TeamShareService(deps.store));
    const postService = new PostService(deps.store, deps.users, deps.now);
    postRoutes(app, postService, revalidate, reads);
    const editor = new PostEditor(deps.store, deps.users, deps.media, deps.now);
    postEditorRoutes(app, editor, revalidate);
    reactionRoutes(
      app,
      {
        posts: postService,
        editor,
        team: new TeamReactionService(deps.store, deps.now),
        reactors: new ReactorService(deps.store, deps.reactorQueries ?? listReactorQueries(deps.store), adults, new CursorCodec(deps.cursorSecret), blockLookup),
      },
      reads,
    );
    followRoutes(app, new FollowService(deps.store, deps.users, deps.now));
    const hub = new HubService(deps.store, deps.users, deps.media, deps.now);
    hubRoutes(app, hub, writes);
    chatExtrasRoutes(app, new ChatExtrasService(deps.store, deps.users, deps.now), writes);
    const teamPosts = new TeamPostExtrasService(deps.store, deps.users, deps.now);
    teamPostExtrasRoutes(app, teamPosts, writes);
    const chats = new ChatAdmin(deps.store, deps.teams, deps.media);
    chatAdminRoutes(app, chats, writes);
    discordRoutes(app, new DiscordService(deps.store, chats), writes);
    playbookRoutes(app, new PlaybookService(deps.store), writes);
    meetingRoutes(app, new MeetingService(deps.store, deps.users, deps.teams, deps.livekit, deps.now), writes);
    videoRoutes(app, new VideoService(deps.store, deps.users, deps.media, queries), writes);
    videoExtrasRoutes(app, new VideoExtrasService(deps.store, deps.users, deps.now), writes);
    draftRoutes(app, new DraftService(deps.store, deps.draftQueries ?? listDraftQueries(deps.store)), writes);
    statsRoutes(app, new StatsService(deps.store, queries), writes);
    groupTournamentRoutes(app, new GroupTournamentService(deps.store, deps.teams, queries), writes);
    // Payments first: finishing an event sends its hosts' fees, and deleting one waits for refunds.
    const payments = new PaymentService(deps.store, deps.payments, deps.now, queries);
    tournamentRoutes(app, new TournamentService(deps.store, queries, deps.now, payments), writes);
    paymentRoutes(app, payments, deps.writeLimits !== false ? writes : undefined);
    paymentJobRoutes(app, payments, deps.jobs);
    tournamentChatRoutes(app, new TournamentChatService(deps.store), deps.writeLimits !== false ? writes : undefined);
    const conversations = new ConversationService(deps.store, deps.users, deps.media, deps.now, adults);
    conversationRoutes(app, conversations, writes);
    const setDisabled = deps.users.setDisabled?.bind(deps.users);
    moderationRoutes(
      app,
      new ModerationService(
        deps.store,
        deps.users,
        queries,
        new ServiceRemover(deps.store, editor, hub, teamPosts, conversations),
        setDisabled ? { setDisabled } : undefined,
        // Without a cipher the refusal can't be opened: any record counts (the safe side).
        personal ? (uid) => personal.disabledForAge(uid) : async (uid) => Boolean(await deps.store!.get(refusalPath(uid))),
      ),
      reads,
      revalidate,
    );
    if (deps.calendar) {
      calendarRoutes(app, new CalendarService(deps.store, deps.calendar, deps.now, deps.users), {
        limiter: deps.browse?.limiter,
        publicUrl: deps.publicUrl,
        reads,
      });
    }
    if (deps.media) {
      const uploads = new UploadService(deps.store, deps.media, { heic: deps.heic, queue: deps.transcodeQueue, images: deps.images, now: deps.now });
      uploadRoutes(app, uploads);
    }
  }
  return app;
}
