import { fireEvent, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { contrast, themes } from "../cssContrast";
import { arrive, changed, held, open, reset, rows, say, settle, world } from "./harness";
import { ApiError } from "@/lib/client";
import { deliveryState, readers, shownState } from "@/lib/messageStatus";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => reset());

const at = (minute: number) => `2026-12-01T10:0${minute}:00.000Z`;
const later = () => new Date(Date.now() + 60_000).toISOString();
const mine = (id: string, minute: number) => ({ id, authorId: "me", authorName: "Ada", text: id, createdAt: at(minute) });
const theirs = (id: string, minute: number) => ({ id, authorId: "ben", authorName: "Ben Okafor", text: id, createdAt: at(minute) });

const ticks = (row: HTMLElement) => within(row).queryByRole("img");
/** A row's state and how many ticks it draws. */
const look = (row: HTMLElement) => {
  const t = ticks(row);
  return t ? `${t.getAttribute("aria-label")} ${t.querySelectorAll(".msg-ticks path").length}` : null;
};
const looks = () => rows().map(look);
const conv = (patch: Record<string, unknown>) => {
  world.conv = { ...world.conv, ...patch };
  changed();
};
/** The conversation's "⋯" menu, opened if it isn't. */
function openMenu() {
  const button = screen.getByRole("button", { name: "Conversation options" });
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
}
const toggle = () => {
  openMenu();
  return screen.getByRole("menuitemcheckbox", { name: "Send read receipts" });
};

describe("delivery state", () => {
  const sent = at(5);
  it("needs everyone for delivered and for read", () => {
    expect(deliveryState({}, ["a"], sent)).toBe("sent");
    expect(deliveryState({ deliveredAt: { a: at(4) } }, ["a"], sent)).toBe("sent");
    expect(deliveryState({ deliveredAt: { a: sent } }, ["a"], sent)).toBe("delivered");
    expect(deliveryState({ readAt: { a: sent } }, ["a"], sent)).toBe("read");
    expect(deliveryState({ deliveredAt: { a: sent } }, ["a", "b"], sent)).toBe("sent");
    expect(deliveryState({ deliveredAt: { a: sent }, readAt: { b: sent } }, ["a", "b"], sent)).toBe("delivered");
    expect(deliveryState({ readAt: { a: sent, b: at(6) } }, ["a", "b"], sent)).toBe("read");
    expect(deliveryState({ readAt: { a: sent } }, [], sent)).toBe("sent");
    expect(deliveryState({ readAt: { a: sent } }, ["a"], undefined)).toBe("sent");
    expect(readers({ a: sent, b: at(4) }, ["a", "b", "c"], sent)).toEqual(["a"]);
  });

  it("never goes back, except read to delivered while receipts are off", () => {
    expect(shownState("k1", "delivered", true)).toBe("delivered");
    expect(shownState("k1", "sent", true)).toBe("delivered");
    expect(shownState("k1", "read", true)).toBe("read");
    expect(shownState("k1", "sent", true)).toBe("read");
    expect(shownState("k1", "read", false)).toBe("delivered");
    expect(shownState("k1", "sent", true)).toBe("read");
    expect(shownState("k2", "sent", false)).toBe("sent");
  });
});

