// Calendars (CalendarService) against FakeStore: invites that show nothing
// until accepted, Can view / Can edit, events on any calendar the caller may
// change, and the subscription feed (docs/requirements.md D4). Viewers see
// title, type, time and place, never notes. Events on "My calendar" keep the
// fields firestore.rules' validMine allows, since the app writes them too.
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { BrowseRepository } from "../src/browse/repository.js";
import type { CalendarRepository } from "../src/calendar/repository.js";
import { FirestoreRateLimiter, type RateLimiter } from "../src/limits/limiter.js";
import type { Data } from "../src/store.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 10, 13, 12);

const isoOf = (d: Data): Data =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]));

/** The queries, answered from FakeStore's documents. */
class FakeCalendar implements CalendarRepository {
  constructor(private readonly store: FakeStore) {}
  private calendars() {
    return [...this.store.docs.entries()]
      .filter(([path]) => /^calendars\/[^/]+$/.test(path))
      .map(([path, d]) => ({ id: path.slice("calendars/".length), data: isoOf(d) }));
  }
  async calendarsOf(uid: string, limit: number) {
    return this.calendars()
      .filter((c) => Array.isArray(c.data.memberIds) && c.data.memberIds.includes(uid))
      .slice(0, limit);
  }
  async ownedBy(uid: string, limit: number) {
    return this.calendars().filter((c) => c.data.ownerId === uid).slice(0, limit);
  }
  async eventsBetween(collection: string, from: number, to: number, limit: number) {
    const prefix = `${collection}/`;
    return [...this.store.docs.entries()]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
      .map(([path, d]) => ({ id: path.slice(prefix.length), data: d }))
      .filter(({ data }) => {
        const t = (data.startsAt as Date).getTime();
        return t >= from && t < to;
      })
      .sort((a, b) => (a.data.startsAt as Date).getTime() - (b.data.startsAt as Date).getTime())
      .slice(0, limit)
      .map(({ id, data }) => ({ id, data: isoOf(data) }));
  }
}

class FakeLimiter implements RateLimiter {
  allow = true;
  keys: string[] = [];
  async admit(key: string) {
    this.keys.push(key);
    return this.allow;
  }
}

function setup() {
  const store = new FakeStore(() => now);
  const users = new FakeUsers();
  const limiter = new FakeLimiter();
  const app = buildApp({
    verifier: new FakeVerifier(),
    users,
    teams: new FakeTeamRepository(),
    store,
    calendar: new FakeCalendar(store),
    browse: { repo: {} as BrowseRepository, limiter, imageUrl: (p) => p },
    publicUrl: "https://api.stall10.test",
    now: () => now,
  });
  const call = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: object, uid: string | null = "me") =>
    app.inject({
      method,
      url,
      ...(body && { payload: body }),
      headers: uid ? { authorization: `Bearer token:${uid}` } : {},
    });
  return { store, limiter, call, app, users };
}

const event = {
  title: " Track session ",
  type: "workout",
  startsAt: "2026-11-15T17:00:00.000Z",
  endsAt: "2026-11-15T18:00:00.000Z",
  location: "High school track",
  notes: "Knee still sore — go easy",
};
const week = "from=2026-11-13T00:00:00.000Z&to=2026-11-20T00:00:00.000Z";

let s: ReturnType<typeof setup>;
beforeEach(() => {
  s = setup();
  s.store.put("profiles/me", { adult: true, name: "Mia Member", username: "mia" });
  s.store.put("profiles/pat", { adult: true, name: "Pat Player", username: "pat", photoUrl: "https://lh3.googleusercontent.com/a/p" });
  s.store.put("profiles/sam", { adult: true, name: "Sam Sub" });
});

async function newCalendar(name = "Training", uid = "me"): Promise<string> {
  const res = await s.call("POST", "/v1/me/calendars", { name, color: "blue" }, uid);
  expect(res.statusCode).toBe(201);
  return res.json().id;
}

async function invite(id: string, who: string, role: "view" | "edit" = "view") {
  return s.call("POST", `/v1/calendars/${id}/invites`, { uid: who, role });
}

describe("calendars", () => {
  it("starts everyone with My calendar, owned by them", async () => {
    const res = await s.call("GET", "/v1/me/calendars");
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.json().calendars).toEqual([
      {
        id: "me",
        name: "My calendar",
        color: "green",
        owner: { uid: "me", name: "Mia Member", username: "mia", photoUrl: null },
        role: "owner",
        isDefault: true,
        members: [{ uid: "me", name: "Mia Member", username: "mia", photoUrl: null, role: "owner" }],
        pending: [],
      },
    ]);
    expect(s.store.doc("calendars/me")).toMatchObject({ ownerId: "me", memberIds: ["me"] });
    expect((await s.call("GET", "/v1/me/calendars", undefined, null)).statusCode).toBe(401);
  });

  it("caps each member's calendar and event list reads (60 a minute each)", async () => {
    for (let i = 0; i < 60; i++) expect((await s.call("GET", "/v1/me/calendars")).statusCode).toBe(200);
    expect((await s.call("GET", "/v1/me/calendars")).statusCode).toBe(429);
    for (let i = 0; i < 60; i++) expect((await s.call("GET", `/v1/me/calendar-events?${week}`)).statusCode).toBe(200);
    expect((await s.call("GET", `/v1/me/calendar-events?${week}`)).statusCode).toBe(429);
  });

  it("makes, renames and deletes more, but never My calendar", async () => {
    const id = await newCalendar();
    expect((await s.call("PATCH", `/v1/calendars/${id}`, { name: "Track", color: "red" })).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}`)).toMatchObject({ name: "Track", color: "red" });
    expect((await s.call("PATCH", `/v1/calendars/${id}`, { color: "plaid" })).statusCode).toBe(400);
    expect((await s.call("POST", "/v1/me/calendars", { name: " " })).statusCode).toBe(400);
    expect((await s.call("DELETE", "/v1/calendars/me")).statusCode).toBe(412);

    await s.call("POST", `/v1/calendars/${id}/events`, event);
    await invite(id, "pat");
    expect((await s.call("DELETE", `/v1/calendars/${id}`)).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}`)).toBeUndefined();
    expect(s.store.doc(`users/pat/calendarInvites/${id}`)).toBeUndefined();
    expect([...s.store.docs.keys()].some((k) => k.startsWith(`calendars/${id}/`))).toBe(false);
  });

  it("caps how many one person owns", async () => {
    for (let i = 0; i < 19; i++) await newCalendar(`C${i}`);
    expect((await s.call("POST", "/v1/me/calendars", { name: "One too many" })).statusCode).toBe(412);
  });

  it("hides other people's calendars, and lets only the owner change them", async () => {
    const id = await newCalendar();
    expect((await s.call("PATCH", `/v1/calendars/${id}`, { name: "Mine now" }, "pat")).statusCode).toBe(404);
    expect((await s.call("DELETE", `/v1/calendars/${id}`, undefined, "pat")).statusCode).toBe(404);
    await invite(id, "pat", "edit");
    await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat");
    expect((await s.call("PATCH", `/v1/calendars/${id}`, { name: "Mine now" }, "pat")).statusCode).toBe(403);
    expect((await s.call("POST", `/v1/calendars/${id}/invites`, { uid: "sam" }, "pat")).statusCode).toBe(403);
  });
});

