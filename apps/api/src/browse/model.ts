// Copied from firebase/functions/src/browse/model.ts, unchanged below this
// header, while the `browse` callables and the API both serve visitors.
// Keep the two in step until the website stops calling the callables;
// test/browse.model.test.ts is the original test file.

// Pure helpers for the `browse` group: what signed-out visitors to the
// website may see. Everything here decides by allow-list, so a field added
// to a document later stays hidden until it's added here on purpose.

import { createHash } from "node:crypto";

type Data = Record<string, unknown>;

/** Posts, events and listings per page. */
export const pageSize = 20;

/** Upcoming events per call. */
export const eventLimit = 50;

/**
 * The rate-limit key for a visitor: a hash of their IP address, so
 * `limits/` never stores the address itself.
 */
export function visitorKey(ip: string): string {
  return "ip_" + createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

/** The caller's IP: the first X-Forwarded-For hop, else the socket's. */
export function clientIp(forwardedFor: unknown, socketIp: unknown): string {
  const first = typeof forwardedFor === "string" ? forwardedFor.split(",")[0]?.trim() : "";
  if (first) return first;
  return typeof socketIp === "string" && socketIp ? socketIp : "unknown";
}

/** A document id the app could have made; anything else is refused. */
export function validId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

/** A `before` cursor in ms since epoch, or null for the first page. */
export function parseBefore(before: unknown): number | null {
  return typeof before === "number" && Number.isFinite(before) && before > 0 ? before : null;
}

const pick = (d: Data, keys: readonly string[]): Data =>
  Object.fromEntries(keys.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));

const listLength = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

const postFields = [
  "kind",
  "body",
  "links",
  "images",
  "event",
  "repostOf",
  "tournamentKey",
  "tournamentName",
  "authorId",
  "authorName",
  "authorPhotoUrl",
  "commentCount",
  "createdAt",
  "updatedAt",
] as const;

const reactionTypes = ["like", "love", "fire", "clap", "haha", "wow"] as const;

/**
 * A reactions summary ({counts, total, top}) from a stored `reactionCounts`:
 * a copy of summarizeReactions in packages/shared/src/reactions.ts (the
 * functions package can't import it); test/browse.model.test.ts checks the
 * two agree. Unknown types and counts below 1 are dropped.
 */
