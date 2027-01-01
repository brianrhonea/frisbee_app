import { readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Every page under app/dev must be a 404 in a production build. A build is too heavy for the suite, so each
// page's guard is run with NODE_ENV set to production. New pages are found by themselves.

const notFound = new Error("NEXT_NOT_FOUND");
vi.mock("next/navigation", async () => ({
  ...(await vi.importActual<typeof import("next/navigation")>("next/navigation")),
  notFound: () => {
    throw notFound;
  },
}));

const modules = import.meta.glob<{ default: (props: unknown) => unknown }>("../../app/dev/**/{page,route}.{ts,tsx,js,jsx}");

const dev = resolve(dirname(fileURLToPath(import.meta.url)), "../../app/dev");
const onDisk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? onDisk(join(dir, e.name)) : /^(page|route|default)\.[jt]sx?$/.test(e.name) ? [relative(dev, join(dir, e.name)).replace(/\\/g, "/")] : [],
  );

afterEach(() => vi.unstubAllEnvs());

describe("development pages", () => {
  it("are all checked", () => {
    const checked = Object.keys(modules).map((p) => p.replace("../../app/dev/", "")).sort();
    expect(checked.length).toBeGreaterThan(0);
    // A route handler or parallel-route default would need its own check here.
    expect(onDisk(dev).sort()).toEqual(checked);
  });

  it.each(Object.keys(modules))("%s is not found in production", async (path) => {
    const Page = (await modules[path]!()).default;
    vi.stubEnv("NODE_ENV", "production");
    const props = { params: Promise.resolve({}), searchParams: Promise.resolve({}) };
    let thrown: unknown;
    try {
      const out = await Page(props);
      // A page that returned something: render it, so a guard inside a child counts too.
      renderToStaticMarkup(createElement(() => out as never));
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBe(notFound);
    // The first import of a page compiles its whole tree, which takes a while beside the rest of the suite.
  }, 60_000);
});
