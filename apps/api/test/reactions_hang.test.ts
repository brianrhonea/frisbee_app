// A reaction write that never gets an answer from its transaction must not hold its item's line forever
// (orchestrator's browser run, 2026-12-10: a DELETE then a PUT on one post never completed). Every write
// settles in bounded time: a 503 when the transaction is stuck, and the next request on the item goes through.
import { request } from "node:http";
import { connect } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { reactionTimeouts, withTimeout } from "../src/reactions/core.js";
import type { Tx } from "../src/store.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 30_000 });
const now = Date.UTC(2026, 11, 10, 12);

/** A store whose next [hang] transactions never answer, as a stuck lock wait doesn't. */
class HangingStore extends FakeStore {
  hang = 0;
  hung = 0;
  async transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (this.hang > 0) {
      this.hang--;
      this.hung++;
      return new Promise<T>(() => undefined);
    }
    return super.transact(fn);
  }
}

const saved = { ...reactionTimeouts };
beforeEach(() => {
  reactionTimeouts.attemptMs = 100;
  reactionTimeouts.totalMs = 400;
});
afterEach(() => Object.assign(reactionTimeouts, saved));

function setup() {
  const store = new HangingStore(() => now);
  const app = buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), store, now: () => now });
  store.put("posts/p", { kind: "text", authorId: "pat", body: "Hi", private: false });
  store.put("profiles/me", { name: "Me" });
  for (let i = 0; i < 3; i++) {
    store.put(`posts/p/reactions/u${i}`, { uid: `u${i}`, type: "like", createdAt: new Date(now - i * 1000), updatedAt: new Date(now) });
    store.put(`profiles/u${i}`, { name: `U${i}` });
  }
  const call = (method: "GET" | "PUT" | "DELETE", url: string, body?: object) =>
    app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: "Bearer token:me" } });
  return { store, app, call };
}

describe("a stuck reaction transaction", () => {
  it("gives a 503 within the bound, and the next reactions to that post go through (DELETE, reactor reads, then PUT)", async () => {
    const s = setup();
    s.store.hang = 1;
    const started = Date.now();
    const del = s.call("DELETE", "/v1/posts/p/reaction");
    const reads = await Promise.all([s.call("GET", "/v1/posts/p/reactions"), s.call("GET", "/v1/posts/p/reactions"), s.call("GET", "/v1/posts/p/reactions?type=fire")]);
    expect(reads.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    const put = s.call("PUT", "/v1/posts/p/reaction", { type: "fire" });
    const [d, p] = await Promise.all([del, put]);
    expect(d.statusCode).toBe(503);
    expect(d.json().error.code).toBe("unavailable");
    expect(p.statusCode).toBe(200);
    expect(p.json()).toMatchObject({ reaction: "fire" });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(s.store.doc("posts/p/reactions/me")).toMatchObject({ type: "fire" });
    // And a later one on the same post is as quick as ever.
    expect((await s.call("DELETE", "/v1/posts/p/reaction")).statusCode).toBe(200);
  });

  it("every attempt stuck: each request is a 503 in turn, none waits forever", async () => {
    const s = setup();
    s.store.hang = 3;
    const res = await Promise.all([s.call("PUT", "/v1/posts/p/reaction", { type: "like" }), s.call("PUT", "/v1/posts/p/reaction", { type: "love" }), s.call("DELETE", "/v1/posts/p/reaction")]);
    expect(res.map((r) => r.statusCode)).toEqual([503, 503, 503]);
    expect((await s.call("PUT", "/v1/posts/p/reaction", { type: "like" })).statusCode).toBe(200);
  });

  it("a client that disconnects mid-request doesn't leave the item's line blocked", async () => {
    const s = setup();
    await s.app.listen({ port: 0, host: "127.0.0.1" });
    const addr = s.app.server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    s.store.hang = 1;
    await new Promise<void>((resolve) => {
      const req = request({ host: "127.0.0.1", port, path: "/v1/posts/p/reaction", method: "DELETE", headers: { authorization: "Bearer token:me" } });
      req.on("error", () => undefined);
      req.on("socket", () => setTimeout(() => (req.destroy(), resolve()), 50));
      req.end();
    });
    const put = await s.call("PUT", "/v1/posts/p/reaction", { type: "clap" });
    expect(put.statusCode).toBe(200);
    expect(s.store.hung).toBe(1);
    await s.app.close();
  });
});

describe("a client that goes away right after sending", () => {
  // The website's reaction buttons answer at once and send behind them; a page that closes (a test ending, a tab
  // closed) drops the connection with the DELETE in flight. The API still applies it, logs no "request completed"
  // (the response had nowhere to go), and the next write to the post is not held up. (Passes with or without the
  // bounds above: the browser-run "hang" was the client leaving, not the API; see the Playwright spec's reactionWritten.)
  it("applies a DELETE whose client hung up, and answers the next PUT on the post at once", async () => {
    const s = setup();
    s.store.put("posts/p/reactions/me", { uid: "me", type: "fire", createdAt: new Date(now), updatedAt: new Date(now) });
    await s.app.listen({ port: 0, host: "127.0.0.1" });
    const addr = s.app.server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    await new Promise<void>((resolve) => {
      const sock = connect(port, "127.0.0.1", () => {
        sock.write("DELETE /v1/posts/p/reaction HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer token:me\r\n\r\n");
        sock.destroy();
        resolve();
      });
      sock.on("error", () => undefined);
    });
    const started = Date.now();
    const put = await s.call("PUT", "/v1/posts/p/reaction", { type: "clap" });
    expect(put.statusCode).toBe(200);
    expect(Date.now() - started).toBeLessThan(1000);
    const gone = await s.call("DELETE", "/v1/posts/p/reaction");
    expect(gone.statusCode).toBe(200);
    expect(s.store.doc("posts/p/reactions/me")).toBeUndefined();
    await s.app.close();
  });
});

describe("withTimeout", () => {
  it("passes results and errors through, and rejects with a 503 when [fn] never settles", async () => {
    await expect(withTimeout(async () => 5, 50)).resolves.toBe(5);
    await expect(withTimeout(async () => Promise.reject(new Error("boom")), 50)).rejects.toThrow("boom");
    await expect(withTimeout(() => new Promise<never>(() => undefined), 20)).rejects.toMatchObject({ code: "unavailable" });
  });
});