export function summarizeReactions(stored: unknown): { counts: Record<string, number>; total: number; top: string[] } {
  const counts: Record<string, number> = {};
  let total = 0;
  if (stored && typeof stored === "object") {
    for (const type of reactionTypes) {
      const n = (stored as Record<string, unknown>)[type];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) {
        counts[type] = n;
        total += n;
      }
    }
  }
  const top = reactionTypes
    .filter((t) => counts[t])
    .map((t, i) => ({ t, n: counts[t]!, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, 3)
    .map((x) => x.t as string);
  return { counts, total, top };
}

/** A post's reactions: its `reactionCounts`, or before the backfill its `likedBy` as likes. */
function postReactions(data: Data) {
  if (data.reactionCounts && typeof data.reactionCounts === "object") return summarizeReactions(data.reactionCounts);
  return summarizeReactions({ like: listLength(data.likedBy) });
}

/**
 * A post as visitors see it: who liked or reposted it becomes counts, and a
 * workout keeps its numbers but not its GPS route, which can show where
 * someone lives.
 */
export function postView(data: Data): Data {
  const view = pick(data, postFields);
  const reactions = postReactions(data);
  view.reactions = reactions;
  view.likeCount = reactions.total;
  view.repostCount = listLength(data.repostedBy);
  const workout = data.workout;
  if (data.kind === "workout" && workout && typeof workout === "object") {
    const { route: _route, ...rest } = workout as Data;
    view.workout = rest;
  }
  return view;
}

/** Whose privacy a post depends on: its author and, for a repost, the original's. */
export function postAuthors(data: Data): string[] {
  const ids = [data.authorId];
  const repost = data.repostOf;
  if (repost && typeof repost === "object") ids.push((repost as Data).authorId);
  return ids.filter((id): id is string => typeof id === "string" && id.length > 0);
}

/** Whether a profile document is private (or missing, which hides too). */
export function isPrivateProfile(profile: Data | undefined): boolean {
  return !profile || profile.private === true;
}

let imageBuckets: readonly string[] = [];

/**
 * The Storage buckets imageUrl trusts. Set once at startup; until then (or
 * with an empty list) only Google's lh3 photo host passes: no bucket is
 * trusted until some are configured.
 */
export function configureImageBuckets(buckets: readonly string[]): void {
  imageBuckets = buckets;
}

/**
 * A picture URL visitors' browsers may load: this app's Firebase Storage
 * buckets (see configureImageBuckets) or Google account photos
 * (lh3.googleusercontent.com) only, over https, so a profile can't make
 * every visitor fetch from a server (or a bucket) of its owner's choosing
 * (the rules let owners store any string).
 */
export function imageUrl(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 2000) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return undefined;
    if (u.hostname === "lh3.googleusercontent.com") return u.href;
    let bucket: string | undefined;
    if (u.hostname === "firebasestorage.googleapis.com") bucket = /^\/v0\/b\/([^/]+)\/o\//.exec(u.pathname)?.[1];
    else if (u.hostname === "storage.googleapis.com") bucket = /^\/([^/]+)\//.exec(u.pathname)?.[1];
    else return undefined;
    return bucket && imageBuckets.includes(bucket) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The ready-made cover designs (coverPresets in packages/shared/src/covers.ts;
 * a test keeps this list in step). A chosen design is only passed on when it
 * is one of these, so a stored string can't put anything else on a page.
 */
export const coverPresetIds: readonly string[] = [
  "golden-hour", "night-stadium", "beach-sunset", "misty-morning", "disc-closeup",
  "sunset-huck", "night-game", "beach", "field-lines", "disc-pattern", "park",
  "grad-indigo", "grad-ocean", "grad-sunrise", "grad-dusk",
  "solid-slate", "solid-teal", "solid-amber", "solid-zinc",
  "aerial-field", "golden-hour-disc", "sunset-stadium",
  "twilight-flight", "field-motion", "neon-flight", "summer-flight",
];

/** [card] without a `coverPreset` that isn't one of the designs. */
function knownCover(card: Data): Data {
  if ("coverPreset" in card && !(typeof card.coverPreset === "string" && coverPresetIds.includes(card.coverPreset))) {
    delete card.coverPreset;
  }
  return card;
}

/** A profile's name, pictures (checked by imageUrl), cover design and username. */
function cardOf(profile: Data, fields: string[]): Data {
  const card = pick(profile, fields);
  for (const k of ["photoUrl", "headerUrl"]) {
    if (k in card) {
      const url = imageUrl(card[k]);
      if (url) card[k] = url;
      else delete card[k];
    }
  }
  return knownCover(card);
}

/**
 * [card] without the entries of the hidden official organizations in
 * [hiddenTeams]: `teams` is a list of {id, ...}, `teamStats` is keyed by
 * team id. The callers work the ids out (isHiddenTeam on the team docs).
 */
function withoutHiddenTeams(card: Data, field: "teams" | "teamStats", hiddenTeams: ReadonlySet<string>): Data {
  if (hiddenTeams.size === 0 || !(field in card)) return card;
  const value = card[field];
  if (field === "teams" && Array.isArray(value)) {
    return { teams: value.filter((t) => !hiddenTeams.has(String((t as Data | null)?.id ?? ""))) };
  }
  if (field === "teamStats" && value !== null && typeof value === "object") {
    return { teamStats: Object.fromEntries(Object.entries(value as Data).filter(([id]) => !hiddenTeams.has(id))) };
  }
  return card;
}

/**
 * A profile as visitors see it. A private one shows only who it is, as
 * the app does for people who don't follow them. Teams, stats and games
 * follow the player's own visibility settings.
 */
export function profileView(profile: Data, hiddenTeams: ReadonlySet<string> = new Set()): Data {
  const card = cardOf(profile, ["name", "photoUrl", "headerUrl", "coverPreset", "username"]);
  if (profile.private === true) return { ...card, private: true };
  const visibility = (profile.visibility ?? {}) as Data;
  const shows = (k: string) => visibility[k] !== false;
  return {
    ...card,
    ...pick(profile, ["bio", "pronouns", "hometown", "school", "throwingHand", "playingSince", "summaryUpdatedAt"]),
    visibility: { stats: shows("stats"), teams: shows("teams"), games: shows("games") },
    ...(shows("teams") ? withoutHiddenTeams(pick(profile, ["teams"]), "teams", hiddenTeams) : {}),
    ...(shows("stats") ? pick(profile, ["stats"]) : {}),
    // Per-team stats say which teams they're on, so only with both shown.
    ...(shows("stats") && shows("teams") ? withoutHiddenTeams(pick(profile, ["teamStats"]), "teamStats", hiddenTeams) : {}),
    ...(shows("games") ? pick(profile, ["games"]) : {}),
  };
}

/**
 * A team or group's directory listing as visitors see it. It's already
 * public to anyone signed in (firestore.rules keeps it in step with the
 * team, without a private group's location); search keywords stay behind.
 */
export function listingView(listing: Data): Data {
  return knownCover(pick(listing, [
    "name",
    "division",
    "level",
    "city",
    "kind",
    "description",
    "requiresApproval",
    "location",
    "allowJoinRequests",
    "coverPreset",
  ]));
}

/**
 * A group that approves who joins keeps its posts and events to members
 * (`showsPublic` in firestore.rules).
 */
export function isPrivateGroup(listing: Data | undefined): boolean {
  // Groups and school/club communities that approve who joins (as the rules treat them).
  return (
    !listing || ((listing.kind === "community" || listing.kind === "organization") && listing.requiresApproval === true)
  );
}

/** A team's public event, as `TeamEvent.toPublicMap` writes it. */
export function eventView(event: Data): Data {
  return pick(event, ["title", "type", "startsAt", "endsAt", "location", "notes"]);
}

/** A team post visitors may see: marked public by its team. */
export function isPublicTeamPost(post: Data): boolean {
  return post.public === true;
}

const teamPostFields = ["title", "body", "location", "links", "images", "authorId", "authorName", "public", "tournamentKey", "kind", "score", "commentCount", "createdAt", "updatedAt", "pinnedAt"] as const;

/** A team's public home-page post, with how many reacted (by type) but not who. */
export function teamPostView(post: Data): Data {
  const view = pick(post, teamPostFields);
  const reactions = summarizeReactions(post.reactionCounts);
  if (reactions.total > 0) view.reactions = reactions;
  return view;
}

/** A profile in search results: the card with its cover (validated by cardOf); private ones carry the cover too. */
export function searchProfileView(profile: Data): Data {
  return { ...cardOf(profile, ["name", "photoUrl", "headerUrl", "coverPreset", "username"]), ...(profile.private === true ? { private: true } : {}) };
}