describe("ticks in a one-to-one chat", () => {
  it("goes clock, one tick, two, blue, on the same element", async () => {
    const answers = held();
    await open();
    await say("hi");
    expect(looks()).toEqual(["Sending 0"]);
    await answers[0].ok();
    expect(looks()).toEqual(["Sending 0"]);
    arrive(answers[0].id);
    expect(looks()).toEqual(["Sent 1"]);
    const element = ticks(rows()[0]);
    conv({ deliveredAt: { ben: later() } });
    expect(looks()).toEqual(["Delivered 2"]);
    expect(ticks(rows()[0])!.querySelectorAll("path")[1]).toHaveClass("tick-second");
    conv({ readAt: { ben: later() } });
    expect(looks()).toEqual(["Read 2"]);
    expect(ticks(rows()[0])).toHaveClass("is-read");
    expect(ticks(rows()[0])).toBe(element);
    expect(ticks(rows()[0])).toHaveAttribute("aria-live", "off");
    expect(screen.queryByText("Seen")).toBeNull();
    // A stale snapshot takes nothing back.
    conv({ readAt: {}, deliveredAt: undefined });
    expect(looks()).toEqual(["Read 2"]);
  });

  it("animates no second tick that was already there, or under reduced motion", async () => {
    world.messages = [mine("a", 1)];
    world.conv.deliveredAt = { ben: at(2) };
    await open();
    expect(document.querySelector(".tick-second")).toBeNull();
  });

  it("does not animate the second tick under reduced motion", async () => {
    world.reduced = true;
    world.messages = [mine("a", 1)];
    await open();
    conv({ deliveredAt: { ben: at(2) } });
    expect(looks()).toEqual(["Delivered 2"]);
    expect(document.querySelector(".tick-second")).toBeNull();
    expect(readFileSync("components/member.css", "utf8")).toContain(".messages .msg-ticks .tick-second { animation: none; }");
  });

  it("is on every message, with a time in the bubble for both people and no second hover time", async () => {
    world.messages = [mine("a", 1), mine("b", 2), theirs("c", 3), theirs("d", 4)];
    world.conv.readAt = { ben: at(1) };
    await open();
    expect(looks()).toEqual(["Read 2", "Sent 1", null, null]);
    for (const row of rows()) {
      expect(row.querySelector(".message-text .message-stamp time")).not.toBeNull();
      expect(row.querySelector(".message-time")).toBeNull();
    }
  });

  it("keeps them on their own line, after the words", async () => {
    world.messages = [mine("a", 1)];
    await open();
    expect(rows()[0].querySelector(".message-text")!.lastElementChild).toHaveClass("message-stamp");
    expect(readFileSync("components/member.css", "utf8")).not.toMatch(/message-stamp[^}]*float/);
  });

  it("puts them under an attachment with no words", async () => {
    world.messages = [{ ...mine("a", 1), text: "", attachments: [{ path: "p", name: "a.jpg" }] }];
    await open();
    expect(rows()[0].querySelector(".message-text")).toBeNull();
    expect(rows()[0].querySelector(".message-stamp-line .msg-status")).not.toBeNull();
  });

  it("shows none on a failed message, only the time", async () => {
    world.send = async () => {
      throw new ApiError("No.", 400, "invalid_argument");
    };
    await open();
    await say("b");
    expect(looks()).toEqual([null]);
    expect(rows()[0].querySelector(".message-stamp time")).not.toBeNull();
  });
});

describe("receipts privacy in a one-to-one chat", () => {
  beforeEach(() => {
    world.messages = [mine("a", 1)];
    world.conv.deliveredAt = { ben: at(2) };
    world.conv.readAt = { ben: at(3) };
  });

  it.each([
    ["their receipts off (no read time is ever written)", () => void (world.conv.readAt = {})],
    ["the member's own account setting off", () => void (world.myDoc = { readReceipts: false })],
    ["this chat's setting off", () => void (world.myDoc = { receiptsOff: { [String(world.conv.id)]: true } })],
    ["a request not yet accepted", () => void Object.assign(world.conv, { status: "request", requestedOf: "ben" })],
    ["the settings not loaded yet", () => void (world.myDoc = undefined)],
  ])("stays at two grey ticks with %s", async (_name, set) => {
    set();
    await open();
    expect(looks()).toEqual(["Delivered 2"]);
    expect(document.querySelector(".is-read")).toBeNull();
    expect(screen.queryByText(/Seen|turned off/i)).toBeNull();
  });

  it("is not affected by another chat's setting", async () => {
    world.myDoc = { receiptsOff: { other: true } };
    await open();
    expect(looks()).toEqual(["Read 2"]);
  });

  it("goes read once the settings load", async () => {
    world.myDoc = undefined;
    await open();
    world.myDoc = {};
    changed();
    expect(looks()).toEqual(["Read 2"]);
  });
});

describe("the Send read receipts switch", () => {
  beforeEach(() => {
    world.messages = [mine("a", 1)];
    world.conv.readAt = { ben: at(2) };
  });
  const path = () => `/v1/conversations/${world.conv.id}/read-receipts`;

  it("is for this chat: saves, drops the read state at once, and brings it back", async () => {
    await open();
    expect(toggle()).toBeChecked();
    expect(toggle()).toHaveAccessibleDescription("This chat");
    fireEvent.click(toggle());
    expect(toggle()).not.toBeChecked();
    expect(looks()).toEqual(["Delivered 2"]);
    await settle();
    expect(world.calls.at(-1)).toMatchObject({ path: path(), method: "PUT", body: { on: false } });
    world.myDoc = { receiptsOff: { [String(world.conv.id)]: true } };
    changed();
    fireEvent.click(toggle());
    await settle();
    expect(world.calls.at(-1)).toMatchObject({ path: path(), body: { on: true } });
    world.myDoc = { receiptsOff: {} };
    changed();
    await settle();
    expect(toggle()).toBeChecked();
    expect(looks()).toEqual(["Read 2"]);
  });

  it("shows off and disabled when the account setting is off", async () => {
    world.myDoc = { readReceipts: false };
    await open();
    expect(toggle()).not.toBeChecked();
    expect(toggle()).toHaveAttribute("aria-disabled", "true");
    expect(toggle()).toHaveAccessibleDescription("Off in Settings");
  });

  it.each([
    ["can't be reached", new ApiError("Couldn't reach Hylite.", 0)],
    ["isn't deployed (404)", new ApiError("Not found.", 404, "not_found")],
  ])("goes back and says why when the route %s", async (_name, error) => {
    world.other = async (p) => {
      if (p === path()) throw error;
    };
    await open();
    fireEvent.click(toggle());
    await settle();
    expect(toggle()).toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent(error.message);
    expect(looks()).toEqual(["Read 2"]);
  });

  it("isn't shown until the settings have loaded", async () => {
    world.myDoc = undefined;
    await open();
    expect(screen.queryByRole("switch")).toBeNull();
    openMenu();
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
  });
});