describe("invites", () => {
  it("refuses a blocked pair (the API stores a block both ways), a muted owner and a non-adult invitee; a normal invite works", async () => {
    const id = await newCalendar();
    s.store.put("users/me/blocks/pat", { createdAt: new Date(now) });
    s.store.put("users/pat/blocks/me", { createdAt: new Date(now) });
    expect((await invite(id, "pat", "edit")).statusCode).toBe(403);
    s.store.docs.delete("users/me/blocks/pat");
    s.store.docs.delete("users/pat/blocks/me");
    s.store.put("limits/me", { mutedUntil: new Date(now + 60_000) });
    expect((await invite(id, "pat", "edit")).statusCode).toBe(429);
    s.store.docs.delete("limits/me");
    s.store.put("profiles/kid", { name: "Kid" });
    expect((await invite(id, "kid", "edit")).statusCode).toBe(403);
    expect(s.store.doc(`users/pat/calendarInvites/${id}`)).toBeUndefined();
    expect(s.store.doc(`users/kid/calendarInvites/${id}`)).toBeUndefined();
    expect((await invite(id, "pat", "edit")).statusCode).toBe(204);
  });

  it("shows the calendar only after the invitee accepts", async () => {
    const id = await newCalendar();
    await s.call("POST", `/v1/calendars/${id}/events`, event);
    expect((await invite(id, "pat", "edit")).statusCode).toBe(204);
    expect(s.store.doc(`users/pat/calendarInvites/${id}`)).toMatchObject({
      calendarId: id,
      calendarName: "Training",
      role: "edit",
      fromId: "me",
    });

    // Invited isn't shared.
    expect((await s.call("GET", "/v1/me/calendars", undefined, "pat")).json().calendars.map((c: { id: string }) => c.id)).toEqual(["pat"]);
    expect((await s.call("GET", `/v1/me/calendar-events?${week}`, undefined, "pat")).json().events).toEqual([]);
    expect((await s.call("POST", `/v1/calendars/${id}/events`, event, "pat")).statusCode).toBe(404);

    const invites = (await s.call("GET", "/v1/me/calendar-invites", undefined, "pat")).json().invites;
    expect(invites).toEqual([
      {
        calendarId: id,
        calendarName: "Training",
        color: "blue",
        role: "edit",
        from: { uid: "me", name: "Mia Member", username: "mia", photoUrl: null },
        createdAt: new Date(now).toISOString(),
      },
    ]);
    const owner = (await s.call("GET", "/v1/me/calendars")).json().calendars.find((c: { id: string }) => c.id === id);
    expect(owner.pending).toEqual([{ uid: "pat", name: "Pat Player", username: "pat", photoUrl: "https://lh3.googleusercontent.com/a/p", role: "edit" }]);
    // 3a-F: a profile photo that isn't ours or Google's is not passed on.
    s.store.put("profiles/pat", { adult: true, name: "Pat Player", username: "pat", photoUrl: "https://tracker.example/p.gif" });
    const again = (await s.call("GET", "/v1/me/calendars")).json().calendars.find((c: { id: string }) => c.id === id);
    expect(again.pending[0].photoUrl).toBeNull();

    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`users/pat/calendarInvites/${id}`)).toBeUndefined();
    expect(s.store.doc(`calendars/${id}`)).toMatchObject({ members: { me: "owner", pat: "edit" }, memberIds: ["me", "pat"], pending: {} });
    const shared = (await s.call("GET", "/v1/me/calendars", undefined, "pat")).json().calendars;
    expect(shared[1]).toEqual({
      id,
      name: "Training",
      color: "blue",
      owner: { uid: "me", name: "Mia Member", username: "mia", photoUrl: null },
      role: "edit",
      isDefault: false,
    });
    const events = (await s.call("GET", `/v1/me/calendar-events?${week}`, undefined, "pat")).json().events;
    expect(events).toMatchObject([{ calendarId: id, title: "Track session", notes: "Knee still sore — go easy" }]);
  });

  it("declines, withdraws, and refuses an invite that's gone", async () => {
    const id = await newCalendar();
    await invite(id, "pat");
    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/decline`, undefined, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}`)!.pending).toEqual({});
    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat")).statusCode).toBe(404);

    await invite(id, "sam");
    expect((await s.call("DELETE", `/v1/calendars/${id}/invites/sam`)).statusCode).toBe(204);
    expect(s.store.doc(`users/sam/calendarInvites/${id}`)).toBeUndefined();
    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "sam")).statusCode).toBe(404);
    expect(s.store.doc(`calendars/${id}`)!.memberIds).toEqual(["me"]);
  });

  it("can't be accepted by someone else, or forged by writing an invite doc", async () => {
    const id = await newCalendar();
    await invite(id, "pat");
    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "sam")).statusCode).toBe(404);
    // An invite doc alone (no pending entry on the calendar) grants nothing.
    s.store.put(`users/sam/calendarInvites/${id}`, { calendarId: id, role: "edit" });
    expect((await s.call("GET", "/v1/me/calendar-invites", undefined, "sam")).json().invites).toEqual([]);
    expect((await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "sam")).statusCode).toBe(404);
    expect(s.store.doc(`calendars/${id}`)!.memberIds).toEqual(["me"]);
  });

  it("refuses the owner, strangers, members already on it, and too many people", async () => {
    const id = await newCalendar();
    expect((await invite(id, "me")).statusCode).toBe(400);
    expect((await invite(id, "ghost")).statusCode).toBe(404);
    expect((await s.call("POST", `/v1/calendars/${id}/invites`, { uid: "pat", role: "owner" })).statusCode).toBe(400);
    await invite(id, "pat");
    await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat");
    expect((await invite(id, "pat")).statusCode).toBe(409);

    const pending = Object.fromEntries(Array.from({ length: 48 }, (_, i) => [`u${i}`, "view"]));
    s.store.put(`calendars/${id}`, { ...s.store.doc(`calendars/${id}`)!, pending });
    expect((await invite(id, "sam")).statusCode).toBe(412);
  });

  it("is refused while the owner is muted", async () => {
    const id = await newCalendar();
    s.store.put("limits/me", { mutedUntil: new Date(now + 60_000) });
    expect((await invite(id, "pat")).statusCode).toBe(429);
  });
});

