import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SuggestedPage } from "@stall10/shared";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// useSuggested: GET /v1/me/suggested, an extra that never shows an error.

let respond: () => Promise<unknown>;
const paths: string[] = [];
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (_u: unknown, path: string) => (paths.push(path), respond()) };
});

import { useSuggested } from "@/components/home/useSuggested";
import { ApiError } from "@/lib/client";

function Probe({ user }: { user: User }) {
  const { items, reload } = useSuggested(user);
  return (
    <div>
      <ul>
        {items.map((i) => (
          <li key={i.post.id}>{i.post.id}</li>
        ))}
      </ul>
      <button onClick={() => void reload()}>reload</button>
    </div>
  );
}
const user = { uid: "me" } as User;
const page = (...ids: string[]): SuggestedPage => ({ items: ids.map((id) => ({ kind: "user", post: { id } }) as never) });

beforeEach(() => {
  paths.length = 0;
});

describe("useSuggested", () => {
  it("reads the suggestions once and lists them in the order given", async () => {
    respond = () => Promise.resolve(page("b", "a"));
    render(<Probe user={user} />);
    await waitFor(() => expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["b", "a"]));
    expect(paths).toEqual(["/v1/me/suggested"]);
  });

  it("a failed read shows nothing and no error", async () => {
    respond = () => Promise.reject(new ApiError("Something broke", 500));
    render(<Probe user={user} />);
    await waitFor(() => expect(paths).toHaveLength(1));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an API without suggestions (404) or a malformed answer shows nothing", async () => {
    respond = () => Promise.reject(new ApiError("Not found", 404));
    const { unmount } = render(<Probe user={user} />);
    await waitFor(() => expect(paths).toHaveLength(1));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    unmount();
    respond = () => Promise.resolve({ nonsense: true });
    render(<Probe user={user} />);
    await waitFor(() => expect(paths).toHaveLength(2));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("a failed reload keeps what is shown", async () => {
    respond = () => Promise.resolve(page("a"));
    render(<Probe user={user} />);
    await screen.findByText("a");
    respond = () => Promise.reject(new Error("offline"));
    fireEvent.click(screen.getByText("reload"));
    await waitFor(() => expect(paths).toHaveLength(2));
    expect(screen.getByText("a")).toBeInTheDocument();
  });

  it("a reload replaces them", async () => {
    respond = () => Promise.resolve(page("a"));
    render(<Probe user={user} />);
    await screen.findByText("a");
    respond = () => Promise.resolve(page("c"));
    fireEvent.click(screen.getByText("reload"));
    await screen.findByText("c");
    expect(screen.queryByText("a")).toBeNull();
  });
});
