// "Near you" (docs/specifications/contracts/near-you.md): communities to join, teams to follow and athletes
// who chose to be suggested, around a city. Nothing new is stored about where anything is: a team's place is
// its `city`, a player's their `hometown`, resolved here against the place list.
//
// Answers are never cached. The directory and the opted-in members are read as a whole (field masks, capped, kept a few minutes per
// instance) only to find candidates. Every candidate answered is then read again and checked against what it
// holds now, so opting out, going private, turning a page off, moving or deleting takes effect at once.
import { createHash } from "node:crypto";
import {
  followKey,
  isHiddenTeam,
  type NearbyAthlete,
  type NearbyListing,
  nearbyMax,
  type NearbyMiles,
  type NearbyPage,
  type nearbyRequestSchema,
  type PublicListing,
  publicPageOn,
} from "@stall10/shared";
import type { AdultVisibility } from "../account/adult_visibility.js";
import type { Caller } from "../auth.js";
import { listingView } from "../browse/model.js";
import { hostFields, isDraftedLeagueTeam, isYouthHost } from "../browse/visibility.js";
import { ApiError } from "../errors.js";
import { trustedProfilePhoto } from "../media/photo_url.js";
import { milesBetween } from "../places/fold.js";
import { type Located, type PlaceIndex, places } from "../places/places.js";
import type { DocQueries } from "../queries.js";
import type { Data, DocStore } from "../store.js";
import type { z } from "zod";
import { TtlCache } from "../ttl_cache.js";

/** How long the directory and the opted-in members are reused to find candidates. */
export const nearbyCacheMs = 5 * 60_000;
/** Most documents of each read to find candidates. */
export const nearbyCaps = { listings: 5000, athletes: 5000 };
/** Candidates read again and checked at a time. */
const chunkSize = 60;
/** Most candidates of one row checked for one answer. */
const checkedMax = 150;
/** Most communities beyond the distance, when nothing is within it, and how far beyond it looks. */
export const fartherMax = 10;
export const fartherMiles = 500;

/** A `place` the list doesn't have: the route answers 400 `unknown_place`, never 404. */
export class UnknownPlace extends Error {}

const p = {
  listing: (id: string) => `teamDirectory/${id}`,
  team: (id: string) => `teams/${id}`,
  user: (uid: string) => `users/${uid}`,
  profile: (uid: string) => `profiles/${uid}`,
  limits: (uid: string) => `limits/${uid}`,
  block: (uid: string, other: string) => `users/${uid}/blocks/${other}`,
  follow: (uid: string, key: string) => `users/${uid}/follows/${key}`,
  request: (owner: string, uid: string) => `profiles/${owner}/followRequests/${uid}`,
  joinRequest: (teamId: string, uid: string) => `teams/${teamId}/joinRequests/${uid}`,
};

const listingFields = ["kind", "city", "location", "requiresApproval"] as const;
const teamFields = [...hostFields, "deletingAt", "ownerId", "memberIds"] as const;

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const isGroup = (kind: unknown) => kind === "community" || kind === "organization";
const coordinate = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;

/** Something with a place, as a candidate for one answer. */
interface Candidate {
  id: string;
  place: Located;
}

interface Found {
  id: string;
  /** Straight-line miles from the chosen place; 0 in the same city. */
  distance: number;
}

const distanceBetween = (from: Located, to: Located) => (from.id === to.id ? 0 : milesBetween(from.lat, from.lng, to.lat, to.lng));

/** [candidates] that [within] keeps, nearest first; equally near ones by [rank] (their id without one). */
function ordered(candidates: Candidate[], from: Located, within: (distance: number) => boolean, rank: (id: string) => string = (id) => id): Found[] {
  return candidates
    .map((c) => ({ id: c.id, distance: distanceBetween(from, c.place), rank: rank(c.id) }))
    .filter((c) => within(c.distance))
    .sort((a, b) => a.distance - b.distance || a.rank.localeCompare(b.rank));
}

export class NearbyService {
  private readonly directory: TtlCache<{ communities: Candidate[]; teams: Candidate[] }>;
  private readonly optedIn: TtlCache<Candidate[]>;

  constructor(
    private readonly store: DocStore,
    private readonly queries: DocQueries,
    private readonly adults: AdultVisibility | undefined,
    private readonly now: () => number = Date.now,
    private readonly index: () => PlaceIndex = places,
    private readonly log: (event: Record<string, unknown>) => void = (e) => console.warn(JSON.stringify(e)),
    private readonly caps: { listings: number; athletes: number } = nearbyCaps,
  ) {
    this.directory = new TtlCache(nearbyCacheMs, 1, now);
    this.optedIn = new TtlCache(nearbyCacheMs, 1, now);
  }

  private capped(what: string, count: number, cap: number): void {
    if (count >= cap) this.log({ severity: "WARNING", event: "nearby_cap_hit", what, count });
  }

