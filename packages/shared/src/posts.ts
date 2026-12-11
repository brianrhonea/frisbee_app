// Liking and reposting players' posts (`posts/{id}`) through the API, as
// the app's PostActions does: liking or reposting a repost acts on its
// original. Checks follow firestore.rules' posts rule.
import { z } from "zod";
import { clean } from "./word_filter.js";
import type { ReactionSummary, ReactionType } from "./reactions.js";

/** Longest repost note (UserPost.body, validString(p.body, 5000)). */
export const repostNoteMax = 5000;

/** Most people a post lists in likedBy or repostedBy (the rule's cap). */
export const postReactionMax = 20000;

/** Most posts one `GET /v1/posts/state` asks about. */
export const postStateLimit = 50;

/** `PUT /v1/posts/:id/repost`: an optional note shown above the original. */
export const repostRequestSchema = z.object({
  note: clean(z.string().max(repostNoteMax, `Keep the note under ${repostNoteMax} characters.`)).optional(),
});

/**
 * After `PUT|DELETE /v1/posts/:id/like`: kept for app builds older than
 * reactions. PUT is a "like" reaction (it replaces another reaction), DELETE
 * removes whatever reaction the caller had. New clients use …/reaction.
 */
export interface LikeResult {
  liked: boolean;
  likeCount: number;
}

/** After `PUT|DELETE /v1/posts/:id/repost`. */
export interface RepostResult {
  reposted: boolean;
  repostCount: number;
}

/**
 * The caller's view of one post's likes and reposts (its original's, for a
 * repost). `canRepost` is false for their own posts.
 */
export interface PostState {
  /**
   * The caller's reaction (null for none) and everyone's; they supersede
   * liked and likeCount. Missing from an API older than reactions.
   */
  myReaction?: ReactionType | null;
  reactions?: ReactionSummary;
  /** @deprecated myReaction != null. */
  liked: boolean;
  reposted: boolean;
  canRepost: boolean;
  /** @deprecated reactions.total. */
  likeCount: number;
  repostCount: number;
}

/** `GET /v1/posts/state?ids=a,b`: by the ids asked about; missing posts are left out. */
export type PostStates = Record<string, PostState>;

/** A repost's document id: one per person per original (firestore.rules' repostPath). */
export const repostId = (originalId: string, uid: string) => `r_${originalId}_${uid}`;

// Writing posts and comments ---------------------------------------------
// The posts rule's validUserPost and the comments rule: what a member writes
// from the website (the app still writes directly until it switches).

/** Longest post body (validString(p.body, 5000)). */
export const postBodyMax = 5000;
/** Most links and photos on a post (UserPost.maxLinks / maxImages). */
export const postLinksMax = 5;
export const postImagesMax = 4;
/** Longest link (validLink). */
export const postLinkMax = 500;
/** Longest comment (validString(body, 1000)). */
export const commentBodyMax = 1000;

/** A photo on a post, as stored (ChatAttachment in the app). */
export interface PostImage {
  path: string;
  name: string;
  contentType: string;
  size: number;
}

/**
 * [text] as an http(s) link, adding `https://` when no scheme is given;
 * null if it isn't a usable web address (no spaces, http or https, a dot
 * in the host, at most [postLinkMax] characters). The composers' check on
 * both platforms (TeamPost.normalizeLink in the app).
 */
