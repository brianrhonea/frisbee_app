import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { open, reset, rows, world } from "./harness";

// The API refuses a reaction across a block (403) and on a request not yet accepted (412),
// so the site doesn't offer React there.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => reset());

const theirs = { id: "a", authorId: "ben", authorName: "Ben Okafor", text: "a", createdAt: "2026-12-01T10:00:00.000Z" };

async function shown(conv: Record<string, unknown> = {}, blocked: string[] = []) {
  reset(conv);
  world.blocked = blocked;
  world.messages = [theirs];
  await open();
}
const react = () => screen.queryByRole("button", { name: "React" });
const picker = () => document.querySelector(".message-actions + *:not(.message-action-error)");

describe("React in a one-to-one chat", () => {
  it("is offered in an accepted chat", async () => {
    await shown();
    expect(react()).toBeInTheDocument();
    fireEvent.click(react()!);
    expect(picker()).not.toBeNull();
  });

  it("is offered to the sender of a request still waiting (the API allows it)", async () => {
    await shown({ status: "request", requestedOf: "ben" });
    expect(react()).toBeInTheDocument();
  });

  it.each([
    ["a request the member hasn't accepted", { status: "request", requestedOf: "me" }, []],
    ["a request the member declined", { status: "declined", requestedOf: "me" }, []],
    ["a blocked chat", {}, ["ben"]],
  ])("is not offered on %s, by button or double-click", async (_name, conv, blocked) => {
    await shown(conv, blocked);
    expect(rows()).toHaveLength(1);
    expect(react()).toBeNull();
    fireEvent.doubleClick(rows()[0]!);
    expect(picker()).toBeNull();
  });
});