  /**
   * Where a listing is: its city's text; for a community anyone may join whose city doesn't resolve, the city
   * nearest its public location. A group that approves who joins is never placed by a location.
   */
  private listingPlace(listing: Data): Located | null {
    const city = this.index().resolve(listing.city);
    if (city) return city;
    if (!isGroup(listing.kind) || listing.requiresApproval === true) return null;
    const at = listing.location as Data | null | undefined;
    if (!at || !coordinate(at.lat, 90) || !coordinate(at.lng, 180)) return null;
    return this.index().nearest(at.lat as number, at.lng as number);
  }

  private async loadDirectory() {
    const docs = await this.queries.fields("teamDirectory", listingFields, this.caps.listings);
    this.capped("teamDirectory", docs.length, this.caps.listings);
    const communities: Candidate[] = [];
    const teams: Candidate[] = [];
    for (const d of docs) {
      if (isDraftedLeagueTeam(d.id)) continue;
      const place = this.listingPlace(d.data);
      if (place) (isGroup(d.data.kind) ? communities : teams).push({ id: d.id, place });
    }
    return { communities, teams };
  }

  private async loadOptedIn(): Promise<Candidate[]> {
    const ids = (await this.queries.fields("users", [], this.caps.athletes, { suggestNearby: true })).map((d) => d.id);
    this.capped("users", ids.length, this.caps.athletes);
    const out: Candidate[] = [];
    for (let i = 0; i < ids.length; i += 300) {
      const chunk = ids.slice(i, i + 300);
      const profiles = await this.store.getAll(chunk.map(p.profile), ["hometown", "private"]);
      chunk.forEach((id, n) => {
        const profile = profiles[n];
        const place = profile && profile.private !== true ? this.index().resolve(profile.hometown) : null;
        if (place) out.push({ id, place });
      });
    }
    return out;
  }

  /** The first [max] of [found] that [check] passes, in order, a chunk at a time. */
  private async take<T>(found: Found[], max: number, check: (chunk: Found[]) => Promise<T[]>): Promise<T[]> {
    const out: T[] = [];
    for (let i = 0; i < Math.min(found.length, checkedMax) && out.length < max; i += chunkSize) {
      out.push(...(await check(found.slice(i, Math.min(i + chunkSize, checkedMax)))));
    }
    return out.slice(0, max);
  }

  /**
   * [chunk]'s teams or communities as they are now, without those this caller isn't suggested. What the
   * listing and team doc alone rule out is decided first; only the rest cost reads about the caller.
   */
  private async listings(uid: string, from: Located, group: boolean, within: (d: number) => boolean, chunk: Found[]): Promise<NearbyListing[]> {
    const [listings, teams] = await Promise.all([
      this.store.getAll(chunk.map((c) => p.listing(c.id))),
      this.store.getAll(chunk.map((c) => p.team(c.id)), teamFields),
    ]);
    const passing = chunk.flatMap((c, i) => {
      const listing = listings[i];
      const team = teams[i];
      if (!listing || !team) return [];
      // Youth: a youth team, and (stricter than the public pages) anything else marked youth.
      if (isYouthHost(listing, team) || listing.level === "youth" || team.level === "youth") return [];
      if (isDraftedLeagueTeam(c.id) || team.deletingAt || isHiddenTeam(team)) return [];
      if (!publicPageOn(listing) || !publicPageOn(team)) return [];
      // The listing must say what the team doc says.
      const kind = str(listing.kind) ?? "team";
      if (kind !== (str(team.kind) ?? "team") || (listing.requiresApproval === true) !== (team.requiresApproval === true)) return [];
      if (isGroup(kind) !== group) return [];
      // No owner on record: nothing to check a block against, so not suggested.
      const owner = str(team.ownerId);
      if (!owner || (Array.isArray(team.memberIds) && team.memberIds.includes(uid))) return [];
      const place = this.listingPlace(listing);
      if (!place) return [];
      const distance = distanceBetween(from, place);
      return within(distance) ? [{ id: c.id, listing, owner, place, distance }] : [];
    });
    if (passing.length === 0) return [];
    const owners = [...new Set(passing.map((x) => x.owner))];
    const [follows, asked, blocks, limits] = await Promise.all([
      this.store.getAll(passing.map((x) => p.follow(uid, followKey("team", x.id))), ["type"]),
      // Only a community's button says "Requested".
      group ? this.store.getAll(passing.map((x) => p.joinRequest(x.id, uid)), ["createdAt"]) : Promise.resolve([]),
      this.store.getAll(owners.map((o) => p.block(uid, o)), ["mine"]),
      this.store.getAll(owners.map(p.limits), ["suspended"]),
    ]);
    const refused = new Set(owners.filter((_, i) => blocks[i] != null || limits[i]?.suspended === true));

    const out: Array<NearbyListing & { distance: number }> = [];
    passing.forEach(({ id, listing, owner, place, distance }, i) => {
      if (follows[i] || refused.has(owner)) return;
      const view = { ...listingView(listing), id } as PublicListing;
      // A group that approves who joins never shows where it meets.
      if (listing.requiresApproval === true) delete view.location;
      const miles = place.id === from.id ? null : Math.max(1, Math.round(distance));
      out.push({ listing: view, place: place.label, miles, ...(asked[i] && { requested: true as const }), distance });
    });
    return out.sort((a, b) => a.distance - b.distance || a.listing.id.localeCompare(b.listing.id)).map(({ distance: _distance, ...l }) => l);
  }