export function normalizeLink(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t) ? t : `https://${t}`;
  // The scheme and host (after any user info, before a port or path).
  const m = /^(https?):\/\/(?:[^/?#@]*@)?([^/?#:]*)/i.exec(withScheme);
  if (!m || !m[2].includes(".") || withScheme.length > postLinkMax) return null;
  // The scheme in lower case ("Https://…" too), as the server's check wants.
  return m[1].toLowerCase() + withScheme.slice(m[1].length);
}

const link = z
  .string()
  .trim()
  .max(postLinkMax, `Keep links under ${postLinkMax} characters.`)
  .regex(/^https?:\/\/.+/, "Links start with http:// or https://.");

/** Workout activities (WorkoutActivity in the app; validWorkout's list). */
export const workoutActivities = [
  "run",
  "ride",
  "walk",
  "hike",
  "sprints",
  "throwing",
  "gym",
  "agility",
  "mobility",
  "other",
] as const;
export type WorkoutActivity = (typeof workoutActivities)[number];
export const workoutActivityLabels: Record<WorkoutActivity, string> = {
  run: "Run",
  ride: "Ride",
  walk: "Walk",
  hike: "Hike",
  sprints: "Sprints",
  throwing: "Throwing",
  gym: "Gym",
  agility: "Agility",
  mobility: "Mobility",
  other: "Other",
};
/** Most exercises on a workout (validExercises). */
export const workoutExercisesMax = 20;

/** One line of a workout: "Squat 3 × 5 @ 100" (validExercise). */
export const workoutExerciseSchema = z.strictObject({
  name: z.string().trim().min(1, "Name each exercise.").max(60, "Keep exercise names under 60 characters."),
  sets: z.number().int().min(1).max(100).optional(),
  reps: z.number().int().min(1).max(1000).optional(),
  weight: z.string().trim().max(20, "Keep weights under 20 characters.").optional(),
});

/** Most points on a recorded route (WorkoutRoute.maxPoints), and the longest encoded path (validRoute). */
export const workoutRoutePointsMax = 4000;
export const workoutRoutePathMax = 80000;
/** Most whole-mile / whole-kilometre splits on a route (WorkoutRoute.maxSplits). */
export const workoutRouteSplitsMax = 1000;
/** Fastest average speed a recorded workout may claim, km/h (nothing human-powered gets near it). */
export const workoutRouteMaxKmh = 120;

/**
 * Decodes Google's encoded polyline (5 decimals, as the app's encodePolyline writes it) into [lat, lng] pairs.
 * Null when it is malformed (a character outside the format, a truncated value), has more than [maxPoints]
 * points, or a point is off the globe (latitude within 90, longitude within 180).
 */
export function decodeRoutePath(encoded: string, maxPoints = workoutRoutePointsMax): [number, number][] | null {
  const points: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const read = (): number | null => {
    let shift = 0;
    let result = 0;
    for (;;) {
      if (i >= encoded.length || shift > 30) return null;
      const b = encoded.charCodeAt(i++) - 63;
      if (b < 0 || b > 63) return null;
      result += (b & 0x1f) * 2 ** shift;
      shift += 5;
      if (b < 0x20) break;
    }
    return result % 2 === 1 ? -Math.floor((result + 1) / 2) : result / 2;
  };
  while (i < encoded.length) {
    const dLat = read();
    const dLng = read();
    if (dLat === null || dLng === null) return null;
    lat += dLat;
    lng += dLng;
    if (Math.abs(lat) > 90e5 || Math.abs(lng) > 180e5) return null;
    points.push([lat / 1e5, lng / 1e5]);
    if (points.length > maxPoints) return null;
  }
  return points;
}

const splitSeconds = z.array(z.number().int().min(1).max(86400)).max(workoutRouteSplitsMax).default([]);

/**
 * A recorded GPS route (validRoute; WorkoutRoute in the app): an encoded polyline of 2 to 4000 points, every
 * point on the globe, and the seconds each whole mile and kilometre took.
 */
export const workoutRouteSchema = z.strictObject({
  path: z
    .string()
    .min(1, "The route is empty.")
    .max(workoutRoutePathMax, "That route is too long to share.")
    .superRefine((path, ctx) => {
      const points = decodeRoutePath(path);
      if (!points) ctx.addIssue({ code: "custom", message: "That route isn't valid or has too many points." });
      else if (points.length < 2) ctx.addIssue({ code: "custom", message: "The route is too short to share." });
    }),
  splitsMi: splitSeconds,
  splitsKm: splitSeconds,
  elevationGainM: z.number().min(0).max(20000).optional(),
});
export type WorkoutRoute = z.output<typeof workoutRouteSchema>;

/**
 * A workout (validWorkout): typed in by hand, or recorded with GPS ([durationSeconds] and [route], as the app's
 * Workout.recorded sends them). Minutes 1–1440, seconds 1–86400, distance up to 1000 km, effort 1–10. A route
 * is checked for size, coordinates and a believable average speed.
 */
export const workoutSchema = z
  .strictObject({
    activity: z.enum(workoutActivities),
    durationMinutes: z
      .number()
      .int("Whole minutes only.")
      .min(1, "A workout lasts at least a minute.")
      .max(1440, "A workout lasts at most 24 hours."),
    /** Exact moving time of a recorded workout; [durationMinutes] is this rounded up. */
    durationSeconds: z.number().int().min(1).max(86400, "A workout lasts at most 24 hours.").optional(),
    distanceKm: z.number().positive().max(1000, "Distances go up to 1,000 km.").optional(),
    effort: z.number().int().min(1).max(10).optional(),
    exercises: z
      .array(workoutExerciseSchema)
      .max(workoutExercisesMax, `Add at most ${workoutExercisesMax} exercises.`)
      .default([]),
    route: workoutRouteSchema.optional(),
  })
  .refine(
    (w) => {
      if (!w.route || w.distanceKm === undefined) return true;
      const seconds = w.durationSeconds ?? w.durationMinutes * 60;
      return w.distanceKm / (seconds / 3600) <= workoutRouteMaxKmh;
    },
    { message: "That distance is too far for that time.", path: ["distanceKm"] },
  );
export type WorkoutInput = z.input<typeof workoutSchema>;
export type WorkoutPost = z.output<typeof workoutSchema>;

/** Longest tag key and name on a player's post (validUserPost). */
export const postTournamentKeyMax = 300;
export const postTournamentNameMax = 100;

/** A post's tournament tag: validUserPost's tournamentKey ('tournament_.+', 300) and tournamentName (100). */
export const postTournamentTagSchema = z.strictObject({
  key: z
    .string()
    .max(postTournamentKeyMax)
    .regex(/^tournament_.+$/s, "That isn't a tournament."),
  name: z.string().trim().max(postTournamentNameMax, `Keep the tournament name under ${postTournamentNameMax} characters.`).default(""),
});

/**
 * `POST /v1/posts` (a new text post, or a workout post with [workout]) and `PATCH /v1/posts/:id` (the author
 * edits it). [uploadIds] are finished `post` uploads (`/v1/uploads`, with
 * this post's id as itemId) to add; on an edit, [keepImages] lists the
 * paths of the photos to keep (the rest are deleted). A post needs words
 * or a photo. Workout, event and repost posts only change their words.
 */
export const savePostRequestSchema = z.strictObject({
  /** For a new post: the id the photos were uploaded under (optional otherwise). */
  id: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,128}$/)
    .optional(),
  body: clean(z.string().max(postBodyMax, `Keep posts under ${postBodyMax} characters.`).default("")),
  links: z.array(link).max(postLinksMax, `Add at most ${postLinksMax} links.`).default([]),
  uploadIds: z
    .array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/))
    .max(postImagesMax)
    .default([]),
  keepImages: z.array(z.string().max(1024)).max(postImagesMax).optional(),
  /** New posts only: makes it a workout post. Edits keep the workout as it is. */
  workout: workoutSchema.optional(),
  /**
   * "At a tournament": tags the post with a followed tournament (its follow
   * key and name), so that tournament's followers see it. On an edit,
   * absent keeps the tag and null removes it. Not on reposts.
   */
  tournament: postTournamentTagSchema.nullable().optional(),
  /**
   * New posts only: shares an event (the app's "post it on my profile" when
   * saving one) from a team's schedule ([teamId], whose events the caller
   * manages), from a calendar the caller can edit ([calendarId]; their own
   * uid is My calendar), or from the caller's own (both null). The API
   * copies its details from the stored event.
   */
  shareEvent: z
    .strictObject({
      eventId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
      teamId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,128}$/)
        .nullable(),
      calendarId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,128}$/)
        .nullable()
        .optional(),
    })
    .refine((e) => !(e.teamId && e.calendarId), { message: "Share a team's event or a calendar's, not both." })
    .optional(),
});

/** After `POST /v1/posts` or `PATCH /v1/posts/:id`. */
export interface SavePostResult {
  id: string;
  images: PostImage[];
}

/** `POST /v1/posts/:id/comments`: a comment, or a reply to [replyTo] (a comment id). */
export const commentRequestSchema = z.strictObject({
  /** Picked by the app, so a resend (the offline queue) can't post it twice. */
  id: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,128}$/)
    .optional(),
  body: clean(
    z
      .string()
      .trim()
      .min(1, "Write something first.")
      .max(commentBodyMax, `Keep comments under ${commentBodyMax} characters.`),
  ),
  replyTo: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,128}$/)
    .optional(),
});

/** `PATCH /v1/posts/:id/comments/:commentId`: its author rewrites it. */
export const editCommentRequestSchema = commentRequestSchema.pick({ body: true });

/** After `POST /v1/posts/:id/comments`. */
export interface CommentResult {
  id: string;
}
