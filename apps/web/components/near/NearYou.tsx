"use client";
// "Near you" on Discover (docs/specifications/contracts/near-you.md): communities to join, teams to follow
// and athletes who chose to be suggested, around a city. Signed-in members only.
import { type FollowResult, type NearbyMiles, nearbyMiles, type NearbyPage, type Place, unknownPlaceCode } from "@stall10/shared";
import type { User } from "firebase/auth";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, callApi, problem } from "@/lib/client";
import { checkOnline, offlineRetryText, useOnline } from "@/lib/online";
import { Dialog } from "../Dialog";
import { Button } from "../ui/Button";
import { buttonClass } from "../ui/buttonClass";
import { FilterChips } from "../ui/FilterChips";
import { ErrorState, LoadingState } from "../ui/States";
import { locateIcon, pinIcon } from "./icons";
import { type ActionState, type Actions, AthleteCard, ListingCard } from "./NearCards";
import { PlaceSearch } from "./PlaceSearch";
import { type NearPlace, useNearPlace } from "./useNearPlace";
import "./near_you.css";

/** Cards a phone's swipe row holds; the rest are under "See all". */
const swipeMax = 20;

/** Whether the swipe row's cards are wider than it: the app's rule for "See all". Read again as it resizes. */
function useOverflows(row: HTMLElement | null, count: number): boolean {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    if (!row) return;
    // A hidden section measures 0 and 0; the observer reads it again once it shows.
    const measure = () => setOverflows(row.scrollWidth > row.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(row);
    // Larger text widens the cards without resizing the row.
    for (const card of row.children) watch.observe(card);
    return () => watch.disconnect();
  }, [row, count]);
  return overflows;
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (changed) => {
        const m = window.matchMedia?.(query);
        m?.addEventListener("change", changed);
        return () => m?.removeEventListener("change", changed);
      },
      [query],
    ),
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

const within = (miles: number) => `Within ${miles} miles`;
const privacyNote = "We only keep the city. Your exact location is never saved or shown to anyone.";

const credit = (
  <p className="near-credit muted small">
    <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">
      Place data from GeoNames
    </a>
  </p>
);

function Distances({ miles, onChange }: { miles: NearbyMiles; onChange: (m: NearbyMiles) => void }) {
  return (
    <div className="near-far">
      <span aria-hidden="true">How far</span>
      <FilterChips className="near-miles" label="How far" items={nearbyMiles.map((m) => ({ id: String(m), label: `${m} mi` }))} value={String(miles)} onChange={(id) => onChange(Number(id) as NearbyMiles)} />
    </div>
  );
}

function LocationButton({ locating, onClick }: { locating: boolean; onClick: () => void }) {
  return (
    <Button className="near-locate" icon={locateIcon} loading={locating} onClick={onClick}>
      Use my current location
    </Button>
  );
}

const Message = ({ text }: { text: string }) =>
  text ? (
    <p className="form-error near-message" role="alert">
      {text}
    </p>
  ) : null;

/** "Choose a location" (phones): nothing changes until "Show what's nearby" or the current location answers. */
function ChooseDialog({ user, near, onClose }: { user: User; near: NearPlace; onClose: () => void }) {
  const [picked, setPicked] = useState<Place | null>(null);
  const [miles, setMiles] = useState(near.miles);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  const place = picked ?? near.place;
  return (
    <Dialog label="Choose a location" onClose={onClose} className="near-sheet" dismissOnBackdrop>
      <div className="near-sheet-head">
        <h2>Choose a location</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <PlaceSearch user={user} icon="search" value={place?.label ?? ""} onPick={setPicked} onMissing={() => near.setMissing(true)} />
      <LocationButton
        locating={near.locating}
        onClick={() =>
          void near.locateMe(miles).then((ok) => {
            if (ok && open.current) onClose();
          })
        }
      />
      <Message text={near.message} />
      <Distances miles={miles} onChange={setMiles} />
      <Button
        variant="primary"
        disabled={!place}
        onClick={() => {
          // A new place is "a chosen city"; only a new distance keeps the mode.
          if (picked) near.choose(picked, miles);
          else near.setMiles(miles);
          onClose();
        }}
      >
        Show what&apos;s nearby
      </Button>
      <p className="muted small">{privacyNote}</p>
      {credit}
    </Dialog>
  );
}

