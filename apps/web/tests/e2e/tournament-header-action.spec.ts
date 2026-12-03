import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { open, watchErrors } from "./helpers";

// Tournament dashboard A and G1, signed out: the one action under the event info (Log in to apply, with a
// way back) on every tab, and nothing showing LIVE before the first game. Server-rendered event pages ask the
// API (port 8787) for public data, so a stub answers with a synthetic event (no real API, no data), as
// routes.spec.ts does for its 404s. The signed-in half (a team admin's Apply, Not able to register) is in
// tournament-header-action.world.spec.ts, which needs the emulators.

const hour = 3_600_000;
const settings = { format: "poolsSingleElim", playersOnField: 5, poolCount: 1, gameMinutes: 40, breakMinutes: 10, scoreCap: 13, timeoutsPerHalf: 1, fields: 2, startsAt: "2030-06-01T15:00:00.000Z", idealEndsAt: null, laterDays: [], scoring: "cap" };

function page(id: string, status: string, over: Record<string, unknown> = {}) {
  return {
    tournament: {
      id,
      hostId: "h1",
      hostName: "Synthetic Host",
      hostKind: "team",
      hostOfficial: false,
      name: `Synthetic ${id}`,
      startsOn: new Date(Date.now() + 40 * 24 * hour).toISOString(),
      endsOn: null,
      location: "Synthetic Park",
      visibility: "public",
      entryType: "teams",
      teamEntry: false,
      kind: "tournament",
      status,
      bidFee: null,
      divisions: [{ id: "d1", division: "mixed", level: "club" }],
      description: "",
      teamFee: null,
      season: null,
      draftMode: "balanced",
      directorName: null,
      entryDeadline: null,
      ...over,
    },
    divisions: [{ id: "d1", division: "mixed", level: "club", settings, maxTeams: 8, minRoster: null, seeds: [], placements: [], teams: [] }],
    entries: [],
    names: {},
    divisionId: "d1",
    games: [],
  };
}

const events: Record<string, unknown> = {
  "open-event": page("open-event", "registration"),
  "closed-event": page("closed-event", "seeding"),
  // Status live with the first game still ahead, and one whose first game has passed.
  "live-early": page("live-early", "live", { firstGameAt: new Date(Date.now() + 48 * hour).toISOString(), startsOn: new Date(Date.now() + 48 * hour).toISOString() }),
  "live-now": page("live-now", "live", { firstGameAt: new Date(Date.now() - 2 * hour).toISOString(), startsOn: new Date(Date.now() - 2 * hour).toISOString() }),
};

let stub: Server | null = null;

