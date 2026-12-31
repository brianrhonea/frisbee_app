import { z } from "zod";
import type { ScorePostScore } from "./score_posts.js";
import type { ReactionSummary } from "./reactions.js";

// Responses of the API's public routes (`GET /v1/public/...`): what anyone,
// signed in or not, may see. Built by apps/api/src/browse from the same
// allow-lists as the `browse` Cloud Functions. Dates are ISO 8601 strings.

/** A stored photo with a URL that Storage's rules let anyone read. */
export interface PublicImage {
  path: string;
  name?: string;
  contentType?: string;
  size?: number;
  url: string;
}

export interface PublicWorkout {
  activity?: string;
  durationMinutes?: number;
  durationSeconds?: number;
  distanceKm?: number;
  effort?: number;
  exercises?: Array<{ name: string; sets?: number; reps?: number; weight?: string }>;
}

export interface PublicPostEvent {
  eventId?: string;
  title?: string;
  type?: string;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  teamId?: string;
  teamName?: string;
}

/** A player's post (`posts/{id}`), without who liked or reposted it. */
export interface PublicPost {
  id: string;
  authorId?: string;
  authorName?: string;
  authorPhotoUrl?: string;
  body?: string;
  links?: string[];
  images?: PublicImage[];
  workout?: PublicWorkout;
  event?: PublicPostEvent;
  repostOf?: { postId: string; authorId: string; authorName?: string };
  /**
   * For a repost: the post it shares, as it is now (null once it's deleted
   * or hidden). Likes and reposts of a repost count toward this original.
   */
  original?: PublicPost | null;
  /** "score" for an automatic final-score post (score_posts.ts); any other kind is an ordinary post. */
  kind?: string;
  /** A score post's result; present with kind "score". */
  score?: ScorePostScore;
  tournamentKey?: string;
  tournamentName?: string;
  commentCount?: number;
  /** Everyone who reacted (the original's, for a repost). Missing from an API older than reactions. */
  reactions?: ReactionSummary;
  /** @deprecated Until old app builds are retired: everyone who reacted, as reactions.total. */
  likeCount: number;
  repostCount: number;
  createdAt?: string;
  updatedAt?: string;
}

/** A page of posts; pass `next` back as `before` for the page after. */
export interface PostPage {
  posts: PublicPost[];
  /** Cursor (ms since epoch) for the next page, or null at the end. */
  next: number | null;
}

/** A player's profile; a private one is only its card. */
export interface PublicProfile {
  id: string;
  name?: string;
  username?: string;
  photoUrl?: string;
  /** The wide header photo above the profile picture; shown even on a private profile. */
  headerUrl?: string;
  /** A ready-made cover design id (covers.ts), drawn when there is no headerUrl; absent when none was chosen. */
  coverPreset?: string;
  private?: boolean;
  bio?: string;
  pronouns?: string;
  hometown?: string;
  school?: string;
  throwingHand?: string;
  playingSince?: number;
  visibility?: { stats: boolean; teams: boolean; games: boolean };
  teams?: ProfileTeam[];
  /** Season (the year, e.g. "2026") → totals. */
  stats?: Record<string, StatTotals>;
  /**
   * Team id → season → totals: `stats` split by team, for the profile's
   * Team filter (profileStatsChoice). Only with both stats and teams shown.
   */
  teamStats?: Record<string, Record<string, StatTotals>>;
  /** Newest first, at most 5. */
  games?: ProfileGame[];
}

/** A team on a player's profile (ProfileTeam in the app). */
export interface ProfileTeam {
  id: string;
  name: string;
  kind?: "team" | "community" | "organization";
  subtitle?: string;
  role?: string;
  number?: number;
  position?: string;
}

export interface StatTotals {
  games?: number;
  points?: number;
  goals?: number;
  assists?: number;
  blocks?: number;
  completions?: number;
  throwaways?: number;
  catches?: number;
  drops?: number;
}