function Row({ title, count, fit, computer, active, athletes = false, cards }: { title: string; count: number; fit: number; computer: boolean; active: boolean; athletes?: boolean; cards: ReactNode[] }) {
  const [all, setAll] = useState(false);
  const [row, setRow] = useState<HTMLUListElement | null>(null);
  const overflows = useOverflows(row, count);
  if (count === 0) return null;
  // A computer's grid holds [fit]; a phone's row is measured, and never holds more than [swipeMax].
  const more = computer ? count > fit : overflows || count > swipeMax;
  const list = (items: ReactNode[], cls: string, ref?: (el: HTMLUListElement | null) => void) => (
    <ul ref={ref} className={`${cls}${athletes ? " near-athletes" : ""}`} aria-label={title}>
      {items.map((card, i) => (
        <li key={i}>{card}</li>
      ))}
    </ul>
  );
  return (
    <div className="near-row-block">
      <div className="near-row-head">
        <h3>{title}</h3>
        {more && (
          <button type="button" className="link-button near-see-all" aria-label={`See all: ${title}`} onClick={() => setAll(true)}>
            See all
          </button>
        )}
      </div>
      {list(cards.slice(0, computer ? fit : swipeMax), "near-row", setRow)}
      {/* Never left open behind a hidden section: a modal there would leave the page inert. */}
      {all && active && (
        <Dialog label={title} onClose={() => setAll(false)} className="near-sheet near-all" dialogClassName="near-all-dialog" dismissOnBackdrop>
          <div className="near-sheet-head">
            <h2>{title}</h2>
            <button type="button" className="btn btn-small" onClick={() => setAll(false)}>
              Close
            </button>
          </div>
          {list(cards, "near-list")}
        </Dialog>
      )}
    </div>
  );
}

const isPage = (p: unknown): p is NearbyPage => {
  const page = p as Partial<NearbyPage> | null;
  return !!page && Array.isArray(page.communities) && Array.isArray(page.teams) && Array.isArray(page.athletes) && Array.isArray(page.farther);
};

type Loaded = { key: string; page: NearbyPage } | { key: string; error: string; unfinished?: boolean };

/**
 * [location] is the profile's Location (undefined while it loads). [active] is false while a chip or search
 * text hides the section; what it holds is kept.
 */
