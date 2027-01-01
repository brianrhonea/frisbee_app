"use client";
// Which place "Near you" looks around, and how far (the contract's two modes).
import type { NearbyMiles, NearestPlace, Place, PlacesPage } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, callApi } from "@/lib/client";
import { locate, type Located, locationPermission } from "@/lib/geolocation";
import { loadPrefs, markAsked, type NearbyPrefs, noPrefs, savePrefs, wasAsked } from "@/lib/nearbyPrefs";

/** The current location's city is worked out again at most this often. */
export const relocateAfterMs = 10 * 60_000;

export const deniedText = "Location is off for Hylite. Turn it on in your browser, or type a city.";
export const unavailableText = "We couldn't get your location. Try again, or type a city.";
export const noCityText = "We couldn't find a city near you. Type a city.";

/** The one question asked by itself, shared: leaving Discover and coming back while it is open doesn't ask twice. */
let asking: Promise<Located> | null = null;

/** The city a profile's Location means: the search's answer only when there is exactly one (never guessed). */
export function profilePlace(places: PlacesPage["places"]): Place | null {
  const only = places.length === 1 ? places[0] : undefined;
  return only ? { id: only.id, label: only.label } : null;
}

export async function nearestPlace(user: User, at: { lat: number; lng: number }): Promise<Place | null> {
  const res = await callApi<NearestPlace>(user, "/v1/places/nearest", { method: "POST", body: { lat: at.lat, lng: at.lng }, timeoutMs: 20_000 });
  return res?.place ?? null;
}

/**
 * [location] is the profile's Location: undefined while it loads, "" when it has none.
 * [finding] is true while there is nothing to show yet but something may come without the member doing anything.
 */