export interface ProfileGame {
  date?: string;
  teamName?: string;
  opponent?: string;
  ourScore?: number;
  theirScore?: number;
  /**
   * The player's stat line for the game. The app writes a StatTotals object;
   * profiles saved by very old builds may hold a string. Show neither raw.
   */
  line?: StatTotals | string;
}

export interface ProfilePage extends PostPage {
  profile: PublicProfile;
}

/**
 * A player's profile as a signed-in member sees it (`GET /v1/players/:uid`):
 * a private one in full for the player and the people they let follow
 * them, else [locked] with only its card.
 */
export interface MemberProfilePage extends ProfilePage {
  locked: boolean;
}

/** A team, group or school/club's directory listing. */
export interface PublicListing {
  id: string;
  name?: string;
  division?: string;
  level?: string;
  city?: string;
  kind?: "team" | "community" | "organization";
  description?: string;
  requiresApproval?: boolean;
  location?: { address: string; lat: number; lng: number } | null;
  /** A ready-made cover design id (covers.ts); absent when none was chosen (draw defaultCoverPreset(id)). */
  coverPreset?: string;
  /** Present (false) when the team's "Public team page" is off (publicPageOn in team.ts): its card only. */
  publicPage?: false;
  /** Present (true) when a team takes join requests (allowsJoinRequests in team.ts, F26). */
  allowJoinRequests?: true;
}

export interface PublicTeamPost {
  id: string;
  title?: string;
  body?: string;
  location?: string;
  links?: string[];
  images?: PublicImage[];
  authorId?: string;
  authorName?: string;
  /** "score" for an automatic final-score post (score_posts.ts); any other kind is an ordinary post. */
  kind?: string;
  /** A score post's result; present with kind "score". */
  score?: ScorePostScore;
  tournamentKey?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Pinned by the team's admins (F24, team_posts.ts): shown first under "Pinned". */
  pinnedAt?: string;
  commentCount?: number;
  /** Everyone who reacted. */
  reactions?: ReactionSummary;
}

export interface PublicEvent {
  id: string;
  title?: string;
  type?: string;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  notes?: string;
}

export interface TeamPage {
  team: PublicListing;
  /** Empty for a private group: only members see its posts and events. */
  posts: PublicTeamPost[];
  events: PublicEvent[];
}

export interface PublicTournament {
  id: string;
  groupId?: string;
  tournamentId?: string;
  name?: string;
  startsAt?: string;
  endsOn?: string;
  status?: string;
  format?: string;
}

export interface EventsPage {
  events: Array<PublicEvent & { teamId: string; teamName: string }>;
  tournaments: PublicTournament[];
}

export type SearchKind = "players" | "teams";

export interface SearchPage {
  players: PublicProfile[];
  teams: PublicListing[];
}

/** Longest query `GET /v1/public/teams?q=` takes. */
export const teamSearchMaxLength = 100;

/** Query of `GET /v1/public/teams`: the team finder's words (empty finds nothing). */
export const teamSearchQuerySchema = z.object({
  q: z.string().max(teamSearchMaxLength, "Use a shorter search.").optional(),
});

/**
 * `GET /v1/public/teams?q=`: teams, groups and schools or clubs by name,
 * for anyone (the website's team finder). Listings only, as their public
 * pages show them; never players.
 */
export interface TeamSearchPage {
  teams: PublicListing[];
}

/**
 * A player on a public roster (`GET /v1/public/teams/:id/roster`): the
 * roster's name, number and position. A player linked to a public profile
 * also shows its username and picture; a private profile, or one that
 * hides its teams, nothing more.
 * No ids: visitors can't open players' pages.
 */
export interface PublicRosterPlayer {
  name: string;
  number?: number;
  position?: "handler" | "cutter" | "hybrid";
  username?: string;
  photoUrl?: string;
}

/**
 * An adult team's roster as anyone may see it (rosterIsPublic in
 * team.ts): its players only, not the members list, in the roster's order
 * (by number, then name).
 */
export interface PublicRoster {
  players: PublicRosterPlayer[];
}
