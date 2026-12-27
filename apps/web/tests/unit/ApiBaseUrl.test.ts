import { describe, expect, it } from "vitest";
import { assertApiBaseForBuild, LOCAL_API, resolveApiBase } from "@/lib/apiBaseUrl";

const base = { browser: false } as const;

describe("the API address guard", () => {
  it("falls back to localhost in development and in tests", () => {
    expect(resolveApiBase({ ...base, nodeEnv: "development" })).toBe(LOCAL_API);
    expect(resolveApiBase({ ...base, nodeEnv: "test" })).toBe(LOCAL_API);
    expect(resolveApiBase({ ...base, nodeEnv: undefined, browser: true })).toBe(LOCAL_API);
  });

  it("uses the configured address: the server's own first, else the public one", () => {
    expect(resolveApiBase({ ...base, nodeEnv: "production", serverUrl: "https://s", publicUrl: "https://p" })).toBe("https://s");
    expect(resolveApiBase({ ...base, nodeEnv: "production", publicUrl: "https://p" })).toBe("https://p");
    expect(resolveApiBase({ browser: true, nodeEnv: "production", serverUrl: "https://s", publicUrl: "https://p" })).toBe("https://p");
  });

  it("throws in production with no address, naming the variable", () => {
    expect(() => resolveApiBase({ ...base, nodeEnv: "production" })).toThrow(/NEXT_PUBLIC_API_BASE_URL/);
    expect(() => resolveApiBase({ browser: true, nodeEnv: "production" })).toThrow(/NEXT_PUBLIC_API_BASE_URL/);
    expect(() => resolveApiBase({ ...base, nodeEnv: "production", publicUrl: "  " })).toThrow();
  });

  it("throws on a Vercel build, but a CI build elsewhere only renders pages", () => {
    expect(() => resolveApiBase({ ...base, nodeEnv: "production", buildPhase: true, vercelEnv: "production" })).toThrow();
    expect(resolveApiBase({ ...base, nodeEnv: "production", buildPhase: true })).toBe(LOCAL_API);
  });

  it("ALLOW_LOCAL_API=1 opts in to localhost in a production build", () => {
    expect(resolveApiBase({ ...base, nodeEnv: "production", allowLocal: "1" })).toBe(LOCAL_API);
    expect(() => resolveApiBase({ ...base, nodeEnv: "production", allowLocal: "yes" })).toThrow();
  });

  it("fails a Vercel build (production or preview) without the public address", () => {
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production" })).toThrow(/NEXT_PUBLIC_API_BASE_URL/);
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "preview" })).toThrow();
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", NEXT_PUBLIC_API_BASE_URL: "https://api" })).not.toThrow();
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", ALLOW_LOCAL_API: "1" })).not.toThrow();
    expect(() => assertApiBaseForBuild({})).not.toThrow();
  });
});