  /** [chunk]'s athletes as they are now, without those this caller isn't suggested; cheaper checks first. */
  private async athletes(uid: string, from: Located, miles: number, chunk: Found[]): Promise<NearbyAthlete[]> {
    const ids = chunk.map((c) => c.id).filter((id) => id !== uid);
    if (ids.length === 0) return [];
    const [users, profiles, limits] = await Promise.all([
      this.store.getAll(ids.map(p.user), ["suggestNearby"]),
      this.store.getAll(ids.map(p.profile), ["name", "username", "photoUrl", "private", "hometown"]),
      this.store.getAll(ids.map(p.limits), ["suspended", "mutedUntil"]),
    ]);
    const now = this.now();
    const passing = ids.flatMap((id, i) => {
      const profile = profiles[i];
      if (users[i]?.suggestNearby !== true || !profile || profile.private === true) return [];
      const limit = limits[i];
      if (limit?.suspended === true || (limit?.mutedUntil instanceof Date && limit.mutedUntil.getTime() > now)) return [];
      const place = this.index().resolve(profile.hometown);
      return place && distanceBetween(from, place) <= miles ? [{ id, profile, place }] : [];
    });
    if (passing.length === 0) return [];
    const left = passing.map((x) => x.id);
    const [follows, requests, blocks, unconfirmed] = await Promise.all([
      this.store.getAll(left.map((id) => p.follow(uid, followKey("user", id))), ["type"]),
      this.store.getAll(left.map((id) => p.request(id, uid)), ["createdAt"]),
      this.store.getAll(left.map((id) => p.block(uid, id)), ["mine"]),
      // Fails closed: no claim, no lookup or a failed one all leave the person out.
      this.adults ? this.adults.notConfirmed(left) : Promise.resolve(new Set(left)),
    ]);
    const out: NearbyAthlete[] = [];
    passing.forEach(({ id, profile, place }, i) => {
      if (follows[i] || requests[i] || blocks[i] || unconfirmed.has(id)) return;
      const username = str(profile.username);
      const photoUrl = trustedProfilePhoto(profile.photoUrl, id);
      out.push({
        uid: id,
        name: str(profile.name) ?? "Player",
        ...(username && { username }),
        ...(photoUrl && { photoUrl }),
        place: place.label,
      });
    });
    return out;
  }

  /** `POST /v1/me/nearby`, read and checked afresh each time. */
  async nearby(caller: Caller, request: z.output<typeof nearbyRequestSchema>): Promise<NearbyPage> {
    const { place: placeId, miles } = request;
    // A deleted account's token lasts up to an hour. A complete account always has its document.
    if (!(await this.store.get(p.user(caller.uid)))) throw new ApiError("unauthenticated", "Your session has expired. Sign in again.");
    const from = this.index().get(placeId);
    if (!from) throw new UnknownPlace();
    const uid = caller.uid;
    const [directory, optedIn] = await Promise.all([
      this.directory.get("all", () => this.loadDirectory()),
      this.optedIn.get("all", () => this.loadOptedIn()),
    ]);
    const within = (d: number) => d <= miles;
    // Athletes in one city take turns: a new order each day, so a full row isn't always the same people.
    const day = Math.floor(this.now() / 86_400_000);
    const turn = (id: string) => createHash("sha256").update(`${day}:${id}`).digest("hex");
    const row = (candidates: Candidate[], group: boolean, keep: (d: number) => boolean, max: number) =>
      this.take(ordered(candidates, from, keep), max, (chunk) => this.listings(uid, from, group, keep, chunk));
    const [communities, teams, athletes] = await Promise.all([
      row(directory.communities, true, within, nearbyMax),
      row(directory.teams, false, within, nearbyMax),
      this.take(ordered(optedIn, from, within, turn), nearbyMax, (chunk) => this.athletes(uid, from, miles, chunk)),
    ]);
    const farther = communities.length === 0 && teams.length === 0 ? await row(directory.communities, true, (d) => d > miles && d <= fartherMiles, fartherMax) : [];
    return { place: { id: from.id, label: from.label }, miles: miles as NearbyMiles, communities, teams, athletes, farther };
  }
}
