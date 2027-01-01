import type { NearbyListing, NearbyPage } from "@stall10/shared";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { User } from "firebase/auth";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
let online = true;
const checkOnline = vi.fn(async () => true);

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/online", () => ({ useOnline: () => online, checkOnline: () => checkOnline(), offlineRetryText: "You're offline. Check your connection and try again." }));
vi.mock("@/lib/swrCache", () => ({ isCurrentMember: () => true }));

import { NearYou } from "@/components/near/NearYou";
import { profilePlace } from "@/components/near/useNearPlace";
import { ApiError } from "@/lib/client";
import { clearNearby, loadPrefs, savePrefs } from "@/lib/nearbyPrefs";

const me = { uid: "me" } as unknown as User;
const denver = { id: "p-den", label: "Denver, CO" };
const boulder = { id: "p-bou", label: "Boulder, CO" };

const listing = (id: string, over: Partial<NearbyListing["listing"]> = {}, miles: number | null = null, place = "Denver, CO"): NearbyListing => ({
  listing: { id, name: id, kind: "community", ...over } as NearbyListing["listing"],
  place,
  miles,
});
const athlete = (uid: string, name: string) => ({ uid, name, place: "Denver, CO" });

function page(over: Partial<NearbyPage> = {}): NearbyPage {
  return {
    place: denver,
    miles: 25,
    communities: [listing("Open Pickup"), listing("Mile High", { requiresApproval: true }), listing("Front Range", { kind: "organization", requiresApproval: true }, 24, "Boulder, CO")],
    teams: [listing("Altitude", { kind: "team", division: "mixed", level: "club" })],
    athletes: [athlete("u1", "Sam Ortiz")],
    farther: [],
    ...over,
  };
}

type Call = { path: string; method: string; body?: unknown };
const calls: Call[] = [];
/** Answers by path; a handler may throw (an ApiError) or return a promise. */
let answers: { nearby: (path: string) => unknown; places: (path: string) => unknown; nearest: () => unknown; act: (c: Call) => unknown };

const geo = vi.fn();
let permission: PermissionState | null = "prompt";
const here = (lat = 39.739236, lng = -104.990251) => geo.mockImplementation((ok: PositionCallback) => ok({ coords: { latitude: lat, longitude: lng } } as GeolocationPosition));
const refuse = (code: number) => geo.mockImplementation((_ok: PositionCallback, no: PositionErrorCallback) => no({ code } as GeolocationPositionError));

function screenWidth(px: number) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: px >= Number(/min-width: (\d+)px/.exec(q)?.[1] ?? Infinity), addEventListener: () => {}, removeEventListener: () => {} }));
}