describe("members", () => {
  async function shared(role: "view" | "edit") {
    const id = await newCalendar();
    await invite(id, "pat", role);
    await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat");
    return id;
  }

  it("lets viewers see events without notes, and not change them", async () => {
    const id = await shared("view");
    const { id: eventId } = (await s.call("POST", `/v1/calendars/${id}/events`, event)).json();
    const res = await s.call("GET", `/v1/me/calendar-events?${week}`, undefined, "pat");
    expect(res.json().events).toEqual([
      {
        id: eventId,
        calendarId: id,
        title: "Track session",
        type: "workout",
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        location: "High school track",
      },
    ]);
    expect(JSON.stringify(res.json())).not.toContain("Knee");
    expect((await s.call("POST", `/v1/calendars/${id}/events`, event, "pat")).statusCode).toBe(403);
    expect((await s.call("PATCH", `/v1/calendars/${id}/events/${eventId}`, event, "pat")).statusCode).toBe(403);
    expect((await s.call("DELETE", `/v1/calendars/${id}/events/${eventId}`, undefined, "pat")).statusCode).toBe(403);
  });

  it("lets editors add, change and delete events", async () => {
    const id = await shared("edit");
    const res = await s.call("POST", `/v1/calendars/${id}/events`, event, "pat");
    expect(res.statusCode).toBe(201);
    const eventId = res.json().id;
    const one = await s.call("GET", `/v1/calendars/${id}/events/${eventId}`, undefined, "pat");
    expect(one.json()).toMatchObject({ id: eventId, calendarId: id, title: "Track session", notes: "Knee still sore — go easy" });
    expect((await s.call("GET", `/v1/calendars/${id}/events/${eventId}`, undefined, "sam")).statusCode).toBe(404);
    expect((await s.call("GET", `/v1/calendars/${id}/events/nope`, undefined, "pat")).statusCode).toBe(404);
    expect((await s.call("PATCH", `/v1/calendars/${id}/events/${eventId}`, { ...event, title: "Tempo" }, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}/events/${eventId}`)).toMatchObject({ title: "Tempo" });
    expect((await s.call("DELETE", `/v1/calendars/${id}/events/${eventId}`, undefined, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}/events/${eventId}`)).toBeUndefined();
  });

  it("changes roles, removes people, and lets members leave", async () => {
    const id = await shared("view");
    expect((await s.call("PATCH", `/v1/calendars/${id}/members/pat`, { role: "edit" })).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}`)!.members).toEqual({ me: "owner", pat: "edit" });
    expect((await s.call("PATCH", `/v1/calendars/${id}/members/me`, { role: "view" })).statusCode).toBe(400);
    expect((await s.call("PATCH", `/v1/calendars/${id}/members/sam`, { role: "view" })).statusCode).toBe(404);

    expect((await s.call("DELETE", `/v1/calendars/${id}/members/me`, undefined, "pat")).statusCode).toBe(403);
    expect((await s.call("DELETE", `/v1/calendars/${id}/members/pat`, undefined, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`calendars/${id}`)).toMatchObject({ members: { me: "owner" }, memberIds: ["me"] });
    expect((await s.call("GET", `/v1/me/calendar-events?${week}`, undefined, "pat")).json().events).toEqual([]);
    expect((await s.call("DELETE", `/v1/calendars/${id}/members/me`)).statusCode).toBe(400);
  });
});

describe("events", () => {
  describe("client id (idempotent create)", () => {
    const url = "/v1/calendars/me/events";

    it("uses the id it is given, and a replay is a 409 that changes nothing", async () => {
      const first = await s.call("POST", url, { ...event, id: "cev1abc" });
      expect(first.statusCode).toBe(201);
      expect(first.json()).toEqual({ id: "cev1abc" });
      expect(s.store.doc("users/me/events/cev1abc")).toMatchObject({ title: "Track session" });
      const replay = await s.call("POST", url, { ...event, id: "cev1abc", title: "Changed" });
      expect(replay.statusCode).toBe(409);
      expect(replay.json().error.code).toBe("already_exists");
      expect(s.store.doc("users/me/events/cev1abc")?.title).toBe("Track session");
    });

    it("keeps the id out of the stored event, and makes a series' events {id}_{index}", async () => {
      const body = { ...event, id: "ser1", repeat: { freq: "weekly", until: "2026-12-09" }, timeZone: "America/Chicago" };
      const first = await s.call("POST", url, body);
      expect(first.statusCode).toBe(201);
      expect(first.json()).toEqual({ id: "ser1_0" });
      expect(s.store.doc("users/me/events/ser1_0")).not.toHaveProperty("id");
      const before = s.store.docs.size;
      expect((await s.call("POST", url, body)).statusCode).toBe(409);
      expect(s.store.docs.size).toBe(before);
    });

    it("scopes an id to its calendar: another calendar may reuse it, an outsider or viewer cannot touch it", async () => {
      const other = await newCalendar();
      await invite(other, "pat", "edit");
      await s.call("POST", `/v1/me/calendar-invites/${other}/accept`, undefined, "pat");
      expect((await s.call("POST", url, { ...event, id: "shared1" })).statusCode).toBe(201);
      expect((await s.call("POST", `/v1/calendars/${other}/events`, { ...event, id: "shared1", title: "Other" })).statusCode).toBe(201);
      expect(s.store.doc("users/me/events/shared1")?.title).toBe("Track session");
      expect(s.store.doc(`calendars/${other}/events/shared1`)?.title).toBe("Other");
      // An editor replaying the owner's id on the same calendar gets 409 and overwrites nothing.
      const clash = await s.call("POST", `/v1/calendars/${other}/events`, { ...event, id: "shared1", title: "Hijack" }, "pat");
      expect(clash.statusCode).toBe(409);
      expect(s.store.doc(`calendars/${other}/events/shared1`)?.title).toBe("Other");
      // Someone not on the calendar learns nothing about its ids.
      expect((await s.call("POST", url, { ...event, id: "shared1" }, "sam")).statusCode).toBe(404);
    });

    it("refuses a bad id, and an edit that names another event's id", async () => {
      for (const id of ["", "has space", "a/b", "x".repeat(41), "under_score"]) {
        expect((await s.call("POST", url, { ...event, id })).statusCode, id).toBe(400);
      }
      await s.call("POST", url, { ...event, id: "ev2" });
      expect((await s.call("PATCH", `${url}/ev2`, { ...event, id: "other" })).statusCode).toBe(400);
      expect((await s.call("PATCH", `${url}/ev2`, { ...event, id: "ev2", title: "Renamed" })).statusCode).toBe(204);
      expect(s.store.doc("users/me/events/ev2")?.title).toBe("Renamed");
    });

    it("mints an id when none is given, as before", async () => {
      const res = await s.call("POST", url, event);
      expect(res.statusCode).toBe(201);
      expect(s.store.doc(`users/me/events/${res.json().id}`)).toBeDefined();
    });
  });

  it("saves My calendar's events where the app does, with validMine's fields only", async () => {
    const res = await s.call("POST", "/v1/calendars/me/events", event);
    expect(res.statusCode).toBe(201);
    const saved = s.store.doc(`users/me/events/${res.json().id}`)!;
    expect(Object.keys(saved).sort()).toEqual(["createdAt", "endsAt", "location", "notes", "poll", "startsAt", "title", "type", "updatedAt"]);
    expect(saved).toMatchObject({ title: "Track session", type: "workout", poll: null });
    expect(saved.startsAt).toEqual(new Date(event.startsAt));
  });

  it("lets an editor of My calendar write into the owner's events", async () => {
    await s.call("GET", "/v1/me/calendars");
    await invite("me", "pat", "edit");
    await s.call("POST", "/v1/me/calendar-invites/me/accept", undefined, "pat");
    const res = await s.call("POST", "/v1/calendars/me/events", event, "pat");
    expect(res.statusCode).toBe(201);
    expect(s.store.doc(`users/me/events/${res.json().id}`)).toBeDefined();
    expect([...s.store.docs.keys()].some((k) => k.startsWith("users/pat/events/"))).toBe(false);
  });

  it("checks what validMine checks", async () => {
    const bad = [
      { ...event, title: "  " },
      { ...event, title: "x".repeat(101) },
      { ...event, type: "meeting" },
      { ...event, startsAt: "tomorrow" },
      { ...event, endsAt: "2026-11-15T16:00:00.000Z" },
      { ...event, location: "x".repeat(201) },
      { ...event, notes: "x".repeat(5001) },
      { ...event, poll: { question: "?", options: ["a", "b"], multiple: false } },
    ];
    for (const b of bad) {
      expect((await s.call("POST", "/v1/calendars/me/events", b)).statusCode, JSON.stringify(b).slice(0, 80)).toBe(400);
    }
    expect((await s.call("POST", "/v1/calendars/me/events", event, null)).statusCode).toBe(401);
    expect((await s.call("POST", "/v1/calendars/me/events", event, "pat")).statusCode).toBe(404);
  });

  it("writes a repeating series, lists it with its series, and edits or deletes this and following", async () => {
    const id = await newCalendar();
    const res = await s.call("POST", `/v1/calendars/${id}/events`, {
      ...event,
      repeat: { freq: "daily", until: "2026-11-18" },
      timeZone: "Europe/London",
    });
    expect(res.statusCode).toBe(201);
    const first = res.json().id as string;
    const occ = (i: number) => `calendars/${id}/events/${first.replace(/_0$/, `_${i}`)}`;
    expect([0, 1, 2, 3].map((i) => (s.store.doc(occ(i))!.startsAt as Date).toISOString())).toEqual([
      "2026-11-15T17:00:00.000Z",
      "2026-11-16T17:00:00.000Z",
      "2026-11-17T17:00:00.000Z",
      "2026-11-18T17:00:00.000Z",
    ]);
    const listed = (await s.call("GET", `/v1/me/calendar-events?${week}`)).json().events;
    expect(listed[1].series).toEqual({ id: first.slice(0, -2), index: 1, count: 4, freq: "daily", until: "2026-11-18" });

    const e2 = first.replace(/_0$/, "_2");
    await s.call("PATCH", `/v1/calendars/${id}/events/${e2}?scope=following`, {
      ...event,
      title: "Moved",
      startsAt: "2026-11-17T18:30:00.000Z",
      endsAt: "2026-11-17T19:00:00.000Z",
      timeZone: "Europe/London",
    });
    expect(s.store.doc(occ(1))!.title).toBe("Track session");
    expect((s.store.doc(occ(3))!.startsAt as Date).toISOString()).toBe("2026-11-18T18:30:00.000Z");
    expect(s.store.doc(occ(3))!.series).toMatchObject({ index: 3 });

    expect((await s.call("DELETE", `/v1/calendars/${id}/events/${first.replace(/_0$/, "_1")}?scope=following`)).statusCode).toBe(204);
    expect(s.store.doc(occ(0))).toBeDefined();
    expect([1, 2, 3].map((i) => s.store.doc(occ(i)))).toEqual([undefined, undefined, undefined]);
  });

  it("lists every calendar's events in a bounded window, soonest first", async () => {
    const id = await newCalendar();
    await s.call("POST", `/v1/calendars/${id}/events`, { ...event, title: "Later", startsAt: "2026-11-16T17:00:00.000Z", endsAt: null });
    await s.call("POST", "/v1/calendars/me/events", event);
    await s.call("POST", "/v1/calendars/me/events", { ...event, title: "Next month", startsAt: "2026-12-20T17:00:00.000Z", endsAt: null });
    const res = await s.call("GET", `/v1/me/calendar-events?${week}`);
    expect(res.json().events.map((e: { title: string; calendarId: string }) => [e.title, e.calendarId])).toEqual([
      ["Track session", "me"],
      ["Later", id],
    ]);
    expect((await s.call("GET", "/v1/me/calendar-events")).statusCode).toBe(400);
    expect((await s.call("GET", "/v1/me/calendar-events?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z")).statusCode).toBe(400);
  });
});

describe("subscription feed", () => {
  it("makes a private link, serves iCalendar from it, and resets it", async () => {
    expect((await s.call("GET", "/v1/me/calendar-feed")).json()).toEqual({ url: null, webcal: null });
    const made = (await s.call("POST", "/v1/me/calendar-feed")).json();
    expect(made.url).toMatch(/^https:\/\/api\.stall10\.test\/v1\/ical\/[A-Za-z0-9_-]{32}\.ics$/);
    expect(made.webcal).toBe(made.url.replace("https://", "webcal://"));
    expect((await s.call("GET", "/v1/me/calendar-feed")).json()).toEqual(made);

    const id = await newCalendar();
    await invite(id, "pat");
    await s.call("POST", "/v1/calendars/me/events", event);
    const path = new URL(made.url).pathname;
    const res = await s.call("GET", path, undefined, null);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.body).toContain("BEGIN:VCALENDAR\r\n");
    expect(res.body).toContain("SUMMARY:Track session\r\n");
    expect(res.body).toContain("UID:me-");
    expect(res.body).toContain("DESCRIPTION:Knee still sore — go easy\r\n");
    expect(s.limiter.keys).toHaveLength(1);
    expect(s.limiter.keys[0]).toMatch(/^ical_[0-9a-f]{32}$/);

    const again = (await s.call("POST", "/v1/me/calendar-feed")).json();
    expect(again.url).not.toBe(made.url);
    expect((await s.call("GET", path, undefined, null)).statusCode).toBe(404);
    expect((await s.call("GET", new URL(again.url).pathname, undefined, null)).statusCode).toBe(200);

    expect((await s.call("DELETE", "/v1/me/calendar-feed")).statusCode).toBe(204);
    expect((await s.call("GET", new URL(again.url).pathname, undefined, null)).statusCode).toBe(404);
    expect([...s.store.docs.keys()].some((k) => k.startsWith("calendarFeeds/"))).toBe(false);
  });

  it("follows membership at each fetch and keeps notes from viewers", async () => {
    const id = await newCalendar();
    await s.call("POST", `/v1/calendars/${id}/events`, event);
    await invite(id, "pat");
    const feed = new URL((await s.call("POST", "/v1/me/calendar-feed", undefined, "pat")).json().url).pathname;
    expect((await s.call("GET", feed, undefined, null)).body).not.toContain("Track session");
    await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, "pat");
    const body = (await s.call("GET", feed, undefined, null)).body;
    expect(body).toContain("SUMMARY:Track session\r\n");
    expect(body).toContain("DESCRIPTION:Calendar: Training\r\n");
    expect(body).not.toContain("Knee");
    await s.call("DELETE", `/v1/calendars/${id}/members/pat`);
    expect((await s.call("GET", feed, undefined, null)).body).not.toContain("Track session");
  });

  it("turns away bad links and too many fetches", async () => {
    expect((await s.call("GET", "/v1/ical/short.ics", undefined, null)).statusCode).toBe(404);
    expect((await s.call("GET", `/v1/ical/${"a".repeat(32)}.ics`, undefined, null)).statusCode).toBe(404);
    const made = (await s.call("POST", "/v1/me/calendar-feed")).json();
    s.limiter.allow = false;
    expect((await s.call("GET", new URL(made.url).pathname, undefined, null)).statusCode).toBe(429);
  });
});

describe("POST /v1/me/calendars takes an optional client id (duplicate prevention)", () => {
  const url = "/v1/me/calendars";

  it("creates the calendar under the id, and a replay is a 409 that changes nothing and doesn't count against the cap", async () => {
    const first = await s.call("POST", url, { name: "Training", id: "cal1abcabcdefghijklm" });
    expect(first.statusCode).toBe(201);
    expect(first.json().id).toBe("cal1abcabcdefghijklm");
    const stored = structuredClone(s.store.doc("calendars/cal1abcabcdefghijklm"));
    expect(stored).toMatchObject({ name: "Training", ownerId: "me" });
    const snapshot = new Map(s.store.docs);
    const replay = await s.call("POST", url, { name: "Changed", id: "cal1abcabcdefghijklm" });
    expect(replay.statusCode).toBe(409);
    expect(replay.json().error.code).toBe("already_exists");
    expect(s.store.doc("calendars/cal1abcabcdefghijklm")).toEqual(stored);
    expect(s.store.docs).toEqual(snapshot);
    // My calendar and this one: the replay used no more of the 20.
    for (let i = 0; i < 18; i++) expect((await s.call("POST", url, { name: `C${i}` })).statusCode).toBe(201);
    expect((await s.call("POST", url, { name: "One too many" })).statusCode).toBe(412);
  });

  it("answers a replay at the cap 409, not 412", async () => {
    for (let i = 0; i < 18; i++) await newCalendar(`C${i}`);
    expect((await s.call("POST", url, { name: "Last", id: "lastcalabcdefghijklm" })).statusCode).toBe(201);
    expect((await s.call("POST", url, { name: "Last", id: "lastcalabcdefghijklm" })).statusCode).toBe(409);
    expect((await s.call("POST", url, { name: "Over", id: "overcalabcdefghijklm" })).statusCode).toBe(412);
  });

  it("leaves one calendar when two requests with the same id race", async () => {
    const both = await Promise.all([s.call("POST", url, { name: "Race", id: "race1abcdefghijklmno" }), s.call("POST", url, { name: "Race", id: "race1abcdefghijklmno" })]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect([...s.store.docs.keys()].filter((k) => /^calendars\/[^/]+$/.test(k) && s.store.doc(k)?.name === "Race")).toEqual(["calendars/race1abcdefghijklmno"]);
  });

  it("mints an id when none is given, as before; two with the same name are two calendars", async () => {
    const a = await s.call("POST", url, { name: "Same" });
    const b = await s.call("POST", url, { name: "Same" });
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    expect(a.json().id).not.toBe(b.json().id);
  });

  it("refuses a bad id", async () => {
    for (const id of ["", "has space", "a/b", "x".repeat(41), "under_score", 12]) {
      expect((await s.call("POST", url, { name: "Bad", id })).statusCode, String(id)).toBe(400);
    }
  });

  it("refuses someone else's replay without overwriting or returning anything", async () => {
    expect((await s.call("POST", url, { name: "Mine", id: "mine1abcdefghijklmno" })).statusCode).toBe(201);
    const snapshot = new Map(s.store.docs);
    const res = await s.call("POST", url, { name: "Changed", id: "mine1abcdefghijklmno" }, "pat");
    expect(res.statusCode).toBe(409);
    expect(JSON.stringify(res.json())).not.toContain("Mine");
    expect(s.store.docs.get("calendars/mine1abcdefghijklmno")).toEqual(snapshot.get("calendars/mine1abcdefghijklmno"));
    expect(s.store.doc("calendars/mine1abcdefghijklmno")?.ownerId).toBe("me");
    expect((await s.call("POST", url, { name: "x", id: "anon1abcdefghijklmno" }, null)).statusCode).toBe(401);
  });

  it("takes only 20-character ids, so none is shaped like an Auth uid", async () => {
    for (const id of ["pat", "a".repeat(19), "a".repeat(21), "a".repeat(28), "a".repeat(40)]) {
      expect((await s.call("POST", url, { name: "Bad", id })).statusCode, id).toBe(400);
    }
    expect((await s.call("POST", url, { name: "Squat", id: "pat" })).statusCode).toBe(400);
    expect(s.store.doc("calendars/pat")).toBeUndefined();
  });

  it("refuses a 20-character id that is an Auth account, with or without a profile", async () => {
    const uid = "legacyuid1234567890a";
    s.users.records.set(uid, { name: "No Profile" });
    const res = await s.call("POST", url, { name: "Squat", id: uid });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("already_exists");
    expect(s.store.doc(`calendars/${uid}`)).toBeUndefined();
  });

  it("a normal 20-character id creates once, then a replay is 409", async () => {
    const id = "abcdefghij0123456789";
    expect((await s.call("POST", url, { name: "Fresh", id })).statusCode).toBe(201);
    expect((await s.call("POST", url, { name: "Fresh", id })).statusCode).toBe(409);
  });

  it("lets an edit name only its own id", async () => {
    expect((await s.call("POST", url, { name: "Training", id: "edit1abcdefghijklmno" })).statusCode).toBe(201);
    expect((await s.call("PATCH", "/v1/calendars/edit1abcdefghijklmno", { name: "Renamed", id: "other1abcdefghijklmn" })).statusCode).toBe(400);
    expect(s.store.doc("calendars/edit1abcdefghijklmno")?.name).toBe("Training");
    expect((await s.call("PATCH", "/v1/calendars/edit1abcdefghijklmno", { name: "Renamed", id: "edit1abcdefghijklmno" })).statusCode).toBe(204);
    expect(s.store.doc("calendars/edit1abcdefghijklmno")?.name).toBe("Renamed");
  });
});

describe("a calendars/{uid} document someone else made (a squat) is never My calendar", () => {
  // As if made before the guard: "pat" has an account and no profile; "me" owns calendars/pat.
  const squat = () =>
    s.store.put("calendars/pat", {
      ownerId: "me",
      name: "Squatted",
      color: "red",
      members: { me: "owner" },
      memberIds: ["me"],
      pending: {},
    });
  beforeEach(() => {
    s.store.docs.delete("profiles/pat");
    squat();
  });

  it("does not break listing: the real user's My calendar is shown, and the squatter's document isn't", async () => {
    const res = await s.call("GET", "/v1/me/calendars", undefined, "pat");
    expect(res.statusCode).toBe(200);
    const cals = res.json().calendars;
    expect(cals).toHaveLength(1);
    expect(cals[0]).toMatchObject({ id: "pat", name: "My calendar", isDefault: true, role: "owner", owner: { uid: "pat" } });
    expect(JSON.stringify(res.json())).not.toContain("Squatted");
    expect(s.store.doc("calendars/pat")).toMatchObject({ ownerId: "me", name: "Squatted", memberIds: ["me"] });
  });

  it("keeps the squatter's own view of that document as it was", async () => {
    const res = await s.call("GET", "/v1/me/calendars", undefined, "me");
    expect(res.json().calendars.map((c: { id: string }) => c.id)).toContain("pat");
  });

  it("puts the real user's events in users/{uid}/events, and reads them back", async () => {
    const add = await s.call("POST", "/v1/calendars/pat/events", event, "pat");
    expect(add.statusCode).toBe(201);
    const id = add.json().id;
    expect(s.store.doc(`users/pat/events/${id}`)).toMatchObject({ title: "Track session" });
    expect(s.store.doc(`calendars/pat/events/${id}`)).toBeUndefined();
    const week2 = await s.call("GET", `/v1/me/calendar-events?${week}`, undefined, "pat");
    expect(week2.json().events.map((e: { id: string }) => e.id)).toEqual([id]);
    expect((await s.call("GET", `/v1/calendars/pat/events/${id}`, undefined, "pat")).statusCode).toBe(200);
    expect((await s.call("PATCH", `/v1/calendars/pat/events/${id}`, { ...event, title: "Moved" }, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`users/pat/events/${id}`)?.title).toBe("Moved");
    expect((await s.call("DELETE", `/v1/calendars/pat/events/${id}`, undefined, "pat")).statusCode).toBe(204);
    expect(s.store.doc(`users/pat/events/${id}`)).toBeUndefined();
  });

  it("never writes to the squatter's document or its events on the real user's behalf", async () => {
    const before = structuredClone(s.store.doc("calendars/pat"));
    await s.call("POST", "/v1/calendars/pat/events", event, "pat");
    await s.call("GET", "/v1/me/calendars", undefined, "pat");
    expect((await s.call("PATCH", "/v1/calendars/pat", { name: "Mine now" }, "pat")).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/calendars/pat", undefined, "pat")).statusCode).toBe(404);
    expect(s.store.doc("calendars/pat")).toEqual(before);
    expect([...s.store.docs.keys()].filter((k) => k.startsWith("calendars/pat/"))).toEqual([]);
  });

  it("fails the chain: inviting the victim to the squatted calendar, and accepting, do nothing", async () => {
    s.store.put("profiles/pat", { adult: true, name: "Pat Player" });
    const invite = await s.call("POST", "/v1/calendars/pat/invites", { uid: "pat", role: "edit" }, "me");
    expect(invite.statusCode).toBe(400);
    // Even a hand-made pending invite can't be accepted into a calendar named for the accepter's uid.
    s.store.put("calendars/pat", { ...s.store.doc("calendars/pat"), pending: { pat: "edit" } });
    s.store.put("users/pat/calendarInvites/pat", { calendarId: "pat", calendarName: "Squatted", color: "red" });
    const accept = await s.call("POST", "/v1/me/calendar-invites/pat/accept", undefined, "pat");
    expect(accept.statusCode).toBe(404);
    expect(s.store.doc("calendars/pat")!.members).toEqual({ me: "owner" });
    // So the victim's events never reach the squatter.
    await s.call("POST", "/v1/calendars/pat/events", event, "pat");
    expect([...s.store.docs.keys()].filter((k) => k.startsWith("calendars/pat/"))).toEqual([]);
  });
});

describe("moving an event to another calendar (PATCH with calendarId)", () => {
  const url = (cal: string, id: string, q = "") => `/v1/calendars/${cal}/events/${id}${q}`;
  const edited = { ...event, title: "Renamed", notes: "new notes" };

  async function add(cal: string, body: object = event, uid = "me"): Promise<string> {
    const res = await s.call("POST", `/v1/calendars/${cal}/events`, body, uid);
    expect(res.statusCode).toBe(201);
    return res.json().id;
  }
  async function editorOn(id: string, who = "pat") {
    await invite(id, who, "edit");
    await s.call("POST", `/v1/me/calendar-invites/${id}/accept`, undefined, who);
  }
  const at = (cal: string, id: string) => s.store.doc(`${cal === "me" ? "users/me" : `calendars/${cal}`}/events/${id}`);
  /** A daily series of 4 events (Nov 15..18) on [cal]. */
  async function series(cal: string) {
    const first = await add(cal, { ...event, repeat: { freq: "daily", until: "2026-11-18" }, timeZone: "Europe/London" });
    return { first, occ: (i: number) => first.replace(/_0$/, `_${i}`) };
  }

  it("moves My calendar to a shared calendar with the edits applied, in one answer", async () => {
    const id = await newCalendar();
    const e = await add("me");
    const res = await s.call("PATCH", url("me", e), { ...edited, calendarId: id });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ calendarId: id, id: e });
    expect(at("me", e)).toBeUndefined();
    expect(at(id, e)).toMatchObject({ title: "Renamed", notes: "new notes", poll: null });
    expect((at(id, e)!.startsAt as Date).toISOString()).toBe(event.startsAt);
  });

  it("moves a shared calendar's event to My calendar, and shared to shared", async () => {
    const a = await newCalendar("A");
    const b = await newCalendar("B");
    const e = await add(a);
    const toB = await s.call("PATCH", url(a, e), { ...edited, calendarId: b });
    expect(toB.json()).toEqual({ calendarId: b, id: e });
    expect(at(a, e)).toBeUndefined();
    expect(at(b, e)!.title).toBe("Renamed");
    const home = await s.call("PATCH", url(b, e), { ...event, calendarId: "me" });
    expect(home.json()).toEqual({ calendarId: "me", id: e });
    expect(at(b, e)).toBeUndefined();
    expect(at("me", e)!.title).toBe("Track session");
    const listed = (await s.call("GET", `/v1/me/calendar-events?${week}`)).json().events;
    expect(listed.map((x: { calendarId: string }) => x.calendarId)).toEqual(["me"]);
  });

  it("lets an editor move between calendars they can edit, and keeps the event's created time", async () => {
    const id = await newCalendar();
    await editorOn(id);
    s.store.put("users/pat/events/x1", {
      title: "Mine",
      type: "other",
      startsAt: new Date(event.startsAt),
      endsAt: null,
      location: "",
      notes: "",
      poll: null,
      createdAt: new Date(now - 1000),
    });
    const res = await s.call("PATCH", url("pat", "x1"), { ...event, calendarId: id }, "pat");
    expect(res.json()).toEqual({ calendarId: id, id: "x1" });
    expect((at(id, "x1")!.createdAt as Date).getTime()).toBe(now - 1000);
  });

  it("is a normal edit (204) when calendarId is absent or the same", async () => {
    const id = await newCalendar();
    const e = await add(id);
    expect((await s.call("PATCH", url(id, e), edited)).statusCode).toBe(204);
    expect((await s.call("PATCH", url(id, e), { ...edited, title: "Same", calendarId: id })).statusCode).toBe(204);
    expect(at(id, e)!.title).toBe("Same");
    const m = await add("me");
    expect((await s.call("PATCH", url("me", m), { ...edited, calendarId: "me" })).statusCode).toBe(204);
  });

  it("refuses without edit rights at the destination or the source, writing nothing", async () => {
    const mine = await newCalendar("Mine");
    const theirs = await newCalendar("Theirs", "pat");
    await s.call("POST", `/v1/calendars/${theirs}/invites`, { uid: "me", role: "view" }, "pat");
    await s.call("POST", `/v1/me/calendar-invites/${theirs}/accept`, undefined, "me");
    const e = await add(mine);
    // Viewer at the destination.
    expect((await s.call("PATCH", url(mine, e), { ...edited, calendarId: theirs })).statusCode).toBe(403);
    // Someone else's My calendar, an unaccepted invite, and a stranger's calendar.
    expect((await s.call("PATCH", url(mine, e), { ...edited, calendarId: "pat" })).statusCode).toBe(404);
    const other = await newCalendar("Other", "sam");
    expect((await s.call("PATCH", url(mine, e), { ...edited, calendarId: other })).statusCode).toBe(404);
    await s.call("POST", `/v1/calendars/${other}/invites`, { uid: "me", role: "edit" }, "sam");
    expect((await s.call("PATCH", url(mine, e), { ...edited, calendarId: other })).statusCode).toBe(404);
    expect(at(mine, e)!.title).toBe("Track session");
    // Viewer at the source.
    const v = await add(theirs, event, "pat");
    expect((await s.call("PATCH", url(theirs, v), { ...edited, calendarId: mine })).statusCode).toBe(403);
    expect(at(theirs, v)).toBeDefined();
    expect(at(mine, v)).toBeUndefined();
    // A stranger can't move it out of a calendar they aren't on.
    expect((await s.call("PATCH", url(mine, e), { ...edited, calendarId: "sam" }, "sam")).statusCode).toBe(404);
    expect(at(mine, e)).toBeDefined();
  });

  it("refuses a team, an unknown calendar and a muted mover, and never writes to a team schedule", async () => {
    const id = await newCalendar();
    const e = await add(id);
    s.store.put("teams/t1", { name: "Team", ownerId: "me", members: { me: "owner" } });
    for (const dest of ["t1", "team:t1", "nope"]) {
      expect((await s.call("PATCH", url(id, e), { ...edited, calendarId: dest })).statusCode).toBe(404);
    }
    expect((await s.call("PATCH", url(id, e), { ...edited, calendarId: "a/b" })).statusCode).toBe(400);
    expect(s.store.doc(`teams/t1/events/${e}`)).toBeUndefined();
    // A team's own events aren't reachable through the calendar route.
    s.store.put("teams/t1/events/te", { title: "Team game", startsAt: new Date(event.startsAt) });
    expect((await s.call("PATCH", url("t1", "te"), { ...event, calendarId: id })).statusCode).toBe(404);
    expect(s.store.doc("teams/t1/events/te")).toBeDefined();
    const other = await newCalendar("Other");
    s.store.put("limits/me", { mutedUntil: new Date(now + 60_000) });
    expect((await s.call("PATCH", url(id, e), { ...edited, calendarId: other })).statusCode).toBe(429);
    expect(at(id, e)).toBeDefined();
  });

  it("refuses a bad calendarId, a new event carrying one, and scope=all without a move", async () => {
    const id = await newCalendar();
    const e = await add(id);
    for (const bad of [5, "", "x".repeat(129), null, ["a"]]) {
      expect((await s.call("PATCH", url(id, e), { ...edited, calendarId: bad })).statusCode).toBe(400);
    }
    expect((await s.call("POST", `/v1/calendars/${id}/events`, { ...event, calendarId: "me" })).statusCode).toBe(400);
    expect((await s.call("PATCH", url(id, e, "?scope=all"), edited)).statusCode).toBe(400);
    expect((await s.call("PATCH", url(id, e, "?scope=bogus"), { ...edited, calendarId: "me" })).statusCode).toBe(400);
    expect(at(id, e)!.title).toBe("Track session");
  });

  it("scope one takes one occurrence out of the series, as a single event at the destination", async () => {
    const a = await newCalendar("A");
    const { occ } = await series(a);
    const dest = await newCalendar("B");
    const res = await s.call("PATCH", url(a, occ(2)), {
      ...event,
      startsAt: "2026-11-17T17:00:00.000Z",
      endsAt: null,
      calendarId: dest,
    });
    expect(res.json()).toEqual({ calendarId: dest, id: occ(2) });
    expect([0, 1, 3].map((i) => at(a, occ(i)) !== undefined)).toEqual([true, true, true]);
    expect(at(a, occ(2))).toBeUndefined();
    expect(at(dest, occ(2))).toBeDefined();
    expect(at(dest, occ(2))!.series).toBeUndefined();
    expect(at(a, occ(3))!.series).toMatchObject({ index: 3, count: 4 });
  });

  it("scope following moves this and later events, shifted like an edit, still a series", async () => {
    const a = await newCalendar("A");
    const { occ } = await series(a);
    const dest = await newCalendar("B");
    const res = await s.call("PATCH", url(a, occ(2), "?scope=following"), {
      ...event,
      title: "Moved",
      startsAt: "2026-11-17T18:30:00.000Z",
      endsAt: "2026-11-17T19:00:00.000Z",
      timeZone: "Europe/London",
      calendarId: dest,
    });
    expect(res.json()).toEqual({ calendarId: dest, id: occ(2) });
    expect([0, 1].map((i) => at(a, occ(i)) !== undefined)).toEqual([true, true]);
    expect([2, 3].map((i) => at(a, occ(i)))).toEqual([undefined, undefined]);
    expect(at(dest, occ(0))).toBeUndefined();
    expect(at(a, occ(1))!.title).toBe("Track session");
    expect([2, 3].map((i) => (at(dest, occ(i))!.startsAt as Date).toISOString())).toEqual([
      "2026-11-17T18:30:00.000Z",
      "2026-11-18T18:30:00.000Z",
    ]);
    expect(at(dest, occ(3))).toMatchObject({ title: "Moved" });
    expect(at(dest, occ(3))!.series).toMatchObject({ index: 3, count: 4, freq: "daily" });
    const listed = (await s.call("GET", `/v1/me/calendar-events?${week}`)).json().events;
    expect(listed.filter((x: { calendarId: string }) => x.calendarId === dest)).toHaveLength(2);
  });

  it("scope all moves every event, earlier ones too, to the destination", async () => {
    const a = await newCalendar("A");
    const { occ } = await series(a);
    const dest = await newCalendar("B");
    const res = await s.call("PATCH", url(a, occ(2), "?scope=all"), {
      ...event,
      title: "All moved",
      startsAt: "2026-11-17T18:30:00.000Z",
      endsAt: "2026-11-17T19:30:00.000Z",
      timeZone: "Europe/London",
      calendarId: dest,
    });
    expect(res.json()).toEqual({ calendarId: dest, id: occ(2) });
    expect([0, 1, 2, 3].map((i) => at(a, occ(i)))).toEqual([undefined, undefined, undefined, undefined]);
    expect([0, 1, 2, 3].map((i) => (at(dest, occ(i))!.startsAt as Date).toISOString())).toEqual([
      "2026-11-15T18:30:00.000Z",
      "2026-11-16T18:30:00.000Z",
      "2026-11-17T18:30:00.000Z",
      "2026-11-18T18:30:00.000Z",
    ]);
    expect([0, 1, 2, 3].map((i) => at(dest, occ(i))!.title)).toEqual(Array(4).fill("All moved"));
    expect(at(dest, occ(0))!.series).toMatchObject({ index: 0, count: 4 });
  });

  it("answers 409 and writes nothing when an id is already at the destination", async () => {
    const a = await newCalendar("A");
    const { occ } = await series(a);
    const dest = await newCalendar("B");
    s.store.put(`calendars/${dest}/events/${occ(3)}`, { title: "Squatter", startsAt: new Date(event.startsAt) });
    const before = JSON.stringify([...s.store.docs.entries()]);
    const res = await s.call("PATCH", url(a, occ(1), "?scope=following"), { ...edited, calendarId: dest, timeZone: "Europe/London" });
    expect(res.statusCode).toBe(409);
    expect(JSON.stringify([...s.store.docs.entries()])).toBe(before);
    const single = await add(a);
    s.store.put(`calendars/${dest}/events/${single}`, { title: "Same id", startsAt: new Date(event.startsAt) });
    expect((await s.call("PATCH", url(a, single), { ...edited, calendarId: dest })).statusCode).toBe(409);
    expect(at(a, single)).toBeDefined();
  });

  it("answers 404 to a replay once the event has left, without duplicating it", async () => {
    const id = await newCalendar();
    const e = await add("me");
    const body = { ...edited, calendarId: id };
    expect((await s.call("PATCH", url("me", e), body)).statusCode).toBe(200);
    const again = await s.call("PATCH", url("me", e), body);
    expect(again.statusCode).toBe(404);
    expect(at(id, e)!.title).toBe("Renamed");
    expect(at("me", e)).toBeUndefined();
  });
});

describe("feed link abuse (unauthenticated write amplification)", () => {
  const token = () => Array.from({ length: 32 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
  const fetchFrom = (ip: string, t: string, headers: Record<string, string> = {}) =>
    s.app.inject({ method: "GET", url: `/v1/ical/${t}.ics`, remoteAddress: ip, headers });

  it("200 random tokens from one address create a bounded number of limiter docs, then get 429", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 200; i++) codes.push((await fetchFrom("203.0.113.7", token())).statusCode);
    expect(s.limiter.keys.length).toBeLessThanOrEqual(100);
    expect(s.limiter.keys.length).toBeGreaterThan(0);
    expect(codes.slice(0, 100).every((c) => c === 404)).toBe(true);
    expect(codes.slice(100).every((c) => c === 429)).toBe(true);
    // Later requests are still refused before any Firestore call.
    const before = s.limiter.keys.length;
    expect((await fetchFrom("203.0.113.7", token())).statusCode).toBe(429);
    expect(s.limiter.keys.length).toBe(before);
  });

  it("a spoofed X-Forwarded-For doesn't buy a fresh bucket, and another address is unaffected", async () => {
    for (let i = 0; i < 100; i++) await fetchFrom("203.0.113.8", token());
    expect((await fetchFrom("203.0.113.8", token(), { "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200)}` })).statusCode).toBe(429);
    expect((await fetchFrom("203.0.113.9", token())).statusCode).toBe(404);
  });

  it("a real feed link still works from an address under its limit", async () => {
    const made = (await s.call("POST", "/v1/me/calendar-feed")).json();
    expect((await fetchFrom("203.0.113.10", new URL(made.url).pathname.replace(/^\/v1\/ical\/|\.ics$/g, ""))).statusCode).toBe(200);
  });

  it("answers 429, not 500, when the limiter's transaction fails on contention; other failures stay errors", async () => {
    const run = async (err: unknown) => {
      const db = { doc: () => ({}), runTransaction: async () => { throw err; } } as never;
      const store = new FakeStore(() => now);
      const app = buildApp({
        verifier: new FakeVerifier(),
        users: new FakeUsers(),
        teams: new FakeTeamRepository(),
        store,
        calendar: new FakeCalendar(store),
        browse: { repo: {} as BrowseRepository, limiter: new FirestoreRateLimiter(db), imageUrl: (p) => p },
        publicUrl: "https://api.stall10.test",
        now: () => now,
      });
      return (await app.inject({ method: "GET", url: `/v1/ical/${token()}.ics`, remoteAddress: "203.0.113.11" })).statusCode;
    };
    expect(await run(Object.assign(new Error("10 ABORTED: Too much contention on these documents."), { code: 10 }))).toBe(429);
    expect(await run(new Error("Too much contention on these documents. Please try again."))).toBe(429);
    expect(await run(Object.assign(new Error("permission denied"), { code: 7 }))).toBe(500);
  });
});