export function useNearPlace(user: User, location: string | undefined) {
  const uid = user.uid;
  const [prefs, setPrefs] = useState<NearbyPrefs>(noPrefs);
  const [finding, setFinding] = useState(true);
  const [fallback, setFallback] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");
  const [missing, setMissing] = useState(false);
  // Bumped by anything the member does: an answer that was on its way by itself is then dropped.
  const turn = useRef(0);
  const alive = useRef(true);
  const started = useRef(false);
  const latest = useRef(prefs);
  // Places the server no longer has: never found again by itself, so forgetting one can't loop.
  const unknown = useRef(new Set<string>());
  const usable = useCallback((place: Place | null) => (place && !unknown.current.has(place.id) ? place : null), []);

  const apply = useCallback(
    (next: NearbyPrefs, keep = true) => {
      latest.current = next;
      setPrefs(next);
      setFinding(false);
      if (keep) savePrefs(uid, next);
    },
    [uid],
  );

  /** The city for a position: a place, null when none is near, undefined when it couldn't be asked. */
  const cityAt = useCallback(
    async (at: Located): Promise<Place | null | undefined> => {
      if (!at.ok) return undefined;
      try {
        return await nearestPlace(user, at);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        return undefined;
      }
    },
    [user],
  );

  /** Finds the place with nothing decided by the member this time: what is saved, else the device, else the profile. */
  const begin = useCallback((saved: NearbyPrefs) => {
    const mine = turn.current;
    const stale = () => !alive.current || turn.current !== mine;
    latest.current = saved;
    if (saved.place && (saved.mode === "chosen" || (Date.now() - saved.at >= 0 && Date.now() - saved.at < relocateAfterMs))) {
      apply(saved, false);
    } else {
      latest.current = { ...saved, place: null };
      setPrefs(latest.current);
      void (async () => {
        const permission = await locationPermission();
        if (stale()) return;
        let at: Located | null = null;
        if (asking) {
          setFinding(false);
          at = await asking;
        } else if (permission === "granted") {
          markAsked();
          at = await locate();
        } else if (permission !== "denied" && !wasAsked()) {
          markAsked();
          // The browser's question may sit unanswered for good: the member can type a city meanwhile.
          setFinding(false);
          asking = locate().finally(() => (asking = null));
          at = await asking;
        }
        if (stale()) return;
        const found = at ? await cityAt(at) : undefined;
        const place = found === undefined ? undefined : usable(found);
        if (stale()) return;
        const refused = permission === "denied" || (at !== null && !at.ok && at.reason === "denied");
        if (place) apply({ ...latest.current, mode: "current", place, at: Date.now() });
        // Couldn't ask this time, and location wasn't refused: the city found before still stands.
        else if (saved.place && !refused && place === undefined) apply({ ...saved, miles: latest.current.miles }, false);
        else setFallback(true);
      })();
    }
  }, [apply, cityAt, usable]);

  useEffect(() => {
    alive.current = true;
    if (!started.current) {
      started.current = true;
      begin(loadPrefs(uid));
    }
    return () => void (alive.current = false);
  }, [uid, begin]);

  // The profile's Location, once it is known.
  useEffect(() => {
    if (!fallback || location === undefined) return;
    const q = location.trim().slice(0, 60);
    if (q.length < 2) {
      setFinding(false);
      return;
    }
    const mine = turn.current;
    const done = (place: Place | null) => {
      if (!alive.current || turn.current !== mine) return;
      // Not saved: it follows the profile, and current location takes over once allowed.
      if (place) apply({ ...latest.current, mode: "current", place, at: 0 }, false);
      else setFinding(false);
      setFallback(false);
    };
    callApi<PlacesPage>(user, `/v1/places?q=${encodeURIComponent(q)}`, { timeoutMs: 20_000 }).then(
      (r) => done(usable(profilePlace(Array.isArray(r?.places) ? r.places : []))),
      (e) => {
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        done(null);
      },
    );
  }, [fallback, location, user, apply, usable]);

  /** A new turn: the member has decided, so nothing on its way by itself applies. */
  const take = useCallback(() => {
    turn.current += 1;
    setFallback(false);
    setFinding(false);
    setMessage("");
    setLocating(false);
    return turn.current;
  }, []);

  /** The server no longer has this place: drop it and start again as if none had been chosen. */
  const forget = useCallback(
    (id: string) => {
      unknown.current.add(id);
      take();
      const next = { ...noPrefs, miles: latest.current.miles };
      savePrefs(uid, next);
      setFinding(true);
      begin(next);
    },
    [uid, take, begin],
  );

  const clearMessage = useCallback(() => setMessage(""), []);

  const choose = useCallback(
    (place: Place, miles: NearbyMiles = latest.current.miles) => {
      take();
      apply({ mode: "chosen", place, miles, at: 0 });
    },
    [apply, take],
  );

  const setMiles = useCallback(
    (miles: NearbyMiles) => {
      const next = { ...latest.current, miles };
      latest.current = next;
      setPrefs(next);
      // A place that came from the profile isn't saved with the distance.
      savePrefs(uid, next.mode === "current" && next.at === 0 ? { ...next, place: null } : next);
    },
    [uid],
  );

  /** "Use my current location". True when it worked. */
  const locateMe = useCallback(
    async (miles?: NearbyMiles): Promise<boolean> => {
      const mine = take();
      setLocating(true);
      markAsked();
      const at = await locate();
      const place = await cityAt(at);
      if (!alive.current || turn.current !== mine) return false;
      setLocating(false);
      if (place) {
        // A distance changed while the browser was looking stays.
        apply({ mode: "current", place, miles: miles ?? latest.current.miles, at: Date.now() });
        return true;
      }
      setMessage(!at.ok ? (at.reason === "denied" ? deniedText : unavailableText) : place === null ? noCityText : unavailableText);
      return false;
    },
    [apply, cityAt, take],
  );

  return { place: prefs.place, miles: prefs.miles, finding, locating, message, missing, setMissing, choose, setMiles, locateMe, clearMessage, forget };
}

export type NearPlace = ReturnType<typeof useNearPlace>;
