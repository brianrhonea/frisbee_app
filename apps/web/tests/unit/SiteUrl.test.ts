import { describe, expect, it } from "vitest";
import { assertSiteUrlForBuild, LOCAL_SITE, resolveSiteUrl } from "@/lib/siteUrl";

const prod = { browser: false, nodeEnv: "production", vercelEnv: "production", buildPhase: true } as const;

describe("the site address", () => {
  it("falls back to localhost in development and tests only", () => {
    expect(resolveSiteUrl({ browser: false, nodeEnv: "development" })).toBe(LOCAL_SITE);
    expect(resolveSiteUrl({ browser: true, nodeEnv: "test" })).toBe(LOCAL_SITE);
    expect(resolveSiteUrl({ browser: false, nodeEnv: "production", buildPhase: true })).toBe(LOCAL_SITE); // CI build, never serves
  });

  it("throws in production (runtime, browser, Vercel build) with none, naming the variable", () => {
    expect(() => resolveSiteUrl({ browser: false, nodeEnv: "production" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
    expect(() => resolveSiteUrl({ browser: true, nodeEnv: "production" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
    expect(() => resolveSiteUrl(prod)).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });

  it.each(["http://hylite.example", "https://localhost:3000", "http://127.0.0.1:3000", "https://[::1]", "hylite.example", "not a url"])("rejects %s in production", (publicUrl) => {
    expect(() => resolveSiteUrl({ ...prod, publicUrl })).toThrow(/NEXT_PUBLIC_SITE_URL is not usable/);
    expect(() => resolveSiteUrl({ browser: true, nodeEnv: "production", publicUrl })).toThrow(/not usable/);
  });

  it("accepts a valid https address; ALLOW_LOCAL_API=1 allows localhost on the server", () => {
    expect(resolveSiteUrl({ ...prod, publicUrl: "https://hylite.example" })).toBe("https://hylite.example");
    expect(resolveSiteUrl({ browser: false, nodeEnv: "production", allowLocal: "1" })).toBe(LOCAL_SITE);
  });

  it("the Vercel build check requires it, as a real https address", () => {
    expect(() => assertSiteUrlForBuild({ VERCEL_ENV: "production" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
    expect(() => assertSiteUrlForBuild({ VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" })).toThrow(/not usable/);
    expect(() => assertSiteUrlForBuild({ VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: "https://hylite.example" })).not.toThrow();
    expect(() => assertSiteUrlForBuild({})).not.toThrow();
  });
});
