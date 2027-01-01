// Request logs: the path is kept, what was searched for is not.
import { Writable } from "node:stream";
import Fastify from "fastify";
import { expect, it } from "vitest";
import { cloudLoggingOptions } from "../src/logging.js";

it("logs a request's path without its query", async () => {
  let out = "";
  const stream = new Writable({
    write(chunk, _enc, done) {
      out += String(chunk);
      done();
    },
  });
  const app = Fastify({ logger: { ...cloudLoggingOptions("info"), stream } });
  app.get("/v1/players/:uid/followers", async () => ({}));
  await app.inject("/v1/players/star/followers?q=Maya%20Torres&after=ann");
  expect(out).toContain('"url":"/v1/players/star/followers"');
  expect(out).toContain('"method":"GET"');
  expect(out).not.toContain("Maya");
  expect(out).not.toContain("ann");
});
