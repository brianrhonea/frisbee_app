import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Reactor, ReactorPage, ReactionSummary as Summary } from "@stall10/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Who reacted": opened from the summary; an All tab and one per type, paged, each person a link to their profile.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
const calls: string[] = [];
let respond: (path: string) => Promise<ReactorPage>;
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (_u: unknown, path: string) => (calls.push(path), respond(path)) };
});

import { ReactionSummary } from "@/components/reactions/ReactionSummary";
import { ApiError } from "@/lib/client";

const summary: Summary = { counts: { like: 3, fire: 2 }, total: 5, top: ["like", "fire"] };
const person = (n: number, type: Reactor["type"] = "like"): Reactor => ({ uid: `u${n}`, name: `Person ${n}`, type });
const page = (reactors: Reactor[], next: string | null = null): ReactorPage => ({ reactors, next });

beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  respond = () => Promise.resolve(page([]));
});

const open = () => {
  render(<ReactionSummary summary={summary} listPath="/v1/posts/p1" />);
  fireEvent.click(screen.getByRole("button", { name: /5 reactions.*See who reacted/ }));
};

describe("ReactionSummary", () => {
  it("is text only without a list path, and nothing when no one reacted", () => {
    const { container, rerender } = render(<ReactionSummary summary={summary} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("img", { name: "5 reactions (Like 3, Fire 2)" })).toBeInTheDocument();
    rerender(<ReactionSummary summary={{ counts: {}, total: 0, top: [] }} listPath="/v1/posts/p1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says 1 reaction in the singular", () => {
    render(<ReactionSummary summary={{ counts: { love: 1 }, total: 1, top: ["love"] }} />);
    expect(screen.getByRole("img", { name: "1 reaction (Love 1)" })).toBeInTheDocument();
  });
});

describe("ReactorsDialog", () => {
  it("lists everyone on the All tab, each a link to their profile", async () => {
    respond = () => Promise.resolve(page([person(1), person(2, "fire")]));
    open();
    expect(screen.getByRole("dialog", { name: "Who reacted" })).toBeInTheDocument();
    const link = await screen.findByRole("link", { name: /Person 1/ });
    expect(link).toHaveAttribute("href", "/players/u1");
    expect(screen.getByRole("link", { name: /Person 2/ })).toHaveAttribute("href", "/players/u2");
    expect(calls).toEqual(["/v1/posts/p1/reactions"]);
    // Each person's own reaction is shown beside them.
    expect(screen.getByRole("img", { name: "Fire" })).toBeInTheDocument();
  });

  it("shows 'Someone' for a reactor whose name is empty", async () => {
    respond = () => Promise.resolve(page([{ uid: "u1", name: "", type: "like" }, { uid: "u2", name: "   ", type: "like" }, person(3)]));
    open();
    expect(await screen.findByRole("link", { name: /Person 3/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Someone/ })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: /Someone/ })[0]).toHaveAttribute("href", "/players/u1");
  });

  it("has an All tab and a tab for each type that has people, with counts", async () => {
    open();
    const tabs = within(screen.getByRole("tablist", { name: "Reactions" })).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent?.replace(/\s+/g, " ").trim())).toEqual(["All 5All reactions, 5", "👍 3 Like", "🔥 2 Fire"]);
    // N7: the All tab is named like the app's ("All reactions, 5"); the heading matches the dialog's name.
    expect(screen.getByRole("tab", { name: "All reactions, 5" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who reacted" })).toBeInTheDocument();
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it("a type's tab asks for that type, once", async () => {
    respond = (path) => Promise.resolve(path.includes("type=fire") ? page([person(7, "fire")]) : page([person(1), person(7, "fire")]));
    open();
    await screen.findByRole("link", { name: /Person 1/ });
    fireEvent.click(screen.getByRole("tab", { name: /Fire/ }));
    await screen.findByRole("link", { name: /Person 7/ });
    expect(screen.queryByRole("link", { name: /Person 1/ })).toBeNull();
    expect(calls).toEqual(["/v1/posts/p1/reactions", "/v1/posts/p1/reactions?type=fire"]);
    // Back to All and to Fire again: what was read is kept.
    fireEvent.click(screen.getByRole("tab", { name: /^All/ }));
    await screen.findByRole("link", { name: /Person 1/ });
    fireEvent.click(screen.getByRole("tab", { name: /Fire/ }));
    expect(calls).toHaveLength(2);
  });

  it("pages: Show more asks with the cursor and adds the next people, and ends with the last page", async () => {
    respond = (path) =>
      Promise.resolve(path.includes("after=c1") ? page([person(3), person(4)], null) : page([person(1), person(2)], "c1"));
    open();
    await screen.findByRole("link", { name: /Person 2/ });
    expect(calls).toEqual(["/v1/posts/p1/reactions"]);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByRole("link", { name: /Person 4/ });
    expect(calls[1]).toBe("/v1/posts/p1/reactions?after=c1");
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("pages within a type, keeping the type in the next ask", async () => {
    respond = (path) => Promise.resolve(path.includes("after=k") ? page([person(9, "like")]) : page([person(8, "like")], "k"));
    open();
    fireEvent.click(screen.getByRole("tab", { name: /Like/ }));
    await screen.findByRole("link", { name: /Person 8/ });
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await screen.findByRole("link", { name: /Person 9/ });
    expect(calls.at(-1)).toBe("/v1/posts/p1/reactions?type=like&after=k");
  });

  it("shows a person once even if a page repeats them", async () => {
    respond = (path) => Promise.resolve(path.includes("after=c1") ? page([person(2), person(3)]) : page([person(1), person(2)], "c1"));
    open();
    await screen.findByRole("link", { name: /Person 2/ });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByRole("link", { name: /Person 3/ });
    expect(screen.getAllByRole("link").map((l) => l.querySelector(".name")?.textContent)).toEqual(["Person 1", "Person 2", "Person 3"]);
  });

  it("a failed read says so and Try again reads it again", async () => {
    let n = 0;
    respond = () => (n++ === 0 ? Promise.reject(new ApiError("Not found", 404)) : Promise.resolve(page([person(1)])));
    open();
    expect(await screen.findByText("Not found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("link", { name: /Person 1/ });
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("a failed next page keeps the people already read", async () => {
    respond = (path) => (path.includes("after=") ? Promise.reject(new Error("offline")) : Promise.resolve(page([person(1)], "c1")));
    open();
    await screen.findByRole("link", { name: /Person 1/ });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText(/Couldn.t load who reacted/);
    expect(screen.getByRole("link", { name: /Person 1/ })).toBeInTheDocument();
  });

  it("says when no one is there (a person left since the total was counted)", async () => {
    open();
    expect(await screen.findByText("No reactions yet.")).toBeInTheDocument();
  });

  it("Close and following a profile link close it", async () => {
    respond = () => Promise.resolve(page([person(1)]));
    open();
    await screen.findByRole("link", { name: /Person 1/ });
    fireEvent.click(screen.getByRole("button", { name: /Close/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /5 reactions.*See who reacted/ }));
    // The test page cannot navigate: stop the browser following the link.
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("click", stop);
    fireEvent.click(await screen.findByRole("link", { name: /Person 1/ }));
    document.removeEventListener("click", stop);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