test.describe("event header action (signed out)", () => {
  // One worker runs them all, so the one that owns the stub is the one that closes it.
  test.describe.configure({ mode: "serial" });
  // The stub owns port 8787 for this run, so one project runs it (the routes project binds the port later).
  test.beforeEach(({}, info) => test.skip(info.project.name !== "laptop", "one project owns the stub API port"));
  test.beforeAll(async ({}, info) => {
    if (info.project.name !== "laptop") return;
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const m = /^\/v1\/public\/tournaments\/([^/]+)$/.exec(url.pathname);
      const body = m ? events[decodeURIComponent(m[1])] : undefined;
      res.writeHead(body ? 200 : 404, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify(body ?? { error: { code: "not_found", message: "Not found." } }));
    });
    await new Promise<void>((done) => {
      server.once("error", () => done());
      server.listen(8787, "127.0.0.1", () => {
        stub = server;
        done();
      });
    });
  });
  test.afterAll(async () => {
    await new Promise<void>((done) => (stub ? stub.close(() => done()) : done()));
  });

  test("a visitor gets Log in to apply under the event info, on every tab, and no other way in", async ({ page: p }) => {
    test.setTimeout(120_000);
    const { errors } = watchErrors(p);
    await open(p, "/tournaments/open-event");
    const nav = p.getByRole("navigation", { name: "Sections" });
    for (const tab of ["Overview", "Teams", "Schedule", "Results", "News"]) {
      await nav.getByRole("button", { name: tab }).click();
      const bar = p.getByRole("region", { name: "Registration" });
      const login = bar.getByRole("link", { name: "Log in to apply" });
      await expect(login, tab).toBeVisible();
      await expect(login, tab).toHaveAttribute("href", "/sign-in?next=%2Ftournaments%2Fopen-event");
      // Under the event info: inside the page header, below the title.
      const header = p.locator("header.hosted-head");
      await expect(header.getByRole("heading", { name: "Synthetic open-event" })).toBeVisible();
      await expect(header.getByRole("region", { name: "Registration" })).toBeVisible();
      await expect(p.getByRole("link", { name: /enter a team/i })).toHaveCount(0);
      await expect(p.getByRole("button", { name: /apply|reserve|sign up to play/i })).toHaveCount(0);
      await expect(p.getByRole("link", { name: /apply/i })).toHaveCount(1);
    }
    expect(errors.filter((e) => !/Failed to load resource|ERR_|Firebase|auth\/|Encountered a script tag/i.test(e))).toEqual([]);
  });

  test("Log in to apply opens sign-in with the way back", async ({ page: p }) => {
    await open(p, "/tournaments/open-event");
    await p.getByRole("region", { name: "Registration" }).getByRole("link", { name: "Log in to apply" }).click();
    await expect(p).toHaveURL(/\/sign-in\?next=%2Ftournaments%2Fopen-event$/);
  });

  test("an event that isn't taking entries shows no action", async ({ page: p }) => {
    await open(p, "/tournaments/closed-event");
    await expect(p.getByRole("heading", { name: "Synthetic closed-event" })).toBeVisible();
    await expect(p.getByRole("region", { name: "Registration" })).toHaveCount(0);
  });

  test("live gate: a live event before its first game shows no LIVE pill", async ({ page: p }) => {
    await open(p, "/tournaments/live-early");
    await expect(p.getByRole("heading", { name: "Synthetic live-early" })).toBeVisible();
    await expect(p.locator(".hosted-live-pill")).toHaveCount(0);
    await expect(p.locator("header.hosted-head").getByText("Scheduled")).toBeVisible();
  });

  // Tournament dashboard D1: the viewer registration dashboard on the Overview, for a visitor.
  test("registration dashboard: a visitor sees the event's cards, no team strip, no captains chat, no fee", async ({ page: p }) => {
    await open(p, "/tournaments/open-event");
    await expect(p.getByRole("region", { name: "Key details" })).toBeVisible();
    await expect(p.getByRole("region", { name: "Key details" }).getByText("Format")).toBeVisible();
    await expect(p.getByRole("region", { name: "Divisions" })).toBeVisible();
    await expect(p.getByRole("region", { name: "Divisions" }).getByRole("progressbar", { name: "Club Mixed spots" })).toBeVisible();
    const directions = p.getByRole("link", { name: /Directions/ });
    await expect(directions).toHaveAttribute("href", /google\.com\/maps\/dir\/\?api=1&destination=Synthetic%20Park/);
    await expect(p.getByText("Your team", { exact: false })).toHaveCount(0);
    await expect(p.getByRole("button", { name: /captains/i })).toHaveCount(0);
    await expect(p.getByText(/fee/i)).toHaveCount(0);
    // The tabs and routes stay.
    const nav = p.getByRole("navigation", { name: "Sections" });
    for (const tab of ["Overview", "Teams", "Schedule", "Results", "News"]) await expect(nav.getByRole("button", { name: tab })).toBeVisible();
  });

  test("registration dashboard: a live event keeps its page", async ({ page: p }) => {
    await open(p, "/tournaments/live-now");
    await expect(p.getByRole("region", { name: "Key details" })).toHaveCount(0);
  });

  test("live gate: from its first game the event shows LIVE", async ({ page: p }) => {
    await open(p, "/tournaments/live-now");
    await expect(p.locator("header.hosted-head .hosted-live-pill")).toBeVisible();
  });
});
