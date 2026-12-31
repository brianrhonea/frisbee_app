import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});

import { ApiError } from "@/lib/client";
import { postNewCalendar, postWithId } from "@/lib/createOnce";

const user = { uid: "me" } as never;
beforeEach(() => callApi.mockReset());

describe("postWithId: one id for every try of a create", () => {
  it("sends the same id on a retry after a failed request", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Couldn't reach Hylite.", 0));
    callApi.mockResolvedValueOnce({ id: "abc123" });
    await expect(postWithId(user, "/v1/x", { a: 1 }, "abc123", { conflictIsSuccess: true })).rejects.toThrow("Couldn't reach");
    await expect(postWithId(user, "/v1/x", { a: 1 }, "abc123", { conflictIsSuccess: true })).resolves.toEqual({ id: "abc123" });
    expect(callApi.mock.calls.map((c) => (c[2] as { body: { id: string } }).body.id)).toEqual(["abc123", "abc123"]);
  });

  it("counts a 409 already_exists as done where the route allows it", async () => {
    callApi.mockRejectedValueOnce(new ApiError("That post already exists.", 409, "already_exists"));
    await expect(postWithId(user, "/v1/x", {}, "abc123", { conflictIsSuccess: true })).resolves.toEqual({ id: "abc123", replayed: true });
  });

  it("keeps a 409 an error for teams, where it is a real name clash", async () => {
    callApi.mockRejectedValueOnce(new ApiError("That name is taken.", 409, "already_exists"));
    await expect(postWithId(user, "/v1/teams", {}, "abc123", { conflictIsSuccess: false })).rejects.toThrow("That name is taken.");
  });

  it("returns the id the API answers with on a 201 (teams replay with the same id)", async () => {
    callApi.mockResolvedValueOnce({ id: "abc123" });
    await expect(postWithId(user, "/v1/teams", {}, "abc123", { conflictIsSuccess: false })).resolves.toEqual({ id: "abc123" });
  });

  it("still throws every other failure", async () => {
    callApi.mockRejectedValueOnce(new ApiError("No.", 403, "forbidden"));
    await expect(postWithId(user, "/v1/x", {}, "abc123", { conflictIsSuccess: true })).rejects.toThrow("No.");
  });
});

describe("postNewCalendar", () => {
  it("sends the id, and reads the calendar back when the id was already made", async () => {
    callApi.mockRejectedValueOnce(new ApiError("exists", 409, "already_exists"));
    callApi.mockResolvedValueOnce({ calendars: [{ id: "other" }, { id: "abc123", name: "Family" }] });
    await expect(postNewCalendar(user, "Family", "blue", "abc123")).resolves.toEqual({ id: "abc123", name: "Family" });
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "POST", body: { id: "abc123", name: "Family", color: "blue" } });
  });
});