export function NearYou({ user, location, active = true }: { user: User; location: string | undefined; active?: boolean }) {
  const near = useNearPlace(user, location);
  const { place, miles, setMissing, forget } = near;
  const online = useOnline();
  const computer = useMedia("(min-width: 720px)");
  const wide = useMedia("(min-width: 1024px)");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);
  // Set by "Finish setting up" for the one read that follows it: only that one may open the missing step.
  const finishing = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [state, setState] = useState<Record<string, ActionState>>({});
  const [said, setSaid] = useState("");
  const key = place ? `${place.id}|${miles}` : null;

  useEffect(() => {
    // An answer already held for this place and distance is not asked for again.
    if (!place || !key || !online || (loaded?.key === key && "page" in loaded)) return;
    let live = true;
    const failed = (error: string, unfinished = false) => setLoaded({ key, error, unfinished });
    const routeIfIncomplete = finishing.current;
    finishing.current = false;
    callApi<NearbyPage>(user, "/v1/me/nearby", { method: "POST", body: { place: place.id, miles }, timeoutMs: 30_000, routeIfIncomplete }).then(
      (page) => {
        if (!live) return;
        if (!isPage(page)) return failed("Couldn't load what's near you.");
        setState({});
        setLoaded({ key, page });
      },
      (e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else if (e instanceof ApiError && e.code === unknownPlaceCode) forget(place.id);
        else failed(problem(e, "Couldn't load what's near you."), e instanceof ApiError && e.code === "account_incomplete");
      },
    );
    return () => {
      live = false;
    };
    // [key] stands for the place and distance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, key, online, retry, setMissing, forget]);

  const set = (id: string, next: ActionState) => setState((s) => ({ ...s, [id]: next }));
  async function act(id: string, call: () => Promise<ActionState["done"]>, say: (done: string) => string) {
    set(id, { busy: true });
    setSaid("");
    try {
      const done = await call();
      set(id, { done });
      setSaid(say(done!));
    } catch (e) {
      set(id, { error: problem(e, "Couldn't do that. Try again.") });
    }
  }
  const actions: Actions = {
    state,
    join: (id, name, path, done) =>
      void act(
        id,
        async () => {
          await callApi(user, `/v1/teams/${encodeURIComponent(id)}/${path}`, { method: "POST" });
          return done;
        },
        (d) => `${d}: ${name}`,
      ),
    follow: (type, id, name) =>
      void act(
        id,
        async () => {
          const r = await callApi<FollowResult>(user, "/v1/follows", { method: "PUT", body: { type, targetId: id } });
          return r?.status === "requested" ? "Requested" : "Following";
        },
        (d) => `${d}: ${name}`,
      ),
  };

  if (near.missing) return null;

  const current = loaded && loaded.key === key ? loaded : null;
  const page = current && "page" in current ? current.page : null;
  // Cards in the computer grid's one line.
  const fits = { listings: wide ? 3 : 2, athletes: wide ? 4 : 3 };
  const listings = (title: string, list: NearbyPage["teams"]) => (
    <Row title={title} count={list.length} fit={fits.listings} computer={computer} active={active} cards={list.map((item) => <ListingCard key={item.listing.id} item={item} actions={actions} />)} />
  );
  const search = (overlay: boolean, placeholder?: string) => (
    <PlaceSearch user={user} overlay={overlay} placeholder={placeholder} value={place?.label ?? ""} onPick={(p) => near.choose(p)} onMissing={() => setMissing(true)} />
  );
  const city = place?.label.split(",")[0] ?? "";

  const offline = (
    <ErrorState onRetry={() => void checkOnline().then(() => setRetry((n) => n + 1))} retryLabel="Retry">
      {offlineRetryText}
    </ErrorState>
  );
  let content: ReactNode;
  if (!place && !online) {
    content = offline;
  } else if (!place && near.limited) {
    content = (
      <>
        <ErrorState retryLabel="Retry" onRetry={near.retryProfile}>
          {near.limited}
        </ErrorState>
        {!computer && search(false, "City or ZIP code")}
      </>
    );
  } else if (!place) {
    content = near.finding ? (
      <LoadingState label="Finding your location…" />
    ) : (
      <div className="near-note">
        <h3>Find ultimate near you</h3>
        <p>Pick a place to see communities, teams and athletes around it.</p>
        {!computer && (
          <>
            {search(false, "City or ZIP code")}
            <LocationButton locating={near.locating} onClick={() => void near.locateMe()} />
            {!choosing && <Message text={near.message} />}
            <p className="muted small">{privacyNote}</p>
          </>
        )}
      </div>
    );
  } else if (page) {
    const nothing = page.communities.length === 0 && page.teams.length === 0;
    content = (
      <>
        {!online && (
          <p className="muted small" role="status">
            {offlineRetryText}
          </p>
        )}
        {nothing && (
          <>
            <div className="near-note">
              <h3>Nothing within {miles} miles yet</h3>
              <p>Look a little farther, or start something for players in {city}.</p>
              {miles !== 100 && (
                <Button variant="primary" onClick={() => near.setMiles(100)}>
                  Search within 100 miles
                </Button>
              )}
              <Link className={buttonClass()} href="/teams/new?kind=community">
                Start a pickup community
              </Link>
            </div>
            {listings("Farther away", page.farther)}
          </>
        )}
        {listings("Communities to join", page.communities)}
        {listings("Teams to follow", page.teams)}
        <Row
          title="Athletes to follow"
          athletes
          count={page.athletes.length}
          fit={fits.athletes}
          computer={computer}
          active={active}
          cards={page.athletes.map((a) => (
            <AthleteCard key={a.uid} athlete={a} actions={actions} />
          ))}
        />
      </>
    );
  } else if (!online) {
    content = offline;
  } else if (current && "error" in current) {
    content = (
      <ErrorState
        retryLabel={current.unfinished ? "Finish setting up" : "Retry"}
        onRetry={() => {
          finishing.current = !!current.unfinished;
          setLoaded(null);
          setRetry((n) => n + 1);
        }}
      >
        {current.error}
      </ErrorState>
    );
  } else {
    content = <LoadingState label="Looking nearby…" />;
  }

  return (
    <section className="near" aria-labelledby="near-title" hidden={!active}>
      <h2 className="near-title" id="near-title">
        Near you
      </h2>
      {computer ? (
        <>
          <div className="near-controls">
            {search(true, "City or ZIP code")}
            <Distances miles={miles} onChange={near.setMiles} />
            <LocationButton locating={near.locating} onClick={() => void near.locateMe()} />
          </div>
          <Message text={near.message} />
          <p className="muted small near-privacy">{privacyNote}</p>
        </>
      ) : place ? (
        <div className="near-bar">
          <span className="near-bar-pin">{pinIcon(22)}</span>
          <span className="near-bar-text">
            <b>{place.label}</b>
            <small className="muted">{within(miles)}</small>
          </span>
          <button type="button" className="link-button near-change" aria-label="Change location" onClick={() => (near.clearMessage(), setChoosing(true))}>
            Change
          </button>
        </div>
      ) : null}
      {content}
      {credit}
      <p className="sr-only" role="status">
        {said}
      </p>
      {choosing && !computer && active && <ChooseDialog user={user} near={near} onClose={() => setChoosing(false)} />}
    </section>
  );
}