const paths = (start: string) => calls.filter((c) => c.path.startsWith(start));
const asked = () => paths("/v1/me/nearby").map((c) => c.body);
const searched = () => paths("/v1/places/search").map((c) => (c.body as { q: string }).q);
const show = (location: string | undefined = "", active = true) => render(<NearYou user={me} location={location} active={active} />);
const row = (name: string) => screen.getByRole("list", { name });
const chosen = (over = {}) => savePrefs("me", { mode: "chosen", place: denver, miles: 25, at: 0, ...over });

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  localStorage.clear();
  calls.length = 0;
  online = true;
  permission = "prompt";
  geo.mockReset();
  here();
  checkOnline.mockClear();
  answers = {
    nearby: () => page(),
    places: () => ({ places: [{ ...boulder, detail: "United States" }, { id: "p-bc", label: "Boulder City, NV", detail: "United States" }] }),
    nearest: () => ({ place: denver }),
    act: () => undefined,
  };
  callApi.mockReset();
  callApi.mockImplementation(async (_user: User, path: string, init: { method?: string; body?: unknown } = {}) => {
    const call = { path, method: init.method ?? "GET", body: init.body };
    calls.push(call);
    // The answers are keyed on what is asked for, which travels in the body.
    const body = init.body as { place?: string; miles?: number; q?: string } | undefined;
    if (path === "/v1/me/nearby") return answers.nearby(`${body!.place}|${body!.miles}`);
    if (path === "/v1/places/nearest") return answers.nearest();
    if (path === "/v1/places/search") return answers.places(body!.q!);
    return answers.act(call);
  });
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: geo } });
  Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: async () => (permission === null ? Promise.reject(new Error("no")) : { state: permission }) } });
  screenWidth(375);
});
/** jsdom has no layout: every swipe row is [content] px of cards in [shown] px. */
function rowWidths(content: number, shown: number) {
  Object.defineProperty(HTMLUListElement.prototype, "scrollWidth", { configurable: true, get: () => content });
  Object.defineProperty(HTMLUListElement.prototype, "clientWidth", { configurable: true, get: () => shown });
}
afterEach(() => {
  Reflect.deleteProperty(HTMLUListElement.prototype, "scrollWidth");
  Reflect.deleteProperty(HTMLUListElement.prototype, "clientWidth");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("finding the place", () => {
  it("asks the browser the first time, sends a rounded position in a POST and keeps only the city", async () => {
    show();
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(screen.getByText("Within 25 miles")).toBeInTheDocument();
    expect(geo).toHaveBeenCalledTimes(1);
    expect(geo.mock.calls[0]![2]).toMatchObject({ enableHighAccuracy: false, timeout: 10_000 });
    expect(paths("/v1/places/nearest")).toEqual([{ path: "/v1/places/nearest", method: "POST", body: { lat: 39.74, lng: -104.99 } }]);
    await waitFor(() => expect(asked()[0]).toEqual({ place: "p-den", miles: 25 }));
    expect(paths("/v1/me/nearby")[0]).toMatchObject({ path: "/v1/me/nearby", method: "POST" });
    expect(loadPrefs("me")).toMatchObject({ mode: "current", place: denver });
    const stored = JSON.stringify(localStorage);
    for (const secret of ["39.7", "104.9", "lat", "lng"]) expect(stored).not.toContain(secret);
    expect(calls.filter((c) => c.path.includes("39.7"))).toEqual([]);
  });

  it("asks only once under React's double effects, and still uses the answer", async () => {
    render(
      <StrictMode>
        <NearYou user={me} location="" />
      </StrictMode>,
    );
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(geo).toHaveBeenCalledTimes(1);
  });

  it("never asks by itself again; the button asks", async () => {
    refuse(1);
    const first = show();
    await screen.findByText("Find ultimate near you");
    first.unmount();
    geo.mockClear();
    show();
    await screen.findByText("Find ultimate near you");
    expect(geo).not.toHaveBeenCalled();
    here();
    fireEvent.click(screen.getByRole("button", { name: "Use my current location" }));
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(geo).toHaveBeenCalledTimes(1);
  });

  it("looks again by itself only when permission is granted, and at most every 10 minutes", async () => {
    localStorage.setItem("hylite.near.asked", "1");
    permission = "granted";
    savePrefs("me", { mode: "current", place: boulder, miles: 50, at: Date.now() - 9 * 60_000 });
    const first = show();
    expect(await screen.findByText("Boulder, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(geo).not.toHaveBeenCalled();
    first.unmount();
    savePrefs("me", { mode: "current", place: boulder, miles: 50, at: Date.now() - 11 * 60_000 });
    show();
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(screen.getByText("Within 50 miles")).toBeInTheDocument();
    expect(geo).toHaveBeenCalledTimes(1);
  });

  it("keeps a chosen city, with no location question", async () => {
    chosen({ place: boulder });
    permission = "granted";
    show("Denver, CO");
    expect(await screen.findByText("Boulder, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(geo).not.toHaveBeenCalled();
  });

  it("without the Permissions API asks the first time only, and keeps the last city after that", async () => {
    permission = null;
    const first = show();
    await screen.findByText("Denver, CO", { selector: ".near-bar b" });
    first.unmount();
    geo.mockClear();
    savePrefs("me", { ...loadPrefs("me"), at: 0 });
    show();
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(geo).not.toHaveBeenCalled();
  });

  it.each([
    ["refused", 1],
    ["unavailable", 2],
    ["timed out", 3],
  ])("when the location is %s, falls back to the profile's Location", async (_n, code) => {
    refuse(code);
    answers.places = () => ({ places: [{ ...boulder, detail: "United States" }] });
    show("Boulder, CO");
    expect(await screen.findByText("Boulder, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(paths("/v1/places/search")[0]).toEqual({ path: "/v1/places/search", method: "POST", body: { q: "Boulder, CO" } });
    // It follows the profile: nothing is kept.
    expect(loadPrefs("me").place).toBeNull();
  });

  it("drops an old current-location city once location is refused", async () => {
    savePrefs("me", { mode: "current", place: boulder, miles: 25, at: 0 });
    localStorage.setItem("hylite.near.asked", "1");
    permission = "denied";
    show("");
    expect(await screen.findByText("Find ultimate near you")).toBeInTheDocument();
    expect(screen.getByText("Pick a place to see communities, teams and athletes around it.")).toBeInTheDocument();
    expect(screen.queryByText("Boulder, CO")).toBeNull();
  });

  it("shows the first-visit card when the profile's Location isn't clear, or nearest finds no city", async () => {
    answers.nearest = () => ({ place: null });
    show("Springfield");
    expect(await screen.findByText("Find ultimate near you")).toBeInTheDocument();
    expect(paths("/v1/me/nearby")).toEqual([]);
  });

  it("waits for the profile before falling back", async () => {
    refuse(1);
    answers.places = () => ({ places: [{ ...denver, detail: "United States" }] });
    const view = show(undefined);
    await waitFor(() => expect(geo).toHaveBeenCalled());
    expect(searched()).toEqual([]);
    view.rerender(<NearYou user={me} location="Denver, CO" />);
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
  });

  it("a place the member picks beats an answer still on its way", async () => {
    let arrive!: PositionCallback;
    geo.mockImplementation((ok: PositionCallback) => {
      arrive = ok;
    });
    show();
    const box = await screen.findByRole("combobox", { name: "City or ZIP code" });
    fireEvent.change(box, { target: { value: "Boul" } });
    fireEvent.click(await screen.findByRole("option", { name: /Boulder, CO/ }));
    await act(async () => arrive({ coords: { latitude: 39.7, longitude: -105 } } as GeolocationPosition));
    expect(screen.getByText("Boulder, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(paths("/v1/places/nearest")).toEqual([]);
    expect(loadPrefs("me")).toMatchObject({ mode: "chosen", place: boulder });
  });

  it("takes the profile's Location only when the search has exactly one answer", async () => {
    const one = { ...denver, detail: "United States" };
    expect(profilePlace([one])).toEqual(denver);
    // Even a result named exactly as typed is not taken from among several.
    expect(profilePlace([one, { id: "x", label: "Denver, PA", detail: "" }])).toBeNull();
    expect(profilePlace([])).toBeNull();
    refuse(1);
    answers.places = () => ({ places: [one, { id: "x", label: "Denver, PA", detail: "" }] });
    show("Denver, CO");
    expect(await screen.findByText("Find ultimate near you")).toBeInTheDocument();
    expect(paths("/v1/me/nearby")).toEqual([]);
  });
});

describe("a place the server no longer has", () => {
  const gone = () => {
    throw new ApiError("We don't know that place.", 400, "unknown_place");
  };

  it("is forgotten, and the profile's Location takes over as if none was chosen", async () => {
    chosen({ place: boulder, miles: 50 });
    localStorage.setItem("hylite.near.asked", "1");
    answers.nearby = (path) => (path.startsWith("p-bou") ? gone() : page());
    answers.places = () => ({ places: [{ ...denver, detail: "United States" }] });
    show("Denver, CO");
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    await waitFor(() => row("Teams to follow"));
    expect(screen.getByText("Within 50 miles")).toBeInTheDocument();
    expect(loadPrefs("me")).toMatchObject({ place: null, mode: "current", miles: 50 });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives way to the current location when that is allowed", async () => {
    chosen({ place: boulder });
    permission = "granted";
    answers.nearby = (path) => (path.startsWith("p-bou") ? gone() : page());
    show();
    await waitFor(() => row("Teams to follow"));
    expect(loadPrefs("me")).toMatchObject({ mode: "current", place: denver });
  });

  it("does not go round again when the same place comes back", async () => {
    chosen();
    permission = "granted";
    answers.nearby = gone;
    answers.places = () => ({ places: [{ ...denver, detail: "United States" }] });
    show("Denver, CO");
    expect(await screen.findByText("Find ultimate near you")).toBeInTheDocument();
    expect(paths("/v1/me/nearby")).toHaveLength(1);
  });

  it("any other 400 is an ordinary error and keeps the place", async () => {
    chosen();
    answers.nearby = () => {
      throw new ApiError("Choose 10, 25, 50 or 100 miles.", 400, "invalid");
    };
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose 10, 25, 50 or 100 miles.");
    expect(loadPrefs("me").place).toEqual(denver);
  });
});

describe("cards, rows and states", () => {
  beforeEach(() => chosen());

  it("shows each row with its button and place line, and the GeoNames credit", async () => {
    show();
    expect(await screen.findByRole("heading", { name: "Near you" })).toBeInTheDocument();
    const communities = await waitFor(() => row("Communities to join"));
    expect(within(communities).getByRole("button", { name: "Join: Open Pickup" })).toBeInTheDocument();
    expect(within(communities).getByRole("button", { name: "Ask to join: Mile High" })).toBeInTheDocument();
    expect(within(communities).getByText("Boulder, CO · 24 mi")).toBeInTheDocument();
    expect(within(communities).getAllByText("Denver, CO")).toHaveLength(2);
    expect(within(row("Teams to follow")).getByRole("button", { name: "Follow: Altitude" })).toBeInTheDocument();
    expect(within(row("Teams to follow")).getByText("Mixed · Club")).toBeInTheDocument();
    expect(within(row("Athletes to follow")).getByRole("link", { name: "Sam Ortiz" })).toHaveAttribute("href", "/players/u1");
    expect(within(row("Teams to follow")).getByRole("link", { name: "Altitude" })).toHaveAttribute("href", "/teams/Altitude");
    expect(screen.getByRole("link", { name: "Place data from GeoNames" })).toHaveAttribute("href", "https://www.geonames.org");
    // Only one team and one athlete: nothing more to see.
    expect(screen.queryByRole("button", { name: "See all: Teams to follow" })).toBeNull();
  });

  it("hides an empty row, and shows See all with the same cards and state when there are more than fit", async () => {
    answers.nearby = () => page({ teams: [] });
    rowWidths(900, 343);
    show();
    await waitFor(() => row("Communities to join"));
    expect(screen.queryByRole("list", { name: "Teams to follow" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Join: Open Pickup" }));
    await screen.findByRole("button", { name: "Joined: Open Pickup" });
    fireEvent.click(screen.getByRole("button", { name: "See all: Communities to join" }));
    const dialog = screen.getByRole("dialog", { name: "Communities to join", hidden: true });
    expect(within(dialog).getByRole("button", { name: "Joined: Open Pickup", hidden: true })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close", hidden: true }));
    expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();
  });

  it("on a phone, See all follows whether the cards overflow the row, as the app does", async () => {
    // Three communities that fit: every card is there to see.
    rowWidths(343, 343);
    const view = show();
    await waitFor(() => row("Communities to join"));
    expect(screen.queryByRole("button", { name: /^See all/ })).toBeNull();
    view.unmount();
    rowWidths(344.5, 343);
    show();
    expect(await screen.findByRole("button", { name: "See all: Communities to join" })).toBeInTheDocument();
  });

  it("a phone row holds 20 cards, and See all has them all", async () => {
    answers.nearby = () => page({ communities: Array.from({ length: 23 }, (_, i) => listing(`c${i}`)) });
    show();
    await waitFor(() => expect(within(row("Communities to join")).getAllByRole("listitem")).toHaveLength(20));
    fireEvent.click(screen.getByRole("button", { name: "See all: Communities to join" }));
    const dialog = screen.getByRole("dialog", { name: "Communities to join", hidden: true });
    expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(23);
  });

  it("shows three communities on a computer with See all only past that", async () => {
    screenWidth(1440);
    answers.nearby = () => page({ communities: ["a", "b", "c", "d"].map((n) => listing(n)) });
    show();
    await waitFor(() => expect(within(row("Communities to join")).getAllByRole("listitem")).toHaveLength(3));
    expect(screen.getByRole("button", { name: "See all: Communities to join" })).toBeInTheDocument();
  });

  it.each([
    ["Join: Open Pickup", "/v1/teams/Open%20Pickup/members", "POST", undefined, "Joined: Open Pickup"],
    ["Ask to join: Mile High", "/v1/teams/Mile%20High/join-requests", "POST", undefined, "Requested: Mile High"],
    ["Follow: Altitude", "/v1/follows", "PUT", { type: "team", targetId: "Altitude" }, "Following: Altitude"],
    ["Follow: Sam Ortiz", "/v1/follows", "PUT", { type: "user", targetId: "u1" }, "Following: Sam Ortiz"],
  ])("%s uses the existing call and stays on the card", async (before, path, method, body, after) => {
    answers.act = () => ({ key: "k", status: "following" });
    show();
    fireEvent.click(await screen.findByRole("button", { name: before }));
    const done = await screen.findByRole("button", { name: after });
    expect(calls.at(-1)).toEqual({ path, method, body });
    const count = calls.length;
    fireEvent.click(done);
    expect(calls).toHaveLength(count);
    // The card stays, and the list isn't read again.
    expect(paths("/v1/me/nearby")).toHaveLength(1);
    expect(screen.getByText(after, { selector: "[role=status]" })).toBeInTheDocument();
  });

  it("shows Requested on a group already asked, and does nothing when pressed", async () => {
    answers.nearby = () => page({ communities: [{ ...listing("Mile High", { requiresApproval: true }), requested: true }] });
    show();
    const button = await screen.findByRole("button", { name: "Requested: Mile High" });
    expect(button).toHaveTextContent("Requested");
    expect(button).toHaveAttribute("aria-disabled", "true");
    const count = calls.length;
    fireEvent.click(button);
    expect(calls).toHaveLength(count);
    expect(screen.queryByRole("button", { name: "Ask to join: Mile High" })).toBeNull();
  });

  it("a follow that has to be approved says Requested", async () => {
    answers.act = () => ({ key: "k", status: "requested" });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Follow: Sam Ortiz" }));
    expect(await screen.findByRole("button", { name: "Requested: Sam Ortiz" })).toBeInTheDocument();
  });

  it("shows why a join or follow was refused and can be tried again", async () => {
    answers.act = () => {
      throw new ApiError("Club teams are for players 16 and over", 403);
    };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Join: Open Pickup" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Club teams are for players 16 and over");
    expect(screen.getByRole("button", { name: "Join: Open Pickup" })).not.toHaveAttribute("aria-disabled");
    answers.act = () => {
      throw new Error("boom");
    };
    fireEvent.click(screen.getByRole("button", { name: "Follow: Altitude" }));
    expect(await screen.findByText("Couldn't do that. Try again.")).toBeInTheDocument();
  });

  it("says when nothing is near, offers 100 miles and a pickup community, then Farther away and athletes", async () => {
    answers.nearby = (path) => (path.endsWith("|100") ? page() : page({ communities: [], teams: [], farther: [listing("Far Pickup", {}, 165)] }));
    show();
    expect(await screen.findByText("Nothing within 25 miles yet")).toBeInTheDocument();
    expect(screen.getByText("Look a little farther, or start something for players in Denver.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a pickup community" })).toHaveAttribute("href", "/teams/new?kind=community");
    expect(within(row("Farther away")).getByRole("button", { name: "Join: Far Pickup" })).toBeInTheDocument();
    expect(row("Athletes to follow")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Search within 100 miles" }));
    await waitFor(() => row("Communities to join"));
    expect(screen.getByText("Within 100 miles")).toBeInTheDocument();
    expect(loadPrefs("me").miles).toBe(100);
  });

  it("has no 100-mile button at 100 miles", async () => {
    chosen({ miles: 100 });
    answers.nearby = () => page({ communities: [], teams: [], athletes: [] });
    show();
    await screen.findByText("Nothing within 100 miles yet");
    expect(screen.queryByRole("button", { name: "Search within 100 miles" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows loading, then an error with Retry", async () => {
    let fail!: (e: unknown) => void;
    answers.nearby = () => new Promise((_r, reject) => (fail = reject));
    show();
    expect(await screen.findByText("Looking nearby…")).toBeInTheDocument();
    await act(async () => fail(new ApiError("Something broke.", 500)));
    expect(screen.getByRole("alert")).toHaveTextContent("Something broke.");
    answers.nearby = () => page();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => row("Teams to follow"));
  });

  it("treats an answer that isn't a nearby page as an error", async () => {
    answers.nearby = () => ({});
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load what's near you.");
  });

  it("says when offline and loads once Retry finds the connection", async () => {
    online = false;
    const view = show();
    expect(await screen.findByRole("alert")).toHaveTextContent("You're offline.");
    expect(paths("/v1/me/nearby")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(checkOnline).toHaveBeenCalled();
    online = true;
    view.rerender(<NearYou user={me} location="" />);
    await waitFor(() => row("Teams to follow"));
  });

  it("says when offline before any place is known", async () => {
    localStorage.clear();
    localStorage.setItem("hylite.near.asked", "1");
    online = false;
    show("");
    expect(await screen.findByRole("alert")).toHaveTextContent("You're offline.");
    expect(screen.queryByText("Find ultimate near you")).toBeNull();
  });

  it("goes back to a distance whose answer it holds after another one failed", async () => {
    screenWidth(1440);
    answers.nearby = (path) => {
      if (path.endsWith("|50")) throw new ApiError("No.", 500);
      return page();
    };
    show();
    await waitFor(() => row("Teams to follow"));
    fireEvent.click(screen.getByRole("radio", { name: "50 mi" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("radio", { name: "25 mi" }));
    await waitFor(() => row("Teams to follow"));
  });

  it("ignores an older distance's answer", async () => {
    screenWidth(1440);
    let late!: (p: NearbyPage) => void;
    answers.nearby = (path) => (path.endsWith("|25") ? new Promise((r) => (late = r)) : page({ teams: [listing("Fifty", { kind: "team" })] }));
    show();
    await waitFor(() => expect(paths("/v1/me/nearby")).toHaveLength(1));
    fireEvent.click(screen.getByRole("radio", { name: "50 mi" }));
    await screen.findByRole("button", { name: "Follow: Fifty" });
    await act(async () => late(page()));
    expect(screen.queryByRole("button", { name: "Follow: Altitude" })).toBeNull();
  });

  it("is hidden wholly when the server doesn't have it", async () => {
    answers.nearby = () => {
      throw new ApiError("Not found", 404);
    };
    const view = show();
    await waitFor(() => expect(view.container).toBeEmptyDOMElement());
  });

  it("is hidden when the place routes are missing too", async () => {
    localStorage.clear();
    answers.nearest = () => {
      throw new ApiError("Not found", 404);
    };
    const view = show();
    await waitFor(() => expect(view.container).toBeEmptyDOMElement());
  });

  it("keeps what it holds while hidden by a chip or a search, without asking again", async () => {
    const view = show();
    await waitFor(() => row("Teams to follow"));
    view.rerender(<NearYou user={me} location="" active={false} />);
    expect(screen.queryByRole("heading", { name: "Near you" })).toBeNull();
    view.rerender(<NearYou user={me} location="" active />);
    expect(row("Teams to follow")).toBeInTheDocument();
    expect(paths("/v1/me/nearby")).toHaveLength(1);
  });
});

describe("choosing a location", () => {
  const type = async (box: HTMLElement, text: string) => {
    fireEvent.change(box, { target: { value: text } });
  };

  it("on a phone: a dialog, applied by Show what's nearby", async () => {
    chosen();
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Change location" }));
    const dialog = screen.getByRole("dialog", { name: "Choose a location", hidden: true });
    const inside = within(dialog);
    expect(inside.getByText("We only keep the city. Your exact location is never saved or shown to anyone.")).toBeInTheDocument();
    expect(inside.getByRole("link", { name: "Place data from GeoNames", hidden: true })).toBeInTheDocument();
    await type(inside.getByRole("combobox", { hidden: true }), "Boul");
    fireEvent.click(await inside.findByRole("option", { name: /Boulder, CO/, hidden: true }));
    fireEvent.click(inside.getByRole("radio", { name: "10 mi", hidden: true }));
    expect(paths("/v1/me/nearby")).toHaveLength(1);
    fireEvent.click(inside.getByRole("button", { name: "Show what's nearby", hidden: true }));
    await waitFor(() => expect(asked().at(-1)).toEqual({ place: "p-bou", miles: 10 }));
    expect(loadPrefs("me")).toMatchObject({ mode: "chosen", place: boulder, miles: 10 });
    expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();
  });

  it.each([
    [1, "Location is off for Hylite. Turn it on in your browser, or type a city."],
    [2, "We couldn't get your location. Try again, or type a city."],
    [3, "We couldn't get your location. Try again, or type a city."],
  ])("says so when the button is refused (%i), and keeps the city", async (code, text) => {
    chosen();
    refuse(code);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Change location" }));
    fireEvent.click(screen.getByRole("button", { name: "Use my current location", hidden: true }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(loadPrefs("me").place).toEqual(denver);
  });

  it("the current location closes the dialog and takes over the chosen city", async () => {
    chosen({ place: boulder });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Change location" }));
    fireEvent.click(screen.getByRole("button", { name: "Use my current location", hidden: true }));
    await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
    expect(loadPrefs("me")).toMatchObject({ mode: "current", place: denver });
  });

  it("searches 300 ms after typing, moves with the arrows, picks with Enter and closes with Escape", async () => {
    screenWidth(1440);
    chosen();
    show();
    const box = await screen.findByRole("combobox", { name: "City or ZIP code" });
    expect(box).toHaveValue("Denver, CO");
    vi.useFakeTimers();
    fireEvent.change(box, { target: { value: "Bo" } });
    fireEvent.change(box, { target: { value: "Boul" } });
    await act(async () => void vi.advanceTimersByTime(299));
    expect(searched()).toEqual([]);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(searched()).toEqual(["Boul"]);
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("2 places found.")).toHaveAttribute("role", "status");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(box.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0]!.id);
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("Denver, CO");
    fireEvent.change(box, { target: { value: "Boul" } });
    await act(async () => void vi.advanceTimersByTime(300));
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box).toHaveValue("Boulder, CO");
    expect(loadPrefs("me")).toMatchObject({ mode: "chosen", place: boulder });
  });

  it("ignores answers that arrive out of order", async () => {
    screenWidth(1440);
    chosen();
    const waiting: Record<string, (v: unknown) => void> = {};
    answers.places = (path) => new Promise((r) => (waiting[path] = r));
    show();
    const box = await screen.findByRole("combobox");
    fireEvent.change(box, { target: { value: "Den" } });
    await waitFor(() => expect(waiting.Den).toBeDefined());
    fireEvent.change(box, { target: { value: "Boul" } });
    await waitFor(() => expect(waiting.Boul).toBeDefined());
    await act(async () => waiting.Boul!({ places: [{ ...boulder, detail: "ZIP code 80302" }] }));
    await act(async () => waiting.Den!({ places: [{ ...denver, detail: "United States" }] }));
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Boulder, COZIP code 80302");
  });

  it("says when no place matches or the search fails", async () => {
    screenWidth(1440);
    chosen();
    answers.places = () => ({ places: [] });
    show();
    const box = await screen.findByRole("combobox");
    fireEvent.change(box, { target: { value: "Zzz" } });
    expect((await screen.findAllByText("No places found.")).length).toBeGreaterThan(0);
    answers.places = () => {
      throw new ApiError("Too many searches.", 429);
    };
    fireEvent.change(box, { target: { value: "Zzzz" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many searches.");
  });
});

describe("places stay out of addresses, history and error reports", () => {
  it("through a lookup, a ZIP search and a choice, including failures", async () => {
    screenWidth(1440);
    chosen();
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    const beacon = vi.fn(async () => new Response());
    vi.stubGlobal("fetch", beacon);
    const before = window.location.href;
    show("80302");
    const box = await screen.findByRole("combobox");
    fireEvent.change(box, { target: { value: "80302" } });
    fireEvent.click(await screen.findByRole("option", { name: /Boulder, CO/ }));
    answers.nearby = () => {
      throw new ApiError("Something broke.", 500);
    };
    fireEvent.click(screen.getByRole("radio", { name: "50 mi" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Use my current location" }));
    await waitFor(() => expect(paths("/v1/places/nearest")).toHaveLength(1));
    // Every request's address is fixed text; what was asked for is only in bodies.
    for (const c of calls) expect(["/v1/me/nearby", "/v1/places/search", "/v1/places/nearest"]).toContain(c.path);
    expect(window.location.href).toBe(before);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // Nothing was reported as a client error.
    expect(beacon).not.toHaveBeenCalled();
  });
});

describe("too many requests, and short searches", () => {
  const tooMany = () => {
    throw new ApiError("Too many requests. Try again in a minute.", 429);
  };

  it("nearby: the error with Retry, asked once until Retry", async () => {
    chosen();
    answers.nearby = tooMany;
    const view = show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    view.rerender(<NearYou user={me} location="" />);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(asked()).toHaveLength(1);
    answers.nearby = () => page();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => row("Teams to follow"));
    expect(asked()).toHaveLength(2);
  });

  it("search: the error with Retry", async () => {
    screenWidth(1440);
    chosen();
    answers.places = tooMany;
    show();
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "Boul" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(searched()).toHaveLength(1);
    answers.places = () => ({ places: [{ ...boulder, detail: "United States" }] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("option", { name: /Boulder, CO/ })).toBeInTheDocument();
    expect(searched()).toHaveLength(2);
  });

  it("the profile's Location lookup: the error with Retry", async () => {
    refuse(1);
    answers.places = tooMany;
    show("Denver, CO");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(searched()).toHaveLength(1);
    answers.places = () => ({ places: [{ ...denver, detail: "United States" }] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Denver, CO", { selector: ".near-bar b" })).toBeInTheDocument();
    expect(searched()).toHaveLength(2);
  });

  it("the location button says so", async () => {
    localStorage.setItem("hylite.near.asked", "1");
    answers.nearest = tooMany;
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Use my current location" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    expect(paths("/v1/places/nearest")).toHaveLength(1);
  });

  it("searches only with 2 letters or digits", async () => {
    screenWidth(1440);
    chosen();
    show("- ,.");
    const box = await screen.findByRole("combobox");
    for (const value of ["a", "a.", "- ,", " 8 "]) fireEvent.change(box, { target: { value } });
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(searched()).toEqual([]);
    fireEvent.change(box, { target: { value: "St" } });
    await waitFor(() => expect(searched()).toEqual(["St"]));
  });
});

describe("sign-out", () => {
  it("clears every other account's place and distance, but not that the browser was asked", () => {
    chosen();
    savePrefs("other", { mode: "chosen", place: boulder, miles: 10, at: 0 });
    localStorage.setItem("hylite.near.asked", "1");
    clearNearby("me");
    expect(loadPrefs("me").place).toEqual(denver);
    expect(loadPrefs("other").place).toBeNull();
    clearNearby(null);
    expect(Object.keys(localStorage)).toEqual(["hylite.near.asked"]);
  });
});