describe.each([
  ["a group", { kind: "group", name: "Huddle" }],
  ["a tournament's chat", { kind: "tournament", name: "Huddle" }],
])("%s: no ticks", (_name, kind) => {
  beforeEach(() => {
    reset({ ...kind, participants: ["me", "ben", "cam"], names: { me: "Ada", ben: "Ben Okafor", cam: "Cam Diaz" } });
    world.messages = [mine("a", 1)];
  });
  const card = () => screen.getByRole("dialog");
  const names = () => within(card()).getAllByRole("listitem").map((li) => li.querySelector("span:last-child")!.textContent);

  it("has no ticks or stamp, and puts the time beside every name, own included", async () => {
    world.messages = [theirs("b", 1), mine("a", 2)];
    world.conv.deliveredAt = { ben: at(3), cam: at(3) };
    world.conv.readAt = { ben: at(3), cam: at(3) };
    await open();
    expect(looks()).toEqual([null, null]);
    expect(document.querySelector(".message-stamp, .msg-ticks")).toBeNull();
    for (const row of rows()) expect(row.querySelector(".message-meta time")).not.toBeNull();
  });

  it("shows a clock under the message only while it is sent", async () => {
    world.messages = [];
    const answers = held();
    await open();
    await say("hi");
    expect(looks()).toEqual(["Sending 0"]);
    expect(rows()[0].querySelector(".message-main > .send-clock")).not.toBeNull();
    await answers[0].ok();
    arrive(answers[0].id);
    expect(looks()).toEqual([null]);
  });

  it("says how many have seen it and opens a card of who, live", async () => {
    await open();
    expect(screen.queryByText(/Seen by/)).toBeNull();
    // Only current members: not the member themself, nor someone who has left.
    conv({ readAt: { ben: at(3), me: at(3), gone: at(3) } });
    const button = screen.getByRole("button", { name: "Seen by 1" });
    fireEvent.click(button);
    expect(card()).toHaveAccessibleName("Seen by 1");
    expect(names()).toEqual(["Ben Okafor"]);
    conv({ readAt: { ben: at(3), cam: at(3) } });
    expect(card()).toHaveAccessibleName("Seen by everyone");
    expect(names()).toEqual(["Ben Okafor", "Cam Diaz"]);
    fireEvent.click(within(card()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Seen by everyone" })).toHaveFocus();
  });

  it("closes on Escape and on a click outside", async () => {
    world.conv.readAt = { ben: at(3) };
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Seen by 1" }));
    // The key stays with the card: it doesn't also close the conversation behind it.
    fireEvent.keyDown(within(card()).getByRole("button", { name: "Close" }), { key: "Escape" });
    expect(world.routed).toEqual([]);
    fireEvent(card(), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Seen by 1" }));
    fireEvent.click(card());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves out people hidden by a block, and counts only those listed", async () => {
    world.blocked = ["cam"];
    world.conv.readAt = { ben: at(3), cam: at(3) };
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Seen by everyone" }));
    expect(names()).toEqual(["Ben Okafor"]);
  });

  it("has no receipts switch, whatever the member's settings", async () => {
    world.myDoc = { readReceipts: false, receiptsOff: { [String(world.conv.id)]: true } };
    world.conv.readAt = { ben: at(3), cam: at(3) };
    await open();
    expect(screen.getByRole("button", { name: "Seen by everyone" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    openMenu();
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
  });
});

describe("tick colours", () => {
  /** [top] at [alpha] over [under], as the stamp's color-mix paints. */
  const over = (top: string, under: string, alpha: number) =>
    `#${[1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * alpha + parseInt(under.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;

  it.each(["light", "dark"] as const)("contrast holds in %s", (theme) => {
    const t = themes[theme];
    const grey = over(t["--on-accent"], t["--accent"], 0.8);
    expect(contrast(grey, t["--accent"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--receipt-read-on-accent"], t["--accent"])).toBeGreaterThanOrEqual(3);
    expect(contrast(t["--receipt-read"], t["--bg"])).toBeGreaterThanOrEqual(3);
    expect(contrast(t["--receipt-read"], t["--card"])).toBeGreaterThanOrEqual(3);
    expect(contrast(t["--muted"], t["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(readFileSync("components/member.css", "utf8")).toContain("color-mix(in srgb, var(--on-accent) 80%, transparent)");
    expect(readFileSync("components/thread.css", "utf8")).toContain("font-size: calc(var(--text-body-size) * 2 / 3);");
  });
});
