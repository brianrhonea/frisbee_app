import { afterEach, describe, expect, it, vi } from "vitest";
import { apiBase, apiUrl, callApi } from "@/lib/client";

vi.mock("@/lib/firebase", () => ({ appCheckToken: async () => null }));

// A member's token only ever goes to a /v1/ address on the API itself.
afterEach(() => vi.unstubAllGlobals());

const refused = [
  "https://evil.example/v1/posts",
  `${apiBase}/v1/posts`,
  "//evil.example/v1/posts",
  "/\\evil.example/v1/posts",
  "/v1/../admin",
  "/v1/%2e%2e/admin",
  "/v1/..\\..\\admin",
  "/v1/x/../../admin",
  "/v2/posts",
  "v1/posts",
  "/v1",
  "",
];

describe("apiUrl", () => {
  it.each(refused)("refuses %s", (path) => expect(apiUrl(path)).toBeNull());

  it("refuses what isn't a string", () => expect(apiUrl(undefined)).toBeNull());

  it("keeps an API route, its query and its encoded parts", () => {
    expect(apiUrl("/v1/teams/a%2Fb/posts?limit=2")?.href).toBe(`${apiBase}/v1/teams/a%2Fb/posts?limit=2`);
  });

  it("callApi asks for no token and makes no request for anything else", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const getIdToken = vi.fn(async () => "token");
    for (const path of refused) await expect(callApi({ getIdToken } as never, path)).rejects.toMatchObject({ code: "invalid_path" });
    expect(getIdToken).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
