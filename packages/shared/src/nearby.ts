// "Near you" on Discover (docs/specifications/contracts/near-you.md): communities to join, teams to follow
// and athletes who chose to be suggested, around a city. Everything here works at city level: no one's exact
// position is stored, logged or returned.
import { z } from "zod";
import type { PublicListing } from "./browse.js";

/** The distances offered, in miles. */
export const nearbyMiles = [10, 25, 50, 100] as const;
export type NearbyMiles = (typeof nearbyMiles)[number];
export const defaultNearbyMiles: NearbyMiles = 25;

/** Most cards of each kind in one answer ("See all" shows them all). */
export const nearbyMax = 50;
/** Most places a search answers with. */
export const placesMax = 8;

/** A city people can look around. */
export interface Place {
  /** Stable id from the place list: what clients keep and send back. */
  id: string;
  /** "Boulder, CO", or "Toronto, Canada" outside the United States. */
  label: string;
}

/**
 * `POST /v1/places/search`: a city's name or a ZIP code. Places travel in bodies, never in URLs, because the
 * hosting platform logs URLs (security review L1).
 */
export const placesSearchRequestSchema = z.strictObject({ q: z.string().trim().min(2).max(60) });
export interface PlacesPage {
  places: Array<Place & { /** "United States", or "ZIP code 80302" when that is what matched. */ detail: string }>;
}

/**
 * `POST /v1/places/nearest`: the city around a device's rough position. A POST so that the position is in no
 * URL (Cloud Run logs those). Clients round to 2 decimals (about a kilometre) first; the server never logs or keeps it.
 */
export const nearestPlaceRequestSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
/** null when no known city is within 60 miles. */
export interface NearestPlace {
  place: Place | null;
}

/** `POST /v1/me/nearby`. */
export const nearbyRequestSchema = z.strictObject({
  place: z.string().trim().min(1).max(40),
  miles: z.number().refine((n): n is NearbyMiles => (nearbyMiles as readonly number[]).includes(n), "Choose 10, 25, 50 or 100 miles."),
});

/** A team or community near the place. */
export interface NearbyListing {
  listing: PublicListing;
  /** Where it is, for the card. */
  place: string;
  /** Whole miles between the two cities; null when it's the same city (the card shows no distance). */
  miles: number | null;
  /** Present when the member already asked to join this community (never on a team, whose button follows): the card shows "Requested". */
  requested?: true;
}

/** An athlete who chose to be suggested. Never a distance. */
export interface NearbyAthlete {
  uid: string;
  name: string;
  username?: string;
  photoUrl?: string;
  place: string;
}

/** The `error.code` of the 400 for a place the list no longer has (a 404 only ever means an older server). */
export const unknownPlaceCode = "unknown_place";

export interface NearbyPage {
  place: Place;
  miles: NearbyMiles;
  /** Nearest first. */
  communities: NearbyListing[];
  teams: NearbyListing[];
  athletes: NearbyAthlete[];
  /** Only when there are no communities and no teams: up to 10 communities beyond [miles] and within 500 miles, nearest first. */
  farther: NearbyListing[];
}

/** `PUT /v1/me/suggest-nearby`: users/{uid}.suggestNearby. Absent means off. Only the API writes it. */
export const suggestNearbyRequestSchema = z.strictObject({ on: z.boolean() });
