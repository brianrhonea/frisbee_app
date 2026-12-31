import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const callApi = vi.fn();
const replace = vi.fn();
const router = { replace };
type Who = { uid: string } | null | undefined;
let user: Who;

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));

import { StaffOnly } from "@/components/StaffOnly";
import { ApiError } from "@/lib/client";

const page = () => (
  <StaffOnly next="/staff">
    <h1>Reports</h1>
  </StaffOnly>
);
const hidden = () => expect(screen.queryByText("Reports")).toBeNull();

beforeEach(() => {
  callApi.mockReset();
  replace.mockReset();
  user = { uid: "me" };
});

it("sends a visitor to log in, coming back here, and shows nothing", () => {
  user = null;
  render(page());
  expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fstaff");
  expect(callApi).not.toHaveBeenCalled();
  hidden();
});

it("waits while the session is restored", () => {
  user = undefined;
  render(page());
  expect(replace).not.toHaveBeenCalled();
  expect(callApi).not.toHaveBeenCalled();
  hidden();
});

it("shows the page to staff, only once the API has said yes", async () => {
  let yes: (v: unknown) => void = () => {};
  callApi.mockReturnValue(new Promise((r) => (yes = r)));
  render(page());
  hidden();
  yes({ staff: true });
  expect(await screen.findByText("Reports")).toBeTruthy();
});

it("a member who isn't staff gets the not-found page with a way home", async () => {
  callApi.mockResolvedValue({ staff: false });
  render(page());
  expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Return home" }).getAttribute("href")).toBe("/");
  hidden();
});

it.each([401, 403])("a %i from the API is a no", async (status) => {
  callApi.mockRejectedValue(new ApiError("No.", status));
  render(page());
  expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  hidden();
});

it("an unreachable API shows an error to retry, never the page", async () => {
  callApi.mockRejectedValueOnce(new ApiError("Down.", 503)).mockResolvedValueOnce({ staff: true });
  render(page());
  const retry = await screen.findByRole("button", { name: /try again|retry/i });
  hidden();
  fireEvent.click(retry);
  expect(await screen.findByText("Reports")).toBeTruthy();
});

it("a staff answer doesn't carry over to the next account", async () => {
  callApi.mockResolvedValueOnce({ staff: true }).mockResolvedValueOnce({ staff: false });
  const view = render(page());
  await screen.findByText("Reports");
  user = { uid: "other" };
  view.rerender(page());
  hidden();
  await waitFor(() => expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy());
});
