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

  it("ALLOW_LOCAL_API=1 opts in to localhost in a server-side production build", () => {
    expect(resolveApiBase({ ...base, nodeEnv: "production", allowLocal: "1" })).toBe(LOCAL_API);
    expect(() => resolveApiBase({ ...base, nodeEnv: "production", allowLocal: "yes" })).toThrow();
  });

  // ALLOW_LOCAL_API is not NEXT_PUBLIC_, so Next never puts it in the browser bundle: there it is always undefined
  // and the browser is strict in production.
  it("the browser bundle never has the opt-in, so it is strict in production", () => {
    expect(() => resolveApiBase({ browser: true, nodeEnv: "production", allowLocal: undefined })).toThrow(/NEXT_PUBLIC_API_BASE_URL/);
    expect(() => resolveApiBase({ browser: true, nodeEnv: "production", publicUrl: "http://localhost:8787" })).toThrow(/not usable/);
  });

  describe("in strict mode the address must be a real https address", () => {
    const prod = { ...base, nodeEnv: "production", vercelEnv: "production", buildPhase: true } as const;
    it.each(["http://api.example.com", "http://localhost:8787", "https://localhost:8787", "https://127.0.0.1", "http://127.0.0.1:8787", "https://0.0.0.0", "https://[::1]:8787", "https://api.localhost", "api.example.com", "not a url", "//api.example.com", "ftp://api.example.com"])(
      "rejects %s",
      (publicUrl) => {
        expect(() => resolveApiBase({ ...prod, publicUrl })).toThrow(/NEXT_PUBLIC_API_BASE_URL is not usable/);
        expect(() => resolveApiBase({ browser: true, nodeEnv: "production", publicUrl })).toThrow(/not usable/);
        expect(() => resolveApiBase({ ...base, nodeEnv: "production", serverUrl: publicUrl })).toThrow(/not usable/);
      },
    );
    it("accepts a valid https address", () => {
      expect(resolveApiBase({ ...prod, publicUrl: "https://api.example.com" })).toBe("https://api.example.com");
      expect(resolveApiBase({ ...prod, publicUrl: " https://api.example.com/ " })).toBe("https://api.example.com/");
    });
    it("lets ALLOW_LOCAL_API=1 use a local address on the server", () => {
      expect(resolveApiBase({ ...base, nodeEnv: "production", allowLocal: "1", serverUrl: "http://localhost:8787" })).toBe("http://localhost:8787");
    });
    it("keeps development, tests and non-Vercel CI builds as they were", () => {
      expect(resolveApiBase({ ...base, nodeEnv: "development", publicUrl: "http://localhost:8787" })).toBe("http://localhost:8787");
      expect(resolveApiBase({ ...base, nodeEnv: "test", publicUrl: "http://127.0.0.1:1" })).toBe("http://127.0.0.1:1");
      expect(resolveApiBase({ ...base, nodeEnv: "production", buildPhase: true, publicUrl: "http://localhost:8787" })).toBe("http://localhost:8787");
    });
  });

  it("the Vercel build check also rejects http, localhost and malformed addresses", () => {
    for (const v of ["http://api.example.com", "https://localhost:8787", "https://127.0.0.1", "nope"]) {
      expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", NEXT_PUBLIC_API_BASE_URL: v })).toThrow(/not usable/);
    }
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "preview", NEXT_PUBLIC_API_BASE_URL: "https://api.example.com" })).not.toThrow();
    // `vercel env pull` / `vercel dev` set VERCEL_ENV=development for local runs: not a deploy build.
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "development" })).not.toThrow();
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "preview" })).toThrow(/not set/);
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", ALLOW_LOCAL_API: "1", NEXT_PUBLIC_API_BASE_URL: "http://localhost:8787" })).not.toThrow();
    expect(() => assertApiBaseForBuild({ NEXT_PUBLIC_API_BASE_URL: "http://localhost:8787" })).not.toThrow();
  });

  it("fails a Vercel build (production or preview) without the public address", () => {
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production" })).toThrow(/NEXT_PUBLIC_API_BASE_URL/);
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "preview" })).toThrow();
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", NEXT_PUBLIC_API_BASE_URL: "https://api" })).not.toThrow();
    expect(() => assertApiBaseForBuild({ VERCEL_ENV: "production", ALLOW_LOCAL_API: "1" })).not.toThrow();
    expect(() => assertApiBaseForBuild({})).not.toThrow();
  });
});
