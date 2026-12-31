import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { open, reset, settle, world } from "./harness";

// A conversation's header: the bell and "⋯", which holds everything else.
const button = () => screen.getByRole("button", { name: "Conversation options" });
const items = () => [...screen.getByRole("menu", { name: "Conversation options" }).querySelectorAll<HTMLElement>('[role^="menuitem"]')];
const names = () => items().map((i) => i.getAttribute("aria-label") ?? i.textContent);
const header = () => document.querySelector<HTMLElement>(".conv-head")!;

describe("the conversation menu", () => {
  it("holds a direct chat's actions, with only the bell beside it", async () => {
    reset();
    await open();
    await settle();
    expect(within(header()).queryByText("Archive")).toBeNull();
    fireEvent.click(button());
    expect(names()).toEqual(["Send read receipts", "Report", "Block", "Archive", "Delete"]);
  });

  it("offers a group People, and no receipts, report or block", async () => {
    reset({ kind: "group", name: "Huddle", participants: ["me", "ben", "cam"] });
    await open();
    await settle();
    fireEvent.click(button());
    expect(names()).toEqual(["People", "Archive", "Delete"]);
  });

  it("opens with the arrow, moves with the keys, and Escape closes only the menu", async () => {
    reset();
    await open();
    await settle();
    button().focus();
    fireEvent.keyDown(button(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(items().at(-1));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button());
    expect(screen.getByRole("textbox", { name: /^Message / })).toBeInTheDocument();
  });

  it("still asks before deleting, and does nothing when declined", async () => {
    reset();
    world.confirm = false;
    await open();
    await settle();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await settle();
    expect(world.calls.filter((c) => c.path.endsWith("/clear"))).toEqual([]);
    world.confirm = true;
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await settle();
    expect(world.calls.filter((c) => c.path.endsWith("/clear"))).toHaveLength(1);
  });
});
